import numpy as np
from splatlib import *
z=np.load('s.npz');P,S,Q,O,C=[z[k] for k in 'PSQOC']
# floor plane, robustly: probes' own depth would be circular, so use dense opaque low splats
def fitplane(p):
    c=p.mean(0);u,s,v=np.linalg.svd(p-c,full_matrices=False);n=v[2];n=n*np.sign(n[1]);return c,n
m=(O>.5)&(P[:,1]<1)&(np.hypot(P[:,0]+1.9,P[:,2]+3.1)<8.5)
q=P[m];q=q[np.abs(q[:,1]-np.median(q[:,1]))<1.5]
for _ in range(12):
    c,n=fitplane(q);d=(P[m]-c)@n;q=P[m][np.abs(d-np.median(d))<.18]
print('floor',c,n,'tilt',np.degrees(np.arccos(n[1])),len(q))
# rotate n -> up
v=np.cross(n,[0,1,0]);s=np.linalg.norm(v);co=n[1];K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);R=np.eye(3)+K+K@K*((1-co)/s**2)
P2=(P-c)@R.T
def circ(m):
    p=P2[m][:,[0,2]];
    for _ in range(15):
        A=np.c_[2*p,np.ones(len(p))];x=np.linalg.lstsq(A,(p**2).sum(1),rcond=None)[0];r=np.sqrt(x[2]+x[0]**2+x[1]**2);e=np.abs(np.hypot(*(p-x[:2]).T)-r);p=p[e<np.percentile(e,92)]
    return x[:2],r
for a,b in [(6,7.5),(8,9),(10,11),(13,14),(15,16),(17,18)]:
    mm=(O>.5)&(P2[:,1]>a)&(P2[:,1]<b)&(np.hypot(P2[:,0],P2[:,2])<16); print(a,circ(mm))
eye=(np.zeros(3)-c)@R.T;print('eye',eye)
top=P2[(O>.3)];print('y pct',np.percentile(top[:,1],[50,90,99,99.9]))
# oculus: brightest up there
b=C.min(1)>.93; t=P2[b&(P2[:,1]>14)&(O>.2)];print('oculus',len(t),np.median(t,0),np.percentile(t,[5,95],0))
np.savez('align.npz',c=c,R=R)
