"""
bakelib.py - the shared half of the Town Square Wonders bake.

A landmark is a small scene graph:
    node = dict(name, t=(x,y,z), r=(x,y,z,w), prims=[prim...], children=[node...], spin=None | dict(axis='z', period=s, sign=+1))
    prim = dict(mat=name, P=(n,3) float, N=(n,3) float, UV=(n,2) float | None, F=(m,3) int)
    mat  = dict(base=lin rgb, metallic, roughness, opacity, emissive=lin rgb, strength, base_tex, emis_tex, unlit, double)
Units are metres, +Y up, the footprint centred on the origin and the ground at y = 0.

Writers
    write_glb(...)   glTF 2.0 binary (KHR_materials_unlit, KHR_materials_emissive_strength, rotation animations)
    write_usdz(...)  ARKit-packaged USDZ (UsdPreviewSurface, UsdUVTexture, rotateZ/rotateY time samples Quick Look plays)

X3D reading (read_x3d) resolves DEF/USE and Transform, IndexedFaceSet (with or without texCoordIndex), Box, Sphere,
Cylinder; PhysicalMaterial (sRGB baseColor decoded to linear), UnlitMaterial (+ emissiveTexture) and Material.
Only numpy, Pillow and usd-core are needed.
"""
import json, math, os, shutil, struct, tempfile
import xml.etree.ElementTree as ET
import numpy as np

# ----------------------------------------------------------------------------------------------------------- maths
def floats(s):
    return np.array(s.replace(",", " ").split(), dtype=np.float64)


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def axis_angle_quat(axis, ang):
    a = np.asarray(axis, dtype=np.float64)
    n = np.linalg.norm(a)
    if n == 0 or ang == 0:
        return np.array([0.0, 0.0, 0.0, 1.0])
    a = a / n
    s = math.sin(ang / 2)
    return np.array([a[0] * s, a[1] * s, a[2] * s, math.cos(ang / 2)])


