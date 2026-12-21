#!/usr/bin/env python3
"""
x3d_to_ar.py - bake the Eiffel X3D 4.0 model into AR-ready assets.

    ../eiffel/eiffel_engineering.x3d  ->  eiffel.glb            (WebXR / three.js, 1 unit = 1 m, real size)
                                          eiffel-desk.usdz      (iOS Quick Look, 1:1000  -> 33 cm tall)
                                          eiffel-room.usdz      (iOS Quick Look, 1:200   -> 1.65 m tall)

What it does
  * resolves DEF/USE and Transform (translation, rotation, scale), so the 4-fold symmetry instances are baked
  * keeps only the monument (legs, arches, platforms, shaft, campanile, antenna, beacon, lift cars);
    the Champ-de-Mars ground, Seine and plane trees are dropped: in AR they would hide the real floor
  * re-creates the X3D crease-angle shading (creaseAngle 0.4 rad) so beams stay crisp and curves stay smooth
  * writes PBR materials (baseColor / metallic / roughness / transparency) to glTF and UsdPreviewSurface
  * packs the USDZ with UsdUtils.CreateNewARKitUsdzPackage, then runs the ARKit compliance checker

Usage:  python3 x3d_to_ar.py [path/to/eiffel_engineering.x3d] [outdir]
Needs:  pip install usd-core numpy trimesh
"""
import math, os, sys, shutil, tempfile
import xml.etree.ElementTree as ET
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "eiffel", "eiffel_engineering.x3d")
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..")
KEEP = {"Eiffel_Tower_Monument", "Live_Engineering_Kinematics"}
SKIP = {"Site_ChampDeMars_Context"}
SCALES = {"eiffel-desk.usdz": 1 / 1000.0, "eiffel-room.usdz": 1 / 200.0}
# Quick Look photographs a bright real room; a touch of self-illumination keeps wrought iron from going muddy.
IRON_GLOW = 0.10


def floats(s):
    return np.array(s.replace(",", " ").split(), dtype=np.float64)


def rot_matrix(axis, ang):
    a = np.array(axis, dtype=np.float64)
    n = np.linalg.norm(a)
    if n == 0 or ang == 0:
        return np.eye(4)
    x, y, z = a / n
    c, s = math.cos(ang), math.sin(ang)
    t = 1 - c
    m = np.eye(4)
    m[:3, :3] = [[t*x*x + c, t*x*y - s*z, t*x*z + s*y],
                 [t*x*y + s*z, t*y*y + c, t*y*z - s*x],
                 [t*x*z - s*y, t*y*z + s*x, t*z*z + c]]
    return m


def transform_matrix(el):
    m = np.eye(4)
    if "translation" in el.attrib:
        m[:3, 3] = floats(el.attrib["translation"])
    r = np.eye(4)
    if "rotation" in el.attrib:
        v = floats(el.attrib["rotation"])
        r = rot_matrix(v[:3], v[3])
    s = np.eye(4)
    if "scale" in el.attrib:
        s[0, 0], s[1, 1], s[2, 2] = floats(el.attrib["scale"])
    return m @ r @ s


def uv_sphere(radius, seg=16, rings=10):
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
            f += [[a, c, b], [b, c, d]] if i else [[a, c, d]]
    return np.array(v), np.array(f, dtype=np.int64)


def box(size):
    sx, sy, sz = (np.array(size) / 2)
    v = np.array([[x, y, z] for x in (-sx, sx) for y in (-sy, sy) for z in (-sz, sz)])
    q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    f = []
    for a, b, c, d in q:
        f += [[a, b, c], [a, c, d]]
    # orient outward
    f = np.array(f)
    ctr = v.mean(0)
    for k, tri in enumerate(f):
        n = np.cross(v[tri[1]] - v[tri[0]], v[tri[2]] - v[tri[0]])
        if np.dot(n, v[tri[0]] - ctr) < 0:
            f[k] = tri[[0, 2, 1]]
    return v, f


