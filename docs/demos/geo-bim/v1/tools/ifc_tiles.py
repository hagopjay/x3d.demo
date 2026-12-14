#!/usr/bin/env python3
"""ifc_tiles.py: make IFC elements pickable features in a 3D Tiles 1.1 tileset.

Input is the chain x3d.loom already receipts:
    IFC4 --ifc2x3d.py--> X3D (MetadataSet name="IFC" per product)
        --geo_place.py--> GeoLocation-wrapped X3D
        --x3d_to_glb.py (Blender + x3d-blender-io)--> GLB whose node extras keep
          x3d_transform_metadata (the IFC MetadataSet)
        --x3d_to_3dtiles.py--> tileset.json with the east-north-up root transform

This tool takes that GLB and tileset and writes a new GLB in which every IFC product
is a feature:

  * EXT_mesh_features: a _FEATURE_ID_0 vertex attribute, one id per IfcProduct
  * EXT_structural_metadata: an embedded schema (class "IfcElement") and one property
    table holding GlobalId, IfcClass, Name, Storey, Status, Surface, Role, Pset name

Node transforms are baked into the vertices and primitives are merged per material, so
the tile draws in (number of materials) calls instead of one per product. The root
transform of the input tileset is kept byte for byte: placement was proved by
cesium_check.py (45/45 roof rays, 0.34 mm) and this tool must not touch it.

Usage:
    python3 -I ifc_tiles.py IN.glb IN_tileset.json OUT_DIR [--snapshot snapshot.json]

Writes OUT_DIR/confluence-features.glb, OUT_DIR/tileset.json and OUT_DIR/ifc-index.json
(the same table as JSON, for pages that need to search before a tile has loaded), and
prints a receipt. Standard library only (struct, json, hashlib, math).
"""
import argparse
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

# --------------------------------------------------------------------------- glb io

COMP = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    b = Path(path).read_bytes()
    magic, version, total = struct.unpack_from("<III", b, 0)
    if magic != 0x46546C67 or version != 2 or total != len(b):
        raise SystemExit(f"{path}: not a GLB 2.0 (magic/version/length)")
    jlen, jtype = struct.unpack_from("<II", b, 12)
    assert jtype == 0x4E4F534A, "first chunk must be JSON"
    gltf = json.loads(b[20:20 + jlen])
    off = 20 + jlen
    binchunk = b""
    if off < len(b):
        blen, btype = struct.unpack_from("<II", b, off)
        assert btype == 0x004E4942, "second chunk must be BIN"
        binchunk = b[off + 8: off + 8 + blen]
    return gltf, binchunk


def accessor(gltf, binchunk, idx):
    a = gltf["accessors"][idx]
    bv = gltf["bufferViews"][a["bufferView"]]
    fmt, size = COMP[a["componentType"]]
    n = NCOMP[a["type"]]
    stride = bv.get("byteStride", size * n)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = []
    for i in range(a["count"]):
        out.append(struct.unpack_from("<" + fmt * n, binchunk, base + i * stride))
    return out


def write_glb(path, gltf, binchunk):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    binchunk += b"\0" * (-len(binchunk) % 4)
    total = 12 + 8 + len(js) + 8 + len(binchunk)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binchunk), 0x004E4942))
        f.write(binchunk)
    return total


# --------------------------------------------------------------------------- matrices

def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def node_matrix(node):
    if "matrix" in node:
        m = node["matrix"]  # column-major
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = node.get("translation", [0, 0, 0])
    x, y, z, w = node.get("rotation", [0, 0, 0, 1])
    s = node.get("scale", [1, 1, 1])
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [
        [r[0][0] * s[0], r[0][1] * s[1], r[0][2] * s[2], t[0]],
        [r[1][0] * s[0], r[1][1] * s[1], r[1][2] * s[2], t[1]],
        [r[2][0] * s[0], r[2][1] * s[1], r[2][2] * s[2], t[2]],
        [0, 0, 0, 1],
    ]


def xform_point(m, p):
    return tuple(m[i][0] * p[0] + m[i][1] * p[1] + m[i][2] * p[2] + m[i][3] for i in range(3))


def normal_matrix(m):
    # inverse-transpose of the upper 3x3
    a = [row[:3] for row in m[:3]]
    det = (a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1])
           - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
           + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]))
    inv = [[0] * 3 for _ in range(3)]
    for i in range(3):
        for j in range(3):
            r = [k for k in range(3) if k != j]
            c = [k for k in range(3) if k != i]
            minor = a[r[0]][c[0]] * a[r[1]][c[1]] - a[r[0]][c[1]] * a[r[1]][c[0]]
            inv[i][j] = (-1) ** (i + j) * minor / det
    return [[inv[j][i] for j in range(3)] for i in range(3)], det


def xform_normal(nm, n):
    v = [nm[i][0] * n[0] + nm[i][1] * n[1] + nm[i][2] * n[2] for i in range(3)]
    L = math.sqrt(sum(c * c for c in v)) or 1.0
    return tuple(c / L for c in v)


# --------------------------------------------------------------------------- IFC identity

def unq(s):
    s = str(s)
    return s[1:-1] if len(s) >= 2 and s[0] == '"' and s[-1] == '"' else s