def quat_matrix(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def rot_matrix(axis, ang):
    m = np.eye(4)
    m[:3, :3] = quat_matrix(axis_angle_quat(axis, ang))
    return m


def transform_matrix(el):
    """X3D Transform: T * C * R * SR * S * -SR * -C (center and scaleOrientation honoured)."""
    def tr(v):
        m = np.eye(4); m[:3, 3] = v; return m
    T = tr(floats(el.attrib["translation"])) if "translation" in el.attrib else np.eye(4)
    C = tr(floats(el.attrib["center"])) if "center" in el.attrib else np.eye(4)
    Ci = np.linalg.inv(C)
    R = np.eye(4)
    if "rotation" in el.attrib:
        v = floats(el.attrib["rotation"]); R = rot_matrix(v[:3], v[3])
    S = np.eye(4)
    if "scale" in el.attrib:
        S[0, 0], S[1, 1], S[2, 2] = floats(el.attrib["scale"])
    SR = np.eye(4)
    if "scaleOrientation" in el.attrib:
        v = floats(el.attrib["scaleOrientation"]); SR = rot_matrix(v[:3], v[3])
    return T @ C @ R @ SR @ S @ np.linalg.inv(SR) @ Ci


# ------------------------------------------------------------------------------------------------- primitives
def box(size):
    sx, sy, sz = np.asarray(size, dtype=np.float64) / 2
    v = np.array([[x, y, z] for x in (-sx, sx) for y in (-sy, sy) for z in (-sz, sz)])
    q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    f = []
    for a, b, c, d in q:
        f += [[a, b, c], [a, c, d]]
    return orient_out(v, np.array(f))


def orient_out(v, f):
    ctr = v.mean(0)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    bad = np.einsum("ij,ij->i", n, v[f[:, 0]] - ctr) < 0
    f = f.copy(); f[bad] = f[bad][:, [0, 2, 1]]
    return v, f


def uv_sphere(radius, seg=24, rings=14):
    v, f = [], []
    for i in range(rings + 1):
        th = math.pi * i / rings
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            v.append([radius * math.sin(th) * math.cos(ph), radius * math.cos(th), radius * math.sin(th) * math.sin(ph)])
    for i in range(rings):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            c, d = (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg
            f += [[a, b, c], [b, d, c]]
    return orient_out(np.array(v), np.array(f, dtype=np.int64))


def cylinder(r, h, seg=24, caps=True, r2=None):
    """Y-axis cylinder (or frustum when r2 is given) centred on the origin."""
    r2 = r if r2 is None else r2
    v, f = [], []
    for j in range(seg):
        a = 2 * math.pi * j / seg
        v.append([r * math.cos(a), -h / 2, r * math.sin(a)])
        v.append([r2 * math.cos(a), h / 2, r2 * math.sin(a)])
    for j in range(seg):
        a, b, c, d = 2 * j, 2 * j + 1, 2 * ((j + 1) % seg), 2 * ((j + 1) % seg) + 1
        f += [[a, c, b], [b, c, d]]
    if caps:
        lo, hi = len(v), len(v) + 1
        v += [[0, -h / 2, 0], [0, h / 2, 0]]
        for j in range(seg):
            a, b = 2 * j, 2 * ((j + 1) % seg)
            f += [[lo, a, b], [hi, b + 1, a + 1]]
    v = np.array(v); f = np.array(f, dtype=np.int64)
    # outward orientation per face, relative to the axis
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    cen = v[f].mean(1); radial = cen.copy(); radial[:, 1] = 0
    side = np.abs(n[:, 1]) < 0.5 * np.linalg.norm(n, axis=1)
    ref = np.where(side[:, None], radial, np.c_[np.zeros(len(f)), np.sign(cen[:, 1]), np.zeros(len(f))])
    bad = np.einsum("ij,ij->i", n, ref) < 0
    f[bad] = f[bad][:, [0, 2, 1]]
    return v, f


def beam(a, b, w, d=None, up=(0, 1, 0)):
    """Box beam of width w, depth d from point a to point b."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = w if d is None else d
    ax = b - a; L = np.linalg.norm(ax)
    if L < 1e-9:
        return np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64)
    ax /= L
    u = np.asarray(up, float)
    if abs(np.dot(u, ax)) > 0.95:
        u = np.array([1.0, 0, 0]) if abs(ax[0]) < 0.9 else np.array([0, 0, 1.0])
    s = np.cross(ax, u); s /= np.linalg.norm(s); t = np.cross(s, ax)
    v = []
    for p in (a, b):
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            v.append(p + s * i * w / 2 + t * j * d / 2)
    f = []
    for k in range(4):
        k2 = (k + 1) % 4
        f += [[k, k2, 4 + k2], [k, 4 + k2, 4 + k]]
    f += [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7]]
    return orient_out(np.array(v), np.array(f, dtype=np.int64))


def tube(a, b, r, seg=8):
    """Round strut from a to b (no caps)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ax = b - a; L = np.linalg.norm(ax)
    if L < 1e-9:
        return np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64)
    ax /= L
    u = np.array([0, 1.0, 0]) if abs(ax[1]) < 0.9 else np.array([1.0, 0, 0])
    s = np.cross(ax, u); s /= np.linalg.norm(s); t = np.cross(ax, s)
    v = []
    for p in (a, b):
        for j in range(seg):
            g = 2 * math.pi * j / seg
            v.append(p + r * (math.cos(g) * s + math.sin(g) * t))
    f = []
    for j in range(seg):
        j2 = (j + 1) % seg
        f += [[j, seg + j, j2], [j2, seg + j, seg + j2]]
    v = np.array(v); f = np.array(f, dtype=np.int64)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    cen = v[f].mean(1); rel = cen - a; rel -= np.outer(rel @ ax, ax)
    bad = np.einsum("ij,ij->i", n, rel) < 0
    f[bad] = f[bad][:, [0, 2, 1]]
    return v, f


# ------------------------------------------------------------------------------------------------ mesh buckets
class Bucket:
    """Collects triangles per material, each as (P, F, crease, UV per vertex or None)."""

    def __init__(self):
        self.parts = {}

    def add(self, mat, v, f, crease=0.0, uv=None, M=None):
        v = np.asarray(v, dtype=np.float64); f = np.asarray(f, dtype=np.int64).reshape(-1, 3)
        if len(f) == 0:
            return
        if M is not None:
            v = (M[:3, :3] @ v.T).T + M[:3, 3]
            if np.linalg.det(M[:3, :3]) < 0:
                f = f[:, [0, 2, 1]]
        self.parts.setdefault(mat, []).append((v, f, crease, uv))

    def prims(self):
        out = []
        for mat, lst in self.parts.items():
            Ps, Ns, UVs, has_uv = [], [], [], any(p[3] is not None for p in lst)
            for v, f, crease, uv in lst:
                keep = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-14
                f = f[keep]
                if not len(f):
                    continue
                Ps.append(v[f].reshape(-1, 3))
                Ns.append(corner_normals(v, f, crease).reshape(-1, 3))
                if has_uv:
                    if uv is None:
                        UVs.append(np.zeros((len(f) * 3, 2)))
                    elif len(uv) == len(v):          # per-vertex
                        UVs.append(uv[f].reshape(-1, 2))
                    else:                             # per-corner, already aligned with f before filtering
                        UVs.append(uv.reshape(-1, 3, 2)[keep].reshape(-1, 2))
            if not Ps:
                continue
            P = np.concatenate(Ps); N = np.concatenate(Ns); UV = np.concatenate(UVs) if has_uv else None
            cols = [P * 1e4, N * 1e3] + ([UV * 1e5] if UV is not None else [])
            key = np.round(np.concatenate(cols, axis=1)).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            inv = inv.reshape(-1)
            out.append(dict(mat=mat, P=P[first], N=N[first], UV=None if UV is None else UV[first], F=inv.reshape(-1, 3)))
        return out


def corner_normals(v, f, crease):
    """Per-corner normals: area-weighted face normals averaged within `crease` radians (X3D creaseAngle)."""
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    area = np.linalg.norm(n, axis=1)
    fn = n / np.maximum(area, 1e-30)[:, None]
    out = np.zeros((len(f), 3, 3))
    if crease <= 1e-6:
        out[:] = fn[:, None, :]
        return out
    key = np.round(v * 1e4).astype(np.int64)
    _, wid = np.unique(key, axis=0, return_inverse=True)
    flat_w = wid.reshape(-1)[f].reshape(-1)
    order = np.argsort(flat_w, kind="stable")
    bounds = np.flatnonzero(np.diff(flat_w[order])) + 1
    cosc = math.cos(crease)
    flat_out = out.reshape(-1, 3)
    for grp in np.split(order, bounds):
        fi = grp // 3
        nn = fn[fi]
        if len(grp) == 1:
            flat_out[grp[0]] = nn[0]; continue
        if crease >= math.pi - 1e-6:
            acc = (area[fi][:, None] * nn).sum(0); flat_out[grp] = acc / max(np.linalg.norm(acc), 1e-12); continue
        mask = (nn @ nn.T) > cosc
        acc = (mask * area[fi][None, :]) @ nn
        ln = np.linalg.norm(acc, axis=1, keepdims=True)
        flat_out[grp] = np.where(ln > 1e-12, acc / np.maximum(ln, 1e-12), nn)
    return out


def node(name, prims=None, children=None, t=(0, 0, 0), r=(0, 0, 0, 1), spin=None):
    return dict(name=name, prims=prims or [], children=children or [], t=tuple(map(float, t)), r=tuple(map(float, r)), spin=spin)


def walk_nodes(n, M=np.eye(4)):
    """Yield (node, world matrix) for every node."""
    L = np.eye(4); L[:3, :3] = quat_matrix(n["r"]); L[:3, 3] = n["t"]
    W = M @ L
    yield n, W
    for c in n["children"]:
        yield from walk_nodes(c, W)


def stats(root):
    tri = vert = 0; lo = np.full(3, 1e18); hi = -lo
    for n, W in walk_nodes(root):
        for p in n["prims"]:
            tri += len(p["F"]); vert += len(p["P"])
            w = (W[:3, :3] @ p["P"].T).T + W[:3, 3]
            lo = np.minimum(lo, w.min(0)); hi = np.maximum(hi, w.max(0))
    return dict(triangles=int(tri), vertices=int(vert), min=lo.round(2).tolist(), max=hi.round(2).tolist())


# --------------------------------------------------------------------------------------------------- X3D read
class X3DReader:
    """Walks an X3D scene into a Bucket, honouring DEF/USE, Transforms, Switch whichChoice and a skip list."""

    def __init__(self, path, srgb=True):
        self.path = path
        self.root = ET.parse(path).getroot()
        self.defs = {}
        for e in self.root.iter():
            if "DEF" in e.attrib and e.attrib["DEF"] not in self.defs:
                self.defs[e.attrib["DEF"]] = e
        self.mats = {}
        self.srgb = srgb

    def material(self, app):
        if app is None:
            return "default", self.mats.setdefault("default", dict(base=np.full(3, 0.6), metallic=0, roughness=0.6, opacity=1, emissive=np.zeros(3)))
        if "USE" in app.attrib:
            return self.material(self.defs[app.attrib["USE"]])
        name = app.attrib.get("DEF") or ("mat%d" % len(self.mats))
        if name in self.mats:
            return name, self.mats[name]
        pm, um, mm = app.find("PhysicalMaterial"), app.find("UnlitMaterial"), app.find("Material")
        if pm is not None and "USE" in pm.attrib:
            pm = self.defs[pm.attrib["USE"]]
        if um is not None and "USE" in um.attrib:
            um = self.defs[um.attrib["USE"]]
        m = dict(base=np.full(3, 0.7), metallic=0.0, roughness=0.6, opacity=1.0, emissive=np.zeros(3))
        if pm is not None:
            bc = floats(pm.attrib.get("baseColor", "0.8 0.8 0.8"))
            m.update(base=srgb_to_lin(bc) if self.srgb else bc, metallic=float(pm.attrib.get("metallic", 1)),
                     roughness=float(pm.attrib.get("roughness", 1)), opacity=1 - float(pm.attrib.get("transparency", 0)),
                     emissive=srgb_to_lin(floats(pm.attrib.get("emissiveColor", "0 0 0"))))
        elif um is not None:
            em = floats(um.attrib.get("emissiveColor", "1 1 1"))
            m.update(base=np.zeros(3), unlit=True, emissive=em, roughness=1.0)
            tex = um.find("ImageTexture")
            if tex is None:
                tex = app.find("ImageTexture")
            if tex is not None:
                url = tex.attrib.get("url", "").replace("&quot;", '"').strip().strip('"').split('"')[0]
                m["emis_tex"] = os.path.join(os.path.dirname(self.path), url)
        elif mm is not None:
            m.update(base=srgb_to_lin(floats(mm.attrib.get("diffuseColor", "0.8 0.8 0.8"))), metallic=0.0,
                     roughness=1 - float(mm.attrib.get("shininess", 0.2)), opacity=1 - float(mm.attrib.get("transparency", 0)))
        self.mats[name] = m
        return name, m

    def shape(self, el, M, bucket, rename=None):
        if "USE" in el.attrib:
            el = self.defs[el.attrib["USE"]]
        app = el.find("Appearance")
        geom = next((c for c in el if c.tag in ("IndexedFaceSet", "IndexedTriangleSet", "Box", "Sphere", "Cylinder")), None)
        if geom is None:
            return
        if "USE" in geom.attrib:
            geom = self.defs[geom.attrib["USE"]]
        name, _ = self.material(app)
        if rename:
            name = rename(name)
        crease, uv = 0.0, None
        if geom.tag in ("IndexedFaceSet", "IndexedTriangleSet"):
            co = geom.find("Coordinate")
            if co is not None and "USE" in co.attrib:
                co = self.defs[co.attrib["USE"]]
            pts = floats(co.attrib["point"]).reshape(-1, 3)
            key = "coordIndex" if geom.tag == "IndexedFaceSet" else "index"
            idx = [int(i) for i in geom.attrib[key].replace(",", " ").split()]
            tc = geom.find("TextureCoordinate")
            tci = [int(i) for i in geom.attrib["texCoordIndex"].replace(",", " ").split()] if "texCoordIndex" in geom.attrib else None
            tpts = floats(tc.attrib["point"]).reshape(-1, 2) if tc is not None else None
            tris, ctris, face, cface = [], [], [], []
            if geom.tag == "IndexedTriangleSet":
                tris = np.array(idx, dtype=np.int64).reshape(-1, 3); ctris = tris
            else:
                src_t = tci if tci is not None else idx
                for i, j in zip(idx + [-1], src_t + [-1]):
                    if i == -1:
                        for k in range(1, len(face) - 1):
                            tris.append([face[0], face[k], face[k + 1]]); ctris.append([cface[0], cface[k], cface[k + 1]])
                        face, cface = [], []
                    else:
                        face.append(i); cface.append(j)
                tris = np.array(tris, dtype=np.int64).reshape(-1, 3); ctris = np.array(ctris, dtype=np.int64).reshape(-1, 3)
            if geom.attrib.get("ccw", "true") == "false":
                tris = tris[:, [0, 2, 1]]; ctris = ctris[:, [0, 2, 1]]
            crease = float(geom.attrib.get("creaseAngle", 0))
            if tpts is not None:
                uv = tpts[ctris].reshape(-1, 2)          # per-corner
            v = pts
        elif geom.tag == "Box":
            v, tris = box(floats(geom.attrib.get("size", "2 2 2")))
        elif geom.tag == "Sphere":
            v, tris = uv_sphere(float(geom.attrib.get("radius", 1))); crease = math.pi
        else:
            v, tris = cylinder(float(geom.attrib.get("radius", 1)), float(geom.attrib.get("height", 2)))
            crease = 0.6
        bucket.add(name, v, tris, crease, uv, M)

    def walk(self, el, M, bucket, skip=(), stop=(), rename=None, via_use=False):
        """skip: DEF names never drawn. stop: DEF names not descended into (handled by the caller)."""
        if "USE" in el.attrib:
            el = self.defs[el.attrib["USE"]]; via_use = True
        d = el.attrib.get("DEF")
        if d in skip or (d in stop and not via_use):
            return
        if el.tag in ("Viewpoint", "WorldInfo", "NavigationInfo", "ROUTE", "TimeSensor", "Background", "head", "MetadataSet"):
            return
        if el.tag == "Switch":
            wc = int(el.attrib.get("whichChoice", "-1"))
            kids = [c for c in el if not c.tag.startswith("Metadata")]
            if 0 <= wc < len(kids):
                self.walk(kids[wc], M, bucket, skip, stop, rename)
            return
        if el.tag == "Transform":
            M = M @ transform_matrix(el)
        if el.tag == "Shape":
            self.shape(el, M, bucket, rename); return
        for c in el:
            self.walk(c, M, bucket, skip, stop, rename)


def clip_below(bucket, y0=0.0):
    """Clip every part to y >= y0 (Sutherland-Hodgman on triangles); UVs are interpolated along cut edges."""
    for mat, lst in bucket.parts.items():
        out = []
        for v, f, crease, uv in lst:
            if v[:, 1].min() >= y0 - 1e-9:
                out.append((v, f, crease, uv)); continue
            corner_uv = uv is not None and len(uv) != len(v)
            V, U = [], []
            for ti, tri in enumerate(f):
                P = [v[i] for i in tri]
                T = [(uv[ti * 3 + k] if corner_uv else uv[tri[k]]) if uv is not None else np.zeros(2) for k in range(3)]
                inside = [p[1] >= y0 - 1e-9 for p in P]
                if not any(inside):
                    continue
                poly = []
                for k in range(3):
                    a, b = k, (k + 1) % 3
                    if inside[a]:
                        poly.append((P[a], T[a]))
                    if inside[a] != inside[b]:
                        t = (y0 - P[a][1]) / (P[b][1] - P[a][1])
                        poly.append((P[a] + t * (P[b] - P[a]), T[a] + t * (T[b] - T[a])))
                for k in range(1, len(poly) - 1):
                    for p, t in (poly[0], poly[k], poly[k + 1]):
                        V.append(p); U.append(t)
            if V:
                n = len(V)
                out.append((np.array(V), np.arange(n, dtype=np.int64).reshape(-1, 3), crease,
                            np.array(U) if uv is not None else None))
        bucket.parts[mat] = out


# --------------------------------------------------------------------------------------------------- glTF write
def _pad(b, n=4, fill=b"\x00"):
    return b + fill * ((-len(b)) % n)


def _image_bytes(path, max_px):
    from PIL import Image
    import io
    im = Image.open(path)
    if max(im.size) > max_px:
        s = max_px / max(im.size)
        im = im.resize((max(1, round(im.size[0] * s)), max(1, round(im.size[1] * s))), Image.LANCZOS)
    buf = io.BytesIO()
    if path.lower().endswith(".png"):
        im.save(buf, "PNG"); return buf.getvalue(), "image/png", im
    im.convert("RGB").save(buf, "JPEG", quality=86, optimize=True, progressive=False)
    return buf.getvalue(), "image/jpeg", im


def write_glb(root, mats, path, extras=None, max_tex=2048):
    blob = bytearray(); views = []; accessors = []

    def view(data, target=None):
        off = len(blob); blob.extend(_pad(bytes(data)))
        v = dict(buffer=0, byteOffset=off, byteLength=len(data))
        if target:
            v["target"] = target
        views.append(v); return len(views) - 1

    def acc(arr, ctype, typ, target=None, minmax=False):
        a = np.ascontiguousarray(arr)
        d = dict(bufferView=view(a.tobytes(), target), componentType=ctype, count=int(len(a)), type=typ)
        if minmax:
            d["min"] = a.min(0).astype(float).tolist(); d["max"] = a.max(0).astype(float).tolist()
        accessors.append(d); return len(accessors) - 1

    mat_index, gmats, textures, images, ext_used = {}, [], [], [], set()
    tex_cache = {}

    def texture(p):
        if p in tex_cache:
            return tex_cache[p]
        data, mime, _ = _image_bytes(p, max_tex)
        images.append(dict(bufferView=view(data), mimeType=mime, name=os.path.basename(p)))
        textures.append(dict(source=len(images) - 1, sampler=0))
        tex_cache[p] = len(textures) - 1
        return tex_cache[p]

    def material(name):
        if name in mat_index:
            return mat_index[name]
        m = mats[name]
        g = dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[*map(float, np.clip(m.get("base", [0.7] * 3), 0, 1)), float(m.get("opacity", 1))],
                                                     metallicFactor=float(m.get("metallic", 0)), roughnessFactor=float(m.get("roughness", 0.6))))
        em = np.asarray(m.get("emissive", np.zeros(3)), float)
        if m.get("unlit"):
            ext_used.add("KHR_materials_unlit"); g["extensions"] = {"KHR_materials_unlit": {}}
            g["pbrMetallicRoughness"]["baseColorFactor"] = [*map(float, np.clip(em if em.max() > 0 else [1, 1, 1], 0, 1)), float(m.get("opacity", 1))]
            tex = m.get("emis_tex") or m.get("base_tex")
            if tex:
                g["pbrMetallicRoughness"]["baseColorTexture"] = dict(index=texture(tex))
        else:
            if em.max() > 0:
                g["emissiveFactor"] = list(map(float, np.clip(em, 0, 1)))
            if m.get("strength", 1) != 1:
                ext_used.add("KHR_materials_emissive_strength")
                g.setdefault("extensions", {})["KHR_materials_emissive_strength"] = dict(emissiveStrength=float(m["strength"]))
            if m.get("base_tex"):
                g["pbrMetallicRoughness"]["baseColorTexture"] = dict(index=texture(m["base_tex"]))
            if m.get("emis_tex"):
                g["emissiveTexture"] = dict(index=texture(m["emis_tex"])); g.setdefault("emissiveFactor", [1, 1, 1])
        if m.get("opacity", 1) < 1:
            g["alphaMode"] = "BLEND"
        if m.get("double") or m.get("opacity", 1) < 1:
            g["doubleSided"] = True
        gmats.append(g); mat_index[name] = len(gmats) - 1
        return mat_index[name]

    meshes, nodes, anims_ch, anims_s = [], [], [], []

    def emit(n):
        idx = len(nodes); nodes.append(None)
        gn = dict(name=n["name"])
        if any(n["t"]):
            gn["translation"] = list(n["t"])
        if tuple(n["r"]) != (0, 0, 0, 1):
            gn["rotation"] = list(n["r"])
        if n["prims"]:
            prims = []
            for p in n["prims"]:
                attrs = dict(POSITION=acc(p["P"].astype(np.float32), 5126, "VEC3", 34962, True),
                             NORMAL=acc(p["N"].astype(np.float32), 5126, "VEC3", 34962))
                if p.get("UV") is not None:
                    uv = p["UV"].astype(np.float32).copy(); uv[:, 1] = 1 - uv[:, 1]     # X3D/USD v-up -> glTF v-down
                    attrs["TEXCOORD_0"] = acc(uv, 5126, "VEC2", 34962)
                if p.get("C") is not None:
                    attrs["COLOR_0"] = acc(p["C"].astype(np.float32), 5126, "VEC3", 34962)
                ind = p["F"].reshape(-1).astype(np.uint32)
                prims.append(dict(attributes=attrs, indices=acc(ind, 5125, "SCALAR", 34963), material=material(p["mat"])))
            meshes.append(dict(name=n["name"], primitives=prims)); gn["mesh"] = len(meshes) - 1
        if n.get("spin"):
            sp = n["spin"]; steps = 8
            times = np.linspace(0, sp["period"], steps + 1).astype(np.float32)
            ax = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[sp["axis"]]
            base = np.array(n["r"])
            qs = []
            for t in times:
                q = axis_angle_quat(ax, sp["sign"] * 2 * math.pi * t / sp["period"])
                qs.append(quat_mul(base, q))
            si = len(anims_s)
            anims_s.append(dict(input=acc(times.reshape(-1, 1), 5126, "SCALAR", None, True), output=acc(np.array(qs, np.float32), 5126, "VEC4"), interpolation="LINEAR"))
            anims_ch.append(dict(sampler=si, target=dict(node=idx, path="rotation")))
        kids = [emit(c) for c in n["children"]]
        if kids:
            gn["children"] = kids
        nodes[idx] = gn
        return idx

    top = emit(root)
    gltf = dict(asset=dict(version="2.0", generator="town-square-wonders bakelib.py"), scene=0, scenes=[dict(nodes=[top])],
                nodes=nodes, meshes=meshes, materials=gmats, accessors=accessors, bufferViews=views,
                buffers=[dict(byteLength=len(blob))])
    if textures:
        gltf["textures"] = textures; gltf["images"] = images
        gltf["samplers"] = [dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)]
    if anims_ch:
        gltf["animations"] = [dict(name="spin", channels=anims_ch, samplers=anims_s)]
    if ext_used:
        gltf["extensionsUsed"] = sorted(ext_used)
    if extras:
        gltf["asset"]["extras"] = extras
    js = _pad(json.dumps(gltf, separators=(",", ":")).encode(), 4, b" ")
    bin_ = _pad(bytes(blob))
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A)); fh.write(js)
        fh.write(struct.pack("<II", len(bin_), 0x004E4942)); fh.write(bin_)


