#!/usr/bin/env python3
"""Drillfield Tower as the fourth geo-bim site: every version of every element in one tileset, with its revision span.

  python3 tower_site.py REVISIONS_DIR        REVISIONS_DIR = x3d.loom x3d.engineering/ifc-revisions/revisions

1. Union model. The seven revisions (r00 to r06, from x3d.loom) are read with IfcOpenShell. An element version
   is a GlobalId over consecutive revisions in which its placement, body, material and type do not change. Each
   version is copied into one IFC4 file (`source/tower-union.ifc`) with a pset DT_Revision:
     BaseGlobalId   the element's GlobalId in the revisions (a version gets a derived GlobalId of its own)
     RevFrom/RevTo  the first and last revision (0..6) the version stands in
     Change         what happened at RevFrom: 0 first issue, 1 added, 3 geometry (moved or reshaped), 4 appearance
     InstalledFrom, BuildingFrom   the first revision whose DT_Status says Installed / UnderConstruction (-1: never;
                   99 in the tiles, because -1 is the metadata noData value and a style reads it as undefined)
     Orders         the change orders of RevFrom (from ledger.json)
   A page shows revision k by showing the versions with RevFrom <= k <= RevTo.
2. The geo-bim v3 pipeline (`../v3/tools/site_pipeline.py`, unchanged) runs on the union: IDS, triangulation,
   enrichment, glTF with EXT_structural_metadata, 3D Tiles, X3D twin, graph. The DT_Revision values are added to
   the feature table and to ifc-index.json, so CesiumJS styles can show and colour by revision.
3. `data/sites/sites.json` lists the tower and the three v3 sites (served from ../v3).
4. Clashes: ifcclash runs on the union, where versions of different revisions stand in the same place. A clash
   is kept only for the revisions in which both versions exist (`revFrom`/`revTo` on each clash in graph.json);
   the rest are counted as `clashesAcrossRevisions`.

Checked at the end: for every revision, the versions shown are exactly that revision's elements (by
BaseGlobalId), with its placement; the union's feature table carries every version once.
"""
from __future__ import annotations

import hashlib
import json
import sys
import uuid
from pathlib import Path

import ifcopenshell
import ifcopenshell.api
import ifcopenshell.guid
import ifcopenshell.util.element as ue

HERE = Path(__file__).resolve().parent
V4 = HERE.parent
V3 = V4.parent / "v3"
sys.path.insert(0, str(V3 / "tools"))
import site_pipeline as SP  # noqa: E402

REVS = ["r00", "r01", "r02", "r03", "r04", "r05", "r06"]
NS = uuid.UUID("2b0f6a52-6c1e-4f1e-9d0b-5a4d3c2b1a09")
CHANGE = {"first": 0, "added": 1, "geometry": 3, "appearance": 4}


def snap(rev_dir: Path):
    sys.path.insert(0, str(rev_dir.parent))
    import ifc_rev_diff as D
    return {r: D.snapshot(rev_dir / f"{r}.ifc") for r in REVS}


def versions(snaps: dict) -> list[dict]:
    out = {}
    key = lambda v: (tuple(v["origin"] or ()), json.dumps(v["body"]), v["material"], v["type"])  # noqa: E731
    for i, r in enumerate(REVS):
        for g, v in snaps[r].items():
            if v["class"] == "IfcSpace":
                continue
            cur = out.get(g, [])
            if cur and cur[-1]["to"] == i - 1 and cur[-1]["key"] == key(v):
                cur[-1]["to"] = i
            else:
                if not cur:
                    ch = "first" if i == 0 else "added"
                else:
                    p = cur[-1]["snap"]
                    ch = "geometry" if (p["origin"] != v["origin"] or p["body"] != v["body"]) else "appearance"
                cur.append({"base": g, "from": i, "to": i, "key": key(v), "snap": v, "change": ch, "rev": r})
            out[g] = cur
    vs = [v for g in sorted(out) for v in out[g]]
    for v in vs:
        v["gid"] = v["base"] if v is out[v["base"]][-1] and v["to"] == len(REVS) - 1 else \
            ifcopenshell.guid.compress(uuid.uuid5(NS, f"{v['base']}@{v['from']}").hex)
    return vs


def status_from(snaps, g, want):
    for i, r in enumerate(REVS):
        s = snaps[r].get(g, {}).get("psets", {}).get("DT_Status", {}).get("Status")
        if s == want or (want == "UnderConstruction" and s == "Installed"):
            return i
    return -1


