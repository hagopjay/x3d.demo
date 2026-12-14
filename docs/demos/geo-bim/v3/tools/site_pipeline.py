#!/usr/bin/env python3
"""site_pipeline.py: a real IfcOpenShell run that turns IFC files into Geo-BIM v3 sites.

For every site in sites.json it

  1. opens the IFC file(s) with IfcOpenShell, validates them, and runs the IDS spec (ifctester) on the source;
  2. enriches them with ifcopenshell.api (IfcMapConversion, materials, quantities, classification, cost items,
     a work schedule, sensors) where the source lacks them, and marks every added value in a GBIM_Provenance
     property set, so what came from the author and what was added here is never mixed;
  3. runs the IDS spec again on the enriched model, and runs ifcclash between disciplines;
  4. triangulates with ifcopenshell.geom and writes a glTF with EXT_mesh_features + EXT_structural_metadata
     (one feature per IfcElement), a 3D Tiles 1.1 tileset, an X3D twin, a full property graph, an index and the
     recorded run log (command, output lines and timing of each step).

Costs and carbon are ILLUSTRATIVE: round numbers of the order of general embodied-carbon inventories (ICE v3 class
values), NOT copied from any dataset. They sit in rates.csv; edit it and run again.

Usage (a venv with ifcopenshell, ifctester, ifcclash, pyproj, numpy, networkx):
    python3 -I site_pipeline.py SOURCES_ROOT OUT_DIR [--sites confluence,house,bridge]
"""
import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import math
import re
import struct
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import ifcopenshell
import ifcopenshell.api
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.geometry
import ifcopenshell.api.material
import ifcopenshell.api.pset
import ifcopenshell.api.classification
import ifcopenshell.api.cost
import ifcopenshell.api.sequence
import ifcopenshell.api.georeference
import ifcopenshell.geom as geom
import ifcopenshell.util.element as UE
import ifcopenshell.util.representation as UR
import ifcopenshell.util.unit as UU
import ifcopenshell.validate
from pyproj import Transformer

HERE = Path(__file__).resolve().parent
AS_OF = dt.date(2026, 12, 14)          # the demo's "today": progress is simulated against it
EPOCH = dt.date(2026, 1, 1)

# --------------------------------------------------------------------------------------------- run recorder


class Run:
    """Records what the run did, so the page can replay it: title, the call as written, output lines, milliseconds."""

    def __init__(self):
        self.steps = []
        self.versions = {"ifcopenshell": ifcopenshell.version, "python": sys.version.split()[0]}

    def step(self, title, call):
        return _Step(self, title, call)


class _Step:
    def __init__(self, run, title, call):
        self.run, self.title, self.call, self.lines, self.ok = run, title, call, [], True

    def __enter__(self):
        self.t = time.perf_counter()
        return self

    def log(self, line):
        self.lines.append(str(line))

    def __exit__(self, et, ev, tb):
        ms = round((time.perf_counter() - self.t) * 1000)
        if ev:
            self.ok = False
            self.lines.append(f"{et.__name__}: {ev}")
        self.run.steps.append({"title": self.title, "call": self.call, "lines": self.lines, "ms": ms, "ok": self.ok})
        return False


# --------------------------------------------------------------------------------------------- rates


def load_rates(path):
    rows = list(csv.DictReader(open(path, newline="")))
    for r in rows:
        for k in ("density", "carbon_per_kg", "cost_per_kg", "each_cost", "per_m2_cost"):
            r[k] = float(r[k]) if r.get(k) not in (None, "") else None
    return rows


def rate_for(rows, material, surface, ifc_class):
    """Class rows (key starts with 'class:') win for 'each' or per-m2 items; otherwise the first material regex hit."""
    cls = next((r for r in rows if r["key"] == "class:" + ifc_class), None)
    mat = None
    for r in rows:
        if r["key"].startswith("class:"):
            continue
        if re.search(r["match"], f"{material} {surface}", re.I):
            mat = r
            break
    return cls, mat or next(r for r in rows if r["key"] == "generic")


# --------------------------------------------------------------------------------------------- IDS


def build_ids(classes):
    from ifctester import ids
    spec = ids.Ids(title="Geo-BIM information requirements (illustrative)", author="geo-bim", version="1.0",
                   date="2026-12-14", description="What a client briefing needs from every building element.")
    elem = lambda: ids.Entity(name=ids.Restriction(options={"enumeration": sorted(classes)}))

    def add(name, req_facet, instr, cardinality="required"):
        s = ids.Specification(name=name, ifcVersion=["IFC4", "IFC4X3_ADD2"], instructions=instr)
        s.applicability.append(elem())
        s.requirements.append(req_facet)
        spec.specifications.append(s)

    add("Elements are named", ids.Attribute(name="Name"), "Every element needs a Name.")
    add("Elements have a material", ids.Material(), "Every element is assigned a material.")
    add("Elements are classified", ids.Classification(system=ids.Restriction(options={"pattern": ".+"})), "Every element carries a classification reference.")
    add("Elements have quantities",
        ids.Property(propertySet=ids.Restriction(options={"pattern": "Qto_.*|GBIM_Quantities"}),
                     baseName=ids.Restriction(options={"pattern": ".*"})),
        "Every element carries a quantity set (Qto_* or GBIM_Quantities).")
    add("Embodied carbon is declared",
        ids.Property(propertySet="GBIM_CostCarbon", baseName="EmbodiedCarbon", dataType="IFCREAL"),
        "Embodied carbon in kgCO2e, with its source named in GBIM_Provenance.")
    return spec


def element_classes(model):
    return {e.is_a().upper() for e in model.by_type("IfcElement") if not e.is_a("IfcFeatureElement")}


def run_ids(model):
    spec = build_ids(element_classes(model))
    spec.validate(model)
    out = []
    for s in spec.specifications:
        total = len(s.applicable_entities)
        failed = len(s.failed_entities)
        out.append({"name": s.name, "applicable": total, "failed": failed, "passed": total - failed,
                    "failed_ids": sorted({getattr(e, "GlobalId", "") for e in s.failed_entities if hasattr(e, "GlobalId")})[:50]})
    return out


# --------------------------------------------------------------------------------------------- geometry


def tri_geometry(model, only=None):
    """GlobalId -> dict(verts (n,3) metres IFC Z-up, faces (m,3), colour, transparency). Spaces and zones skipped."""
    s = geom.settings()
    s.set("use-world-coords", True)
    it = geom.iterator(s, model, 2)
    out = {}
    if not it.initialize():
        return out
    while True:
        sh = it.get()
        p = sh.product
        if not (p.is_a("IfcSpace") or p.is_a("IfcSpatialZone") or p.is_a("IfcOpeningElement")):
            g = sh.geometry
            v = np.array(g.verts, dtype=np.float64).reshape(-1, 3)
            f = np.array(g.faces, dtype=np.int64).reshape(-1, 3)
            mids = np.array(g.material_ids, dtype=np.int64)
            cols = []
            for m in g.materials:
                c = m.diffuse
                comp = c.components if hasattr(c, "components") else (1.0, 1.0, 1.0)
                tr = m.transparency if m.has_transparency else 0.0
                cols.append((tuple(float(x) for x in comp[:3]), float(tr) if tr == tr else 0.0))
            out[sh.guid] = {"verts": v, "faces": f, "mat_ids": mids, "colors": cols, "cls": p.is_a(), "name": p.Name}
        if not it.next():
            break
    return out


