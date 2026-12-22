"""Pantheon v2: the fused 500k-splat interior mesh inside a closed, enterable drum, dome and portico. Front (+Z) = the doors."""
import sys,math; sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.dirname(__import__('os').path.abspath(__file__))))
import numpy as np; from bakelib import *; from PIL import Image
import os;OUT=os.path.abspath(sys.argv[1]);z=np.load('interior.npz');T=z['T'].astype(float);UV=z['UV'].astype(float)
H=43.3;oc=4.1;b=Bucket();pi=math.pi
AW,AH=4096,4608
def cell(rgb):
    q=np.clip(np.round(np.array(rgb)*15),0,15).astype(int);i=q[0]*256+q[1]*16+q[2];return ((3584+(i%64)*8+4)/AW,1-(4096+(i//64)*8+4)/AH)
def rev(mat,path,ths,flip=False,uv=None,crease=.6):
    P=np.array([[r*math.sin(t),y,r*math.cos(t)] for r,y in path for t in ths]);w=len(ths);F=[]
    for j in range(len(path)-1):
        for k in range(w-1):
            a,c,d,e=j*w+k,j*w+k+1,(j+1)*w+k,(j+1)*w+k+1
            F+=[[a,c,d],[c,e,d]] if not flip else [[a,d,c],[c,d,e]]
    b.add(mat,P,np.array(F),crease,None if uv is None else np.array([uv(p) for p in P]))
ring=np.linspace(0,2*pi,97);BF=.035
# --- interior: fused mesh + backing surfaces behind what the capture never saw
V=T.reshape(-1,3);k,first,inv=np.unique(np.c_[np.round(V*1e4),np.round(UV.reshape(-1,2)*1e5)].astype(np.int64),axis=0,return_index=True,return_inverse=True);inv=inv.reshape(-1)
Pi,Ui=V[first],UV.reshape(-1,2)[first]
cc=V.reshape(-1,3,3).mean(1);glare=(np.hypot(cc[:,0],cc[:,2])<9.6)&(cc[:,1]>36);inv=inv.reshape(-1,3)[~glare].reshape(-1)   # blown-out rim of the capture, replaced by the band
q=Pi[:,1]<.12;Pi[q,1]=.05+.07*(np.clip(Pi[q,1],-1,.12)+1)/1.12   # one flat floor, a few centimetres above the street, so the plaza never pokes through
# the probe at (0,15,0), looking down, is slot 6+3: x 1024..., 1.12 margin
def flooruv(p):
    x,zz=p[0]/15.12/1.12,p[2]/15.12/1.12
    x,zz=np.clip([x,zz],-.99,.99); X,Y=(9%4)*1024,(9//4)*1024
    return ((X+(x*.5+.5)*1024)/AW,1-(Y+(.5-zz*.5)*1024)/AH)
P_,U_,F_=[],[],[]
rs=np.linspace(0,16.5,12)
for r in rs:
    for t in ring: q=(r*math.sin(t),BF,r*math.cos(t));P_.append(q);U_.append(flooruv(q))
g=cell([.52,.49,.47])
for r in (16.5,23.6):
    for t in ring: P_.append((r*math.sin(t),BF,r*math.cos(t)));U_.append(g)
w=len(ring)
for j in list(range(len(rs)-1))+[len(rs)]:
    for i in range(w-1): a=j*w+i;F_+=[[a,a+w,a+1],[a+1,a+w,a+w+1]]
def back(path,col,ths):
    n=len(P_);u=cell(col);m=len(ths)
    for r,y in path:
        for t in ths: P_.append((r*math.sin(t),y,r*math.cos(t)));U_.append(u)
    for j in range(len(path)-1):
        for i in range(m-1): a=n+j*m+i;F_.extend([[a,a+m,a+1],[a+1,a+m,a+m+1]])
gap=math.asin(3.4/26);op=np.linspace(gap,2*pi-gap,95)
back([(23.6,BF),(27.6,BF)],[.40,.37,.35],op)
back([(27.6,BF),(27.6,12.2)],[.40,.27,.13],op); back([(27.6,12.2),(22.8,12.2)],[.47,.33,.17],op)
# the plain band around the oculus (glare in the capture): a smooth arc from the last coffers to the rim
arc=[(10.6,39.1),(9.4,38.75)]+[(8.7-(8.7-oc)*u,38.55+(H-.3-38.55)*math.sin(u*pi/2)**.9) for u in np.linspace(0,1,11)]
rev('Pan_Band',arc[::-1],ring)
nP=len(Pi);Pi=np.r_[Pi,np.array(P_)];Ui=np.r_[Ui,np.array(U_)];Fi=np.r_[inv.reshape(-1,3),np.array(F_)+nP]
fn=np.cross(Pi[Fi[:,1]]-Pi[Fi[:,0]],Pi[Fi[:,2]]-Pi[Fi[:,0]]);N=np.zeros_like(Pi)
for q in range(3): np.add.at(N,Fi[:,q],fn)
N/=np.linalg.norm(N,axis=1)[:,None]+1e-12
inter=dict(mat='Pan_Interior',P=Pi,N=N,UV=Ui,F=Fi)
# --- exterior
Ro=28.6;dh=.69*H;dy=12.0;ga=math.asin(3.6/Ro);ogap=np.linspace(ga,2*pi-ga,97)
rev('Pan_Brick',[(Ro,0),(Ro,dy)],ogap)
rev('Pan_Brick',[(Ro,dy),(Ro,dh),(Ro-1.2,dh)],ring); rev('Pan_Brick',[(Ro-1.2,dh),(Ro-1.2,dh+1.4),(Ro-2.6,dh+1.4),(Ro-2.6,dh+2.8),(Ro-4,dh+2.8)],ring,crease=.1)
r0,y0=Ro-4,dh+2.8;dome=[(r0,y0)]
for i in range(1,7):                                                      # the seven step rings
    s=i/7*.52*pi/2;r=oc+.9+(r0-oc-.9)*math.cos(s);y=y0+(H+.9-y0)*math.sin(s);dome+=[(dome[-1][0],y),(r-.25,y)]
rev('Pan_Brick',dome,ring,crease=.1)
s0=6/7*.52*pi/2;up=[(oc+.9+(r0-oc-.9)*math.cos(s),y0+(H+.9-y0)*math.sin(s)) for s in np.linspace(s0+.02,pi/2,14)];up[0]=(dome[-1][0],dome[-1][1])
rev('Pan_Lead',up,ring); rev('Pan_Bronze',[(oc+.9,H+.9),(oc+.7,H+1.3),(oc,H+1.3),(oc,H-.6)],ring,crease=.1)   # oculus rim
for yy in (dy+.6,.55*H,dh-1): rev('Pan_Marble',[(Ro,yy),(Ro+.55,yy+.15),(Ro+.55,yy+.8),(Ro,yy+.95)],ring,crease=.1)
def bx(mat,x0,x1,y0,y1,z0,z1): v,f=box((x1-x0,y1-y0,z1-z0));b.add(mat,v+[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],f)
z0=Ro-2;z1=Ro+6
for s in (-1,1):
    a,c=sorted((s*3.6,s*17));bx('Pan_Brick',a,c,0,30.5,z0,z1)
    a,c=sorted((s*3.2,s*3.6));bx('Pan_Marble',a,c,0,dy,24.5,z1)            # jambs
    a,c=sorted((s*2.85,s*3.1));bx('Pan_Bronze',a,c,.05,7.4,25.6,28.9)      # the bronze leaves, standing open
    for q in range(3): a,c=sorted((s*2.78,s*2.85));bx('Pan_Marble' if 0 else 'Pan_Bronze',a,c,.6+q*2.3,2.4+q*2.3,26,28.5)
bx('Pan_Brick',-3.6,3.6,dy,30.5,z0,z1);bx('Pan_Marble',-3.6,3.6,7.6,dy,27.5,28.4);bx('Pan_Marble',-3.6,3.6,-.2,.02,21.5,z1+15.8)
bx('Pan_Marble',-18,-3.6,-.2,.02,z1-1,z1+15.8);bx('Pan_Marble',3.6,18,-.2,.02,z1-1,z1+15.8)
front=z1+15;xs=np.linspace(-15,15,8);cols=[(x,front-1.2) for x in xs]+[(xs[i],front-d) for d in (6,10.8) for i in (0,2,5,7)];ch,cr=11.8,.75
for x,zz in cols:
    v,f=box((2.2,.35,2.2));b.add('Pan_Marble',v+[x,.17,zz],f);v,f=cylinder(cr*1.25,.45,24);b.add('Pan_Marble',v+[x,.57,zz],f,.8)
    v,f=cylinder(cr,ch,28,r2=cr*.86);b.add('Pan_Granite',v+[x,.8+ch/2,zz],f,.8)
    v,f=cylinder(cr*.86,1.2,16,r2=1.15);b.add('Pan_Marble',v+[x,.8+ch+.6,zz],f,.8);v,f=box((2.3,.3,2.3));b.add('Pan_Marble',v+[x,.8+ch+1.35,zz],f)
tc=.8+ch+1.5
for x0,x1,zz0,zz1 in ((-16.4,16.4,front-2.2,front-.2),(-16.4,-14.2,z1,front-2.2),(14.2,16.4,z1,front-2.2),(-7.6,-5.6,z1,front-2.2),(5.6,7.6,z1,front-2.2)): bx('Pan_Marble',x0,x1,tc,tc+3.2,zz0,zz1)
bx('Pan_Marble',-17.2,17.2,tc+3.2,tc+3.8,z1,front+.6)
tri=[(-17.2,tc+3.8),(17.2,tc+3.8),(0,tc+11.2)];P=[(x,y,q) for q in (z1,front-.6) for x,y in tri]
v,f=orient_out(np.array(P),np.array([[0,1,2],[3,5,4],[0,3,1],[1,3,4],[1,4,2],[2,4,5],[2,5,0],[0,5,3]]));b.add('Pan_Brick',v,f)
for s in (-1,1):                                                          # raking cornices
    v,f=beam((s*17.6,tc+3.7,front-.2),(0,tc+11.5,front-.2),1.6,.9);b.add('Pan_Marble',v,f)
m=lambda c,me,ro,**k:dict(base=srgb_to_lin(c),metallic=me,roughness=ro,emissive=np.zeros(3),**k)
def mats(tex,a): return {'Pan_Band':dict(unlit=True,emissive=np.array([.42,.33,.25]),double=True,opacity=1),'Pan_Interior':dict(unlit=True,emis_tex=tex,emissive=np.ones(3),double=True,opacity=1),
 'Pan_Brick':m([.72,.60,.47],0,.92,opacity=a),'Pan_Lead':m([.45,.47,.49],.5,.5,opacity=a),'Pan_Marble':m([.90,.87,.80],0,.5,opacity=1),'Pan_Granite':m([.56,.50,.50],0,.45,opacity=1),'Pan_Bronze':m([.45,.32,.18],.9,.4,opacity=1)}
root=node('Pantheon',children=[node('Shell',prims=b.prims()),node('Interior',prims=[inter])])
Image.open('atlas.png').save('atlas.jpg',quality=93,subsampling=0)
write_glb(root,mats('atlas.png',1),OUT+'/pantheon.glb',max_tex=8192)
print('usdz',write_usdz(root,mats('atlas.jpg',.38),OUT+'/pantheon.usdz',max_tex=4608),{q['mat']:len(q['F']) for q in b.prims()})
