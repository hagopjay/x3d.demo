"""Capture units -> metres: level the floor, centre the rotunda, straighten the dome's lean, 43.3 m floor to oculus. Applied exactly to each Gaussian."""
import numpy as np
from splatlib import *
K=43.3/20.45; AX=np.array([-1.92,0.12]); H0=12.5; TOPY=20.45
def curve(y,lean):
    t=np.clip((y-H0)/(TOPY-H0),0,1.15); return lean*t**1.7, np.where(t>0,lean*1.7*np.maximum(t,1e-6)**.7/(TOPY-H0),0)
def metric(lean=(-1.35,-.35)):
    z=np.load('s.npz');P,S,Q,O,C=[z[k] for k in 'PSQOC'];a=np.load('align.npz');R=a['R'].astype('f4')
    P=(P-a['c'].astype('f4'))@R.T; V=np.einsum('ij,njk,lk->nil',R,covs(S,Q),R)
    dx,gx=curve(P[:,1],lean[0]);dz,gz=curve(P[:,1],lean[1])
    P=np.c_[P[:,0]-AX[0]-dx,P[:,1],P[:,2]-AX[1]-dz].astype('f4')
    A=np.zeros((len(P),3,3),'f4');A[:]=np.eye(3);A[:,0,1]=-gx;A[:,2,1]=-gz
    V=np.einsum('nij,njk,nlk->nil',A,V,A)
    return (P*K).astype('f4'),(V*K*K).astype('f4'),O,C
