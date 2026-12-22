"""Clean + decimate the fused mesh, then give every triangle UVs into the cube render (of 6 eyes) that sees it best."""
import subprocess,sys; from metric import *; from tsdf import door_frame; from PIL import Image
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
z=np.load('mc.npz');v,f,rgb=z['v'],z['f'],z['rgb']
r=np.hypot(v[:,0],v[:,2]);th=np.arctan2(v[:,0],v[:,2])
kill=(r<7.2)&(v[:,1]>38.5)                                   # the glare disc: the real sky goes there
kill|=(np.abs(v[:,0])<2.9)&(v[:,2]>19)&(v[:,1]>.15)&(v[:,1]<7.6)&(v[:,2]>0)  # open the bronze doors
kill|=(r>29.5)|(v[:,1]<-.45)
f=f[~kill[f].any(1)]
P,V,O,C=metric();P,V=door_frame(P,V);eye0=np.array([-5.932911,1.2077419,-2.7443235])
@nb.njit(parallel=True)
def vis(v,eye,FB,d,N,out):
    for i in nb.prange(len(v)):
        x=v[i,0]-eye[0];y=v[i,1]-eye[1];z=v[i,2]-eye[2];ax,ay,az=abs(x),abs(y),abs(z)
        if ax>=ay and ax>=az: q=0 if x>0 else 1; dd=ax
        elif ay>=az: q=2 if y>0 else 3; dd=ay
        else: q=4 if z>0 else 5; dd=az
        if dd<.05: continue
        B=FB[q];u=(B[0,0]*x+B[0,1]*y+B[0,2]*z)/dd;w=(B[1,0]*x+B[1,1]*y+B[1,2]*z)/dd
        px=min(N-1,max(0,int((u*.5+.5)*N)));py=min(N-1,max(0,int((.5-w*.5)*N)))
        if abs(d[q,py,px]-dd)<.26: out[i]=True
seen=np.zeros(len(v),np.bool_)
eyes=[eye0,(0,1.7,0),(0,12,0),(0,26,0),(0,36,0)]
for n_,r_,h_,o_ in ((8,13,3,0),(8,14,13,.4)): eyes+=[(r_*np.sin(a),h_,r_*np.cos(a)) for a in np.arange(n_)*2*np.pi/n_+o_]
for e in eyes:
    e=np.array(e,'f4');_,_,d=probe(P,V,O,C,e,700,near=.3);vis(v,e,FACES,d,700,seen)
f=f[seen[f].sum(1)>=2];print('visible layer',len(f),flush=True)
nc,lab=connected_components(coo_matrix((np.ones(len(f)*2),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(len(v),)*2),directed=False)
cnt=np.bincount(lab[f[:,0]],minlength=nc);f=f[cnt[lab[f[:,0]]]>1500]
print('kept',len(f),'components',(cnt>1500).sum(),np.sort(cnt)[-4:])
v.astype('<f4').tofile('v.bin');f.astype('<u4').tofile('f.bin')
print(subprocess.run(['node','simp.mjs',sys.argv[1] if len(sys.argv)>1 else '240000'],capture_output=True,text=True).stdout)
f=np.fromfile('fs.bin','<u4').reshape(-1,3).astype(int)
R4=[(9*np.sin(a),7,9*np.cos(a)) for a in np.arange(4)*np.pi/2+.6]
eyes=[(eye0,1024,1.7),((0,15,0),1024,1.0)]+[(e,512,.8) for e in R4[:3]]
M=1.12;AW,AH=4096,4608;atlas=np.zeros((AH,AW,3),'f4');slots=[(x*1024,y*1024) for y in range(3) for x in range(4)];small=[(x*512,3072+y*512) for y in range(3) for x in range(8)]
T=v[f];ctr=T.mean(1);n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);n/=np.linalg.norm(n,axis=1)[:,None]+1e-12
best=np.full(len(f),-1.);UV=np.zeros((len(f),3,2))
for e,N,bonus in eyes:
    e=np.array(e,'f4');c,_,d=probe(P,V,O,C,e,N,margin=M,near=.3)
    q=ctr-e;fi=np.where((np.abs(q[:,0])>=np.abs(q[:,1]))&(np.abs(q[:,0])>=np.abs(q[:,2])),np.where(q[:,0]>0,0,1),np.where(np.abs(q[:,1])>=np.abs(q[:,2]),np.where(q[:,1]>0,2,3),np.where(q[:,2]>0,4,5)))
    B=FACES[fi];L=np.einsum('nij,nkj->nki',B,T-e);zz=np.maximum(L[...,2],1e-3)
    u=L[...,0]/zz/M;w=L[...,1]/zz/M;px=(u*.5+.5)*N;py=(.5-w*.5)*N
    ok=(np.abs(u)<.998).all(1)&(np.abs(w)<.998).all(1)&(L[...,2]>.2).all(1)
    ix=np.clip(px.astype(int),0,N-1);iy=np.clip(py.astype(int),0,N-1);dd=d[fi[:,None],iy,ix]
    ok&=(np.abs(dd-zz)<.22+.02*zz).all(1)
    dist=np.linalg.norm(q,axis=1);cos=np.abs((n*q).sum(1))/dist;sc=bonus*N/dist*(cos*.96+.04);sc[~ok]=-1
    here=[slots.pop(0) if N==1024 else small.pop(0) for _ in range(6)]
    for k,(X,Y) in enumerate(here): atlas[Y:Y+N,X:X+N]=np.clip(c[k],0,1)
    S0=np.array(here)[fi];up=sc>best;best[up]=sc[up];UV[up]=np.stack([(px+S0[:,None,0])/AW,1-(py+S0[:,None,1])/AH],-1)[up]
    print(e,'sees',ok.mean().round(3),'cumulative',(best>0).mean().round(3),flush=True)
# 16^3 colour cells for anything no eye sees
ii=np.arange(4096);cell=np.stack([ii>>8,(ii>>4)&15,ii&15],1)/15.;CX,CY=3584,3072+1024
sx,sy=(3584,4096);blk=cell.reshape(64,64,3).repeat(8,0).repeat(8,1);atlas[sy:sy+512,sx:sx+512]=blk
un=best<=0;q=np.clip(np.round(rgb[f[un]].mean(1)*15),0,15).astype(int);id_=q[:,0]*256+q[:,1]*16+q[:,2]
UV[un]=np.stack([(sx+(id_%64)*8+4)/AW,1-(sy+(id_//64)*8+4)/AH],-1)[:,None]
Image.fromarray((atlas*255+.5).astype('u1')).save('atlas.png')
np.savez('interior.npz',T=T.astype('f4'),UV=UV.astype('f4'));print('tris',len(f),'unseen',un.mean())
