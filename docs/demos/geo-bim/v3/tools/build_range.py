#!/usr/bin/env python3
"""build_range.py: move the Suwanee conformance patch to Blacksburg and fix its bounding boxes.

The patch (nine seamless 200 m terrain tiles, once as 3D Tiles 1.1 glTF content and once as
3D Tiles 1.0 b3dm) came from the cesium-x3d demo (make_assets.py). Two changes, nothing else:

1. Placement. Its root transform was the east-north-up frame at Suwanee, GA (34.0515, -84.0716,
   320 m + 120 m lift). It is re-anchored next to the geotiling and Confluence work in Blacksburg,
   so every layer on this page shares one region. The content bytes are copied unchanged.

2. Bounding boxes. A 3D Tiles tile frame is +X east, +Y north, +Z up. The source tilesets wrote
   every box Y-up: root [300, 60, 300] and children [100, 40, 100] as (east, north, up) half
   axes, while the content spans +-100 m north and about -17..+16 m up per tile (measured from
   the GLB accessor min/max below, after glTF's Y-up to Z-up turn). So each child box covered
   only 40 of the 100 m of northing its terrain occupies, and claimed 100 m of height it does not
   have. Cesium culls and computes screen-space error from these boxes, so a view of only the
   uncovered part could drop the tile. This is the same Y-up/Z-up slip as bug 6 of that demo's
   README, in the boxes instead of the transforms. 3d-tiles-validator does not catch it (it cannot
   know the content's extent in the tile frame). Boxes are now computed from the content.

Usage: python3 -I build_range.py SRC_DATA_DIR OUT_DIR [--at LAT LON H]
"""
import argparse
import json
import math
import shutil
import struct
import sys
from pathlib import Path

A = 6378137.0
F = 1 / 298.257223563
E2 = F * (2 - F)

# 1.3 km south-west of the Drillfield; lifted about 120 m above local ground, as in the source
DEFAULT_AT = (37.2196, -80.4385, 712.4)


def geodetic_to_ecef(lat, lon, h):
    la, lo = math.radians(lat), math.radians(lon)
    n = A / math.sqrt(1 - E2 * math.sin(la) ** 2)
    return ((n + h) * math.cos(la) * math.cos(lo),
            (n + h) * math.cos(la) * math.sin(lo),
            (n * (1 - E2) + h) * math.sin(la))


def enu_to_ecef(lat, lon, h):
    """Column-major 4x4: columns east, north, up, origin (same as Cesium eastNorthUpToFixedFrame)."""
    la, lo = math.radians(lat), math.radians(lon)
    e = (-math.sin(lo), math.cos(lo), 0.0)
    n = (-math.sin(la) * math.cos(lo), -math.sin(la) * math.sin(lo), math.cos(la))
    u = (math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la))
    o = geodetic_to_ecef(lat, lon, h)
    return [*e, 0.0, *n, 0.0, *u, 0.0, *o, 1.0]


def glb_extent_zup(path):
    """POSITION min/max of the first primitive, turned from glTF Y-up into the Z-up tile frame."""
    b = Path(path).read_bytes()
    if b[:4] == b"b3dm":
        ft_json, ft_bin, bt_json, bt_bin = struct.unpack_from("<IIII", b, 12)
        b = b[28 + ft_json + ft_bin + bt_json + bt_bin:]
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    a = j["accessors"][j["meshes"][0]["primitives"][0]["attributes"]["POSITION"]]
    (x0, y0, z0), (x1, y1, z1) = a["min"], a["max"]
    # glTF (x, y, z) -> tile frame (x, -z, y)
    return (x0, x1), (-z1, -z0), (y0, y1)


def box_from(ext, pad=0.5):
    (e0, e1), (n0, n1), (u0, u1) = ext
    c = ((e0 + e1) / 2, (n0 + n1) / 2, (u0 + u1) / 2)
    h = ((e1 - e0) / 2 + pad, (n1 - n0) / 2 + pad, (u1 - u0) / 2 + pad)
    return [c[0], c[1], c[2], h[0], 0, 0, 0, h[1], 0, 0, 0, h[2]]


