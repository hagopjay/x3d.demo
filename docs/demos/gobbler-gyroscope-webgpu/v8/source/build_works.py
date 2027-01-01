#!/usr/bin/env python3
"""Turn a week's real models (X3D, glTF, USD) into the small binaries that js/works.js draws.

    python3 -I source/build_works.py <folder with the source models> works [name ...]

A model keeps its parts, its colours and, where the file holds one, its recorded motion: every TimeSensor -> interpolator -> Transform
route is sampled at FPS into one rigid pose per moving part. Large meshes are thinned (quadric edge collapse); the count before and after
goes into works/index.json, so the page can say so. Needs numpy, lxml, fast_simplification, trimesh and usd-core."""
import json, pathlib, re, sys
import numpy as np
FPS, LONGEST = 20, 16.0

# ---- small maths
def rotm(a):
    x, y, z, t = a; n = (x * x + y * y + z * z) ** .5 or 1; x, y, z = x / n, y / n, z / n; c, s = np.cos(t), np.sin(t); k = 1 - c
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])
def quat(a): x, y, z, t = a; n = (x * x + y * y + z * z) ** .5 or 1; s = np.sin(t / 2) / n; return np.array([x * s, y * s, z * s, np.cos(t / 2)])
def slerp(p, q, u):
    d = p @ q
    if d < 0: q, d = -q, -d
    if d > .9995: r = p + (q - p) * u; return r / np.linalg.norm(r)
    h = np.arccos(d); return (np.sin((1 - u) * h) * p + np.sin(u * h) * q) / np.sin(h)
def axis(q): s = np.linalg.norm(q[:3]); return [*(q[:3] / s), 2 * np.arctan2(s, q[3])] if s > 1e-9 else [0, 0, 1, 0]
def qmat(m):
    from numpy.linalg import svd
    u, _, v = svd(m); r = u @ v
    if np.linalg.det(r) < 0: r = u @ np.diag([1, 1, -1]) @ v
    t = np.trace(r)
    if t > 0: s = np.sqrt(t + 1) * 2; q = [(r[2, 1] - r[1, 2]) / s, (r[0, 2] - r[2, 0]) / s, (r[1, 0] - r[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(r))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(max(1e-12, 1 + r[i, i] - r[j, j] - r[k, k])) * 2; q = [0] * 4
        q[i] = s / 4; q[j] = (r[j, i] + r[i, j]) / s; q[k] = (r[k, i] + r[i, k]) / s; q[3] = (r[k, j] - r[j, k]) / s
    return np.array(q)

# ---- primitives
def box(size):
    s = np.array(size) / 2; P = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]) * s
    return P, np.array([[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]])
def lathe(prof, n=14):
    P, F = [], []
    for r, y in prof: P += [[r * np.sin(2 * np.pi * k / n), y, r * np.cos(2 * np.pi * k / n)] for k in range(n)]
    for i in range(len(prof) - 1):
        for k in range(n): a, b = i * n + k, i * n + (k + 1) % n; F += [[a, b, b + n], [a, b + n, a + n]]
    return np.array(P, float), np.array(F)
