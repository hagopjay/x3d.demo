#!/usr/bin/env python3
"""build_ground.py: turn the Drillfield 0.25 m Google Solar DSM + orthophoto into a 3D Tiles 1.1 ground layer.

Source (already in x3d.demo, academic non-commercial proof of concept, "Imagery and data: Google"):
  docs/demos/gobbler-worlds-within/v1/data/worlds/drillfield/drillfield.x3d   ElevationGrid 401 x 301 at 1 m
  docs/demos/gobbler-worlds-within/v1/data/worlds/drillfield/drillfield-rgb.jpg 1600 x 1200 (0.25 m)

Two facts measured here, not assumed:

1. Orientation. ElevationGrid row 0 is the north edge (z = -150 in a Y-up, -Z-north scene), and the
   JPEG is stored south-up, so X3D's default ElevationGrid texture mapping (t = 0 at row 0) is right.
   Checked two ways: the DSM gradient correlates with the image gradient only when the image is
   flipped (0.30 vs 0.01), and the flipped image matches the geotiling z15 Google tiles (0.87 vs 0.15).

2. Horizontal registration. The gobbler scene assumed the grid centre sits at the Burruss anchor
   (37.2284, -80.4234). Cross-correlating the north-up photo against the z15 Web Mercator mosaic
   (3.80 m per pixel, sub-pixel parabolic peak) puts the grid centre 59.2 m east and 1.5 m north of
   it (peak 0.87). That offset is applied, so the photo lands on the region imagery. Uncertainty is
   about one z15 pixel (4 m).

Heights: the scene stores heights relative to 617 m above sea level; ellipsoidal = ASL + N with
N = -32.6 m (EGM geoid near Blacksburg, as in geotiling build.py). The building clamp in the page
then sits the IFC model on whatever ground layer is on.

Output: data/ground/drillfield.glb + tileset.json (bare earth at 2 m, photo draped: the default),
data/ground/drillfield-dsm.glb + tileset-dsm.json (the 1 m surface model, trees and roofs standing),
data/ground/drillfield.jpg (the north-up photo for X3D ImageTexture), data/receipts/ground-receipt.json.

Usage: python3 -I tools/build_ground.py DRILLFIELD_DIR GEOTILING_DIR OUT_DIR
"""
import hashlib
import io
import json
import math
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_range import enu_to_ecef  # noqa: E402

ANCHOR = (37.2284, -80.4234)
ASL0, NG = 617.0, -32.6
SKIRT = 6.0


def read_dsm(x3d):
    s = x3d.read_text(encoding="utf8")
    i = s.find("<ElevationGrid DEF='DSM'")
    head = s[i:i + 300]
    nx = int(head.split("xDimension='")[1].split("'")[0]); nz = int(head.split("zDimension='")[1].split("'")[0])
    k = s.find("height='", i); e = s.find("'", k + 8)
    return np.array(s[k + 8:e].split(), dtype=np.float64).reshape(nz, nx)  # row 0 = north


def _filt(a, w, fn):
    """Separable min or max filter, window w (odd), edges padded by replication."""
    from numpy.lib.stride_tricks import sliding_window_view as sw
    r = w // 2
    a = fn(sw(np.pad(a, ((0, 0), (r, r)), mode="edge"), w, axis=1), axis=-1)
    return fn(sw(np.pad(a, ((r, r), (0, 0)), mode="edge"), w, axis=0), axis=-1)


def bare_earth(H):
    """Progressive morphological filter (Zhang et al. 2003): open with growing windows, and wherever the surface
    stands higher than the opening by more than the slope allows, take the opening. Removes trees, cars and
    buildings up to ~80 m across (Burruss Hall). The removed cells are then filled smoothly from the ground around them."""
    G = H.copy()
    for w, dh in ((5, 0.5), (11, 1.0), (21, 1.8), (41, 2.6), (81, 3.6)):
        O = _filt(_filt(G, w, np.min), w, np.max)
        m = G - O > dh
        G[m] = O[m]
    # The openings are blocky (square windows). Keep the measured surface where it is ground, and fill the rest
    # by relaxation (Laplace: each removed cell becomes the mean of its neighbours), seeded with the opening.
    off = H - G > 0.4
    Z = np.where(off, G, H)
    for _ in range(1500):
        P = np.pad(Z, 1, mode="edge")
        avg = (P[:-2, 1:-1] + P[2:, 1:-1] + P[1:-1, :-2] + P[1:-1, 2:]) / 4
        Z[off] = avg[off]
    P = np.pad(Z, 1, mode="edge")
    return sum(P[i:i + Z.shape[0], j:j + Z.shape[1]] for i in range(3) for j in range(3)) / 9