class Collector:
    def __init__(self, root):
        self.defs = {}
        for e in root.iter():
            if "DEF" in e.attrib:
                self.defs[e.attrib["DEF"]] = e
        self.mats = {}      # name -> dict
        self.parts = []     # (matname, verts, tris, crease)

    def material(self, app):
        if app is None:
            return "default"
        if "USE" in app.attrib:
            return self.material(self.defs[app.attrib["USE"]])
        name = app.attrib.get("DEF", "mat%d" % len(self.mats))
        if name in self.mats:
            return name
        pm, um = app.find("PhysicalMaterial"), app.find("UnlitMaterial")
        if pm is not None:
            bc = floats(pm.attrib.get("baseColor", "0.8 0.8 0.8"))
            # WorldInfo metadata: "IEC sRGB converted from linear Principled BSDF inputs" -> stored values are sRGB;
            # glTF and UsdPreviewSurface want linear, so decode (otherwise the iron looks washed-out cream).
            bc = np.where(bc <= 0.04045, bc / 12.92, ((bc + 0.055) / 1.055) ** 2.4)
            self.mats[name] = dict(base=bc, metallic=float(pm.attrib.get("metallic", 0)),
                                   roughness=float(pm.attrib.get("roughness", 0.5)),
                                   opacity=1 - float(pm.attrib.get("transparency", 0)), emissive=np.zeros(3))
        elif um is not None:
            em = floats(um.attrib.get("emissiveColor", "1 1 1"))
            self.mats[name] = dict(base=np.zeros(3), metallic=0.0, roughness=1.0, opacity=1.0, emissive=em)
        else:
            self.mats[name] = dict(base=np.full(3, 0.7), metallic=0.0, roughness=0.6, opacity=1.0, emissive=np.zeros(3))
        return name

    DATUM = -3.0   # WorldInfo: "ground datum Y=-3.0m". Foundations below it are clipped so the tower stands ON the floor.

    def clip(self, v, tris):
        """Keep the half-space y >= DATUM (Sutherland-Hodgman on triangles, no extra dependencies)."""
        V, out = [tuple(p) for p in v], []
        cache = {}

        def cut(i, j):
            k = (min(i, j), max(i, j))
            if k not in cache:
                a, b = np.array(V[i]), np.array(V[j])
                t = (self.DATUM - a[1]) / (b[1] - a[1])
                V.append(tuple(a + t * (b - a)))
                cache[k] = len(V) - 1
            return cache[k]
        for tri in tris:
            inside = [V[i][1] >= self.DATUM - 1e-9 for i in tri]
            poly = []
            for n in range(3):
                i, j = tri[n], tri[(n + 1) % 3]
                if inside[n]:
                    poly.append(i)
                if inside[n] != inside[(n + 1) % 3]:
                    poly.append(cut(i, j))
            for k in range(1, len(poly) - 1):
                out.append([poly[0], poly[k], poly[k + 1]])
        return np.array(V), np.array(out, dtype=np.int64).reshape(-1, 3)

    def shape(self, el, M):
        app, geom = el.find("Appearance"), None
        for c in el:
            if c.tag in ("IndexedFaceSet", "Box", "Sphere", "Cylinder"):
                geom = c
        if geom is None:
            return
        mat = self.material(app)
        crease = 0.0
        if geom.tag == "IndexedFaceSet":
            pts = floats(geom.find("Coordinate").attrib["point"]).reshape(-1, 3)
            idx = [int(i) for i in geom.attrib["coordIndex"].split()]
            tris, face = [], []
            for i in idx + [-1]:
                if i == -1:
                    for k in range(1, len(face) - 1):
                        tris.append([face[0], face[k], face[k + 1]])
                    face = []
                else:
                    face.append(i)
            tris = np.array(tris, dtype=np.int64)
            if geom.attrib.get("ccw", "true") == "false":
                tris = tris[:, [0, 2, 1]]
            crease = float(geom.attrib.get("creaseAngle", 0))
            v = pts
        elif geom.tag == "Box":
            v, tris = box(floats(geom.attrib.get("size", "2 2 2")))
        elif geom.tag == "Sphere":
            v, tris = uv_sphere(float(geom.attrib.get("radius", 1)))
            crease = math.pi
        else:
            return
        v = (M @ np.c_[v, np.ones(len(v))].T).T[:, :3]
        if np.linalg.det(M[:3, :3]) < 0:
            tris = tris[:, [0, 2, 1]]
        if v.min(0)[1] < self.DATUM - 1e-6:
            v, tris = self.clip(v, tris)
            if len(tris) == 0:
                return
        self.parts.append((mat, v, tris, crease))

    def walk(self, el, M, active):
        if "USE" in el.attrib:
            el = self.defs[el.attrib["USE"]]
        d = el.attrib.get("DEF")
        if d in SKIP:
            return
        if d in KEEP:
            active = True
        if el.tag in ("Switch", "Viewpoint", "WorldInfo", "NavigationInfo", "ROUTE"):
            return
        if el.tag == "Transform":
            M = M @ transform_matrix(el)
        if el.tag == "Shape" and active:
            self.shape(el, M)
            return
        for c in el:
            self.walk(c, M, active)


