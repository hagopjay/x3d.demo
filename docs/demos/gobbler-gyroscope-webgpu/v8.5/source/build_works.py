#!/usr/bin/env python3
"""Turn a week's real models (X3D, glTF, USD) into the small binaries that js/works.js draws.

    python3 -I source/build_works.py <folder with the source models> works [name ...]

Version 8.5 also reads: GLB files (alone, or through an X3D Inline), pictures (packed into one atlas per model, corners keep their UV through the
thinning), HAnim skins with four joints a corner, HAnimDisplacer rigs (a talking head), line sets, and recordings made by source/record_*.mjs.
Every part keeps its name, so the page can tell you what you are pointing at. Files are gzip-compressed; the page unpacks them itself.

A model keeps its parts, its colours and, where the file holds one, its recorded motion: every TimeSensor -> interpolator -> Transform
route is sampled at FPS into one rigid pose per moving part. Large meshes are thinned (quadric edge collapse); the count before and after
goes into works/index.json, so the page can say so. Needs numpy, scipy, lxml, pillow, fast_simplification and usd-core."""
import base64, gzip, io, json, pathlib, re, struct, sys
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
    def __init__(self, path, skip=None, glass=None, switch=None):
        self.here = pathlib.Path(path).parent; self.switch = switch or {}; self.glb = {}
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
    def geometry(self, g):          # points, triangles, colours per point, UV per corner, line segments
        g = self.res(g)
        if id(g) in self.mesh: return self.mesh[id(g)]
        P = F = C = U = L = None
        if g.tag == 'Box': P, F = box(nums(g.get('size') or '2 2 2'))
        elif g.tag == 'Sphere': r = float(g.get('radius', 1)); P, F = lathe([(max(1e-6, r * np.sin(a)), -r * np.cos(a)) for a in np.linspace(0, np.pi, 13)], 24)
        elif g.tag == 'Cylinder':
            r, h = float(g.get('radius', 1)), float(g.get('height', 2)) / 2; prof = [(1e-6, -h), (r, -h), (r, h), (1e-6, h)]; P, F = lathe(prof[0 if g.get('bottom') != 'false' else 1:4 if g.get('top') != 'false' else 3], 16)
        elif g.tag == 'Cone': r, h = float(g.get('bottomRadius', 1)), float(g.get('height', 2)) / 2; P, F = lathe([(1e-6, -h), (r, -h), (1e-6, h)], 16)
        elif g.tag == 'ElevationGrid':
            nx, nz = int(g.get('xDimension')), int(g.get('zDimension')); sx, sz = float(g.get('xSpacing', 1)), float(g.get('zSpacing', 1)); h = nums(g.get('height')); P = np.array([[i * sx, h[j * nx + i], j * sz] for j in range(nz) for i in range(nx)]); q = np.array([j * nx + i for j in range(nz - 1) for i in range(nx - 1)]); F = np.concatenate([np.c_[q, q + nx, q + nx + 1], np.c_[q, q + nx + 1, q + 1]])
        elif g.tag in ('IndexedFaceSet', 'IndexedTriangleSet', 'TriangleSet', 'IndexedLineSet', 'LineSet'):
            kid = lambda *t: next((self.res(x) for x in g if x.tag in t), None); co = kid('Coordinate')
            if co is not None:
                P = nums(co.get('point')).reshape(-1, 3); cols = kid('Color', 'ColorRGBA'); tc = kid('TextureCoordinate'); uv = nums(tc.get('point')).reshape(-1, 2) if tc is not None and tc.get('point') else None; line = 'Line' in g.tag; T = None
                def fans(ix):           # polygons ended by -1, as triangles that remember their corners
                    a, out = [], []
                    for k, i in enumerate(ix):
                        if i >= 0: a.append(k)
                        else: out += [[a[0], a[j], a[j + 1]] for j in range(1, len(a) - 1)]; a = []
                    return np.array(out + [[a[0], a[j], a[j + 1]] for j in range(1, len(a) - 1)], int).reshape(-1, 3)
                if line:
                    if g.tag == 'LineSet': n = nums(g.get('vertexCount'), int); at = np.r_[0, np.cumsum(n)]; L = np.concatenate([np.c_[np.arange(a, b - 1), np.arange(a + 1, b)] for a, b in zip(at[:-1], at[1:])])
                    else: ix = nums(g.get('coordIndex'), int); L = np.c_[ix[:-1], ix[1:]]; L = L[(L >= 0).all(1)]
                    F = np.zeros((0, 3), int)
                elif g.tag == 'IndexedTriangleSet': F = nums(g.get('index'), int).reshape(-1, 3); T = F
                elif g.tag == 'TriangleSet': F = np.arange(len(P)).reshape(-1, 3); T = F
                else:
                    ix = nums(g.get('coordIndex'), int); K = fans(ix); F = ix[K]; ti = nums(g.get('texCoordIndex'), int) if g.get('texCoordIndex') else ix; T = ti[K] if len(ti) >= len(ix) else F
                if uv is not None and T is not None and len(T) and T.max() < len(uv): U = uv[T]
                if cols is not None and g.get('colorPerVertex') != 'false': C = nums(cols.get('color')).reshape(-1, 3 if cols.tag == 'Color' else 4)[:, :3]; C = C if len(C) == len(P) else None
        if P is not None and C is None and U is None and L is None and len(F): P, F = weld(P, F)
        self.mesh[id(g)] = None if P is None or not (len(F) or L is not None) else (P, F, C, U, L); return self.mesh[id(g)]
    def picture(self, e):
        """the file or the embedded picture of an ImageTexture"""
        e = self.res(e); u = re.findall(r'"([^"]+)"', e.get('url') or '') or [e.get('url')]
        for x in u:
            if x and x.startswith('data:'): return ('data', x[:80] + str(len(x)), lambda x=x: base64.b64decode(x.split(',', 1)[1]))
            f = self.here / (x or '-')
            if f.is_file(): return ('file', str(f), f.read_bytes)
        return None
    def look(self, s):
        for a in s:
            if a.tag == 'Appearance':
                a = self.res(a); pic = None
                for m in a:
                    if m.tag == 'ImageTexture': pic = self.picture(m)
                for m in a:
                    m = self.res(m)
                    if m.tag in ('PhysicalMaterial', 'Material', 'UnlitMaterial'):
                        for t in m:
                            if t.tag == 'ImageTexture' and (self.res(t).get('containerField') or t.get('containerField')) in ('baseTexture', 'diffuseTexture'): pic = self.picture(t) or pic
                            if t.tag == 'ImageTexture' and m.tag == 'UnlitMaterial' and t.get('containerField') == 'emissiveTexture': pic = self.picture(t) or pic
                        em = nums(m.get('emissiveColor') or ('1 1 1' if m.tag == 'UnlitMaterial' else '0 0 0')); base = nums(m.get('baseColor') or m.get('diffuseColor') or ('0.8 0.8 0.8' if m.tag == 'Material' else '1 1 1')) if m.tag != 'UnlitMaterial' else em
                        glow = m.tag == 'UnlitMaterial' or em.max() > .25; return (np.maximum(base, em) if glow else base), (1 if float(m.get('metallic', 1 if m.tag == 'PhysicalMaterial' and not m.get('baseColor') else 0)) > .5 else 0) + (2 if glow else 0) + (4 if float(m.get('transparency', 0)) > .15 else 0), pic
                return np.array([1., 1, 1]) if pic else np.array([.8, .8, .8]), 0, pic
        return np.array([.8, .8, .8]), 0, None
    def parts(self):
        """rest-pose meshes in the frame of their moving ancestor, and that ancestor's chain of Transforms"""
        out = []
        def walk(e, M, chain, at):
            e = self.res(e); at = e.get('DEF') or at
            if self.skip and e.get('DEF') and self.skip.search(e.get('DEF')): return
            if e.tag == 'Transform':
                if e.get('DEF') in self.live: chain = chain + [('s', M), ('t', e)]; M = np.eye(4)
                else: M = M @ self.matrix(e)
            if e.tag == 'Inline':
                for x in re.findall(r'"([^"]+)"', e.get('url') or ''):
                    f = self.here / x
                    if f.suffix == '.glb' and f.is_file():
                        if str(f) not in self.glb: self.glb[str(f)] = glb_parts(f)
                        for p in self.glb[str(f)]: out.append({**p, 'M': M @ p['M'], 'chain': tuple(chain), 'name': at or p['name']})
                return
            if e.tag == 'Shape':
                g = [x for x in e if isinstance(x.tag, str) and x.tag != 'Appearance' and not x.tag.startswith('Metadata')]
                m = self.geometry(g[0]) if g else None
                if m: c, k, pic = self.look(e); k |= 4 if self.glass and any(self.glass.search(x or '') for x in (self.up(e))) else 0; out.append(dict(P=m[0], F=m[1], C=m[2], U=m[3] if pic else None, L=m[4], pic=pic if m[3] is not None else None, M=M, chain=tuple(chain), col=c, kind=k, name=at or ''))
                return
            kids = [x for x in e if isinstance(x.tag, str)]
            if e.tag == 'Switch': w = int(self.switch.get(e.get('DEF'), e.get('whichChoice', -1))); kids = [x for x in kids if not x.tag.startswith('Metadata')]; kids = [kids[w]] if 0 <= w < len(kids) else []
            if e.tag == 'LOD': kids = [x for x in kids if not x.tag.startswith('Metadata')][:1]
            if e.tag in ('Billboard', 'ProtoDeclare', 'RigidBody', 'CollidableShape', 'RigidBodyCollection', 'Script'): return
            for x in kids: walk(x, M, chain, at)
        for s in self.root.iter('Scene'):
            for x in s:
                if isinstance(x.tag, str): walk(x, np.eye(4), [], '')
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
        P, F = weld(P, np.array(F)); out.append(dict(P=P, F=F, C=None, U=None, L=None, pic=None, M=M, chain=(), col=col, kind=metal, name=str(p.GetPath())))
    return out, UsdGeom.GetStageUpAxis(s) == 'Z'


