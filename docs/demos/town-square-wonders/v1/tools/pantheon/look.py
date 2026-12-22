import numpy as np, time; from PIL import Image; from splatlib import *
P,S,Q,O,C=load(__import__('sys').argv[1]); np.savez('s.npz',P=P,S=S,Q=Q,O=O,C=C)
print(len(P),P.min(0),P.max(0),np.percentile(P,[1,50,99],0)); print('scale',np.percentile(S.max(1),[50,95,99.9]),'op',np.percentile(O,[5,25,50]))
V=covs(S,Q); t=time.time(); c,T,d=probe(P,V,O,C,(0,0,0),768); print('t',time.time()-t,'hole frac',(T>.5).mean((1,2)))
im=(np.clip(c,0,1)*255).astype('u1'); dm=np.repeat((np.clip(d/22,0,1)*255).astype('u1')[...,None],3,-1)
Image.fromarray(np.concatenate([np.concatenate(list(im),1),np.concatenate(list(dm),1)],0)).resize((2304,768)).save('c.png')
r=np.hypot(P[:,0],P[:,2]); 
H,xe,ze=np.histogram2d(P[:,0],P[:,2],bins=400,range=[[-25,25],[-25,25]],weights=O*((P[:,1]>-0.5)&(P[:,1]<3))); G,re,ye=np.histogram2d(P[:,1],P[:,0],bins=400,range=[[-5,25],[-25,25]],weights=O*(abs(P[:,2])<2)); 
G2,_,_=np.histogram2d(P[:,1],P[:,2],bins=400,range=[[-5,25],[-25,25]],weights=O*(abs(P[:,0])<2))
f=lambda h:(np.clip(h/np.percentile(h[h>0],95),0,1)*255).astype('u1')
Image.fromarray(np.concatenate([f(H.T),f(G[::-1]),f(G2[::-1])],1)).save('plan.png')