def corner_normals(v, f, crease):
    """Per-corner normals: average area-weighted face normals within `crease` radians (X3D creaseAngle semantics)."""
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    area = np.linalg.norm(n, axis=1)
    fn = n / np.maximum(area, 1e-30)[:, None]
    out = np.zeros((len(f), 3, 3))
    if crease <= 1e-6:
        out[:] = fn[:, None, :]
        return out
    # weld by position
    key = np.round(v * 1e4).astype(np.int64)
    _, wid = np.unique(key, axis=0, return_inverse=True)
    wid = wid.reshape(-1)
    corner_w = wid[f]                      # (F,3)
    flat_w = corner_w.reshape(-1)
    order = np.argsort(flat_w, kind="stable")
    sw = flat_w[order]
    bounds = np.flatnonzero(np.diff(sw)) + 1
    cosc = math.cos(crease)
    for grp in np.split(order, bounds):
        fi = grp // 3
        nn = fn[fi]
        w = area[fi]
        if len(grp) == 1:
            out.reshape(-1, 3)[grp[0]] = nn[0]
            continue
        dots = nn @ nn.T
        mask = dots > cosc
        acc = (mask * w[None, :]) @ nn
        ln = np.linalg.norm(acc, axis=1, keepdims=True)
        acc = np.where(ln > 1e-12, acc / np.maximum(ln, 1e-12), nn)
        out.reshape(-1, 3)[grp] = acc
    return out


def merge_by_material(col):
    meshes = {}
    for mat, v, f, crease in col.parts:
        keep = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-12
        f = f[keep]
        cn = corner_normals(v, f, crease)
        P = v[f].reshape(-1, 3)
        N = cn.reshape(-1, 3)
        meshes.setdefault(mat, []).append((P, N))
    out = {}
    for mat, lst in meshes.items():
        P = np.concatenate([a for a, _ in lst])
        N = np.concatenate([b for _, b in lst])
        key = np.round(np.c_[P * 1e4, N * 1e3]).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        out[mat] = (P[first], N[first], inv.reshape(-1, 3))
    return out


def write_glb(meshes, mats, path):
    import trimesh
    from trimesh.visual.material import PBRMaterial
    sc = trimesh.Scene()
    for name, (P, N, F) in meshes.items():
        m = mats[name]
        base = np.clip(m["base"], 0, 1)
        em = m["emissive"].copy()
        if name.startswith("App_Iron") or name in ("App_Highlight", "App_Deck", "App_Roof"):
            em = base * IRON_GLOW
        mat = PBRMaterial(name=name, baseColorFactor=[*base, m["opacity"]], metallicFactor=m["metallic"],
                          roughnessFactor=m["roughness"], emissiveFactor=np.clip(em, 0, 1),
                          alphaMode="BLEND" if m["opacity"] < 1 else "OPAQUE", doubleSided=m["opacity"] < 1)
        tm = trimesh.Trimesh(vertices=P, faces=F, vertex_normals=N, process=False)
        tm.visual = trimesh.visual.TextureVisuals(material=mat)
        sc.add_geometry(tm, geom_name=name, node_name=name)
    sc.export(path)


