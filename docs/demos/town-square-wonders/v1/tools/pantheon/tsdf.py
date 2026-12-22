"""Fuse depth+colour cube renders of the capture from 21 eyes inside the room into a TSDF, then marching cubes -> interior mesh."""
import time; from metric import *; from skimage import measure
DOOR=np.radians(154.8)
def door_frame(P,V):
    c,s=np.cos(-DOOR),np.sin(-DOOR);R=np.array([[c,0,s],[0,1,0],[-s,0,c]],'f4')
    return P@R.T,np.einsum('ij,njk,lk->nil',R,V,R).astype('f4')
@nb.njit(parallel=True,fastmath=True,cache=True)
def fuse(D,W,Cc,org,vx,eye,FB,col,dep,T,N,tr):
    nx,ny,nz=D.shape
    for i in nb.prange(nx):
        for j in range(ny):
            for k in range(nz):
                x=org[0]+i*vx-eye[0];y=org[1]+j*vx-eye[1];z=org[2]+k*vx-eye[2]
                ax,ay,az=abs(x),abs(y),abs(z)
                if ax>=ay and ax>=az: f=0 if x>0 else 1; d=ax
                elif ay>=az: f=2 if y>0 else 3; d=ay
                else: f=4 if z>0 else 5; d=az
                if d<.3: continue
                B=FB[f];u=(B[0,0]*x+B[0,1]*y+B[0,2]*z)/d;v=(B[1,0]*x+B[1,1]*y+B[1,2]*z)/d
                px=min(N-1,max(0,int((u*.5+.5)*N)));py=min(N-1,max(0,int((.5-v*.5)*N)))
                e=dep[f,py,px]
                if e<=0: continue
                sdf=e-d
                if sdf<-tr*1.6: continue
                r2=x*x+y*y+z*z; w=1./(1.+r2*.02) if sdf>-tr else .15/(1.+r2*.02)
                s=min(1.,max(-1.,sdf/tr)); o=W[i,j,k]; n=o+w
                D[i,j,k]=(D[i,j,k]*o+s*w)/n; W[i,j,k]=n
                if abs(sdf)<tr:
                    for q in range(3): Cc[i,j,k,q]+=w*col[f,py,px,q]
                    Cc[i,j,k,3]+=w
if __name__=='__main__':
    P,V,O,C=metric();P,V=door_frame(P,V)
    eye0=door_frame(np.array([[(0.0635+1.92)*K,.5704*K,(2.4858-.12)*K]],'f4'),V[:1])[0][0]
    eyes=[eye0,(0,1.7,0),(0,12,0),(0,26,0),(0,36,0)]
    for n,r,h,o in ((8,13,3,0),(8,14,13,.4)):
        eyes+=[(r*np.sin(a),h,r*np.cos(a)) for a in np.arange(n)*2*np.pi/n+o]
    vx=.13;org=np.array([-31,-.9,-31],'f4');dim=(int(62/vx),int(46/vx),int(62/vx));print(dim,eye0)
    D=np.ones(dim,'f4');W=np.zeros(dim,'f4');Cc=np.zeros(dim+(4,),'f4');N=900
    for e in eyes:
        t=time.time();e=np.array(e,'f4');c,T,d=probe(P,V,O,C,e,N,near=.3);fuse(D,W,Cc,org,np.float32(vx),e,FACES,c,d,T,N,np.float32(.42));print(e,round(time.time()-t,1),flush=True)
    D[W==0]=1
    from scipy.ndimage import gaussian_filter
    D=gaussian_filter(D,.7)
    v,f,n,_=measure.marching_cubes(D,0,mask=W>0)
    ii=np.clip(np.round(v).astype(int),0,np.array(dim)-1);cc=Cc[ii[:,0],ii[:,1],ii[:,2]];rgb=cc[:,:3]/np.maximum(cc[:,3:],1e-6)
    v=v*vx+org;print('mc',len(v),len(f));np.savez('mc.npz',v=v.astype('f4'),f=f.astype('i4'),rgb=rgb.astype('f4'))
