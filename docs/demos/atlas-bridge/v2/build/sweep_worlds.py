#!/usr/bin/env python3
"""sweep_worlds: the feature-size sweep. One straight stone flight, the same 1.50 m rise over a 3.00 m run in every
world; only the step size changes (rise 0.05, 0.10, 0.20, 0.30, 0.50 m; tread = 2 x rise). Each world has three
Viewpoints at 3, 6 and 12 m from the middle of the flight, eye height 1.6 m, 40 deg to the side so both risers and
treads show. Depth for Atlas is the analytic ray cast of the X3D file (kit/x3dcast.py), which is also the witness.
Writes worlds/sweep-rNNN.x3d, out/sweep-rNNN/{cameras.json, names.json, depth-NN.exr, cast-NN.npz}, receipts/sweep-prepare.json.
"""
import json, math, sys, hashlib
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "kit"))
import scenes as SC, x3d2atlas as X, x3dcast, atlas2x3d as A

RISES = [0.05, 0.10, 0.20, 0.30, 0.50]
DIST = [3.0, 6.0, 12.0]
H, RUN, W = 1.50, 3.00, 1.60
STONE, PAVE, WALL = (0.72, 0.62, 0.48), (0.55, 0.52, 0.47), (0.80, 0.76, 0.68)
rec = {"design": __doc__.strip().split("\n\n")[0], "worlds": []}
for r in RISES:
    n = round(H / r); t = RUN / n
    slug = f"sweep-r{int(round(r * 1000)):03d}"
    s = SC.Scene(slug, f"Feature-size sweep, rise {r:.2f} m", "invented for the feature-size sweep; CC0",
                 "Weathered sandstone staircase with dark mortar joints between every step, hard raking sunlight from the left, plain plaster courtyard walls, worn stone paving")
    s.center = (0.0, H / 2, 0.0)
    s.box("ground", "Ground", (-14, -0.2, -14), (14, 0.0, 14), PAVE)
    s.box("walls", "WallBack", (-14, 0, -14.4), (14, 4.0, -14), WALL)
    s.box("walls", "WallLeft", (-14.4, 0, -14), (-14, 4.0, 14), WALL)
    for k in range(n):                                   # step k: from the front (z = +RUN/2) back, each a full-width box down to the ground
        z1 = RUN / 2 - k * t; z0 = z1 - t
        s.box("stair", f"Step{k:02d}", (-W / 2, 0.0, z0), (W / 2, (k + 1) * r, z1), STONE)
    s.box("stair", "Landing", (-W / 2, 0.0, -RUN / 2 - 1.0), (W / 2, n * r, -RUN / 2), STONE)
    tgt = np.array([0.0, H / 2, 0.0])
    for d in DIST:
        a = math.radians(40)
        pos = tgt + np.array([d * math.sin(a), 0, d * math.cos(a)]); pos[1] = 1.6
        s.cam(f"{d:g} m", tuple(pos), tuple(tgt))
    s.meta += [("rise_m", f"{r}", "C"), ("tread_m", f"{t:.4f}", "C"), ("steps", f"{n}", "C")]
    wpath = HERE / "worlds" / f"{slug}.x3d"; wpath.write_text(s.xml())
    out = HERE / "out" / slug; out.mkdir(parents=True, exist_ok=True)
    prims, skipped = x3dcast.load_x3d(wpath)
    vps = [v for v in x3dcast.load_viewpoints(wpath) if v["DEF"].startswith("Cam")]
    cams = []
    for i, vp in enumerate(vps):
        cj = X.viewpoint_to_camera(vp, 1280, 720); cam = A.parse_camera(cj)
        z, ids, nrm = x3dcast.cast(prims, cam)
        X.write_depth_exr(out / f"depth-{i:02d}.exr", z)
        np.savez_compressed(out / f"cast-{i:02d}.npz", depth=z.astype(np.float32), ids=ids, normals=nrm.astype(np.float16))
        cams.append({"name": vp["DEF"], "description": vp.get("description", ""), "camera": cj})
        stair_px = int(np.isin(ids, [j for j, p in enumerate(prims) if p.name.startswith("Step")]).sum())
        rec["worlds"].append({"slug": slug, "rise_m": r, "tread_m": round(t, 4), "steps": n, "view": i, "distance_m": DIST[i],
                              "stair_px": stair_px, "riser_px_tall": round(float(cam.fy * r / DIST[i]), 2)})
    (out / "cameras.json").write_text(json.dumps(cams, indent=1)); (out / "names.json").write_text(json.dumps([p.name for p in prims]))
    print(slug, n, "steps", len(prims), "solids", skipped)
sys.path.insert(0, "/home/user/x3d_mcp/src")
from validation.validate import validate_xml
for r in RISES:
    p = HERE / "worlds" / f"sweep-r{int(round(r * 1000)):03d}.x3d"; v = validate_xml(p.read_text())
    rec.setdefault("valid", {})[p.name] = {"valid": bool(v.get("valid")), "errors": v.get("errors", [])[:3], "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
rec["validator"] = "hagopjay/x3d_mcp validate_xml (bundled X3D 4.1 XSD)"
(HERE / "receipts" / "sweep-prepare.json").write_text(json.dumps(rec, indent=1))
print(json.dumps({k: v for k, v in rec.items() if k == "valid"}, indent=0)[:600])
for w in rec["worlds"]: print(w)
