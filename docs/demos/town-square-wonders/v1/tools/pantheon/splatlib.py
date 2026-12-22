"""500,000-splat capture: load, rasterise (standard 3DGS EWA, front to back) into colour + median depth."""
import re, math, numpy as np, numba as nb
def load(path):
    s = open(path).read(); gs = s[s.find("<GaussianSplats"):]
    names = re.findall(r"\s([A-Za-z0-9]+)=\"", gs[:0] or gs[:200])
    def g(k):
        i = gs.index(" " + k + '="') + len(k) + 3; j = gs.index('"', i); return np.array(gs[i:j].split(), dtype=np.float32)
    P = g("positions").reshape(-1, 3); S = g("scales").reshape(-1, 3); Q = g("orientations").reshape(-1, 4); O = g("opacities")
    C = g("sphericalHarmonicsDegree0Coef0").reshape(-1, 3)
    P[:, 1:] *= -1                                             # the file's Transform: a half turn about X
    x, y, z, w = Q.T; Q = np.c_[w, -z, y, -x]                  # (1,0,0,0)*(x,y,z,w)
    Q /= np.linalg.norm(Q, axis=1)[:, None]
    return P, S, Q, O, np.clip(0.5 + 0.28209479 * C, 0, 1)
def covs(S, Q):
    x, y, z, w = Q.T
    R = np.stack([np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], -1), np.stack([2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], -1), np.stack([2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], -1)], 1)
    M = R * S[:, None, :]; return np.einsum("nij,nkj->nik", M, M).astype(np.float32)
# cube faces: rows are right, up, forward
FACES = np.array([[[0,0,-1],[0,1,0],[1,0,0]], [[0,0,1],[0,1,0],[-1,0,0]], [[1,0,0],[0,0,-1],[0,1,0]], [[1,0,0],[0,0,1],[0,-1,0]], [[1,0,0],[0,1,0],[0,0,1]], [[-1,0,0],[0,1,0],[0,0,-1]]], np.float32)
@nb.njit(fastmath=True, cache=True)
def raster(P, V, O, C, order, eye, B, f, N, near):
    col = np.zeros((N, N, 3), np.float32); T = np.ones((N, N), np.float32); dep = np.zeros((N, N), np.float32); c0 = N / 2
    for q in range(len(order)):
        i = order[q]
        d0 = P[i,0]-eye[0]; d1 = P[i,1]-eye[1]; d2 = P[i,2]-eye[2]
        z = B[2,0]*d0+B[2,1]*d1+B[2,2]*d2
        if z < near: continue
        x = B[0,0]*d0+B[0,1]*d1+B[0,2]*d2; y = B[1,0]*d0+B[1,1]*d1+B[1,2]*d2
        if abs(x) > 1.6*z or abs(y) > 1.6*z: continue
        iz = f / z; jx = -x*iz/z; jy = -y*iz/z
        # J * B rows
        a0 = iz*B[0,0]+jx*B[2,0]; a1 = iz*B[0,1]+jx*B[2,1]; a2 = iz*B[0,2]+jx*B[2,2]
        b0 = iz*B[1,0]+jy*B[2,0]; b1 = iz*B[1,1]+jy*B[2,1]; b2 = iz*B[1,2]+jy*B[2,2]
        v = V[i]
        va0 = v[0,0]*a0+v[0,1]*a1+v[0,2]*a2; va1 = v[1,0]*a0+v[1,1]*a1+v[1,2]*a2; va2 = v[2,0]*a0+v[2,1]*a1+v[2,2]*a2
        vb0 = v[0,0]*b0+v[0,1]*b1+v[0,2]*b2; vb1 = v[1,0]*b0+v[1,1]*b1+v[1,2]*b2; vb2 = v[2,0]*b0+v[2,1]*b1+v[2,2]*b2
        sxx = a0*va0+a1*va1+a2*va2+0.25; sxy = a0*vb0+a1*vb1+a2*vb2; syy = b0*vb0+b1*vb1+b2*vb2+0.25
        det = sxx*syy-sxy*sxy
        if det <= 0: continue
        rx = min(3*math.sqrt(sxx), N); ry = min(3*math.sqrt(syy), N)
        u = c0+x*iz; w = c0-y*iz
        x0 = max(0, int(u-rx)); x1 = min(N-1, int(u+rx)); y0 = max(0, int(w-ry)); y1 = min(N-1, int(w+ry))
        i00 = syy/det; i01 = -sxy/det; i11 = sxx/det
        for py in range(y0, y1+1):
            dy = -(py+0.5-w)
            for px in range(x0, x1+1):
                t = T[py,px]
                if t < 0.004: continue
                dx = px+0.5-u; e = i00*dx*dx+2*i01*dx*dy+i11*dy*dy
                if e > 9: continue
                al = O[i]*math.exp(-0.5*e)
                if t > 0.5 and t*(1-al) <= 0.5: dep[py,px] = z
                k = t*al; col[py,px,0] += k*C[i,0]; col[py,px,1] += k*C[i,1]; col[py,px,2] += k*C[i,2]; T[py,px] = t*(1-al)
    return col, T, dep
@nb.njit(parallel=True, cache=True)
def cube(P, V, O, C, order, eye, FB, f, N, near):
    c = np.zeros((6,N,N,3), np.float32); t = np.zeros((6,N,N), np.float32); d = np.zeros((6,N,N), np.float32)
    for k in nb.prange(6):
        a, b, e = raster(P, V, O, C, order, eye, FB[k], f, N, near); c[k] = a; t[k] = b; d[k] = e
    return c, t, d
def probe(P, V, O, C, eye, N, margin=1.0, near=0.05):
    eye = np.array(eye, np.float32); order = np.argsort(((P-eye)**2).sum(1))
    return cube(P, V, O, C, order, eye, FACES, np.float32(N/2/margin), N, near)