def weld(P, F):
    if not len(F): return P, F
    _, ix, inv = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); F = inv.reshape(-1)[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; return P[ix], F

# ---- X3D
def nums(s, t=float): return np.array(re.split(r'[\s,]+', s.strip()), dtype=t) if s and s.strip() else np.zeros(0, t)
class X3D:
    def __init__(self, path, skip=None, glass=None):
        from lxml import etree
        self.root = etree.parse(str(path), etree.XMLParser(huge_tree=True, remove_comments=True)).getroot(); self.alive = list(self.root.iter()); self.defs = {e.get('DEF'): e for e in self.alive if e.get('DEF')}      # alive: lxml reuses the ids of dropped elements
        self.skip = re.compile(skip) if skip else None; self.glass = re.compile(glass) if glass else None; self.mesh = {}; self.routes = {}
        for r in self.root.iter('ROUTE'):
            if r.get('fromNode') in self.defs: self.routes[(r.get('toNode'), re.sub('^set_|_changed$', '', r.get('toField')))] = (r.get('fromNode'), r.get('fromField'))
        self.live = {}      # Transform DEF -> [(field, interpolator, cycle)]
        for (to, f), (fr, ff) in self.routes.items():
            e, it = self.defs.get(to), self.defs[fr]
            if e is None or e.tag != 'Transform' or not it.tag.endswith('Interpolator'): continue
            src = self.routes.get((fr, 'fraction'))
            if src and self.defs[src[0]].tag == 'TimeSensor' and src[0] != 'Apart': self.live.setdefault(to, []).append((f, it, float(self.defs[src[0]].get('cycleInterval', 1))))
        self.cycle = max([c for v in self.live.values() for *_, c in v], default=0); self.keys = {}
    def up(self, e):
        while e is not None: yield e.get('DEF'); e = e.getparent()
    def res(self, e): return self.defs[e.get('USE')] if e.get('USE') else e
    def sample(self, it, frac):
        if id(it) not in self.keys:
            k = nums(it.get('key')); v = nums(it.get('keyValue')).reshape(len(k), -1); self.keys[id(it)] = (k, np.array([quat(x) for x in v]) if it.tag == 'OrientationInterpolator' else v)
        k, v = self.keys[id(it)]; i = int(np.clip(np.searchsorted(k, frac, 'right') - 1, 0, len(k) - 2)) if len(k) > 1 else 0
        if len(k) == 1: r = v[0]
        else: u = np.clip((frac - k[i]) / max(1e-9, k[i + 1] - k[i]), 0, 1); r = slerp(v[i], v[i + 1], u) if it.tag == 'OrientationInterpolator' else v[i] + (v[i + 1] - v[i]) * u
        return axis(r) if it.tag == 'OrientationInterpolator' else r
    def matrix(self, e, t=None):
        f = {k: (nums(e.get(k)) if e.get(k) else np.array(d, float)) for k, d in dict(translation=[0, 0, 0], rotation=[0, 0, 1, 0], scale=[1, 1, 1], center=[0, 0, 0], scaleOrientation=[0, 0, 1, 0]).items()}
        if t is not None:
            for name, it, cyc in self.live.get(e.get('DEF'), []): f[name] = np.asarray(self.sample(it, (t % cyc) / cyc))
        R, S = rotm(f['rotation']), rotm(f['scaleOrientation']); A = R @ S @ np.diag(f['scale']) @ S.T; M = np.eye(4); M[:3, :3] = A; M[:3, 3] = f['translation'] + f['center'] - A @ f['center']; return M
    def geometry(self, g):
        g = self.res(g)
        if id(g) in self.mesh: return self.mesh[id(g)]
        P = F = C = None
        if g.tag == 'Box': P, F = box(nums(g.get('size') or '2 2 2'))
        elif g.tag == 'Sphere': r = float(g.get('radius', 1)); P, F = lathe([(max(1e-6, r * np.sin(a)), -r * np.cos(a)) for a in np.linspace(0, np.pi, 9)], 16)
        elif g.tag == 'Cylinder':
            r, h = float(g.get('radius', 1)), float(g.get('height', 2)) / 2; prof = [(1e-6, -h), (r, -h), (r, h), (1e-6, h)]; P, F = lathe(prof[0 if g.get('bottom') != 'false' else 1:4 if g.get('top') != 'false' else 3], 12)
        elif g.tag == 'Cone': r, h = float(g.get('bottomRadius', 1)), float(g.get('height', 2)) / 2; P, F = lathe([(1e-6, -h), (r, -h), (1e-6, h)], 12)
        elif g.tag in ('IndexedFaceSet', 'IndexedTriangleSet'):
            c = [self.res(x) for x in g if x.tag == 'Coordinate']
            if c:
                P = nums(c[0].get('point')).reshape(-1, 3)
                if g.tag == 'IndexedTriangleSet': F = nums(g.get('index'), int).reshape(-1, 3)
                else:
                    F, a = [], []
                    for i in nums(g.get('coordIndex'), int):
                        if i >= 0: a.append(i)
                        else: F += [[a[0], a[k], a[k + 1]] for k in range(1, len(a) - 1)]; a = []
                    F += [[a[0], a[k], a[k + 1]] for k in range(1, len(a) - 1)]; F = np.array(F).reshape(-1, 3)
                col = [self.res(x) for x in g if x.tag in ('Color', 'ColorRGBA')]
                if col and g.get('colorPerVertex') != 'false': C = nums(col[0].get('color')).reshape(-1, 3 if col[0].tag == 'Color' else 4)[:, :3]; C = C if len(C) == len(P) else None
        if P is not None and C is None: P, F = weld(P, F)
        self.mesh[id(g)] = None if P is None or not len(F) else (P, F, C); return self.mesh[id(g)]
    def look(self, s):
        for a in s:
            if a.tag == 'Appearance':
                for m in self.res(a):
                    m = self.res(m)
                    if m.tag in ('PhysicalMaterial', 'Material', 'UnlitMaterial'):
                        em = nums(m.get('emissiveColor') or '0 0 0'); base = nums(m.get('baseColor') or m.get('diffuseColor') or ('0.8 0.8 0.8' if m.tag == 'Material' else '1 1 1')) if m.tag != 'UnlitMaterial' else em
                        glow = m.tag == 'UnlitMaterial' or em.max() > .25; return (np.maximum(base, em) if glow else base), (1 if float(m.get('metallic', 1 if m.tag == 'PhysicalMaterial' and not m.get('baseColor') else 0)) > .5 else 0) + (2 if glow else 0) + (4 if float(m.get('transparency', 0)) > .15 else 0)
        return np.array([.8, .8, .8]), 0
    def parts(self):
        """rest-pose meshes in the frame of their moving ancestor, and that ancestor's chain of Transforms"""
        out = []
        def walk(e, M, chain):
            e = self.res(e)
            if self.skip and e.get('DEF') and self.skip.search(e.get('DEF')): return
            if e.tag == 'Transform':
                if e.get('DEF') in self.live: chain = chain + [('s', M), ('t', e)]; M = np.eye(4)
                else: M = M @ self.matrix(e)
            if e.tag == 'Shape':
                g = [x for x in e if x.tag not in ('Appearance',) and not x.tag.startswith('Metadata')]
                m = self.geometry(g[0]) if g else None
                if m: c, k = self.look(e); k |= 4 if self.glass and any(self.glass.search(x or '') for x in (self.up(e))) else 0; out.append((m, M, tuple(chain), c, k))
                return
            kids = list(e)
            if e.tag == 'Switch': w = int(e.get('whichChoice', -1)); kids = [x for x in kids if not x.tag.startswith('Metadata')]; kids = [kids[w]] if 0 <= w < len(kids) else []
            if e.tag == 'LOD': kids = kids[:1]
            if e.tag in ('Collision', 'Billboard', 'ProtoDeclare', 'RigidBody', 'CollidableShape', 'RigidBodyCollection') and e.tag != 'Collision': return
            for x in kids:
                if isinstance(x.tag, str): walk(x, M, chain)
        for s in self.root.iter('Scene'):
            for x in s: walk(x, np.eye(4), [])
        return out
    def pose(self, chain, t):
        M = np.eye(4)
        for k, v in chain: M = M @ (v if k == 's' else self.matrix(v, t))
        return M

def usd_parts(path):
    from pxr import Usd, UsdGeom, UsdShade
    s = Usd.Stage.Open(str(path)); X = UsdGeom.XformCache(); out = []
    for p in s.Traverse():
        if not p.IsA(UsdGeom.Mesh) or UsdGeom.Imageable(p).ComputePurpose() == 'guide' or UsdGeom.Imageable(p).ComputeVisibility() == 'invisible': continue
        m = UsdGeom.Mesh(p); P = np.array(m.GetPointsAttr().Get()); n = np.array(m.GetFaceVertexCountsAttr().Get()); ix = np.array(m.GetFaceVertexIndicesAttr().Get()); F, k = [], 0
        for c in n: F += [[ix[k], ix[k + j], ix[k + j + 1]] for j in range(1, c - 1)]; k += c
        M = np.array(X.GetLocalToWorldTransform(p)).T; col, metal = np.array([.7, .7, .72]), 0; dc = m.GetDisplayColorAttr().Get()
        mat = UsdShade.MaterialBindingAPI(p).ComputeBoundMaterial()[0]
        if dc and len(dc): col = np.array(dc[0])
        if mat:
            for q in Usd.PrimRange(mat.GetPrim()):
                sh = UsdShade.Shader(q)
                if sh and sh.GetInput('diffuseColor') and sh.GetInput('diffuseColor').Get() is not None: col = np.array(sh.GetInput('diffuseColor').Get()); metal = 1 if (sh.GetInput('metallic') and (sh.GetInput('metallic').Get() or 0) > .5) else 0; op = sh.GetInput('opacity'); metal += 4 if op and (op.Get() or 1) < .85 else 0
        P, F = weld(P, np.array(F)); out.append(((P, F, None), M, (), col, metal, str(p.GetPath())))
    return out, UsdGeom.GetStageUpAxis(s) == 'Z'

def build(name, spec, src, out):
    import fast_simplification as fs
    f = src / spec['file']; z = spec.get('zup', False); names = None
    if f.suffix == '.x3d': S = X3D(f, spec.get('skip'), spec.get('glass')); parts = S.parts(); cyc = min(S.cycle, spec.get('seconds', LONGEST))
    else: S = None; parts, z = usd_parts(f); cyc = 0; parts = [p[:5] for p in parts if not (spec.get('skip') and re.search(spec['skip'], p[5]))]
    T0 = spec.get('start', 0); rest = spec.get('rest', T0)
    def inside(p):          # leave out ground, sky and scenery: by size, by distance, or everything that never moves
        if 'only' in spec and not spec['only'](p[2]): return False
        W = (S.pose(p[2], rest) if S else np.eye(4)) @ p[1]; v = p[0][0] @ W[:3, :3].T + W[:3, 3]; c = (v.min(0) + v.max(0)) / 2; at = np.array(spec.get('about', [0, 0, 0]), float)
        return np.ptp(v, axis=0).max() <= spec.get('max', 1e9) and np.linalg.norm((c - at)[[0, 1] if z else [0, 2]]) <= spec.get('near', 1e9) and (not spec.get('live') or p[2])
    parts = [p for p in parts if inside(p)]
    whole = sum(len(p[0][1]) for p in parts); fps = spec.get('fps', FPS); chains, bones = {(): 0}, []
    for p in parts: chains.setdefault(tuple(id(v) if k == 't' else v.tobytes() for k, v in p[2]), len(chains))
    frames = max(1, int(round(cyc * fps))) if len(chains) > 1 else 1
    up = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float) if z else np.eye(3)
    of, poses = {}, np.zeros((len(chains), frames, 4, 4)); poses[0] = np.eye(4)
    for p in parts: of[chains[tuple(id(v) if k == 't' else v.tobytes() for k, v in p[2])]] = p[2]
    for b, c in of.items():
        if b: poses[b] = [S.pose(c, T0 + j / fps) for j in range(frames)]
    at0 = np.array([S.pose(of.get(b, ()), rest) for b in range(len(chains))]) if S else poses[:, 0]
    # thin: each part gets a share of the budget by its triangle count (and by its size, where thousands of small parts hide inside), never below 60 triangles
    floor = spec.get('floor', 24); budget = spec.get('tris', 42000); big = sorted(parts, key=lambda p: -len(p[0][1])); reach = lambda p: np.ptp(p[0][0] @ p[1][:3, :3].T, axis=0).max(); widest = max(map(reach, parts)); share = {id(p): len(p[0][1]) ** .6 * (max(.004, reach(p) / widest) ** .8 if spec.get('by_size') else 1) for p in parts}; allv, alln, allc, allk, allb, allq, alli, alle, nv = [], [], [], [], [], [], [], [], 0; cache = {}
    ratio = 1.0
    if whole > budget:
        lo, hi = 0, 1e6
        for _ in range(50):
            mid = (lo + hi) / 2; tot = sum(min(len(p[0][1]), max(floor, mid * share[id(p)])) for p in parts); lo, hi = (mid, hi) if tot < budget else (lo, mid)
        ratio = lo
    for part in parts:
        (P, F, C), M, ch, col, kind = part
        b = chains[tuple(id(v) if k == 't' else v.tobytes() for k, v in ch)]; want = len(F) if whole <= budget else int(min(len(F), max(floor, ratio * share[id(part)]))); key = (id(P), want)
        if key not in cache:
            p2, f2, c2 = P, F, C
            if want < len(F) * .97 and C is None: p2, f2 = fs.simplify(P.astype(np.float32), F.astype(np.int32), target_count=want); 
            elif want < len(F) * .97: 
                from scipy.spatial import cKDTree
                p2, f2 = fs.simplify(P.astype(np.float32), F.astype(np.int32), target_count=want); c2 = C[cKDTree(P).query(p2)[1]]
            cache[key] = (np.asarray(p2, float), np.asarray(f2, int), c2)
        p, F2, c2 = cache[key]
        if not len(F2): continue
        v = p @ M[:3, :3].T + M[:3, 3]; F2 = F2[:, ::-1] if np.linalg.det(M[:3, :3]) < 0 else F2
        # crease split at 32 degrees, and feature edges
        fn = np.cross(v[F2[:, 1]] - v[F2[:, 0]], v[F2[:, 2]] - v[F2[:, 0]]); ar = np.linalg.norm(fn, axis=1); ok = ar > 1e-14; F2, fn, ar = F2[ok], fn[ok] / ar[ok, None], ar[ok]
        if not len(F2): continue
        E = np.sort(np.concatenate([F2[:, [0, 1]], F2[:, [1, 2]], F2[:, [2, 0]]]), axis=1); own = np.tile(np.arange(len(F2)), 3); o = np.lexsort((E[:, 1], E[:, 0])); E, own = E[o], own[o]
        same = (E[1:] == E[:-1]).all(1); i = np.nonzero(same)[0]; smooth = (fn[own[i]] * fn[own[i + 1]]).sum(1) > .848; hard = E[i[~smooth]]; lone = np.ones(len(E), bool); lone[i] = lone[i + 1] = False; hard = np.concatenate([hard, E[lone]])
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        # corners joined across smooth edges share a normal
        nc = len(F2) * 3; corner = {}; cid = np.arange(nc).reshape(-1, 3); r, s = [], []
        for a, bb in zip(own[i[smooth]], own[i[smooth] + 1]):
            for x in range(3):
                for y in range(3):
                    if F2[a, x] == F2[bb, y]: r.append(cid[a, x]); s.append(cid[bb, y])
        n, lab = connected_components(coo_matrix((np.ones(len(r)), (r, s)), (nc, nc)), directed=False)
        vn = np.zeros((n, 3)); vp = np.zeros((n, 3)); fl = F2.reshape(-1); np.add.at(vn, lab, np.repeat(fn * ar[:, None], 3, 0)); vp[lab] = v[fl]; vn /= np.maximum(1e-12, np.linalg.norm(vn, axis=1))[:, None]
        cc = np.tile(col, (n, 1)); 
        if c2 is not None: cc[lab] = c2[fl]
        W = at0[b]; mid = (v.min(0) + v.max(0)) / 2; mid = W[:3, :3] @ mid + W[:3, 3]
        pick = {}; 
        for q, l in zip(fl, lab): pick.setdefault(q, l)
        allv.append(vp); alln.append(vn); allc.append(cc); allk.append(np.full(n, kind)); allb.append(np.full(n, b)); allq.append(np.tile(mid, (n, 1))); alli.append(lab.reshape(-1, 3) + nv); alle.append(np.array([[pick[a], pick[bb]] for a, bb in hard]).reshape(-1, 2) + nv); nv += n
    V, N, C, K, B, Q, I, E = [np.concatenate(x) for x in (allv, alln, allc, allk, allb, allq, alli, alle)]
    # normalise: rest pose centred on x and z, standing on 0, longest side 1
    W = np.einsum('nij,nj->ni', at0[B][:, :3, :3], V) + at0[B][:, :3, 3]; W, Q = W @ up.T, Q @ up.T; lo, hi = (np.percentile(W, spec['clip'], 0), np.percentile(W, 100 - spec['clip'], 0)) if 'clip' in spec else (W.min(0), W.max(0)); size = (hi - lo).max(); org = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    G = np.eye(4); G[:3, :3] = up / size; G[:3, 3] = -org / size
    # a moving part's points stay in its own frame; the scale is taken into the pose
    pq = np.zeros((len(chains), frames, 8), np.float32); fr = np.zeros((len(chains), 3, 3)); 
    for b in range(len(chains)):
        A = up @ at0[b][:3, :3]; sc = np.cbrt(abs(np.linalg.det(A))) or 1; fr[b] = at0[b][:3, :3]
        for j in range(frames): m = G @ poses[b, j]; q = qmat(m[:3, :3] @ np.eye(3)); q = q if j == 0 or q @ pq[b, j - 1, :4] >= 0 else -q; pq[b, j] = [*q, *m[:3, 3], np.cbrt(abs(np.linalg.det(m[:3, :3]))) * size]
    lim = np.abs(V).max() * 1.0; V16 = np.round(V / lim * 32767).astype('<i2'); Q16 = np.clip(np.round((Q - org) / size * 16000), -32767, 32767).astype('<i2')
    C8 = np.clip(np.round(np.power(np.clip(C, 0, 1), 1 / 2.2) * 255), 0, 255).astype('u1'); N8 = np.round(N * 127).astype('i1')
    rec = np.zeros(nv, dtype=[('p', '<i2', 3), ('b', '<u2'), ('n', 'i1', 3), ('k', 'u1'), ('c', 'u1', 3), ('s', 'u1'), ('q', '<i2', 3), ('z', '<i2')]); rec['p'], rec['b'], rec['n'], rec['k'], rec['c'], rec['q'] = V16, B, N8, K, C8, Q16
    it = '<u2' if nv < 65536 else '<u4'; blob = rec.tobytes() + pq.astype('<f4').tobytes() + I.astype(it).tobytes() + E.astype(it).tobytes(); (out / f'{name}.bin').write_bytes(blob)
    info = dict(file=f'{name}.bin', verts=nv, tris=len(I), edges=len(E), bones=len(chains), frames=frames, fps=fps, scale=float(lim / size), unit=float(size), whole=int(whole), parts=len(parts), height=float((hi - lo)[1] / size), box=[round(float(x), 4) for x in (hi - lo) / size]); print(name, info, len(blob) // 1024, 'KB', flush=True); return info

SPECS = {
 'gearbox': dict(file='gearbox-light.x3d', tris=60000), 'loomhall': dict(file='gobbler-loomhall.x3d', seconds=28, fps=10, rest=24, play=dict(speed=3, once=True)), 'lab': dict(file='robotics-lab-clipped.x3d', glass='^E005[0-3]$'), 'panda': dict(file='panda-cell.usdc', tris=60000, max=2),
 'tower': dict(file='x3d/tower-strong.x3d', max=5), 'bridge': dict(file='pg/bridge.x3d', tris=60000), 'dominoes': dict(file='pg/dominoes.x3d', max=10), 'climber': dict(file='climber.x3d', max=20, near=1.7, tris=70000),
 'humanoids': dict(file='humanoids.x3d', tris=60000, max=2.2, start=24, seconds=12, only=lambda ch: ch and abs(ch[0][1][0, 3]) < .1 and 'pelvis' in ch[1][1].get('DEF')), 'car': dict(file='gobbler-gt.x3d', tris=190000, floor=8, by_size=True), 'drone': dict(file='gobbler-gt-d.x3d', tris=110000, by_size=True, max=12, near=9, glass='^(EX_canopy|EX_props)$'), 'town': dict(file='gobbler-town.x3d', tris=42000, max=700, near=128, seconds=0)}
if __name__ == '__main__':
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True, parents=True)
    for n in sys.argv[3:] or SPECS:
        info = build(n, SPECS[n], src, out); info.update(SPECS[n].get('play', {})); (out / f'{n}.json').write_text(json.dumps(info) + '\n')