def mosaic_z15(geotiling):
    tiles = {}
    for p in (geotiling / "tex").glob("z15_*.jpg"):
        _, x, y = p.stem.split("_"); tiles[(int(x), int(y))] = p
    xs = sorted({k[0] for k in tiles}); ys = sorted({k[1] for k in tiles})
    M = np.zeros(((ys[-1] - ys[0] + 1) * 256, (xs[-1] - xs[0] + 1) * 256, 3))
    for (x, y), p in tiles.items():
        M[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = np.asarray(Image.open(p).convert("RGB"), float)
    return M, xs[0], ys[0]


def register(photo_north_up, geotiling):
    """Offset (east, north) in metres of the photo centre from ANCHOR, by correlation with the z15 mosaic."""
    M, x0t, y0t = mosaic_z15(geotiling)
    n = 2 ** 15
    lat, lon = ANCHOR
    X = (lon + 180) / 360 * n * 256 - x0t * 256
    sl = math.sin(math.radians(lat)); Y = (0.5 - math.log((1 + sl) / (1 - sl)) / (4 * math.pi)) * n * 256 - y0t * 256
    mpp = 156543.03392 * math.cos(math.radians(lat)) / n
    w, h = 400 / mpp, 300 / mpp
    d = np.asarray(photo_north_up.resize((round(w), round(h)), Image.BILINEAR), float)
    xa, ya = round(X - w / 2), round(Y - h / 2)

    def c(ox, oy):
        r = M[ya + oy:ya + oy + d.shape[0], xa + ox:xa + ox + d.shape[1]]
        return float(np.corrcoef(r.ravel(), d.ravel())[0, 1]) if r.shape == d.shape else -1.0
    best = max(((c(ox, oy), ox, oy) for oy in range(-30, 31) for ox in range(-30, 31)))
    peak, ox, oy = best
    para = lambda a, b, cc: 0.5 * (a - cc) / (a - 2 * b + cc)
    sx = ox + para(c(ox - 1, oy), peak, c(ox + 1, oy)); sy = oy + para(c(ox, oy - 1), peak, c(ox, oy + 1))
    east = (xa - (X - w / 2) + sx) * mpp; north = -(ya - (Y - h / 2) + sy) * mpp
    return dict(east_m=round(east, 2), north_m=round(north, 2), peak=round(peak, 3), at_zero=round(c(0, 0), 3), mpp=round(mpp, 3))


def offset_latlon(lat, lon, east, north):
    R = 6378137.0
    return lat + math.degrees(north / R), lon + math.degrees(east / (R * math.cos(math.radians(lat))))


def mesh(H, step=1):
    H = H[::step, ::step]
    nz, nx = H.shape
    xs = (np.arange(nx) - (nx - 1) / 2) * step; ns = ((nz - 1) / 2 - np.arange(nz)) * step   # east, north of the grid centre
    E, N = np.meshgrid(xs, ns)
    U = H.copy()
    # normals from central differences (Z-up frame), then into glTF Y-up
    gz, gx = np.gradient(U, step)      # d/drow (southward), d/dcol (eastward)
    nrm = np.dstack([-gx, gz, np.ones_like(U)])   # dU/dnorth = -gz
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    uv = np.dstack(np.meshgrid(np.arange(nx) / (nx - 1), np.arange(nz) / (nz - 1)))   # v=0 at north row = top of a north-up image
    pos = np.dstack([E, U, -N]).reshape(-1, 3)                    # glTF Y-up: (east, up, -north)
    nor = np.dstack([nrm[..., 0], nrm[..., 2], -nrm[..., 1]]).reshape(-1, 3)
    uvs = uv.reshape(-1, 2)
    idx = []
    g = np.arange(nx * nz).reshape(nz, nx)
    a, b, c, d = g[:-1, :-1].ravel(), g[:-1, 1:].ravel(), g[1:, :-1].ravel(), g[1:, 1:].ravel()
    idx = np.stack([a, c, b, b, c, d], 1).ravel()
    # skirts: the ring of edge vertices repeated SKIRT m lower, so no crack shows against the region
    ring = np.concatenate([g[0, :], g[1:, -1], g[-1, -2::-1], g[-2:0:-1, 0]])
    base = len(pos)
    low = pos[ring].copy(); low[:, 1] -= SKIRT
    pos = np.vstack([pos, low]); nor = np.vstack([nor, nor[ring]]); uvs = np.vstack([uvs, uvs[ring]])
    k = len(ring); sk = []
    for i in range(k):
        j = (i + 1) % k
        sk += [ring[i], ring[j], base + i, ring[j], base + j, base + i]
    idx = np.concatenate([idx, np.array(sk)])
    return pos.astype(np.float32), nor.astype(np.float32), uvs.astype(np.float32), idx.astype(np.uint32)


def glb(pos, nor, uvs, idx, jpg, name="drillfield"):
    parts, views, off = [], [], 0
    for arr, target in ((pos, 34962), (nor, 34962), (uvs, 34962), (idx, 34963), (jpg, None)):
        bts = arr if isinstance(arr, bytes) else arr.tobytes()
        v = dict(buffer=0, byteOffset=off, byteLength=len(bts))
        if target: v["target"] = target
        views.append(v); parts.append(bts + b"\0" * ((-len(bts)) % 4)); off += len(parts[-1])
    blob = b"".join(parts)
    g = dict(asset=dict(version="2.0", generator="geo-bim build_ground.py"), extras=dict(surface=name),
             scene=0, scenes=[dict(nodes=[0])], nodes=[dict(mesh=0, name="drillfield-dsm")],
             meshes=[dict(name="drillfield", primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, TEXCOORD_0=2), indices=3, material=0)])],
             materials=[dict(name="orthophoto", doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0, roughnessFactor=0.95))],
             samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)],
             textures=[dict(source=0, sampler=0)], images=[dict(bufferView=4, mimeType="image/jpeg")],
             buffers=[dict(byteLength=len(blob))], bufferViews=views,
             accessors=[dict(bufferView=0, componentType=5126, count=len(pos), type="VEC3", min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                        dict(bufferView=1, componentType=5126, count=len(nor), type="VEC3"),
                        dict(bufferView=2, componentType=5126, count=len(uvs), type="VEC2"),
                        dict(bufferView=3, componentType=5125, count=len(idx), type="SCALAR")])
    j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * ((-len(j)) % 4)
    return struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(j) + 8 + len(blob)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(blob), b"BIN\0") + blob