def union(exts):
    return tuple((min(e[k][0] for e in exts), max(e[k][1] for e in exts)) for k in range(3))


def fix(tileset_path, src, out, root_tf):
    ts = json.loads(Path(tileset_path).read_text())
    root = ts["root"]
    old = {"root": root["boundingVolume"]["box"][:], "child0": root["children"][0]["boundingVolume"]["box"][:]}
    root["transform"] = root_tf
    child_exts = []
    for ch in root["children"]:
        ext = glb_extent_zup(src / ch["content"]["uri"])
        ch["boundingVolume"]["box"] = box_from(ext)
        t = ch["transform"]  # column-major, translation in elements 12..14 (east, north, up)
        child_exts.append(tuple((ext[k][0] + t[12 + k], ext[k][1] + t[12 + k]) for k in range(3)))
    root_ext = glb_extent_zup(src / root["content"]["uri"])
    root["boundingVolume"]["box"] = box_from(union(child_exts + [root_ext]))
    ts["asset"]["generator"] = "x3d.demo geo-bim build_range.py (from cesium-x3d demo make_assets.py)"
    out_path = out / Path(tileset_path).name
    out_path.write_text(json.dumps(ts, indent=1))
    return {"file": out_path.name, "old_boxes": old,
            "new_boxes": {"root": root["boundingVolume"]["box"], "child0": root["children"][0]["boundingVolume"]["box"]},
            "child0_content_extent_enu": glb_extent_zup(src / root["children"][0]["content"]["uri"])}


def realign_b3dm(b):
    """Repack a b3dm so every section starts on an 8-byte boundary (3D Tiles 1.0 b3dm spec).

    The source packed the sections back to back; 3d-tiles-validator reported 5 alignment errors per
    tile (feature table binary, batch table JSON and binary, GLB start, total length). JSON is padded
    with spaces, binary with zeros; the GLB bytes are not changed.
    """
    magic, version, total, ftj, ftb, btj, btb = struct.unpack_from("<4sIIIIII", b, 0)
    assert magic == b"b3dm" and version == 1 and total == len(b), "not a b3dm 1"
    o = 28
    parts = []
    for size, pad in ((ftj, b" "), (ftb, b"\0"), (btj, b" "), (btb, b"\0")):
        parts.append((b[o:o + size], pad))
        o += size
    glb = b[o:]
    out = bytearray(28)
    sizes = []
    for chunk, pad in parts:
        chunk = bytes(chunk)
        if chunk:
            chunk += pad * (-(len(out) + len(chunk)) % 8)
        out += chunk
        sizes.append(len(chunk))
    out += glb
    out += b"\0" * (-len(out) % 8)
    struct.pack_into("<4sIIIIII", out, 0, b"b3dm", 1, len(out), *sizes)
    return bytes(out)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--at", nargs=3, type=float, default=DEFAULT_AT, metavar=("LAT", "LON", "H"))
    args = ap.parse_args(argv)
    src, out = Path(args.src), Path(args.out)
    (out / "tiles_10").mkdir(parents=True, exist_ok=True)
    for p in sorted(src.glob("terrain_*.glb")):
        shutil.copy2(p, out / p.name)
    realigned = []
    for p in sorted((src / "tiles_10").glob("*.b3dm")):
        data = p.read_bytes()
        fixed = realign_b3dm(data)
        (out / "tiles_10" / p.name).write_bytes(fixed)
        realigned.append({"file": p.name, "bytes_in": len(data), "bytes_out": len(fixed)})
    for name in ("terrain.x3d", "knot.glb", "geodesic.glb"):
        if (src / name).exists():
            shutil.copy2(src / name, out / name)
    tf = enu_to_ecef(*args.at)
    receipt = {"anchor": {"lat": args.at[0], "lon": args.at[1], "h_ellipsoidal": args.at[2]},
               "root_transform": tf, "tilesets": [], "b3dm_realigned_to_8_bytes": realigned}
    for name in ("tileset_11.json", "tileset_10.json"):
        receipt["tilesets"].append(fix(src / name, src if name.endswith("11.json") else src, out, tf))
    (out / "range-receipt.json").write_text(json.dumps(receipt, indent=1))
    print(json.dumps(receipt, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