def solid_stats(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    vol = abs(np.einsum("ij,ij->i", a, np.cross(b, c)).sum()) / 6.0
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() / 2.0
    lo, hi = v.min(0), v.max(0)
    return float(vol), float(area), lo, hi


def corner_normals(v, f, crease_deg=35.0):
    """Per-corner normals: each corner averages the faces at its vertex that lie within the crease angle of its own."""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    fn = np.cross(b - a, c - a)
    ln = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = np.divide(fn, ln, out=np.zeros_like(fn), where=ln > 1e-12)
    # weld by position so shared-position corners see each other
    key = np.round(v, 5)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    at = defaultdict(list)
    for fi in range(len(f)):
        for k in range(3):
            at[inv[f[fi, k]]].append(fi)
    cosmax = math.cos(math.radians(crease_deg))
    N = np.zeros((len(f), 3, 3))
    for fi in range(len(f)):
        for k in range(3):
            acc = np.zeros(3)
            for fj in at[inv[f[fi, k]]]:
                if np.dot(fn[fi], fn[fj]) >= cosmax:
                    acc += fn[fj] * ln[fj]
            n = np.linalg.norm(acc)
            N[fi, k] = acc / n if n > 1e-12 else fn[fi]
    return N


# --------------------------------------------------------------------------------------------- surfaces


SURFACE_RULES = [  # (regex on material name + class, surface family used by the three.js studio)
    (r"glass|window", "glass"), (r"bronze|copper", "bronze"), (r"wood|timber|oak|spruce|mdf|pine", "wood"),
    (r"steel|metal|alumin", "steel"), (r"concrete", "concrete"), (r"stone|granite|sand-lime|limestone|brick|masonry", "stone"),
    (r"gypsum|plaster", "plaster"), (r"soil|sand|bulk|gravel|earth|fill", "soil"), (r"asphalt|road|pavement", "asphalt"),
    (r"light", "light"), (r"water", "water"),
]


def surface_of(material, ifc_class, declared=None):
    if declared:
        return declared
    t = f"{material} {ifc_class}"
    for rx, s in SURFACE_RULES:
        if re.search(rx, t, re.I):
            return s
    return "other"


# --------------------------------------------------------------------------------------------- phases


PHASES = [  # (name, classes, weeks) in build order
    ("Earthworks", ["IfcEarthworksFill", "IfcEarthworksCut", "IfcGeotechnicalStratum"], 4),
    ("Foundations", ["IfcFooting", "IfcPile"], 5),
    ("Structure", ["IfcColumn", "IfcBeam", "IfcMember", "IfcSlab", "IfcWall", "IfcBridgePart"], 9),
    ("Envelope", ["IfcRoof", "IfcWindow", "IfcDoor", "IfcCovering", "IfcChimney", "IfcCurtainWall"], 7),
    ("Services", ["IfcAirTerminal", "IfcDuctSegment", "IfcDuctFitting", "IfcLightFixture", "IfcSensor", "IfcPipeSegment"], 5),
    ("Fit-out", ["IfcFurnishingElement", "IfcFurniture", "IfcBuildingElementProxy", "IfcDiscreteAccessory", "IfcPlate"], 4),
]


def phase_of(ifc_class):
    for i, (n, cls, w) in enumerate(PHASES):
        if ifc_class in cls:
            return i
    return len(PHASES) - 1


def schedule_dates(start):
    """Sequential-overlap programme: each phase starts 70 % through the one before."""
    out, t = [], start
    for name, cls, wk in PHASES:
        s, f = t, t + dt.timedelta(weeks=wk)
        out.append((s, f))
        t = s + dt.timedelta(weeks=wk * 0.7)
    return out


def progress_on(s, f, day=AS_OF):
    if day <= s:
        return 0
    if day >= f:
        return 100
    return round(100 * (day - s).days / max(1, (f - s).days))

# --------------------------------------------------------------------------------------------- enrichment

UNICLASS = {  # IFC class -> (Uniclass 2015 EF group code, title). Group level only, illustrative mapping.
    "IfcColumn": ("EF_20", "Structural elements"), "IfcBeam": ("EF_20", "Structural elements"),
    "IfcMember": ("EF_20", "Structural elements"), "IfcFooting": ("EF_20", "Structural elements"),
    "IfcPile": ("EF_20", "Structural elements"), "IfcWall": ("EF_25", "Wall and barrier elements"),
    "IfcRailing": ("EF_25", "Wall and barrier elements"), "IfcCurtainWall": ("EF_25", "Wall and barrier elements"),
    "IfcSlab": ("EF_30", "Roof, floor and paving elements"), "IfcRoof": ("EF_30", "Roof, floor and paving elements"),
    "IfcCovering": ("EF_30", "Roof, floor and paving elements"),
}
GROUPS = ["Earthworks", "Foundations", "Structure", "Envelope", "Services", "Fit-out"]
SURFACE_MATERIAL = {  # Confluence has a Surface pset but no materials: name the material it implies
    "wood": "Timber, glulam", "bronze": "Bronze, cast", "stone": "Stone, limestone", "glass": "Glass, laminated",
    "light": "Luminaire, LED assembly", "green": "Planting substrate", "teal": "Steel, painted",
    "water": "Water", "other": "Generic building material",
}
SENSORS = {
    "confluence": [("TEMPERATURESENSOR", "degC", "Gallery air temperature"), ("HUMIDITYSENSOR", "%RH", "Gallery humidity"),
                   ("CO2SENSOR", "ppm", "Gallery CO2"), ("MOVEMENTSENSOR", "persons", "Gallery occupancy"),
                   ("LIGHTSENSOR", "lux", "Gallery illuminance")],
    "house": [("TEMPERATURESENSOR", "degC", "Indoor temperature"), ("HUMIDITYSENSOR", "%RH", "Indoor humidity"),
              ("MOISTURESENSOR", "%", "Timber moisture"), ("MOVEMENTSENSOR", "persons", "Occupancy")],
    "bridge": [("WINDSENSOR", "m/s", "Deck wind speed"), ("TEMPERATURESENSOR", "degC", "Deck steel temperature"),
               ("MOVEMENTSENSOR", "veh/min", "Traffic count"), ("SOUNDSENSOR", "dB", "Noise at pier")],
}


def container_name(el):
    c = UE.get_container(el)
    p = el
    while c is None and p is not None:
        p = UE.get_aggregate(p)
        c = UE.get_container(p) if p is not None else None
    return c


def material_names(el):
    try:
        ms = UE.get_materials(el)
    except Exception:
        ms = []
    return [m.Name for m in ms if getattr(m, "Name", None)]


def declared_surface(el):
    for ps in UE.get_psets(el).values():
        if isinstance(ps, dict) and ps.get("Surface"):
            return str(ps["Surface"])
    return None


def project_scales(model):
    out = {}
    for k in ("LENGTHUNIT", "AREAUNIT", "VOLUMEUNIT"):
        try:
            out[k] = float(UU.calculate_unit_scale(model, k))
        except Exception:
            out[k] = 1.0
    return out


def enrich_model(model, sid, geo, rates, st, phases_dates, seed_rank):
    """Add materials, quantities, classification, cost items, work schedule, provenance and sensors. Returns per-guid dict."""
    api = ifcopenshell.api
    sc = project_scales(model)
    st.log(f"project units: length x{sc['LENGTHUNIT']} m, area x{sc['AREAUNIT']} m2, volume x{sc['VOLUMEUNIT']} m3")
    els = list(model.by_type("IfcElement"))
    els = [e for e in els if not e.is_a("IfcFeatureElement")]
    out, added = {}, Counter()
    mats = {}

    def material(name, cat):
        if name not in mats:
            mats[name] = api.material.add_material(model, name=name, category=cat)
            added["IfcMaterial"] += 1
        return mats[name]

    # georeferencing (only when the source has none)
    if not model.by_type("IfcMapConversion") and geo:
        T = Transformer.from_crs(4326, geo["epsg"], always_xy=True)
        E, N = T.transform(geo["lon"], geo["lat"])
        api.georeference.add_georeferencing(model)
        api.georeference.edit_georeferencing(
            model, projected_crs={"Name": f"EPSG:{geo['epsg']}", "GeodeticDatum": "WGS84", "MapProjection": "UTM", "MapZone": geo["zone"]},
            coordinate_operation={"Eastings": float(E), "Northings": float(N), "OrthogonalHeight": float(geo["ortho"]),
                                  "XAxisAbscissa": 1.0, "XAxisOrdinate": 0.0, "Scale": sc["LENGTHUNIT"]})
        added["IfcMapConversion"] += 1
        st.log(f"georeference.add_georeferencing EPSG:{geo['epsg']} E {E:.3f} N {N:.3f} H {geo['ortho']} (orthometric), scale {sc['LENGTHUNIT']}")

    # classification systems
    uni = api.classification.add_classification(model, classification=model.create_entity(
        "IfcClassification", Source="NBS", Edition="2015", Name="Uniclass 2015 (EF group level, illustrative mapping)"))
    gb = api.classification.add_classification(model, classification=model.create_entity(
        "IfcClassification", Source="geo-bim", Edition="3", Name="Geo-BIM construction groups"))
    added["IfcClassification"] += 2

    # classification by group (batched)
    byref = defaultdict(list)
    for e in els:
        grp = GROUPS[phase_of(e.is_a())]
        byref[("gb", grp, grp)].append(e)
        if e.is_a() in UNICLASS:
            code, title = UNICLASS[e.is_a()]
            byref[("uni", code, title)].append(e)
    for (sys_, code, title), prods in byref.items():
        api.classification.add_reference(model, products=prods, identification=code if sys_ == "uni" else "GB-" + code[:3].upper(),
                                         name=title, classification=uni if sys_ == "uni" else gb)
        added["IfcClassificationReference"] += 1
    st.log(f"classification.add_reference: {len(byref)} references on {len(els)} elements")

    # work schedule
    plan = api.sequence.add_work_plan(model, name=f"{sid} programme (illustrative)")
    ws = api.sequence.add_work_schedule(model, name=f"{sid} construction schedule", predefined_type="PLANNED", work_plan=plan)
    tasks = []
    for i, (name, _, wk) in enumerate(PHASES):
        t = api.sequence.add_task(model, work_schedule=ws, name=name, identification=f"P{i + 1}")
        tt = api.sequence.add_task_time(model, task=t)
        s, f = phases_dates[i]
        api.sequence.edit_task_time(model, task_time=tt, attributes={"ScheduleStart": s, "ScheduleFinish": f})
        tasks.append(t)
        added["IfcTask"] += 1
    st.log(f"sequence: work plan + schedule + {len(tasks)} tasks (phases start {phases_dates[0][0]} finish {phases_dates[-1][1]})")

    cost_sched = api.cost.add_cost_schedule(model, name=f"{sid} bill of quantities (illustrative rates)", predefined_type="BUDGET")
    groups = defaultdict(list)

    for el in els:
        gid = el.GlobalId
        had = []
        names = material_names(el)
        if names:
            had.append("Material")
        if any(k.startswith("Qto_") for k in UE.get_psets(el, qtos_only=True)):
            had.append("Qto")
        sfc_decl = declared_surface(el)
        # material
        if not names:
            mname = ("Electronics, assembly" if el.is_a("IfcSensor")
                     else SURFACE_MATERIAL.get(sfc_decl or "", None) or SURFACE_MATERIAL["other"])
            m = material(mname, "illustrative")
            api.material.assign_material(model, products=[el], type="IfcMaterial", material=m)
            names = [mname]
        out[gid] = {"el": el, "materials": names, "had": had, "surface_declared": sfc_decl}
    st.log(f"material: {added['IfcMaterial']} materials created; {sum(1 for v in out.values() if 'Material' in v['had'])} of {len(els)} elements already had one")
    return out, sc, tasks, cost_sched, added, groups, els, material


def apply_numbers(model, sid, info, geomstats, rates, sc, tasks, cost_sched, phases_dates, added, els, st):
    """Quantities, cost and carbon, schedule dates and provenance, element by element."""
    api = ifcopenshell.api
    # rank inside each phase: bottom-up, west-to-east, so the 4D date slider builds from the ground up
    rank = defaultdict(list)
    for el in els:
        g = geomstats.get(el.GlobalId)
        z = g["lo"][2] if g else 0.0
        x = g["lo"][0] if g else 0.0
        rank[phase_of(el.is_a())].append((round(z, 2), x, el.GlobalId))
    pos = {}
    for ph, lst in rank.items():
        lst.sort()
        for i, (_, _, gid) in enumerate(lst):
            pos[gid] = (i, len(lst))
    groups = defaultdict(list)
    for el in els:
        gid = el.GlobalId
        d = info[gid]
        g = geomstats.get(gid)
        if g is None:  # no body of its own: an aggregate of parts (sum them) or a nominal sensor
            parts = [geomstats[c.GlobalId] for c in UE.get_decomposition(el, is_recursive=True) if c.GlobalId in geomstats]
            if parts:
                g = {"vol": sum(p["vol"] for p in parts), "area": sum(p["area"] for p in parts),
                     "lo": np.min([p["lo"] for p in parts], 0), "hi": np.max([p["hi"] for p in parts], 0), "from_parts": len(parts)}
            else:
                g = {"vol": 0.001, "area": 0.06, "lo": np.zeros(3), "hi": np.full(3, 0.1), "nominal": True}
            geomstats[gid] = g
        dims = np.sort(np.asarray(g["hi"]) - np.asarray(g["lo"]))[::-1]
        mat = " + ".join(d["materials"][:2])
        surface = surface_of(mat, el.is_a(), d["surface_declared"])
        cls_row, mat_row = rate_for(rates, mat, surface, el.is_a())
        dens = (cls_row or {}).get("density") or mat_row["density"]
        mass = g["vol"] * dens
        carbon = mass * mat_row["carbon_per_kg"]
        cost = mass * (mat_row["cost_per_kg"] or 0.0)
        if cls_row and cls_row["each_cost"]:
            cost = cls_row["each_cost"]
        if cls_row and cls_row["per_m2_cost"]:
            cost = cls_row["per_m2_cost"] * g["area"] / 2
        # quantities in project units
        q = {"GrossVolume": g["vol"] / sc["VOLUMEUNIT"], "GrossSurfaceArea": g["area"] / sc["AREAUNIT"],
             "Length": float(dims[0]) / sc["LENGTHUNIT"], "Width": float(dims[1]) / sc["LENGTHUNIT"], "Height": float(dims[2]) / sc["LENGTHUNIT"]}
        qs = api.pset.add_qto(model, product=el, name="GBIM_Quantities")
        api.pset.edit_qto(model, qto=qs, properties=q)
        added["IfcElementQuantity"] += 1
        # cost and carbon (plain properties, with their basis named)
        ps = api.pset.add_pset(model, product=el, name="GBIM_CostCarbon")
        api.pset.edit_pset(model, pset=ps, properties={
            "Mass": round(mass, 3), "EmbodiedCarbon": round(carbon, 3), "Cost": round(cost, 2),
            "DensityBasis": float(dens), "CarbonFactor": float(mat_row["carbon_per_kg"]), "RateRow": mat_row["key"] if not cls_row else cls_row["key"] + "+" + mat_row["key"],
            "Currency": "USD", "Illustrative": True})
        added["Pset"] += 1
        # schedule
        ph = phase_of(el.is_a())
        s, f = phases_dates[ph]
        i, n = pos[gid]
        span = (f - s).days
        e0 = s + dt.timedelta(days=round(span * 0.7 * i / max(1, n)))
        e1 = e0 + dt.timedelta(days=max(2, round(span * 0.3)))
        api.sequence.assign_product(model, relating_product=el, related_object=tasks[ph])
        # provenance
        pv = api.pset.add_pset(model, product=el, name="GBIM_Provenance")
        added_f = [x for x in ("Material", "Quantities", "Classification", "CostCarbon", "Schedule")
                   if not (x == "Material" and "Material" in d["had"])]
        api.pset.edit_pset(model, pset=pv, properties={
            "AuthorSupplied": ", ".join(d["had"]) or "geometry and identity only",
            "AddedByPipeline": ", ".join(added_f), "Pipeline": f"geo-bim site_pipeline.py / IfcOpenShell {ifcopenshell.version}",
            "RatesAreIllustrative": True})
        groups[(el.is_a(), mat)].append(el)
        d.update({"surface": surface, "mass": mass, "carbon": carbon, "cost": cost, "volume": g["vol"], "area": g["area"],
                  "length": float(dims[0]), "phase": ph, "start": (e0 - EPOCH).days, "end": (e1 - EPOCH).days,
                  "rate_row": mat_row["key"]})
    # BoQ: one cost item per (class, material)
    for (cls, mat), prods in sorted(groups.items()):
        item = api.cost.add_cost_item(model, cost_schedule=cost_sched)
        total = sum(info[p.GlobalId]["cost"] for p in prods)
        api.cost.edit_cost_item(model, cost_item=item, attributes={"Name": f"{cls}, {mat}", "Identification": f"BOQ-{len(model.by_type('IfcCostItem')):03d}"})
        try:
            api.cost.assign_cost_item_quantity(model, cost_item=item, products=prods, prop_name="GrossVolume", ifc_class="IfcQuantityVolume")
            v = api.cost.add_cost_value(model, parent=item)
            api.cost.edit_cost_value(model, cost_value=v, attributes={"AppliedValue": round(total, 2)})
        except Exception as ex:  # keep the run honest: record, carry on
            st.log(f"cost: {cls}/{mat}: {type(ex).__name__}: {ex}")
        added["IfcCostItem"] += 1
    st.log(f"cost: {len(groups)} BoQ items; quantities for {len(els)} elements; "
           f"total mass {sum(v['mass'] for v in info.values()):,.0f} kg, carbon {sum(v['carbon'] for v in info.values()):,.0f} kgCO2e, cost ${sum(v['cost'] for v in info.values()):,.0f} (illustrative rates)")


def add_sensors(model, sid, info, geomstats, els, st, added):
    api = ifcopenshell.api
    out = []
    sc = project_scales(model)
    geo_els = [e for e in els if e.GlobalId in geomstats and not geomstats[e.GlobalId].get("nominal")]
    if not geo_els:
        return out
    step = max(1, len(geo_els) // max(1, len(SENSORS[sid])))
    for i, (ptype, unit, label) in enumerate(SENSORS[sid]):
        host = geo_els[min(len(geo_els) - 1, i * step)]
        g = geomstats[host.GlobalId]
        c = (np.asarray(g["lo"]) + np.asarray(g["hi"])) / 2
        c[2] = g["hi"][2] + 0.2
        s = api.root.create_entity(model, ifc_class="IfcSensor", predefined_type=ptype, name=label)
        mat = np.eye(4)
        mat[:3, 3] = c
        api.geometry.edit_object_placement(model, product=s, matrix=mat, is_si=True)
        cont = container_name(host)
        if cont is not None:
            api.spatial.assign_container(model, products=[s], relating_structure=cont)
        ps = api.pset.add_pset(model, product=s, name="GBIM_Sensor")
        api.pset.edit_pset(model, pset=ps, properties={"Unit": unit, "Channel": f"{sid}/{i}", "SimulatedFeed": True})
        out.append({"guid": s.GlobalId, "type": ptype, "unit": unit, "label": label, "hostGuid": host.GlobalId,
                    "posLocal": [round(float(x), 3) for x in c]})
        added["IfcSensor"] += 1
    st.log(f"sensors: {len(out)} IfcSensor entities placed on {', '.join(sorted({o['type'] for o in out}))}")
    return out


# --------------------------------------------------------------------------------------------- outputs

PALETTE = {  # surface -> (sRGB base colour, metallic, roughness, emissive, alpha)
    "wood": ((0.55, 0.36, 0.20), 0.0, 0.55, None, 1.0), "bronze": ((0.66, 0.45, 0.24), 1.0, 0.32, None, 1.0),
    "stone": ((0.62, 0.60, 0.55), 0.0, 0.85, None, 1.0), "glass": ((0.62, 0.80, 0.90), 0.0, 0.05, None, 0.35),
    "light": ((1.0, 0.95, 0.72), 0.0, 0.4, (1.0, 0.9, 0.55), 1.0), "green": ((0.30, 0.50, 0.30), 0.0, 0.9, None, 1.0),
    "teal": ((0.20, 0.50, 0.52), 0.3, 0.5, None, 1.0), "water": ((0.20, 0.45, 0.60), 0.0, 0.05, None, 0.7),
    "other": ((0.72, 0.72, 0.72), 0.0, 0.7, None, 1.0), "concrete": ((0.62, 0.62, 0.60), 0.0, 0.92, None, 1.0),
    "steel": ((0.56, 0.59, 0.63), 0.9, 0.38, None, 1.0), "plaster": ((0.90, 0.88, 0.84), 0.0, 0.9, None, 1.0),
    "soil": ((0.45, 0.35, 0.25), 0.0, 1.0, None, 1.0), "asphalt": ((0.20, 0.20, 0.22), 0.0, 0.95, None, 1.0),
}
FRAME_NOTE = "scene frame: x east, y up, z south = (IFC X, IFC Z, -IFC Y); IFC local metres, Z-up"


def lin(c):
    return [((x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c]


def to_scene(v):
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def hull2d(pts):
    pts = sorted(set((round(float(x), 3), round(float(y), 3)) for x, y in pts))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


class Bin:
    def __init__(self):
        self.b = bytearray()
        self.views, self.accs = [], []

    def view(self, data, target=None, align=4):
        self.b.extend(b"\0" * (-len(self.b) % align))
        v = {"buffer": 0, "byteOffset": len(self.b), "byteLength": len(data)}
        if target:
            v["target"] = target
        self.b.extend(data)
        self.views.append(v)
        return len(self.views) - 1

    def acc(self, arr, ctype, typ, target=None, minmax=False):
        a = np.ascontiguousarray(arr)
        bv = self.view(a.tobytes(), target)
        d = {"bufferView": bv, "componentType": ctype, "count": int(a.shape[0]), "type": typ}
        if minmax:
            d["min"] = [float(x) for x in a.min(0)]
            d["max"] = [float(x) for x in a.max(0)]
        self.accs.append(d)
        return len(self.accs) - 1


def write_glb(path, gltf, binchunk):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    binchunk = bytes(binchunk) + b"\0" * (-len(binchunk) % 4)
    total = 12 + 8 + len(js) + 8 + len(binchunk)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binchunk), 0x004E4942))
        f.write(binchunk)
    return total


STR_PROPS = [("globalId", "IfcRoot.GlobalId"), ("ifcClass", "IFC entity"), ("name", "IfcRoot.Name"), ("predefinedType", "PredefinedType"),
             ("discipline", "Source model / discipline"), ("storey", "Spatial container name"), ("material", "Assigned material(s)"),
             ("surface", "Finish family used for rendering"), ("classification", "Uniclass-style group + Geo-BIM group"),
             ("status", "Review state"), ("phase", "Construction phase"), ("role", "Role"), ("isExternal", "Pset_*Common.IsExternal"),
             ("fireRating", "Pset_*Common.FireRating"), ("provenance", "What the author supplied vs what the pipeline added")]
NUM_PROPS = [("area", "m2, computed from the mesh"), ("volume", "m3, computed from the mesh"), ("length", "m, longest bounding-box side"),
             ("mass", "kg, volume x illustrative density"), ("cost", "USD, illustrative"), ("carbon", "kgCO2e, illustrative factors"),
             ("startDay", "days since 2026-01-01 (simulated programme)"), ("endDay", "days since 2026-01-01 (simulated programme)")]


def write_site_glb(path, rows, gm, anchor_box):
    """rows: element table; gm[gid] = (verts_scene, faces, normals_corner). One primitive per surface."""
    B = Bin()
    by_surf = defaultdict(lambda: {"P": [], "N": [], "F": []})
    for fid, r in enumerate(rows):
        v, f, n = gm[r["globalId"]]
        g = by_surf[r["surface"]]
        g["P"].append(v[f].reshape(-1, 3))
        g["N"].append(n.reshape(-1, 3))
        g["F"].append(np.full(len(f) * 3, fid, dtype=np.float32))
    mats, prims, order = [], [], sorted(by_surf)
    tri = 0
    for si, s in enumerate(order):
        col, met, rough, emis, alpha = PALETTE.get(s, PALETTE["other"])
        m = {"name": s, "pbrMetallicRoughness": {"baseColorFactor": [*lin(col), alpha], "metallicFactor": met, "roughnessFactor": rough},
             "doubleSided": True}
        if emis:
            m["emissiveFactor"] = lin(emis)
        if alpha < 1:
            m["alphaMode"] = "BLEND"
        mats.append(m)
        g = by_surf[s]
        P = np.concatenate(g["P"]).astype("<f4")
        N = np.concatenate(g["N"]).astype("<f4")
        F = np.concatenate(g["F"]).astype("<f4")
        tri += len(P) // 3
        prims.append({"attributes": {"POSITION": B.acc(P, 5126, "VEC3", 34962, True), "NORMAL": B.acc(N, 5126, "VEC3", 34962),
                                     "_FEATURE_ID_0": B.acc(F, 5126, "SCALAR", 34962)},
                      "mode": 4, "material": si,
                      "extensions": {"EXT_mesh_features": {"featureIds": [
                          {"featureCount": len(rows), "attribute": 0, "propertyTable": 0, "label": "ifcProduct"}]}}})
    props = {}
    used = [(pid, d) for pid, d in STR_PROPS if any(str(r.get(pid, "")) for r in rows)]  # an all-empty column is left out
    for pid, _ in used:
        blob, offs = bytearray(), [0]
        for r in rows:
            blob.extend(str(r.get(pid, "")).encode())
            offs.append(len(blob))
        props[pid] = {"values": B.view(bytes(blob)), "stringOffsets": B.view(struct.pack("<" + "I" * len(offs), *offs)),
                      "stringOffsetType": "UINT32"}
    for pid, _ in NUM_PROPS:
        a = np.array([r.get(pid, -1.0) for r in rows], dtype="<f8")
        props[pid] = {"values": B.view(a.tobytes(), align=8)}
    schema_props = {pid: {"type": "STRING", "description": d} for pid, d in used}
    schema_props.update({pid: {"type": "SCALAR", "componentType": "FLOAT64", "noData": -1.0, "description": d} for pid, d in NUM_PROPS})
    gltf = {"asset": {"version": "2.0", "generator": "geo-bim site_pipeline.py (IfcOpenShell)", "extras": {"frame": FRAME_NOTE}},
            "extensionsUsed": ["EXT_mesh_features", "EXT_structural_metadata"],
            "extensions": {"EXT_structural_metadata": {
                "schema": {"id": "ifc4_x3d", "name": "IFC product identity, quantities, cost and schedule", "classes": {"IfcElement": {"properties": schema_props}}},
                "propertyTables": [{"name": "ifcProducts", "class": "IfcElement", "count": len(rows), "properties": props}]}},
            "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"name": "ifc_features", "mesh": 0}],
            "meshes": [{"name": "ifc_features", "primitives": prims}], "materials": mats,
            "accessors": B.accs, "bufferViews": B.views, "buffers": [{"byteLength": len(B.b) + (-len(B.b) % 4)}]}
    return write_glb(path, gltf, B.b), tri


def enu_matrix(lat, lon, h, theta):
    la, lo = math.radians(lat), math.radians(lon)
    e = np.array([-math.sin(lo), math.cos(lo), 0.0])
    n = np.array([-math.sin(la) * math.cos(lo), -math.sin(la) * math.sin(lo), math.cos(la)])
    u = np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)])
    a, f = 6378137.0, 1 / 298.257223563
    e2 = f * (2 - f)
    N = a / math.sqrt(1 - e2 * math.sin(la) ** 2)
    o = np.array([(N + h) * math.cos(la) * math.cos(lo), (N + h) * math.cos(la) * math.sin(lo), (N * (1 - e2) + h) * math.sin(la)])
    c, s = math.cos(theta), math.sin(theta)
    x = c * e + s * n
    y = -s * e + c * n
    return [*x, 0.0, *y, 0.0, *u, 0.0, *o, 1.0]