def build_union(rev_dir: Path, out: Path) -> dict:
    snaps = snap(rev_dir)
    led = {r["revision"]: r for r in json.loads((rev_dir / "ledger.json").read_text())["revisions"]}
    vs = versions(snaps)
    files = {r: ifcopenshell.open(str(rev_dir / f"{r}.ifc")) for r in REVS}
    u = ifcopenshell.open(str(rev_dir / "r06.ifc"))  # spatial tree, units, contexts, georeference
    for el in list(u.by_type("IfcElement")):
        ifcopenshell.api.run("root.remove_product", u, product=el)
    storeys = {s.Name: s for s in u.by_type("IfcBuildingStorey")}
    meta = {}
    for v in vs:
        src = files[v["rev"]].by_guid(v["base"])
        el = u.add(src)  # copies the element with its placement chain, body and property sets
        el.GlobalId = v["gid"]
        psets = ue.get_psets(src)
        for pname, props in psets.items():
            props = {k: val for k, val in props.items() if k != "id"}
            ps = ifcopenshell.api.run("pset.add_pset", u, product=el, name=pname)
            ifcopenshell.api.run("pset.edit_pset", u, pset=ps, properties=props)
        m = ue.get_material(src)
        if m is not None:
            mats = {x.Name: x for x in u.by_type("IfcMaterial")}
            ifcopenshell.api.run("material.assign_material", u, products=[el], material=mats[m.Name])
        c = ue.get_container(src)
        st = storeys.get(c.Name) if c is not None else None
        if st is not None:
            ifcopenshell.api.run("spatial.assign_container", u, products=[el], relating_structure=st)
        info = {"BaseGlobalId": v["base"], "RevFrom": v["from"], "RevTo": v["to"], "Change": CHANGE[v["change"]],
                "InstalledFrom": status_from(snaps, v["base"], "Installed"),
                "BuildingFrom": status_from(snaps, v["base"], "UnderConstruction"),
                "Orders": ", ".join(o["id"] for o in led[REVS[v["from"]]]["orders"]) if v["from"] else "first issue"}
        ps = ifcopenshell.api.run("pset.add_pset", u, product=el, name="DT_Revision")
        ifcopenshell.api.run("pset.edit_pset", u, pset=ps, properties=info)
        meta[v["gid"]] = info
    u.header.file_name.name = out.name
    u.header.file_description.description = ("ViewDefinition [DesignTransferView]; union of revisions r00 to r06",)
    u.write(str(out))
    return {"versions": len(vs), "meta": meta, "snaps": snaps}


def check(union: Path, snaps: dict) -> dict:
    import ifcopenshell.util.placement as up
    f = ifcopenshell.open(str(union))
    rows = []
    els = [(e, ue.get_psets(e)["DT_Revision"]) for e in f.by_type("IfcElement")]
    for i, r in enumerate(REVS):
        shown = {p["BaseGlobalId"]: e for e, p in els if p["RevFrom"] <= i <= p["RevTo"]}
        want = {g for g, v in snaps[r].items() if v["class"] != "IfcSpace"}
        bad = 0
        for g in want & set(shown):
            o = [round(float(up.get_local_placement(shown[g].ObjectPlacement)[k][3]), 6) for k in range(3)]
            bad += o != snaps[r][g]["origin"]
        dup = len([1 for e, p in els if p["RevFrom"] <= i <= p["RevTo"]]) - len(shown)
        rows.append({"revision": r, "elements": len(want), "shown": len(shown), "missing": len(want - set(shown)),
                     "extra": len(set(shown) - want), "duplicates": dup, "placement_wrong": bad})
    ok = all(x["missing"] == x["extra"] == x["duplicates"] == x["placement_wrong"] == 0 for x in rows)
    return {"ok": ok, "revisions": rows}


NEVER = 99  # installedFrom / buildingFrom for a version never built