def glb_parts(path):
    b = pathlib.Path(path).read_bytes(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); D = b[28 + n:]; out = []
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]; w = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)[a['type']]; z = np.dtype(t).itemsize * w; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', z)
        r = np.frombuffer(D, t, a['count'] * w, o).reshape(-1, w) if st == z else np.stack([np.frombuffer(D, t, w, o + k * st) for k in range(a['count'])]); return r / {'i1': 127, 'u1': 255, '<i2': 32767, '<u2': 65535}[t] if a.get('normalized') else r
    def pic(i):
        im = j['images'][j['textures'][i]['source']]; v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); return ('glb', f'{path}#{i}', lambda: D[o:o + v['byteLength']])
    def node(i, M):
        d = j['nodes'][i]; t, r, s = d.get('translation', [0, 0, 0]), d.get('rotation', [0, 0, 0, 1]), d.get('scale', [1, 1, 1]); A = np.eye(4)
        if 'matrix' in d: A = np.array(d['matrix'], float).reshape(4, 4).T
        else: A[:3, :3] = rotm(axis(np.array(r, float))) @ np.diag(s); A[:3, 3] = t
        M = M @ A
        if 'mesh' in d:
            for p in j['meshes'][d['mesh']]['primitives']:
                P = np.array(acc(p['attributes']['POSITION']), float); F = np.array(acc(p['indices']), int).reshape(-1, 3) if 'indices' in p else np.arange(len(P)).reshape(-1, 3); m = j['materials'][p['material']] if 'material' in p else {}; q = m.get('pbrMetallicRoughness', {}); T = pic(q['baseColorTexture']['index']) if 'baseColorTexture' in q and 'TEXCOORD_0' in p['attributes'] else None
                U = None
                if T: U = np.array(acc(p['attributes']['TEXCOORD_0']), float)[F]; U[..., 1] = 1 - U[..., 1]
                em = np.array(m.get('emissiveFactor', [0, 0, 0]), float); _, ix, inv = np.unique(np.round(P, 6), axis=0, return_index=True, return_inverse=True); P, F2 = P[ix], inv.reshape(-1)[F]; ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
                out.append(dict(P=P, F=F2[ok], C=None, U=U[ok] if T else None, L=None, pic=T, M=M, chain=(), col=np.array(q.get('baseColorFactor', [1, 1, 1, 1])[:3], float), kind=(1 if q.get('metallicFactor', 1) > .5 and 'metallicRoughnessTexture' not in q else 0) + (2 if em.max() > .5 and not T else 0) + (4 if m.get('alphaMode') == 'BLEND' else 0), name=d.get('name', '')))
        for c in d.get('children', []): node(c, M)
    for i in j['scenes'][j.get('scene', 0)]['nodes']: node(i, np.eye(4))
    return out