def x3d_text(sid, title, rows, gm, bounds):
    mn, mx = bounds  # scene frame
    cs = (mn + mx) / 2
    ext = float(np.linalg.norm(mx - mn))
    d = ext * 0.9

    def vp(desc, eye, tgt):
        f = np.array(tgt) - np.array(eye)
        f /= np.linalg.norm(f)
        up = np.array([0, 1.0, 0])
        s_ = np.cross(f, up)
        if np.linalg.norm(s_) < 1e-6:
            s_ = np.array([1.0, 0, 0])
        s_ /= np.linalg.norm(s_)
        u = np.cross(s_, f)
        M = np.array([s_, u, -f]).T
        ang = math.acos(max(-1, min(1, (np.trace(M) - 1) / 2)))
        ax = np.array([M[2, 1] - M[1, 2], M[0, 2] - M[2, 0], M[1, 0] - M[0, 1]])
        L = np.linalg.norm(ax)
        ax = ax / L if L > 1e-9 else np.array([0, 1.0, 0])
        return (f'<Viewpoint description="{desc}" position="{eye[0]:.2f} {eye[1]:.2f} {eye[2]:.2f}" '
                f'orientation="{ax[0]:.5f} {ax[1]:.5f} {ax[2]:.5f} {ang:.5f}" centerOfRotation="{tgt[0]:.2f} {tgt[1]:.2f} {tgt[2]:.2f}" fieldOfView="0.7"/>')
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<!DOCTYPE X3D PUBLIC "ISO//Web3D//DTD X3D 4.0//EN" "https://www.web3d.org/specifications/x3d-4.0.dtd">',
           '<X3D profile="Full" version="4.0"><head>',
           f'<meta name="title" content="{title}"/><meta name="generator" content="geo-bim site_pipeline.py (IfcOpenShell {ifcopenshell.version})"/>',
           f'<meta name="frame" content="{FRAME_NOTE}"/></head><Scene>',
           f'<WorldInfo title="{title}"/>', "<NavigationInfo type='\"EXAMINE\" \"ANY\"' headlight=\"false\"/>",
           '<Background skyColor="0.035 0.05 0.08 0.10 0.14 0.20" skyAngle="1.5"/>',
           vp("Southeast", (cs[0] + d, cs[1] + d * 0.6, cs[2] + d), cs), vp("Front", (cs[0], cs[1] + d * 0.15, cs[2] + d * 1.3), cs),
           f'<Viewpoint description="Plan" position="{cs[0]:.2f} {cs[1] + d * 1.6:.2f} {cs[2]:.2f}" orientation="1 0 0 -1.570796" centerOfRotation="{cs[0]:.2f} {cs[1]:.2f} {cs[2]:.2f}" fieldOfView="0.7"/>',
           '<DirectionalLight direction="-0.4 -0.8 -0.45" intensity="1.1" color="1 0.97 0.92"/>',
           '<DirectionalLight direction="0.5 -0.3 0.6" intensity="0.35" color="0.7 0.8 1"/>',
           '<Transform DEF="SEL" scale="0.0001 0.0001 0.0001"><Shape><Appearance><Material DEF="SEL_MAT" diffuseColor="0 0 0" emissiveColor="1 0.72 0.2" transparency="0.55"/></Appearance><Box size="1 1 1"/></Shape></Transform>',
           '<Group DEF="PICK"><TouchSensor DEF="TOUCH" description="pick an IFC element"/><Group DEF="CONTENT">']
    for r in rows:
        gid = r["globalId"]
        v, f, n = gm[gid]
        s = r["surface"]
        col, met, rough, emis, alpha = PALETTE.get(s, PALETTE["other"])
        em = f' emissiveColor="{emis[0]} {emis[1]} {emis[2]}"' if emis else ""
        mat = (f'<Material diffuseColor="{col[0]} {col[1]} {col[2]}" specularColor="0.25 0.25 0.25" shininess="{1 - rough:.2f}"{em}'
               f'{f" transparency=\"{1 - alpha:.2f}\"" if alpha < 1 else ""}/>')
        pts = " ".join(f"{x:.4f} {y:.4f} {z:.4f}" for x, y, z in v)
        idx = " ".join(f"{a} {b} {c_} -1" for a, b, c_ in f)
        did = "g" + gid.replace("$", "__")
        meta = (f'<MetadataSet name="IFC"><MetadataString name="GlobalId" value=\'"{gid}"\'/>'
                f'<MetadataString name="class" value=\'"{r["ifcClass"]}"\'/></MetadataSet>')
        out.append(f'<Group DEF="{did}">{meta}<Shape><Appearance>{mat}</Appearance>'
                   f'<IndexedFaceSet solid="false" creaseAngle="0.6" coordIndex="{idx}"><Coordinate point="{pts}"/></IndexedFaceSet></Shape></Group>')
    out.append("</Group></Group></Scene></X3D>")
    return "\n".join(o for o in out if o)


