"""Pack all 500,000 Gaussians to 20 bytes each: pos 3xu16, scale 3xu8 (log), alpha u8, rgb 3xu8, pad, quat 4xi8... columnar so gzip bites."""
from metric import *; from tsdf import door_frame; import gzip
P,V,O,C=metric();P,V=door_frame(P,V)
k=~((np.hypot(P[:,0],P[:,2])<7.2)&(P[:,1]>38.5))&(O>.012)&(np.hypot(P[:,0],P[:,2])<34)&(P[:,1]>-4)&(P[:,1]<47)
k&=~((abs(P[:,0])<2.9)&(P[:,2]>19)&(P[:,1]>.15)&(P[:,1]<7.6))
P,V,O,C=P[k],V[k],O[k],C[k]
w,R=np.linalg.eigh(V.astype('f8'));S=np.sqrt(np.maximum(w,1e-8));R[np.linalg.det(R)<0,:,0]*=-1
from scipy.spatial.transform import Rotation
q=Rotation.from_matrix(R).as_quat();q*=np.sign(q[:,3:]+1e-12)
o=np.lexsort(((P[:,1]//3),(np.arctan2(P[:,0],P[:,2])//.2)))
P,S,q,O,C=P[o],S[o],q[o],O[o],C[o]
lo,hi=P.min(0),P.max(0);a,b=np.log(.004),np.log(4.)
pu=np.round((P-lo)/(hi-lo)*65535).astype('<u2');su=np.clip(np.round((np.log(S)-a)/(b-a)*255),0,255).astype('u1')
qu=np.round(q*127).astype('i1');cu=np.round(np.c_[C,O]*255).astype('u1')
import struct
h=struct.pack('<4sI8f',b'WSP1',len(P),*lo,*hi,a,b)
raw=h+pu.tobytes()+su.tobytes()+b'\0'*((-(len(P)*3))%4)+qu.tobytes()+cu.tobytes()
open('out/pantheon.splat.gz','wb').write(gzip.compress(raw,9));print(len(P),len(raw),len(gzip.compress(raw,9)))
