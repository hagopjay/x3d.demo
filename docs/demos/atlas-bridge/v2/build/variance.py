#!/usr/bin/env python3
"""variance: how much does Atlas change when only the seed changes? usage: variance.py scriptorium

Same request (12 Chisel views, same prompt, same X3D depth and cameras, enhancePrompt off), seeds 7 (original),
7 (repeat), 1, 2, 3, 4. Reports: (a) is the seed-7 repeat identical to the original, (b) picture PSNR between
seeds per view, (c) returned depth disagreement between seeds, (d) each seed's depth error against X3D,
(e) which X3D nodes (by DEF) change colour most across seeds. Writes receipts/scriptorium-variance.json.
"""
import json, sys, itertools
from pathlib import Path
import numpy as np
from PIL import Image
HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "kit"))
import atlas2x3d as A
slug = sys.argv[1]; out = HERE / "out" / slug
runs = {"seed7-original": "chisel-scriptorium", "seed7-repeat": "variance-scriptorium-seed7"}
runs.update({f"seed{s}": f"variance-scriptorium-seed{s}" for s in (1, 2, 3, 4)})
def img(r, i): return np.asarray(Image.open(out / runs[r] / f"view-{i:02d}.jpg").convert("RGB"), np.float64)
def dep(r, i): return A.read_exr_depth(out / runs[r] / f"atlas-depth-{i:02d}.exr").astype(np.float64)
def psnr(a, b): m = ((a - b) ** 2).mean(); return float("inf") if m == 0 else float(10 * np.log10(255 ** 2 / m))
names = json.loads((out / "names.json").read_text()); N = max(int(k) for k in names)
L = [names.get(str(j + 1), "") for j in range(N)]
def group(n):
    for p in ("Book", "Candle", "Column", "Lectern", "Chest", "Rug", "CrossStone", "DoorLeaf", "TableTop", "BenchSeat"):
        if n.startswith(p): return p
    return n.rstrip("0123456789_") or "background"
G = [group(n) for n in L]
R = list(runs); V = range(12)
rec = {"slug": slug, "runs": {r: json.loads((out / runs[r] / "operation.json").read_text())["id"] for r in R},
       "validator": "x3d_mcp 4d433af (scene); depth via atlas2x3d.read_exr_depth", "rig": "bpy 5.3.0 Cycles ids + numpy"}
# (a) determinism
a = [psnr(img("seed7-original", i), img("seed7-repeat", i)) for i in V]
same_px = [float(100 * (np.abs(img("seed7-original", i) - img("seed7-repeat", i)).max(2) <= 8).mean()) for i in V]
rec["determinism"] = {"psnr_db_per_view": a, "psnr_db_median": float(np.median(a)), "px_within_8_of_255_median_pct": float(np.median(same_px))}
# (b,c) pairwise
pairs = {}
for r1, r2 in itertools.combinations(R, 2):
    p = [psnr(img(r1, i), img(r2, i)) for i in V]
    dd = []
    for i in V:
        z1, z2 = dep(r1, i), dep(r2, i); ok = A.valid_depth(z1) & A.valid_depth(z2)
        dd.append(float(100 * np.median(np.abs(z1[ok] - z2[ok]) / z2[ok])))
    pairs[f"{r1}|{r2}"] = {"psnr_db_median": float(np.median(p)), "depth_rel_diff_median_pct": float(np.median(dd))}
rec["pairs"] = pairs
cross = [v for k, v in pairs.items() if k != "seed7-original|seed7-repeat"]
rec["across_seeds"] = {"psnr_db_median": float(np.median([c["psnr_db_median"] for c in cross])),
                       "psnr_db_range": [float(min(c["psnr_db_median"] for c in cross)), float(max(c["psnr_db_median"] for c in cross))],
                       "depth_rel_diff_median_pct": float(np.median([c["depth_rel_diff_median_pct"] for c in cross]))}
# (d) each seed's depth vs X3D (from analyze_chisel receipts)
rec["depth_vs_x3d"] = {}
for r in R:
    j = json.loads((HERE / "receipts" / f"{slug}-{runs[r]}.json").read_text())
    vs = [v["scaled_rel_err_median_pct"] for v in j["views"] if "scaled_rel_err_median_pct" in v] if "views" in j else []
    rec["depth_vs_x3d"][r] = {"global_scale": j.get("summary", j).get("global_scale_atlas_over_x3d"), "scaled_rel_err_median_pct": float(np.median(vs)) if vs else None}
# (e) per-node colour spread across the 5 distinct seeds (repeat excluded)
S5 = [r for r in R if r != "seed7-repeat"]
acc = {}
sheet = []
for i in V:
    ids = np.load(out / f"ids-{i:02d}.npz")["ids"].astype(np.int64) - 1
    st = np.stack([img(r, i) for r in S5])                 # 5,H,W,3
    sd = st.std(0).mean(2)                                   # per-pixel colour spread
    for gname in set(G):
        sel = np.isin(ids, [k for k, g in enumerate(G) if g == gname])
        if sel.sum() < 200: continue
        a_ = acc.setdefault(gname, [0.0, 0]); a_[0] += float(sd[sel].sum()); a_[1] += int(sel.sum())
    bg = ids < 0
    if bg.sum() > 200: a_ = acc.setdefault("(no node)", [0.0, 0]); a_[0] += float(sd[bg].sum()); a_[1] += int(bg.sum())
    if i in (0, 3, 6, 9):
        row = [Image.fromarray(img(r, i).astype(np.uint8)).resize((320, 180)) for r in S5]
        h = Image.fromarray(np.clip(sd * 4, 0, 255).astype(np.uint8)).convert("RGB").resize((320, 180))
        sheet.append(row + [h])
rec["node_colour_spread"] = dict(sorted({g: {"std_255": round(s / n, 2), "px": n} for g, (s, n) in acc.items()}.items(), key=lambda kv: -kv[1]["std_255"]))
W = Image.new("RGB", (320 * 6, 180 * len(sheet)))
for y, row in enumerate(sheet):
    for x, t in enumerate(row): W.paste(t, (320 * x, 180 * y))
W.save(HERE / "out" / "variance-sheet.jpg", quality=88)
(HERE / "receipts" / f"{slug}-variance.json").write_text(json.dumps(rec, indent=1))
print(json.dumps({k: rec[k] for k in ("determinism", "across_seeds", "depth_vs_x3d")}, indent=1)); print(json.dumps(rec["node_colour_spread"]))