def rig_parts(path):
    """a recording made by source/record_*.mjs: parts with the number of the bone that carries them, and every bone's pose in every frame"""
    r = json.loads(pathlib.Path(path).read_text()); out = []
    for p in r['parts']:
        P, F = np.array(p['P'], float).reshape(-1, 3), np.array(p['F'], int).reshape(-1, 3); U = None
        if p.get('uv'): U = np.array(p['uv'], float).reshape(-1, 2)[F]
        if U is None and not p.get('joints'): P, F = weld(P, F)
        out.append(dict(P=P, F=F, C=None, U=U, L=None, pic=('file', str(pathlib.Path(path).parent / p['pic']), (pathlib.Path(path).parent / p['pic']).read_bytes) if p.get('pic') else None, M=np.eye(4), chain=('bone', p['bone']), col=np.array(p['col'], float), kind=p.get('kind', 0), name=p['name'], J=np.array(p['joints'], int).reshape(-1, 4) if p.get('joints') else None, W=np.array(p['weights'], float).reshape(-1, 4) if p.get('joints') else None, N=np.array(p['N'], float).reshape(-1, 3) if p.get('N') else None))
    B = np.array(r['poses'], float)          # bones x frames x (qx qy qz qw, x y z, scale)
    return out, B, r['fps']

def atlas(pics, size):
    """all pictures of a model on one sheet: biggest first, on shelves. Returns the sheet and, for each picture, its place as (x, y, w, h) in 0..1"""
    from PIL import Image; Image.MAX_IMAGE_PIXELS = None
    ims = {k: Image.open(io.BytesIO(f())).convert('RGBA') for k, f in pics.items()}; cap = size
    while True:
        want = {k: [max(8, int(x * min(1, cap / max(im.size)))) for x in im.size] for k, im in ims.items()}; x = y = h = 0; at = {}; ok = True
        for k in sorted(ims, key=lambda k: -want[k][1]):
            w, q = want[k]
            if x + w + 4 > size: x, y, h = 0, y + h, 0
            if y + q + 4 > size: ok = False; break
            at[k] = (x + 2, y + 2, w, q); x += w + 4; h = max(h, q + 4)
        if ok: break
        cap = int(cap * .92)
    used = max(b + q + 2 for _, b, _, q in at.values()); tall = next(t for t in (256, 512, 1024, 2048, 4096) if t >= used); sheet = Image.new('RGBA', (size, tall), (255, 255, 255, 255))
    for k, (a, b, w, q) in at.items():
        im = ims[k].resize((w, q), Image.LANCZOS)
        sheet.paste(im.resize((w + 4, q + 4)), (a - 2, b - 2)); sheet.paste(im, (a, b))          # a two-pixel border, so neighbours do not bleed in
    return sheet, {k: (a / size, b / tall, w / size, q / tall) for k, (a, b, w, q) in at.items()}