def main():
    src, geot, out = map(Path, sys.argv[1:4])
    (out / "ground").mkdir(parents=True, exist_ok=True); (out / "receipts").mkdir(parents=True, exist_ok=True)
    H = read_dsm(src / "drillfield.x3d")
    raw = Image.open(src / "drillfield-rgb.jpg").convert("RGB")
    photo = raw.transpose(Image.FLIP_TOP_BOTTOM)  # stored south-up; make it north-up
    gx, gy = np.gradient(H); g = np.hypot(gx, gy).ravel()
    def gm(im):
        a = np.asarray(im.convert("L").resize((H.shape[1], H.shape[0])), float); y, x = np.gradient(a); return np.hypot(x, y).ravel()
    orient = dict(dsm_vs_photo_as_stored=round(float(np.corrcoef(g, gm(raw))[0, 1]), 3), dsm_vs_photo_flipped=round(float(np.corrcoef(g, gm(photo))[0, 1]), 3))
    reg = register(photo, geot)
    lat, lon = offset_latlon(*ANCHOR, reg["east_m"], reg["north_m"])
    h0 = ASL0 + NG
    buf = io.BytesIO(); photo.save(buf, "JPEG", quality=92); jpg = buf.getvalue()
    (out / "ground" / "drillfield.jpg").write_bytes(jpg)  # the same photo, for X3D ImageTexture (xgpu, X_ITE)
    G = bare_earth(H)
    products = {}
    # terrain: bare earth at 2 m, the photo draped (the default: clean at any distance)
    # surface: the 1 m DSM with trees and roofs standing (2.5D; reads well from 300 m up, smeared up close)
    for name, Z, step in (("terrain", G, 2), ("surface", H, 1)):
        pos, nor, uvs, idx = mesh(Z, step)
        data = glb(pos, nor, uvs, idx, jpg, name)
        fn = "drillfield.glb" if name == "terrain" else "drillfield-dsm.glb"
        (out / "ground" / fn).write_bytes(data)
        zlo, zhi = float(Z.min()) - SKIRT, float(Z.max())
        tileset = dict(asset=dict(version="1.1", tilesetVersion=f"drillfield-{name}-1"), geometricError=60,
                       root=dict(transform=enu_to_ecef(lat, lon, h0), refine="REPLACE", geometricError=0,
                                 boundingVolume=dict(box=[0, 0, (zlo + zhi) / 2, 200.5, 0, 0, 0, 150.5, 0, 0, 0, (zhi - zlo) / 2 + 0.5]),
                                 content=dict(uri=fn)))
        (out / "ground" / ("tileset.json" if name == "terrain" else "tileset-dsm.json")).write_text(json.dumps(tileset, indent=1))
        products[name] = dict(file=fn, grid_m=step, triangles=int(len(idx) // 3), vertices=int(len(pos)), glb_bytes=len(data),
                              glb_sha256=hashlib.sha256(data).hexdigest(), z_rel=[round(float(Z.min()), 2), round(float(Z.max()), 2)])
    nonground = float(((H - G) > 1.0).mean())
    rec = dict(source="Google Solar API dataLayers via gobbler-worlds-within drillfield (imagery 2019-06-02); academic non-commercial PoC",
               grid=dict(nx=H.shape[1], nz=H.shape[0], spacing_m=1.0, photo_px=list(raw.size), photo_m_per_px=0.25),
               orientation=orient, registration=reg, centre=dict(lat=round(lat, 7), lon=round(lon, 7), h_ellipsoid=h0, asl0=ASL0, geoid_N=NG),
               heights_rel=dict(min=float(H.min()), max=float(H.max())), products=products,
               bare_earth=dict(method="progressive morphological filter (windows 5/11/21/41/81 m), removed cells filled by Laplace relaxation, then 3x3 mean",
                               above_ground_share=round(nonground, 3), note="share of DSM cells more than 1 m above the bare earth (trees, roofs)"))
    (out / "receipts" / "ground-receipt.json").write_text(json.dumps(rec, indent=1))
    print(json.dumps(rec, indent=1))


if __name__ == "__main__":
    main()