def quat_mul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


# --------------------------------------------------------------------------------------------------- USDZ write
def _usd_name(s):
    import re
    s = re.sub(r"[^A-Za-z0-9_]", "_", s)
    return s if s and not s[0].isdigit() else "_" + s


def write_usdz(root, mats, path, scale=1.0, max_tex=2048, fps=24):
    from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt, UsdUtils
    tmp = tempfile.mkdtemp()
    usdc = os.path.join(tmp, "scene.usdc")
    st = Usd.Stage.CreateNew(usdc)
    UsdGeom.SetStageUpAxis(st, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(st, 1.0)
    rname = "/" + _usd_name(root["name"])
    top = UsdGeom.Xform.Define(st, rname)
    st.SetDefaultPrim(top.GetPrim())
    Usd.ModelAPI(top).SetKind("component")
    if scale != 1.0:
        top.AddScaleOp().Set(Gf.Vec3f(scale, scale, scale))
    UsdGeom.Scope.Define(st, rname + "/Looks")
    made, tex_files, max_t = {}, {}, [0.0]

    def tex_file(p):
        if p in tex_files:
            return tex_files[p]
        data, mime, im = _image_bytes(p, max_tex)
        fn = "tex_%d%s" % (len(tex_files), ".png" if mime == "image/png" else ".jpg")
        with open(os.path.join(tmp, fn), "wb") as fh:
            fh.write(data)
        tex_files[p] = fn
        return fn

    def material(name):
        if name in made:
            return made[name]
        m = mats[name]
        mp = UsdShade.Material.Define(st, f"{rname}/Looks/{_usd_name(name)}")
        sh = UsdShade.Shader.Define(st, f"{rname}/Looks/{_usd_name(name)}/PBR")
        sh.CreateIdAttr("UsdPreviewSurface")
        base = np.clip(np.asarray(m.get("base", [0.7] * 3), float), 0, 1)
        em = np.clip(np.asarray(m.get("emissive", np.zeros(3)), float) * float(m.get("strength", 1)), 0, 1)
        tex = None
        if m.get("unlit"):
            base = np.zeros(3); em = em if em.max() > 0 else np.ones(3); tex = m.get("emis_tex") or m.get("base_tex")
            sh.CreateInput("roughness", Sdf.ValueTypeNames.Float).Set(1.0)
            sh.CreateInput("metallic", Sdf.ValueTypeNames.Float).Set(0.0)
            sh.CreateInput("specularColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(0, 0, 0))
            sh.CreateInput("useSpecularWorkflow", Sdf.ValueTypeNames.Int).Set(1)
        else:
            sh.CreateInput("metallic", Sdf.ValueTypeNames.Float).Set(float(m.get("metallic", 0)))
            sh.CreateInput("roughness", Sdf.ValueTypeNames.Float).Set(float(m.get("roughness", 0.6)))
            sh.CreateInput("useSpecularWorkflow", Sdf.ValueTypeNames.Int).Set(0)
        sh.CreateInput("diffuseColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, base)))
        sh.CreateInput("opacity", Sdf.ValueTypeNames.Float).Set(float(m.get("opacity", 1)))
        if tex or m.get("base_tex"):
            rd = UsdShade.Shader.Define(st, f"{rname}/Looks/{_usd_name(name)}/st")
            rd.CreateIdAttr("UsdPrimvarReader_float2"); rd.CreateInput("varname", Sdf.ValueTypeNames.Token).Set("st")
            rd.CreateOutput("result", Sdf.ValueTypeNames.Float2)
            tx = UsdShade.Shader.Define(st, f"{rname}/Looks/{_usd_name(name)}/tex")
            tx.CreateIdAttr("UsdUVTexture")
            tx.CreateInput("file", Sdf.ValueTypeNames.Asset).Set(Sdf.AssetPath(tex_file(tex or m["base_tex"])))
            tx.CreateInput("st", Sdf.ValueTypeNames.Float2).ConnectToSource(rd.ConnectableAPI(), "result")
            tx.CreateInput("wrapS", Sdf.ValueTypeNames.Token).Set("clamp"); tx.CreateInput("wrapT", Sdf.ValueTypeNames.Token).Set("clamp")
            tx.CreateInput("sourceColorSpace", Sdf.ValueTypeNames.Token).Set("sRGB")
            tx.CreateOutput("rgb", Sdf.ValueTypeNames.Float3)
            sh.CreateInput("emissiveColor" if tex else "diffuseColor", Sdf.ValueTypeNames.Color3f).ConnectToSource(tx.ConnectableAPI(), "rgb")
            if not tex:
                sh.CreateInput("emissiveColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, em)))
        else:
            sh.CreateInput("emissiveColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, em)))
        sh.CreateOutput("surface", Sdf.ValueTypeNames.Token)
        mp.CreateSurfaceOutput().ConnectToSource(sh.ConnectableAPI(), "surface")
        made[name] = mp
        return mp

    def emit(n, parent):
        p = parent + "/" + _usd_name(n["name"])
        x = UsdGeom.Xform.Define(st, p)
        if any(n["t"]):
            x.AddTranslateOp().Set(Gf.Vec3d(*n["t"]))
        if tuple(n["r"]) != (0, 0, 0, 1):
            qx, qy, qz, qw = n["r"]
            x.AddOrientOp().Set(Gf.Quatf(qw, qx, qy, qz))
        if n.get("spin"):
            sp = n["spin"]
            op = {"x": x.AddRotateXOp, "y": x.AddRotateYOp, "z": x.AddRotateZOp}[sp["axis"]](opSuffix="spin")
            end = sp["period"] * fps
            op.Set(0.0, 0.0); op.Set(float(sp["sign"] * 360.0), end)
            max_t[0] = max(max_t[0], end)
        for i, pr in enumerate(n["prims"]):
            mesh = UsdGeom.Mesh.Define(st, f"{p}/{_usd_name(pr['mat'])}_{i}")
            P = pr["P"].astype(np.float32)
            mesh.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(P))
            mesh.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(pr["F"]), 3, dtype=np.int32)))
            mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(pr["F"].reshape(-1).astype(np.int32)))
            mesh.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(pr["N"].astype(np.float32)))
            mesh.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
            mesh.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
            m = mats[pr["mat"]]
            mesh.CreateDoubleSidedAttr(bool(m.get("double") or m.get("opacity", 1) < 1))
            mesh.CreateExtentAttr(Vt.Vec3fArray([Gf.Vec3f(*map(float, P.min(0))), Gf.Vec3f(*map(float, P.max(0)))]))
            if pr.get("UV") is not None:
                pv = UsdGeom.PrimvarsAPI(mesh).CreatePrimvar("st", Sdf.ValueTypeNames.TexCoord2fArray, UsdGeom.Tokens.vertex)
                pv.Set(Vt.Vec2fArray.FromNumpy(pr["UV"].astype(np.float32)))
            UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(material(pr["mat"]))
        for c in n["children"]:
            emit(c, p)

    holder = dict(root); holder["name"] = "Geom"       # the landmark's own tree sits under /<Name>/Geom
    emit(holder, rname)
    if max_t[0] > 0:
        st.SetStartTimeCode(0); st.SetEndTimeCode(max_t[0]); st.SetTimeCodesPerSecond(fps); st.SetFramesPerSecond(fps)
    st.GetRootLayer().Save()
    if os.path.exists(path):
        os.remove(path)
    cwd = os.getcwd()
    os.chdir(tmp)
    try:
        ok = UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath("scene.usdc"), path)
    finally:
        os.chdir(cwd)
    shutil.rmtree(tmp, ignore_errors=True)
    return ok