def ifc_record(extras):
    """The IFC MetadataSet x3d-blender-io keeps as x3d_transform_metadata, flattened."""
    md = (extras or {}).get("x3d_transform_metadata")
    if not md or md.get("name") != "IFC":
        return None
    rec = {"pset": ""}
    for v in md.get("value", []):
        if v.get("node") == "MetadataSet":
            rec["pset"] = v.get("name", "")
            for p in v.get("value", []):
                rec[p.get("name")] = unq(p.get("value", ""))
        else:
            rec[v.get("name")] = unq(v.get("value", ""))
    return rec if rec.get("GlobalId") else None


PROPS = [  # (property id, source key, description)
    ("globalId", "GlobalId", "IfcRoot.GlobalId (22-char IFC base64)"),
    ("ifcClass", "class", "IFC entity, e.g. IfcColumn"),
    ("name", "Name", "IfcRoot.Name"),
    ("storey", "storey", "IfcBuildingStorey.Name containing the product"),
    ("status", "Status", "Pset Status (review state)"),
    ("surface", "Surface", "Pset Surface (finish family)"),
    ("role", "Role", "Pset Role (discipline)"),
    ("pset", "pset", "name of the property set these values came from"),
]


# --------------------------------------------------------------------------- main

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("glb")
    ap.add_argument("tileset")
    ap.add_argument("out_dir")
    ap.add_argument("--snapshot", help="IFC studio snapshot.json (adds storey, checks the element set)")
    ap.add_argument("--name", default="confluence-features.glb")
    args = ap.parse_args(argv)

    gltf, binchunk = read_glb(args.glb)
    tileset = json.loads(Path(args.tileset).read_text())
    snap = None
    if args.snapshot:
        snap = json.loads(Path(args.snapshot).read_text())["index"]["elements"]

    nodes = gltf["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i

    def world(i):
        m = node_matrix(nodes[i])
        while i in parent:
            i = parent[i]
            m = mat_mul(node_matrix(nodes[i]), m)
        return m

    def owner(i):
        while True:
            rec = ifc_record(nodes[i].get("extras"))
            if rec:
                return rec
            if i not in parent:
                return None
            i = parent[i]

    # feature table: one row per IfcProduct that owns geometry
    features, fid_of = [], {}
    by_material = {}  # material index -> lists
    orphans = 0
    for i, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        rec = owner(i)
        if rec is None:
            orphans += 1
            continue
        gid = rec["GlobalId"]
        if gid not in fid_of:
            if snap and gid in snap:
                rec["storey"] = snap[gid].get("storey", "")
            fid_of[gid] = len(features)
            features.append(rec)
        fid = fid_of[gid]
        m = world(i)
        nm, det = normal_matrix(m)
        for prim in gltf["meshes"][n["mesh"]]["primitives"]:
            if prim.get("mode", 4) != 4:
                raise SystemExit(f"mesh {n['mesh']}: mode {prim.get('mode')} not handled")
            pos = accessor(gltf, binchunk, prim["attributes"]["POSITION"])
            nor = accessor(gltf, binchunk, prim["attributes"]["NORMAL"]) if "NORMAL" in prim["attributes"] else None
            idx = accessor(gltf, binchunk, prim["indices"]) if "indices" in prim else [(k,) for k in range(len(pos))]
            g = by_material.setdefault(prim.get("material", -1), {"P": [], "N": [], "F": [], "I": []})
            base = len(g["P"])
            g["P"].extend(xform_point(m, p) for p in pos)
            g["N"].extend(xform_normal(nm, q) for q in nor) if nor else g["N"].extend((0.0, 1.0, 0.0) for _ in pos)
            g["F"].extend([float(fid)] * len(pos))
            tri = [k[0] for k in idx]
            if det < 0:  # mirrored node: keep counter-clockwise front faces
                for t in range(0, len(tri), 3):
                    tri[t + 1], tri[t + 2] = tri[t + 2], tri[t + 1]
            g["I"].extend(base + k for k in tri)

    # ---------------------------------------------------------------- new binary
    out_bin = bytearray()
    views, accs = [], []

    def add_view(data, target=None):
        out_bin.extend(b"\0" * (-len(out_bin) % 4))
        v = {"buffer": 0, "byteOffset": len(out_bin), "byteLength": len(data)}
        if target:
            v["target"] = target
        out_bin.extend(data)
        views.append(v)
        return len(views) - 1

    def add_acc(values, ctype, typ, target, minmax=False):
        fmt, _ = COMP[ctype]
        flat = [c for v in values for c in (v if isinstance(v, tuple) else (v,))]
        bv = add_view(struct.pack("<" + fmt * len(flat), *flat), target)
        a = {"bufferView": bv, "componentType": ctype, "count": len(values), "type": typ}
        if minmax:
            n = NCOMP[typ]
            a["min"] = [min(v[k] for v in values) for k in range(n)]
            a["max"] = [max(v[k] for v in values) for k in range(n)]
        accs.append(a)
        return len(accs) - 1

    prims = []
    tri_total = 0
    for mat, g in sorted(by_material.items()):
        ictype = 5125 if len(g["P"]) > 65535 else 5123
        p = {
            "attributes": {
                "POSITION": add_acc(g["P"], 5126, "VEC3", 34962, minmax=True),
                "NORMAL": add_acc(g["N"], 5126, "VEC3", 34962),
                "_FEATURE_ID_0": add_acc(g["F"], 5126, "SCALAR", 34962),
            },
            "indices": add_acc(g["I"], ictype, "SCALAR", 34963),
            "mode": 4,
            "extensions": {"EXT_mesh_features": {"featureIds": [
                {"featureCount": len(features), "attribute": 0, "propertyTable": 0, "label": "ifcProduct"}]}},
        }
        if mat >= 0:
            p["material"] = mat
        prims.append(p)
        tri_total += len(g["I"]) // 3

    # property table: strings as UTF-8 blob + UINT32 offsets, one bufferView pair per property
    table_props = {}
    for pid, key, _ in PROPS:
        blob, offs = bytearray(), [0]
        for f in features:
            blob.extend(str(f.get(key, "")).encode("utf-8"))
            offs.append(len(blob))
        table_props[pid] = {
            "values": add_view(bytes(blob)),
            "stringOffsets": add_view(struct.pack("<" + "I" * len(offs), *offs)),
            "stringOffsetType": "UINT32",
        }

    out = {
        "asset": {"version": "2.0", "generator": "x3d.demo geo-bim ifc_tiles.py",
                  "extras": {"source": Path(args.glb).name}},
        "extensionsUsed": sorted(set(gltf.get("extensionsUsed", [])) | {"EXT_mesh_features", "EXT_structural_metadata"}),
        "extensions": {"EXT_structural_metadata": {
            "schema": {"id": "ifc4_x3d", "name": "IFC4 product identity carried through X3D",
                       "classes": {"IfcElement": {"properties": {
                           pid: {"type": "STRING", "description": d} for pid, _, d in PROPS}}}},
            "propertyTables": [{"name": "ifcProducts", "class": "IfcElement",
                                "count": len(features), "properties": table_props}],
        }},
        "scene": 0,
        "scenes": [{"nodes": [0], "extras": gltf["scenes"][gltf.get("scene", 0)].get("extras", {})}],
        "nodes": [{"name": "ifc_features", "mesh": 0}],
        "meshes": [{"name": "ifc_features", "primitives": prims}],
        "materials": gltf.get("materials", []),
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(out_bin) + (-len(out_bin) % 4)}],
    }

    outdir = Path(args.out_dir)
    outdir.mkdir(parents=True, exist_ok=True)
    glb_path = outdir / args.name
    total = write_glb(glb_path, out, bytes(out_bin))

    ts = json.loads(json.dumps(tileset))
    ts["root"]["content"] = {"uri": args.name}
    ts["asset"]["generator"] = "x3d.demo geo-bim ifc_tiles.py (root transform copied from x3d.loom cesium-leg)"
    ts.setdefault("extras", {})["ifc"] = {"features": len(features), "propertyTable": "ifcProducts",
                                          "class": "IfcElement"}
    (outdir / "tileset.json").write_text(json.dumps(ts, indent=1))

    index = {"schema": "ifc4_x3d", "count": len(features),
             "elements": [{"featureId": k, **{pid: f.get(key, "") for pid, key, _ in PROPS}}
                          for k, f in enumerate(features)]}
    if snap:
        for row in index["elements"]:
            s = snap.get(row["globalId"])
            if s:
                row["boundsScene"] = s.get("bounds_scene")
                row["centerScene"] = s.get("center_scene")
    (outdir / "ifc-index.json").write_text(json.dumps(index, indent=1))

    old_tris = 0
    for i, n in enumerate(nodes):
        if "mesh" in n:
            for prim in gltf["meshes"][n["mesh"]]["primitives"]:
                old_tris += gltf["accessors"][prim["indices"]]["count"] // 3
    receipt = {
        "tool": "ifc_tiles.py",
        "input_glb_sha256": hashlib.sha256(Path(args.glb).read_bytes()).hexdigest(),
        "output_glb_sha256": hashlib.sha256(glb_path.read_bytes()).hexdigest(),
        "output_bytes": total,
        "features": len(features),
        "mesh_nodes_without_ifc_owner": orphans,
        "triangles_in": old_tris,
        "triangles_out": tri_total,
        "draw_primitives_out": len(prims),
        "root_transform_unchanged": ts["root"]["transform"] == tileset["root"]["transform"],
        "snapshot_elements": len(snap) if snap else None,
        "snapshot_missing_from_glb": sorted(set(snap) - set(fid_of)) if snap else None,
        "glb_missing_from_snapshot": sorted(set(fid_of) - set(snap)) if snap else None,
    }
    (outdir / "ifc-tiles-receipt.json").write_text(json.dumps(receipt, indent=1))
    print(json.dumps(receipt, indent=1))
    ok = (orphans == 0 and tri_total == old_tris and receipt["root_transform_unchanged"]
          and (not snap or (not receipt["snapshot_missing_from_glb"] and not receipt["glb_missing_from_snapshot"])))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