def biggest(P, F, want):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    n, lab = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), (len(P), len(P))), directed=False); lo, hi = np.full((n, 3), np.inf), np.full((n, 3), -np.inf); np.minimum.at(lo, lab, P); np.maximum.at(hi, lab, P); size = np.linalg.norm(hi - lo, axis=1); of = lab[F[:, 0]]; count = np.bincount(of, minlength=n); o = np.argsort(-size); keep = np.zeros(n, bool); keep[o[:max(1, np.searchsorted(np.cumsum(count[o]), want))]] = True; F = F[keep[of]]; u, inv = np.unique(F, return_inverse=True); return P[u], inv.reshape(-1, 3)

def build(name, spec, src, out):
    import fast_simplification as fs
    from scipy.spatial import cKDTree
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    f = src / spec['file']; z = spec.get('zup', False); S = rig = None; cyc = 0; fps = spec.get('fps', FPS)
    if f.suffix == '.x3d': S = X3D(f, spec.get('skip'), spec.get('glass'), spec.get('switch')); parts = S.parts(); cyc = min(S.cycle, spec.get('seconds', LONGEST))
    elif f.suffix == '.glb': parts = glb_parts(f)
    elif f.suffix == '.json': parts, rig, fps = rig_parts(f)
    else: parts, z = usd_parts(f)
    parts = [p for p in parts if (len(p['F']) or p['L'] is not None) and not (S is None and spec.get('skip') and re.search(spec['skip'], p['name']))]
    T0 = spec.get('start', 0); rest = spec.get('rest', T0); key = lambda ch: ch if ch and ch[0] == 'bone' else tuple(id(v) if k == 't' else v.tobytes() for k, v in ch)
    def mat(b, j): q = rig[b, j]; M = np.eye(4); M[:3, :3] = rotm(axis(q[:4])) * q[7]; M[:3, 3] = q[4:7]; return M
    def now(p): return mat(p['chain'][1], int(rest * fps)) if rig is not None else S.pose(p['chain'], rest) if S else np.eye(4)
    def inside(p):          # leave out ground, sky and scenery: by size, by distance, or everything that never moves
        if 'only' in spec and not spec['only'](p): return False
        W = now(p) @ p['M']; v = p['P'] @ W[:3, :3].T + W[:3, 3]; c = (v.min(0) + v.max(0)) / 2; at = np.array(spec.get('about', [0, 0, 0]), float)
        return np.isfinite(v).all() and np.ptp(v, axis=0).max() <= spec.get('max', 1e9) and np.linalg.norm((c - at)[[0, 1] if z else [0, 2]]) <= spec.get('near', 1e9) and (not spec.get('live') or p['chain'])
    parts = [p for p in parts if inside(p)]; whole = sum(len(p['F']) for p in parts); chains = {(): 0}
    if rig is not None: nb = len(rig); bone = lambda p: p['chain'][1]; frames = rig.shape[1]; poses = np.array([[mat(b, j) for j in range(frames)] for b in range(nb)])
    else:
        for p in parts: chains.setdefault(key(p['chain']), len(chains))
        bone = lambda p: chains[key(p['chain'])]; nb = len(chains); frames = max(1, int(round(cyc * fps))) if nb > 1 or spec.get('modes') else 1; poses = np.zeros((nb, frames, 4, 4)); poses[:] = np.eye(4)
        for b, c in {bone(p): p['chain'] for p in parts}.items():
            if b: poses[b] = [S.pose(c, T0 + j / fps) for j in range(frames)]
    at0 = poses[:, min(frames - 1, max(0, int((rest - T0) * fps)))] if S is None or rest == T0 or cyc else None
    if S: at0 = np.array([S.pose({bone(p): p['chain'] for p in parts}.get(b, ()), rest) for b in range(nb)])
    up = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float) if z else np.eye(3)
    # thin: each part gets a share of the budget by its triangle count (and by its size, where thousands of small parts hide inside)
    floor = spec.get('floor', 24); budget = spec.get('tris', 42000); reach = lambda p: np.ptp(p['P'] @ p['M'][:3, :3].T, axis=0).max(); widest = max(map(reach, parts)); share = {id(p): len(p['F']) ** .6 * (max(.004, reach(p) / widest) ** .8 if spec.get('by_size') else 1) for p in parts}; ratio = 1.0
    if whole > budget:
        lo, hi = 0, 1e6
        for _ in range(50):
            mid = (lo + hi) / 2; tot = sum(min(len(p['F']), max(floor, mid * share[id(p)])) for p in parts); lo, hi = (mid, hi) if tot < budget else (lo, mid)
        ratio = lo
    pics = {}
    for p in parts:
        if p['pic'] and p['U'] is not None: pics[p['pic'][1]] = p['pic'][2]
        else: p['U'] = None
    sheet, places = atlas(pics, spec.get('atlas', 2048)) if pics else (None, {}); means = {}
    if pics:
        from PIL import Image
        means = {k: np.array(Image.open(io.BytesIO(g())).convert('RGB').resize((1, 1), Image.BOX), float)[0, 0] / 255 for k, g in pics.items()}
    O = {k: [] for k in 'v n c k b u p j w'.split()}; tri, edge, names, ids, cache, nv = [], [], [], {}, {}, 0
    for part in parts:
        P, F, C, U, L, M, col, kind = (part[k] for k in ('P', 'F', 'C', 'U', 'L', 'M', 'col', 'kind')); b = bone(part); nm = part['name'] or f'part {len(names)}'
        for a, r in spec.get('names', []): nm = re.sub(a, r, nm)
        nm = re.sub(r'\s+', ' ', nm.replace('_', ' ')).strip(); pid = ids.setdefault((nm, b), len(ids))
        if pid == len(names): names.append([nm, b, 0])
        if L is not None:           # lines: no faces, only glowing edges
            v = P @ M[:3, :3].T + M[:3, 3]; n = len(v); O['v'].append(v); O['n'].append(np.tile([0, 1, 0], (n, 1))); O['c'].append(C if C is not None else np.tile(col, (n, 1))); O['k'].append(np.full(n, 10)); O['b'].append(np.full(n, b)); O['u'].append(np.zeros((n, 2))); O['p'].append(np.full(n, pid)); O['j'].append(np.zeros((n, 4), int)); O['w'].append(np.zeros((n, 4))); edge.append(L + nv); nv += n; continue
        want = len(F) if whole <= budget else int(min(len(F), max(floor, ratio * share[id(part)]))); ck = (id(P), id(F), want)
        if ck not in cache:
            p2, f2, c2, u2, near = P, F, C, U, None
            if want < len(F) * .97:
                p2, f2 = fs.simplify(P.astype(np.float32), F.astype(np.int32), target_count=max(4, want)); p2, f2 = np.asarray(p2, float), np.asarray(f2, int)
                if len(f2) > want * 1.3: p2, f2 = biggest(p2, f2, want)          # thousands of loose boxes cannot be thinned: keep the largest pieces
                near = cKDTree(P).query(p2)[1]
                if C is not None: c2 = C[near]
                if U is not None:       # each new triangle takes the picture from the old triangle under its middle, and carries it on to its own corners
                    A, B2, D2 = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]; S3 = np.concatenate([(A + B2 + D2) / 3, A * .7 + (B2 + D2) * .15, B2 * .7 + (A + D2) * .15, D2 * .7 + (A + B2) * .15]); h = cKDTree(S3).query(p2[f2].mean(1))[1] % len(F); a = A[h]; e1, e2 = B2[h] - a, D2[h] - a; d11, d12, d22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1); det = np.maximum(d11 * d22 - d12 ** 2, 1e-18); u2 = np.zeros((len(f2), 3, 2))
                    for k in range(3): r = p2[f2[:, k]] - a; x1, x2 = (r * e1).sum(1), (r * e2).sum(1); s, t = np.clip((d22 * x1 - d12 * x2) / det, -2, 3), np.clip((d11 * x2 - d12 * x1) / det, -2, 3); u2[:, k] = U[h, 0] + (U[h, 1] - U[h, 0]) * s[:, None] + (U[h, 2] - U[h, 0]) * t[:, None]
                    lo, hi = U[h].min(1) - .01, U[h].max(1) + .01; u2 = np.clip(u2, lo[:, None], hi[:, None])
            cache[ck] = (p2, f2, c2, u2, near)
        p, F2, c2, u2, near = cache[ck]
        if not len(F2): continue
        v = p @ M[:3, :3].T + M[:3, 3]; flip = np.linalg.det(M[:3, :3]) < 0; F2 = F2[:, ::-1] if flip else F2; u2 = u2[:, ::-1] if u2 is not None and flip else u2
        # crease split at 32 degrees, and feature edges
        fn = np.cross(v[F2[:, 1]] - v[F2[:, 0]], v[F2[:, 2]] - v[F2[:, 0]]); ar = np.linalg.norm(fn, axis=1); ok = ar > 1e-14; F2, fn, ar = F2[ok], fn[ok] / ar[ok, None], ar[ok]; u2 = u2[ok] if u2 is not None else None
        if not len(F2): continue
        E = np.sort(np.concatenate([F2[:, [0, 1]], F2[:, [1, 2]], F2[:, [2, 0]]]), axis=1); own = np.tile(np.arange(len(F2)), 3); o = np.lexsort((E[:, 1], E[:, 0])); E, own = E[o], own[o]; same = (E[1:] == E[:-1]).all(1); i = np.nonzero(same)[0]; cr = np.cos(np.radians(spec.get('crease', 32) if u2 is None else spec.get('crease', 70))); smooth = (fn[own[i]] * fn[own[i + 1]]).sum(1) > cr
        hard = E[i[~smooth]]; lone = np.ones(len(E), bool); lone[i] = lone[i + 1] = False; hard = np.concatenate([hard, E[lone]]) if u2 is None and part.get('J') is None and not spec.get('soft') else np.zeros((0, 2), int)
        nc = len(F2) * 3; si = i[smooth]; r, s = [], []
        for k in (0, 1): ca = (F2[own[si]] == E[si, k][:, None]).argmax(1) + own[si] * 3; cb = (F2[own[si + 1]] == E[si, k][:, None]).argmax(1) + own[si + 1] * 3; r.append(ca); s.append(cb)
        r, s = np.concatenate(r), np.concatenate(s); n, lab = connected_components(coo_matrix((np.ones(len(r)), (r, s)), (nc, nc)), directed=False); fl = F2.reshape(-1)
        vn = np.zeros((n, 3)); np.add.at(vn, lab, np.repeat(fn * ar[:, None], 3, 0)); vn /= np.maximum(1e-12, np.linalg.norm(vn, axis=1))[:, None]; cn = vn[lab]; uvc = np.zeros((nc, 2)); tint = np.ones((nc, 3))
        if u2 is not None:
            u3 = u2 - np.floor(u2.min(1, keepdims=True) + 1e-6); tile = u3.max((1, 2)) > 1.02; x, y, w, h = places[part['pic'][1]]; u3 = np.clip(u3, 0, 1); q = np.stack([x + u3[..., 0] * w, y + (1 - u3[..., 1]) * h], -1); q[tile] = 0; uvc = q.reshape(-1, 2); tint[np.repeat(tile, 3)] = np.power(means[part['pic'][1]], 2.2)
            ky = np.c_[lab, np.round(uvc * 8192).astype(int)]; _, first, lab = np.unique(ky, axis=0, return_index=True, return_inverse=True); lab = lab.reshape(-1); n = len(first)
        else: _, first = np.unique(lab, return_index=True)
        vp = v[fl[first]]; cc = (c2[fl[first]] * (col if spec.get('tint') else 1) if c2 is not None else np.tile(col, (n, 1))) * tint[first]
        src_ix = fl[first] if near is None else near[fl[first]]
        O['v'].append(vp); O['n'].append(cn[first]); O['c'].append(cc); O['k'].append(np.full(n, kind)); O['b'].append(np.full(n, b)); O['u'].append(uvc[first]); O['p'].append(np.full(n, pid)); O['j'].append(part['J'][src_ix] if part.get('J') is not None else np.tile([b, 0, 0, 0], (n, 1))); O['w'].append(part['W'][src_ix] if part.get('W') is not None else np.tile([1., 0, 0, 0], (n, 1)))
        tri.append(lab.reshape(-1, 3) + nv); pick = np.zeros(len(v), int); pick[fl] = lab; names[pid][2] += len(F2)
        if len(hard): edge.append(pick[hard] + nv)
        nv += n
    V, N, C, K, B, U, PI, J, W8 = [np.concatenate(O[k]) for k in 'v n c k b u p j w'.split()]; I = np.concatenate(tri); E = np.concatenate(edge) if edge else np.zeros((0, 2), int); skin = any(p.get('J') is not None for p in parts)
    for pat, hue in spec.get('paint', ()):          # colours that the file keeps in a shader, or does not give
        for q in range(len(names)):
            if re.search(pat, str(names[q][0]), re.I): C[PI == q] = np.power([int(hue[i:i + 2], 16) / 255 for i in (0, 2, 4)], 2.2)
    # normalise: rest pose centred on x and z, standing on 0, longest side 1
    W = np.einsum('nij,nj->ni', at0[B][:, :3, :3], V) + at0[B][:, :3, 3]
    if skin: W = sum(W8[:, k:k + 1] * (np.einsum('nij,nj->ni', at0[J[:, k]][:, :3, :3], V) + at0[J[:, k]][:, :3, 3]) for k in range(4))
    W = W @ up.T; lo, hi = (np.percentile(W, spec['clip'], 0), np.percentile(W, 100 - spec['clip'], 0)) if 'clip' in spec else (W.min(0), W.max(0)); size = (hi - lo).max(); org = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])
    Q = np.zeros((nv, 3)); PC = []
    for q in range(len(names)):
        m = PI == q; a, d = (W[m].min(0), W[m].max(0)) if m.any() else (org, org); Q[m] = (a + d) / 2; PC.append([round(float(x), 4) for x in np.r_[((a + d) / 2 - org) / size, (d - a) / size]])
    G = np.eye(4); G[:3, :3] = up / size; G[:3, 3] = -org / size; pq = np.zeros((nb, frames, 8), np.float32)          # a moving part's points stay in its own frame; the scale is taken into the pose
    for b in range(nb):
        for j in range(frames): m = G @ poses[b, j]; q = qmat(m[:3, :3]); q = q if j == 0 or q @ pq[b, j - 1, :4] >= 0 else -q; pq[b, j] = [*q, *m[:3, 3], np.cbrt(abs(np.linalg.det(m[:3, :3]))) * size]
    lim = np.abs(V).max(); blob = [np.round(V / lim * 32767).astype('<i2'), B.astype('<u2'), np.clip(np.round((Q - org) / size * 16000), -32767, 32767).astype('<i2'), PI.astype('<u2'), np.round(N * 127).astype('i1'), K.astype('u1'), np.clip(np.round(np.power(np.clip(C, 0, 1), 1 / 2.2) * 255), 0, 255).astype('u1')]
    info = {}
    if pics: blob.append(np.round(U * 65535).astype('<u2')); info['tex'] = f'{name}.webp'; sheet.save(out / f'{name}.webp', quality=spec.get('q', 82), method=5)
    if skin: blob += [J.astype('<u2'), np.round(W8 * 255).astype('u1')]; info['skin'] = True
    if spec.get('modes'):
        D, wt = spec['modes'](S, V, src); mx = np.abs(D).max(); blob += [np.round(D / mx * 32767).astype('<i2'), wt.astype('<f4')]; info.update(modes=len(D), mscale=float(mx / lim)); frames = len(wt); pq = np.repeat(pq[:, :1], frames, 1)
    it = '<u2' if nv < 65536 else '<u4'; d = lambda a: np.diff(a.reshape(-1).astype(np.int64), prepend=0).astype(it[0] + 'i' + it[2])
    blob += [np.round(pq, 5).astype('<f4'), d(I), d(E)]; raw = b''.join(a.tobytes() for a in blob); (out / f'{name}.bin').write_bytes(gzip.compress(raw, 9, mtime=0))
    info.update(file=f'{name}.bin', verts=nv, tris=len(I), edges=len(E), bones=nb, frames=frames, fps=fps, scale=float(lim / size), unit=float(size), whole=int(whole), parts=len(parts), height=float((hi - lo)[1] / size), box=[round(float(x), 4) for x in (hi - lo) / size], names=[[a, c, *p] for (a, _, c), p in zip(names, PC)])
    print(name, {k: v for k, v in info.items() if k != 'names'}, len(names), 'named', len(raw) // 1024, '->', (out / f'{name}.bin').stat().st_size // 1024, 'KB', flush=True); return info

def voice(S, V, src):          # the talking head: 24 displacement fields, and their weights while it says hello
    from scipy.spatial import cKDTree
    from lxml import etree
    pts = nums(S.defs['GlassCoord'].get('point')).reshape(-1, 3); near = cKDTree(pts).query(V)[1]; D = []
    for k in range(24): d = S.defs[f'VOICE_{k:02d}']; f = np.zeros_like(pts); f[nums(d.get('coordIndex'), int)] = nums(d.get('displacements')).reshape(-1, 3); D.append(f[near])
    t = etree.parse(str(src / 'glass/x3d/takes/hello.take.x3d'), etree.XMLParser(huge_tree=True, remove_comments=True)).getroot(); df = {e.get('DEF'): e for e in t.iter() if isinstance(e.tag, str) and e.get('DEF')}; it = {}
    for r in t.iter('ROUTE'):
        if re.match(r'VOICE_\d\d$', r.get('toNode', '')) and df[r.get('fromNode')].tag == 'ScalarInterpolator': it[int(r.get('toNode')[6:])] = df[r.get('fromNode')]
    clock = max(float(e.get('cycleInterval', 1)) for e in t.iter('TimeSensor')); fr = np.linspace(0, 1, int(round(clock * 20)) + 1)[:-1]; return np.array(D), np.array([np.interp(fr, nums(it[k].get('key')), nums(it[k].get('keyValue'))) if k in it else fr * 0 for k in range(24)]).T
SPECS = {
 'gearbox': dict(file='gearbox-light.x3d', tris=60000), 'loomhall': dict(file='gobbler-loomhall.x3d', seconds=28, fps=10, rest=24, play=dict(speed=3, once=True)), 'lab': dict(file='robotics-lab-clipped.x3d', glass='^E005[0-3]$'), 'panda': dict(file='panda-cell.usdc', tris=60000, max=2),
 'tower': dict(file='x3d/tower-strong.x3d', max=5), 'bridge': dict(file='pg/bridge.x3d', tris=60000), 'dominoes': dict(file='pg/dominoes.x3d', max=10), 'climber': dict(file='climber.x3d', max=20, near=1.7, tris=70000),
 'humanoids': dict(file='humanoids.x3d', tris=60000, max=2.2, start=24, seconds=12, only=lambda p: p['chain'] and abs(p['chain'][0][1][0, 3]) < .1 and 'pelvis' in p['chain'][1][1].get('DEF')), 'car': dict(file='gobbler-gt.x3d', tris=190000, floor=8, by_size=True), 'drone': dict(file='gobbler-gt-d.x3d', tris=110000, by_size=True, max=12, near=9, glass='^(EX_canopy|EX_props)$'), 'town': dict(file='gobbler-town.x3d', tris=60000, max=700, near=128, seconds=0),
 # new in 8.5
 'glasshead': dict(file='glass/x3d/glasshead.x3d', tris=118000, modes=voice, glass='^G_Skin$', soft=True, fps=20, seconds=4),
 'brain': dict(file='brain.x3d', tris=90000, switch={'SW_WET': -1, 'SW_AURA': -1, 'SW_STAGE': -1, 'SW_SLICES': -1, 'SW_CORTEX': 0, 'SW_DEEP': 0, 'SW_TRACTS': 0}, glass='^SHAPE_CORTEX', paint=[('thal', 'e2574c'), ('caud', 'f2a541'), ('puta', '3f9fd8'), ('pall', 'a06cd5'), ('hipp', '39b88a'), ('amyg', 'e86fa4'), ('accu', 'd9c34a'), ('vent', '5d7fb8'), ('stem', 'b98a66'), ('cere', '8c6fae')], skip='LABEL|AURA|STAGE', max=400),
 'ferris': dict(file='ferris.x3d', max=300, seconds=90, fps=4, tris=90000, near=150, skip='Ground|Water|River|Sky|Plaza'), 'eiffel': dict(file='eiffel.x3d', max=335, near=70, seconds=12, tris=99000),
 'factory': dict(file='factory.x3d', tris=170000, by_size=True, max=300, floor=12), 'landscape': dict(file='landscape.x3d', tris=150000, by_size=True, seconds=20, floor=20, max=40),
 'orrery': dict(file='orrery.x3d'), 'canyon': dict(file='wind-lab.x3d', tris=150000, atlas=2048), 'drill': dict(file='drill/drill.x3d', tris=60000, atlas=2048, soft=True), 'market': dict(file='market/winter.x3d', tris=190000, atlas=4096, near=14, max=16),
 'colossus': dict(file='topple-l7.json', play=dict(once=True)), 'topple': dict(file='topple-l6.json', play=dict(once=True)), 'coffee': dict(file='topple-l2.json', play=dict(once=True)), 'onerobot': dict(file='onerobot.json', zup=True, tris=90000, play=dict(once=True)), 'sixhouses': dict(file='sixhouses.json', zup=True), 'dancers': dict(file='dancers.json', rest=3.5, tris=76000, atlas=2048, soft=True), 'orbital': dict(file='orbital.json', soft=True)}
PLANT = dict(mix='Mixing', coat='Coating', cal='Calendering', slit='Slitting', dry='Vacuum drying', wind='Winding', asm='Assembly', fill='Filling', form='Formation', age='Ageing', test='End-of-line test', tray='Trays', mod='Modules', arm0='Robot arm 1', arm1='Robot arm 2', arm2='Robot arm 3', arm3='Robot arm 4', croll='Coil rolls', crolc='Coil cores', ctrays='Carried trays', crane='Crane', lift='Lift')
def tidy(k, names, f):
    """the names people read. An element of an IFC model gets its own name, and its class, GlobalId and material as a note"""
    ifc = {}
    if f.suffix == '.x3d':
        q = lambda b, n: (re.search(r'name="' + n + r'" value=[\'"](?:&quot;|")?([^"\'&<]+)', b) or [None, ''])[1]
        for m in re.finditer(r'<Shape DEF="(\w+)">\s*<MetadataSet containerField="metadata" name="(Ifc\w+)"(.*?)</Shape>', f.read_text(), re.S): b = m[3][:2600]; ifc[m[1]] = (q(b, 'Name') or m[2], ' · '.join(x for x in (m[2], q(b, 'Material'), q(b, 'GlobalId')) if x))
    out = []
    for r in names:
        n, note = r[0], ''
        if n in ifc: n, note = ifc[n]
        elif k == 'factory': n = PLANT.get(n[2:], n) if n.startswith('M ') else dict(FLOOR='Floor', HALL='Hall', LIVE='Status lamps').get(n, n)
        elif k == 'panda': n = re.sub(r'^.*/', '', n); n = re.sub(r'^fer (.*?) visual.*$', r'\1', n); n = re.sub(r'link(\d)', r'link \1', n.replace('rightfinger', 'right finger').replace('leftfinger', 'left finger'))
        elif k == 'humanoids': n = ('K1: ' if n[0] == 'K' else 'G1: ') + re.sub(r'^[KG]\d+ ', '', n)
        elif k == 'tower': n = f'Part {n}'
        elif k == 'lab': n = re.sub(r'^CLIP ?0*', 'Aluminium clip ', n)
        elif k == 'drone': n = {'DRONE': 'Airframe'}.get(n, re.sub(r'^BL ?(\d+)', r'Rotor blade \1', re.sub(r'^(EX|SW) ', '', n)))
        else: n = re.sub(r'^(OB|SHAPE|STRUCT|TRACT|shape|obj \d+) ', '', n)
        n = re.sub(r'(?<=[a-z])(?=[A-Z])|(?<=[a-z])(?=\d)', ' ', n) if k in ('eiffel', 'ferris', 'drill', 'canyon', 'climber', 'dominoes', 'town') else n.replace('CORTEX', 'Cortex').replace('HALO', 'fibres ').replace('CORE', 'fibres, core'); n = re.sub(r' (L|R)$', lambda m: dict(L=', left', R=', right')[m[1]], n); n = n if k in ('orbital', 'humanoids') else n[:1].upper() + n[1:]; out.append([n, *r[1:8], *([note] if note else [])])
    return out
if __name__ == '__main__':
    src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True, parents=True)
    for n in sys.argv[3:] or SPECS:
        info = build(n, SPECS[n], src, out); info['names'] = tidy(n, info['names'], src / SPECS[n]['file']); info.update(SPECS[n].get('play', {})); (out / f'{n}.json').write_text(json.dumps(info, separators=(',', ':')) + '\n')