def main(rev_dir: Path) -> int:
    site_dir = V4 / "data" / "sites"
    src = site_dir / "tower" / "source"
    src.mkdir(parents=True, exist_ok=True)
    union = src / "tower-union.ifc"
    res = build_union(rev_dir, union)
    chk = check(union, res["snaps"])
    print("union:", res["versions"], "versions;", "check", "ok" if chk["ok"] else "FAILED", chk["revisions"])
    if not chk["ok"]:
        return 1
    site = json.loads((rev_dir / "site.json").read_text())
    cfg = {"title": "Drillfield Tower, seven revisions (synthetic, x3d.loom)",
           "source": "x3d.loom x3d.engineering/ifc-revisions (synthetic IFC4, not a real project)",
           "files": [{"discipline": "Architecture", "file": union.name}],
           "place": {"lat": site["lat"], "lon": site["lon"], "ortho": site["ortho"],
                     "note": "Hypothetical tower on the VT Drillfield lawn; the file's own IfcMapConversion is the placement."},
           "geoidN": -32.6, "asOfFraction": 0.5,
           "clash": {"name": "Slabs x columns, walls and windows", "a": "IfcSlab", "b": "IfcColumn, IfcWall, IfcWindow"}}
    meta = res["meta"]
    extra_num = [("revFrom", "first revision (0 = r00) this version stands in"), ("revTo", "last revision this version stands in"),
                 ("change", "at revFrom: 0 first issue, 1 added, 3 geometry, 4 appearance"),
                 ("installedFrom", "first revision with DT_Status Installed, 99 never"),
                 ("buildingFrom", "first revision with DT_Status UnderConstruction or Installed, 99 never")]
    SP.SENSORS["tower"] = [("WINDSENSOR", "m/s", "Crane jib wind speed"), ("TEMPERATURESENSOR", "degC", "Slab concrete curing"),
                           ("MOVEMENTSENSOR", "persons", "Workers on deck"), ("SOUNDSENSOR", "dB", "Site noise at the lawn edge")]
    SP.NUM_PROPS += extra_num
    SP.STR_PROPS += [("baseGlobalId", "GlobalId in the revisions"), ("orders", "change orders of revFrom")]
    real_write = SP.write_site_glb

    def write_site_glb(path, rows, gm, anchor_box):
        for r in rows:
            m = meta[r["globalId"]]
            r.update(revFrom=m["RevFrom"], revTo=m["RevTo"], change=m["Change"], # -1 is the metadata noData value, which a style reads as undefined; "never" goes out as 99
                     installedFrom=NEVER if m["InstalledFrom"] < 0 else m["InstalledFrom"],
                     buildingFrom=NEVER if m["BuildingFrom"] < 0 else m["BuildingFrom"], baseGlobalId=m["BaseGlobalId"], orders=m["Orders"])
        return real_write(path, rows, gm, anchor_box)
    SP.write_site_glb = write_site_glb
    rates = SP.load_rates(V3 / "tools" / "rates.csv")
    run = SP.Run()
    summ = SP.process_site("tower", cfg, site_dir, rates, run, site_dir)
    # ifcclash sees the union, where versions from different revisions stand in the same place. A clash is real
    # only in the revisions where both versions exist; keep those and say which revisions they are.
    gpath = site_dir / "tower" / "graph.json"
    graph = json.loads(gpath.read_text())
    if graph["clashCount"] > len(graph["clashes"]):
        raise SystemExit("graph.json holds only the first clashes; the span filter needs all of them")
    kept, cross = [], 0
    for c in graph["clashes"]:
        ma, mb = meta[c["a"]], meta[c["b"]]
        lo, hi = max(ma["RevFrom"], mb["RevFrom"]), min(ma["RevTo"], mb["RevTo"])
        if lo > hi:
            cross += 1
            continue
        kept.append({**c, "revFrom": lo, "revTo": hi, "aBase": ma["BaseGlobalId"], "bBase": mb["BaseGlobalId"]})
    graph["clashes"], graph["clashCount"], graph["clashesAcrossRevisions"] = kept, len(kept), cross
    gpath.write_text(json.dumps(graph, indent=1, default=str))
    summ["clashes"], summ["clashesAcrossRevisions"] = len(kept), cross
    led = json.loads((rev_dir / "ledger.json").read_text())
    summ["revisions"] = [{"index": i, "id": r["revision"], "date": r["date"], "title": r["title"],
                          "orders": r["orders"], "counts": r.get("counts", {}), "elements": r["elements"]}
                         for i, r in enumerate(led["revisions"])]
    summ["unionCheck"] = chk
    summ["unionSha256"] = hashlib.sha256(union.read_bytes()).hexdigest()
    v3 = json.loads((V3 / "data" / "sites" / "sites.json").read_text())
    for s in v3["sites"]:
        s["base"] = f"../v3/data/sites/{s['id']}/"
    summ["base"] = "data/sites/tower/"
    (site_dir / "sites.json").write_text(json.dumps({"asOf": v3["asOf"], "sites": [summ] + v3["sites"],
                                                     "ratesNote": v3.get("ratesNote"), "versions": run.versions},
                                                    indent=1, default=str))
    bad = [s for s in run.steps if not s["ok"]]
    for b in bad:
        print("STEP FAILED:", b["title"], b["lines"][-2:])
    print(f"tower: {summ['elements']} features, {summ['triangles']:,} triangles, IDS {summ['idsBefore']} -> {summ['idsAfter']} %, "
          f"{summ['clashes']} clashes ({summ['clashesAcrossRevisions']} more between versions that never coexist)")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