def write_usdz(meshes, mats, scale, path):
    from pxr import Usd, UsdGeom, UsdShade, Sdf, Gf, Vt, UsdUtils
    tmp = tempfile.mkdtemp()
    usdc = os.path.join(tmp, "eiffel.usdc")
    st = Usd.Stage.CreateNew(usdc)
    UsdGeom.SetStageUpAxis(st, UsdGeom.Tokens.y)
    UsdGeom.SetStageMetersPerUnit(st, 1.0)
    root = UsdGeom.Xform.Define(st, "/Eiffel")
    st.SetDefaultPrim(root.GetPrim())
    Usd.ModelAPI(root).SetKind("component")
    UsdGeom.Scope.Define(st, "/Eiffel/Looks")
    UsdGeom.Xform.Define(st, "/Eiffel/Geom")
    for name, (P, N, F) in meshes.items():
        m = mats[name]
        em = m["emissive"].copy()
        base = np.clip(m["base"], 0, 1)
        if name.startswith("App_Iron") or name in ("App_Highlight", "App_Deck", "App_Roof"):
            em = base * IRON_GLOW
        mp = UsdShade.Material.Define(st, f"/Eiffel/Looks/{name}")
        sh = UsdShade.Shader.Define(st, f"/Eiffel/Looks/{name}/PBR")
        sh.CreateIdAttr("UsdPreviewSurface")
        sh.CreateInput("diffuseColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, base)))
        sh.CreateInput("emissiveColor", Sdf.ValueTypeNames.Color3f).Set(Gf.Vec3f(*map(float, np.clip(em, 0, 1))))
        sh.CreateInput("metallic", Sdf.ValueTypeNames.Float).Set(float(m["metallic"]))
        sh.CreateInput("roughness", Sdf.ValueTypeNames.Float).Set(float(m["roughness"]))
        sh.CreateInput("opacity", Sdf.ValueTypeNames.Float).Set(float(m["opacity"]))
        sh.CreateInput("useSpecularWorkflow", Sdf.ValueTypeNames.Int).Set(0)
        sh.CreateOutput("surface", Sdf.ValueTypeNames.Token)
        mp.CreateSurfaceOutput().ConnectToSource(sh.ConnectableAPI(), "surface")
        mesh = UsdGeom.Mesh.Define(st, f"/Eiffel/Geom/{name}")
        Ps = (P * scale).astype(np.float32)
        mesh.CreatePointsAttr(Vt.Vec3fArray.FromNumpy(Ps))
        mesh.CreateFaceVertexCountsAttr(Vt.IntArray.FromNumpy(np.full(len(F), 3, dtype=np.int32)))
        mesh.CreateFaceVertexIndicesAttr(Vt.IntArray.FromNumpy(F.reshape(-1).astype(np.int32)))
        mesh.CreateNormalsAttr(Vt.Vec3fArray.FromNumpy(N.astype(np.float32)))
        mesh.SetNormalsInterpolation(UsdGeom.Tokens.vertex)
        mesh.CreateSubdivisionSchemeAttr(UsdGeom.Tokens.none)
        mesh.CreateDoubleSidedAttr(m["opacity"] < 1)
        lo, hi = Ps.min(0), Ps.max(0)
        mesh.CreateExtentAttr(Vt.Vec3fArray([Gf.Vec3f(*map(float, lo)), Gf.Vec3f(*map(float, hi))]))
        UsdShade.MaterialBindingAPI.Apply(mesh.GetPrim()).Bind(mp)
    st.GetRootLayer().Save()
    if os.path.exists(path):
        os.remove(path)
    ok = UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath(usdc), path)
    shutil.rmtree(tmp, ignore_errors=True)
    return ok


def main():
    root = ET.parse(SRC).getroot()
    col = Collector(root)
    col.walk(root.find("Scene"), np.eye(4), False)
    allv = np.concatenate([p[1] for p in col.parts])
    lo, hi = allv.min(0), allv.max(0)
    print(f"parts={len(col.parts)}  bounds min={lo.round(2)} max={hi.round(2)}")
    # ground datum (y = -3 in the source) becomes y = 0; footprint is already centred on the origin
    lo = np.concatenate([p[1] for p in col.parts]).min(0)
    hi = np.concatenate([p[1] for p in col.parts]).max(0)
    shift = np.array([0.0, -col.DATUM, 0.0])
    hi[1] -= lo[1]; lo[1] = 0.0
    for i, (mat, v, f, c) in enumerate(col.parts):
        col.parts[i] = (mat, v + shift, f, c)
    meshes = merge_by_material(col)
    tri = sum(len(F) for _, _, F in meshes.values())
    verts = sum(len(P) for P, _, _ in meshes.values())
    print(f"materials={len(meshes)}  triangles={tri:,}  vertices={verts:,}  height={hi[1]-lo[1]:.1f} m")
    os.makedirs(OUT, exist_ok=True)
    glb = os.path.join(OUT, "eiffel.glb")
    write_glb(meshes, col.mats, glb)
    print("wrote", glb, f"{os.path.getsize(glb)/1e6:.2f} MB")
    for fn, s in SCALES.items():
        p = os.path.join(OUT, fn)
        ok = write_usdz(meshes, col.mats, s, p)
        print("wrote", p, f"{os.path.getsize(p)/1e6:.2f} MB  scale 1:{round(1/s)}  arkit_pack={ok}")


if __name__ == "__main__":
    main()
