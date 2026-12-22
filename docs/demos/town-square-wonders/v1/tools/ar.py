#!/usr/bin/env python3
"""Packages the iPhone Quick Look files:  python3 tools/ar.py <folder of per-wonder .usdz> <assets folder>
  <id>.usdz        life size, metres
  <id>-table.usdz  the same model at a round tabletop scale, centred and standing on y = 0
  fair-table.usdz  all six in the fair's layout, 1:2500
Every file is one binary layer (.usdc first in the package, no external layers), which is what ARKit asks for. The placement
sits in a single matrix on /AR that is always stored as raw doubles, so the web page can change it in place (src/quicklook.js)."""
import math, os, shutil, sys, tempfile, zipfile
from pxr import Gf, Sdf, Usd, UsdGeom, UsdShade, UsdUtils
E = 1 + 2 ** -30                    # not a small integer, so USD never inlines or shortens the matrix
TABLE = dict(eiffel=600, ferris=500, geosphere=100, pantheon=150, giza=1200, bridge=2500)
FAIR = dict(eiffel=(0, 0), ferris=(480, 180), geosphere=(-300, -120), pantheon=(260, -170), giza=(-700, 380), bridge=(0, 1350)); BEL = (0, -420)
def matrix(k, yaw=0, t=(0, 0, 0)):
    c, s = math.cos(yaw) * k * E, math.sin(yaw) * k * E
    return Gf.Matrix4d(c, 0, -s, 0, 0, k * E, 0, 0, s, 0, c, 0, *t, 1)
def bounds(st, path='/'):
    return UsdGeom.BBoxCache(0, ['default', 'render']).ComputeWorldBound(st.GetPrimAtPath(path) if path != '/' else st.GetPseudoRoot()).ComputeAlignedRange()
def package(parts, out, root):      # parts: [(id, folder, matrix)], root: matrix or function(bounds) -> matrix
    st = Usd.Stage.CreateInMemory(); UsdGeom.SetStageUpAxis(st, 'Y'); UsdGeom.SetStageMetersPerUnit(st, 1)
    top = UsdGeom.Xform.Define(st, '/AR'); st.SetDefaultPrim(top.GetPrim()); Usd.ModelAPI(top).SetKind('component'); end = 0
    for i, d, m in parts:
        src = Usd.Stage.Open(d + '/scene.usdc'); end = max(end, src.GetEndTimeCode())
        x = UsdGeom.Xform.Define(st, '/AR/' + i)
        if m is not None: x.AddTransformOp().Set(m)
        c = st.DefinePrim(f'/AR/{i}/Model'); c.GetReferences().AddReference(d + '/scene.usdc')
    if end: st.SetStartTimeCode(0); st.SetEndTimeCode(end); st.SetTimeCodesPerSecond(24); st.SetFramesPerSecond(24)
    top.AddTransformOp().Set(root(bounds(st)) if callable(root) else root)
    tmp = tempfile.mkdtemp(); lay = st.Flatten(); names = {}
    def fix(p):
        if not p: return p
        if p not in names: names[p] = f'./tex{len(names)}{os.path.splitext(p)[1]}'; shutil.copy(p, tmp + '/' + names[p])
        return names[p]
    UsdUtils.ModifyAssetPaths(lay, fix); lay.Export(tmp + '/scene.usdc')
    out = os.path.abspath(out); cwd = os.getcwd(); os.chdir(tmp)
    if os.path.exists(out): os.remove(out)
    ok = UsdUtils.CreateNewARKitUsdzPackage(Sdf.AssetPath('scene.usdc'), out); os.chdir(cwd); shutil.rmtree(tmp)
    s = Usd.Stage.Open(out); b = bounds(s)
    for p in s.Traverse():
        if p.IsA(UsdGeom.Mesh): assert UsdShade.MaterialBindingAPI(p).ComputeBoundMaterial()[0], p.GetPath()
    dep = UsdUtils.ComputeAllDependencies(Sdf.AssetPath(out)); assert not dep[2], dep[2]
    z = zipfile.ZipFile(out).namelist(); assert z[0].endswith('.usdc') and sum(n.endswith(('.usdc', '.usda', '.usd')) for n in z) == 1, z
    print(os.path.basename(out), ok, f'{os.path.getsize(out)/1e6:.2f} MB', 'size', [round(v, 3) for v in b.GetSize()], 'floor', round(b.GetMin()[1], 4), 'end', s.GetEndTimeCode()); assert ok
def table(n):
    def f(b): k = 1 / n; lo, hi = b.GetMin(), b.GetMax(); return matrix(k, 0, (-(lo[0] + hi[0]) / 2 * k, -lo[1] * k, -(lo[2] + hi[2]) / 2 * k))
    return f
if __name__ == '__main__':
    src, dst = map(os.path.abspath, sys.argv[1:3]); T = tempfile.mkdtemp(); D = {}
    for i in TABLE:
        D[i] = f'{T}/{i}'; zipfile.ZipFile(f'{src}/{i}.usdz').extractall(D[i])
        package([(i, D[i], None)], f'{dst}/{i}.usdz', lambda b: matrix(1, 0, (0, -b.GetMin()[1], 0))); package([(i, D[i], None)], f'{dst}/{i}-table.usdz', table(TABLE[i]))
    parts = [(i, D[i], matrix(1, math.atan2(BEL[0] - e, n - BEL[1]), (e, 0, -n))) for i, (e, n) in FAIR.items()]
    package(parts, f'{dst}/fair-table.usdz', table(2500)); shutil.rmtree(T)