# --------------------------------------------------------------------------------------------- one site


def declared_volumes(el, sc):
    for name, ps in UE.get_psets(el, qtos_only=True).items():
        if name.startswith("Qto_"):
            for k in ("NetVolume", "GrossVolume"):
                if isinstance(ps.get(k), (int, float)) and ps[k] > 0:
                    return float(ps[k]) * sc["VOLUMEUNIT"]
    return None


def psets_of(el):
    out = {}
    for n, ps in UE.get_psets(el).items():
        out[n] = {k: (v if isinstance(v, (int, float, str, bool)) or v is None else str(v)) for k, v in ps.items() if k != "id"}
    return out


def flag(ps, *keys):
    for p in ps.values():
        for k in keys:
            if p.get(k) not in (None, ""):
                return str(p[k])
    return ""


def process_site(sid, cfg, data_dir, rates, run, out_root):
    out = out_root / sid
    out.mkdir(parents=True, exist_ok=True)
    src = data_dir / sid / "source"
    files = [(f["discipline"], src / f["file"]) for f in cfg["files"]]
    models = {d: ifcopenshell.open(str(p)) for d, p in files}
    st_info = {}

    with run.step(f"{sid}: open and validate", "ifcopenshell.open(path); ifcopenshell.validate.validate(model, json_logger)") as st:
        for d, m in models.items():
            lg = ifcopenshell.validate.json_logger()
            try:
                ifcopenshell.validate.validate(m, lg)
            except Exception as ex:
                st.log(f"{d}: validate raised {type(ex).__name__}: {ex}")
            msgs = Counter(re.sub(r"[#\d.]+", "#", s.get("message", ""))[:90] for s in lg.statements)
            st_info[d] = {"schema": m.schema, "products": len(m.by_type("IfcProduct")), "elements": len(m.by_type("IfcElement")),
                          "issues": len(lg.statements), "top": msgs.most_common(3)}
            st.log(f"{d}: {m.schema}, {st_info[d]['products']} products, {st_info[d]['issues']} validation statements")

    with run.step(f"{sid}: IDS before enrichment", "ifctester.open/validate: 5 specifications") as st:
        ids_before = {}
        for d, m in models.items():
            ids_before[d] = run_ids(m)
            for r in ids_before[d]:
                st.log(f"{d}: {r['name']}: {r['passed']}/{r['applicable']} pass")

    with run.step(f"{sid}: triangulate", "ifcopenshell.geom.iterator(settings, model, threads); use-world-coords") as st:
        geoms, owner = {}, {}
        dups = 0
        for d, m in models.items():
            g = tri_geometry(m)
            for gid, v in g.items():
                if gid in geoms:
                    dups += 1
                    continue
                geoms[gid] = v
                owner[gid] = d
            st.log(f"{d}: {len(g)} shapes, {sum(len(v['faces']) for v in g.values())} triangles")
        st.log(f"{len(geoms)} unique elements after de-duplicating by GlobalId ({dups} duplicates dropped)")

    gstats = {}
    for gid, g in geoms.items():
        vol, area, lo, hi = solid_stats(g["verts"], g["faces"])
        gstats[gid] = {"vol": vol, "area": area, "lo": lo, "hi": hi}

    # programme: the demo "today" falls part-way through, so the 4D slider has something to show
    tot_days = sum(w for *_, w in PHASES) * 7 * 0.7 + PHASES[-1][2] * 7 * 0.3
    start = AS_OF - dt.timedelta(days=int(tot_days * cfg.get("asOfFraction", 0.6)))
    pdates = schedule_dates(start)

    infos = {}
    for d, m in models.items():
        with run.step(f"{sid}/{d}: enrich", "ifcopenshell.api.run(material|pset|classification|sequence|cost|georeference|root|spatial)") as st:
            els0 = [e for e in m.by_type("IfcElement") if not e.is_a("IfcFeatureElement")]
            sensors = []
            if d == cfg["files"][0]["discipline"]:
                sensors = add_sensors(m, sid, {}, gstats, els0, st, Counter())
            info, sc, tasks, cs, added, _, els, _ = enrich_model(m, sid, cfg.get("georef"), rates, st, pdates, None)
            apply_numbers(m, sid, info, gstats, rates, sc, tasks, cs, pdates, added, els, st)
            st.log("added: " + ", ".join(f"{v} {k}" for k, v in added.items()))
            infos[d] = {"info": info, "sc": sc, "sensors": sensors, "added": dict(added)}
        enriched = out / f"{sid}-{d.lower()}-enriched.ifc"
        m.write(str(enriched))

    with run.step(f"{sid}: IDS after enrichment", "ifctester validate on the enriched files") as st:
        ids_after = {}
        for d, p in files:
            m = ifcopenshell.open(str(out / f"{sid}-{d.lower()}-enriched.ifc"))
            ids_after[d] = run_ids(m)
            for r in ids_after[d]:
                st.log(f"{d}: {r['name']}: {r['passed']}/{r['applicable']} pass")

    clashes = []
    with run.step(f"{sid}: clash detection", "ifcclash.Clasher.clash(): intersection, tolerance 2 mm") as st:
        try:
            import ifcclash.ifcclash as C
            import logging
            settings = C.ClashSettings()
            settings.logger = logging.getLogger('ifcclash')
            cl = C.Clasher(settings)
            paths = {d: str(out / f"{sid}-{d.lower()}-enriched.ifc") for d, _ in files}
            sets = []
            if len(files) > 1:
                ds = [d for d, _ in files]
                for i in range(len(ds)):
                    for j in range(i + 1, len(ds)):
                        sets.append({"name": f"{ds[i]} x {ds[j]}", "mode": "intersection", "tolerance": 0.002, "check_all": False,
                                     "a": [{"file": paths[ds[i]]}], "b": [{"file": paths[ds[j]]}]})
            else:
                p0 = paths[files[0][0]]
                sets.append({"name": cfg["clash"]["name"], "mode": "intersection", "tolerance": 0.002, "check_all": False,
                             "a": [{"file": p0, "mode": "i", "selector": cfg["clash"]["a"]}],
                             "b": [{"file": p0, "mode": "i", "selector": cfg["clash"]["b"]}]})
            cl.clash_sets = sets
            cl.clash()
            for cset in cl.clash_sets:
                found = cset.get("clashes", {})
                st.log(f"{cset['name']}: {len(found)} intersections")
                for k, c in list(found.items()):
                    p1 = np.array(c["p1"]).reshape(1, 3)
                    clashes.append({"set": cset["name"], "a": c["a_global_id"], "b": c["b_global_id"], "aClass": c["a_ifc_class"],
                                    "bClass": c["b_ifc_class"], "aName": c.get("a_name"), "bName": c.get("b_name"),
                                    "pScene": [round(float(x), 3) for x in to_scene(p1)[0]], "distance": round(float(c["distance"]), 4)})
        except Exception as ex:
            st.ok = False
            st.log(f"{type(ex).__name__}: {ex}")

    # ------------------------------------------------------------ tables and files
    with run.step(f"{sid}: write glTF, 3D Tiles, X3D, graph", "geom -> EXT_mesh_features + EXT_structural_metadata; tileset.json root = ENU * Rz(theta)") as st:
        rows, gm, detail = [], {}, {}
        for gid in sorted(geoms, key=lambda g: (owner[g], geoms[g]["cls"], geoms[g]["name"] or "", g)):
            m = models[owner[gid]]
            el = m.by_guid(gid)
            inf = infos[owner[gid]]["info"][gid]
            ps = psets_of(el)
            gdat = geoms[gid]
            v, f = gdat["verts"], gdat["faces"]
            sv = to_scene(v)
            nrm = corner_normals(sv, f)
            gm[gid] = (sv, f, nrm)
            c = container_name(el)
            cl_refs = []
            for rel in getattr(el, "HasAssociations", []) or []:
                if rel.is_a("IfcRelAssociatesClassification"):
                    r = rel.RelatingClassification
                    cl_refs.append(f"{getattr(r, 'Identification', None) or getattr(r, 'ItemReference', '')} {getattr(r, 'Name', '')}")
            had = inf["had"]
            row = {"featureId": len(rows), "globalId": gid, "ifcClass": el.is_a(), "name": el.Name or "", "predefinedType": str(getattr(el, "PredefinedType", "") or ""),
                   "discipline": owner[gid], "storey": (c.Name if c is not None else "") or "", "material": " + ".join(inf["materials"][:2]),
                   "surface": inf["surface"], "classification": "; ".join(cl_refs), "status": flag(ps, "Status") or "Imported", "phase": GROUPS[inf["phase"]],
                   "role": flag(ps, "Role") or owner[gid], "isExternal": flag(ps, "IsExternal"), "fireRating": flag(ps, "FireRating"),
                   "provenance": ("author: " + (", ".join(had) or "geometry + identity") + " | added: pipeline"),
                   "area": round(inf["area"], 3), "volume": round(inf["volume"], 4), "length": round(inf["length"], 3), "mass": round(inf["mass"], 2),
                   "cost": round(inf["cost"], 2), "carbon": round(inf["carbon"], 2), "startDay": inf["start"], "endDay": inf["end"]}
            lo, hi = sv.min(0), sv.max(0)
            row["boundsScene"] = [[round(float(x), 4) for x in lo], [round(float(x), 4) for x in hi]]
            row["centerScene"] = [round(float(x), 4) for x in (lo + hi) / 2]
            dv = declared_volumes(el, infos[owner[gid]]["sc"])
            if dv:
                row["declaredVolume"] = round(dv, 5)
            rows.append(row)
            detail[gid] = {"psets": ps, "rateRow": inf["rate_row"], "materials": inf["materials"], "tris": int(len(f))}
        allv = np.concatenate([gm[g][0] for g in gm])
        mn, mx = allv.min(0), allv.max(0)  # scene frame
        glb_path = out / f"{sid}.glb"
        glb_bytes, tris = write_site_glb(glb_path, rows, gm, None)
        st.log(f"{glb_path.name}: {glb_bytes:,} bytes, {len(rows)} features, {tris:,} triangles")

        # georeference: what the file declares, and where the demo places it
        m0 = models[files[0][0]]
        mc = m0.by_type("IfcMapConversion")
        georef = {"declared": None}
        theta = 0.0
        if mc:
            c0 = mc[0]
            theta = math.atan2(c0.XAxisOrdinate or 0.0, c0.XAxisAbscissa if c0.XAxisAbscissa is not None else 1.0)
            crs = c0.TargetCRS.Name
            epsg = int(crs.split(":")[1])
            lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(c0.Eastings, c0.Northings)
            georef["declared"] = {"crs": crs, "eastings": c0.Eastings, "northings": c0.Northings, "orthogonalHeight": c0.OrthogonalHeight,
                                  "xAxisAbscissa": c0.XAxisAbscissa, "xAxisOrdinate": c0.XAxisOrdinate, "scale": c0.Scale,
                                  "rotationDeg": round(math.degrees(theta), 4), "lat": round(lat, 7), "lon": round(lon, 7)}
        pl = cfg["place"]
        geoid = cfg.get("geoidN", 0.0)
        hell = pl["ortho"] + geoid
        georef["placed"] = {"lat": pl["lat"], "lon": pl["lon"], "orthometric": pl["ortho"], "geoidN": geoid, "ellipsoidal": hell,
                            "note": pl["note"], "rotationDeg": round(math.degrees(theta), 4)}
        # tileset: tile frame is Z-up = IFC local frame; scene (x,y,z) = tile (x,-z,y)
        lo_t = np.array([mn[0], -mx[2], mn[1]])
        hi_t = np.array([mx[0], -mn[2], mx[1]])
        ctr, half = (lo_t + hi_t) / 2, (hi_t - lo_t) / 2 + 0.25
        ts = {"asset": {"version": "1.1", "generator": "geo-bim site_pipeline.py"},
              "geometricError": float(np.linalg.norm(half) * 2),
              "root": {"transform": enu_matrix(pl["lat"], pl["lon"], hell, theta),
                       "boundingVolume": {"box": [*map(float, ctr), half[0], 0, 0, 0, half[1], 0, 0, 0, half[2]]},
                       "geometricError": 0.0, "refine": "REPLACE", "content": {"uri": f"{sid}.glb"}},
              "extras": {"site": sid, "geoCoords": [pl["lat"], pl["lon"], hell], "rotationDeg": round(math.degrees(theta), 4),
                         "ifc": {"features": len(rows), "propertyTable": "ifcProducts", "class": "IfcElement"}}}
        (out / "tileset.json").write_text(json.dumps(ts, indent=1))
        # X3D twin
        (out / f"{sid}.x3d").write_text(x3d_text(sid, cfg["title"], rows, gm, (mn, mx)))
        hull = hull2d(allv_xy := [(x, -z) for x, y, z in allv[::max(1, len(allv) // 4000)]])
        cx, cy = np.mean([p[0] for p in hull]), np.mean([p[1] for p in hull])
        foot = [[round(cx + (x - cx) * 1.0 + (0.8 if x > cx else -0.8), 3), round(cy + (y - cy) * 1.0 + (0.8 if y > cy else -0.8), 3)] for x, y in hull]

        # graph
        def spatial(node, depth=0):
            kids = [k for k in UE.get_decomposition(node) if k.is_a("IfcSpatialElement") or k.is_a("IfcSpatialStructureElement")]
            cont = [e for rel in (getattr(node, "ContainsElements", []) or []) for e in rel.RelatedElements]
            return {"type": node.is_a(), "name": node.Name or node.is_a(), "elements": len(cont), "children": [spatial(k, depth + 1) for k in kids]}
        tree = [spatial(p) for p in m0.by_type("IfcProject")]
        relc = Counter()
        for d, m in models.items():
            for r in m.by_type("IfcRelationship"):
                relc[r.is_a()] += 1
        matagg = defaultdict(lambda: {"elements": 0, "mass": 0.0, "carbon": 0.0, "cost": 0.0})
        for r in rows:
            a = matagg[r["material"]]
            a["elements"] += 1
            a["mass"] += r["mass"]
            a["carbon"] += r["carbon"]
            a["cost"] += r["cost"]
        phase_tab = []
        for i, (name, _, wk) in enumerate(PHASES):
            s0, f0 = pdates[i]
            ix = [r for r in rows if r["phase"] == name]
            phase_tab.append({"name": name, "start": s0.isoformat(), "finish": f0.isoformat(), "progressAsOf": progress_on(s0, f0),
                              "elements": len(ix), "cost": round(sum(r["cost"] for r in ix), 2), "carbon": round(sum(r["carbon"] for r in ix), 2)})
        ratios = [r["volume"] / r["declaredVolume"] for r in rows if r.get("declaredVolume")]
        quality = {"declaredQtoElements": len(ratios), "volumeRatioMedian": round(float(np.median(ratios)), 3) if ratios else None,
                   "volumeRatioMin": round(float(min(ratios)), 3) if ratios else None, "volumeRatioMax": round(float(max(ratios)), 3) if ratios else None}
        sensors = [dict(s, posScene=[s["posLocal"][0], s["posLocal"][2], -s["posLocal"][1]]) for x in infos.values() for s in x["sensors"]]
        graph = {"site": sid, "frame": FRAME_NOTE, "georef": georef, "spatial": tree, "relationships": dict(relc.most_common()),
                 "materials": {k: {kk: round(vv, 2) for kk, vv in v.items()} for k, v in sorted(matagg.items())},
                 "schedule": {"start": pdates[0][0].isoformat(), "finish": pdates[-1][1].isoformat(), "asOf": AS_OF.isoformat(), "phases": phase_tab, "epoch": EPOCH.isoformat()},
                 "sensors": sensors, "ids": {"before": ids_before, "after": ids_after}, "clashes": clashes[:60], "clashCount": len(clashes),
                 "validation": st_info, "quantityCheck": quality, "added": {d: x["added"] for d, x in infos.items()}}
        (out / "graph.json").write_text(json.dumps(graph, indent=1, default=str))
        (out / "detail.json").write_text(json.dumps(detail, default=str))
        (out / "ifc-index.json").write_text(json.dumps({"schema": "ifc4_x3d", "count": len(rows), "elements": rows}, indent=0))
        st.log(f"tileset.json root = ENU({pl['lat']:.5f}, {pl['lon']:.5f}, {hell:.1f}) * Rz({math.degrees(theta):.2f} deg)")
        st.log(f"graph.json: {sum(relc.values())} relationships, {len(sensors)} sensors, {len(clashes)} clashes")

    tot = {"mass": sum(r["mass"] for r in rows), "carbon": sum(r["carbon"] for r in rows), "cost": sum(r["cost"] for r in rows)}
    def idsrate(res):
        a = sum(r["applicable"] for d in res.values() for r in d)
        p = sum(r["passed"] for d in res.values() for r in d)
        return round(100 * p / a, 1) if a else None
    summary = {"id": sid, "title": cfg["title"], "elements": len(rows), "triangles": tris, "glbBytes": glb_bytes, "totals": {k: round(v, 1) for k, v in tot.items()},
               "idsBefore": idsrate(ids_before), "idsAfter": idsrate(ids_after), "clashes": len(clashes), "sensors": len(sensors),
               "georef": georef, "footprint": foot, "boundsScene": [[round(float(x), 3) for x in mn], [round(float(x), 3) for x in mx]],
               "rotationDeg": round(math.degrees(theta), 4), "source": cfg["source"], "files": [d for d, _ in files]}
    (out / "run.json").write_text(json.dumps({"versions": run.versions, "site": sid, "steps": [s for s in run.steps if s["title"].startswith(sid)]}, indent=1))
    return summary


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("--sites", default="")
    a = ap.parse_args()
    data = Path(a.data_dir)
    cfgs = json.loads((HERE / "sites.json").read_text())
    rates = load_rates(HERE / "rates.csv")
    run = Run()
    summ = []
    for sid, cfg in cfgs["sites"].items():
        if a.sites and sid not in a.sites.split(","):
            continue
        t = time.perf_counter()
        summ.append(process_site(sid, cfg, data, rates, run, data))
        print(f"{sid}: {summ[-1]['elements']} elements, {summ[-1]['triangles']:,} tris, IDS {summ[-1]['idsBefore']} -> {summ[-1]['idsAfter']} %, "
              f"{summ[-1]['clashes']} clashes, {time.perf_counter() - t:.1f}s")
    (data / "sites.json").write_text(json.dumps({"asOf": AS_OF.isoformat(), "sites": summ, "ratesNote": "illustrative; see rates.csv",
                                                 "versions": run.versions}, indent=1, default=str))
    bad = [s for s in run.steps if not s["ok"]]
    for b in bad:
        print("STEP FAILED:", b["title"], b["lines"][-2:])
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
