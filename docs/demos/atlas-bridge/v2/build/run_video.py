#!/usr/bin/env python3
"""run_video: an X3D camera path (Viewpoint + interpolators, sampled as X3D plays it) -> one atlasGenerate call.
usage: run_video.py scriptorium --cap N [--dry-run]

Context = the 12 Chisel scriptorium views, each with the X3D depth and camera it was made from.
Targets = out/<slug>/path-cameras.json (192 cameras, 8 s at 24 fps, from build/make_path.py).
Picture only (returnDepth false): 40 + 8 x 191 = 1,568 credits. One request, never split (a split path
loses frame-to-frame consistency). Frames land in out/<slug>/video-path/, then ffmpeg makes path.mp4.
"""
import argparse, json, subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "kit"))
import x3d2atlas as X
from atlas_client import AtlasClient, price
ap = argparse.ArgumentParser(); ap.add_argument("slug"); ap.add_argument("--cap", type=int, required=True)
ap.add_argument("--views", default="chisel-scriptorium"); ap.add_argument("--dry-run", action="store_true")
a = ap.parse_args()
out = HERE / "out" / a.slug; src = out / a.views
cams = json.loads((out / "cameras.json").read_text()); targets = json.loads((out / "path-cameras.json").read_text())
prompt = (HERE / "prompts" / f"{a.slug}.txt").read_text().strip()
ctx_files = [(src / f"view-{i:02d}.jpg", out / f"depth-{i:02d}.exr", cams[i]["camera"]) for i in range(len(cams))]
if a.dry_run:
    body = X.generate_request([{"imageAsset": "x", "depthAsset": "x", "camera": c} for _, _, c in ctx_files], targets, prompt, return_depth=False)
    print(f"dry run: {len(ctx_files)} context, {len(targets)} targets, price {price('atlasGenerate', body)}"); sys.exit(0)
c = AtlasClient(HERE / "out" / "ledger.json", cap=a.cap)
ctx = [{"imageAsset": c.upload(img, name=f"{a.slug}-ctx-{img.stem}.jpg"), "depthAsset": c.upload(dep, name=f"{a.slug}-{dep.name}"), "camera": cam} for img, dep, cam in ctx_files]
body = X.generate_request(ctx, targets, prompt, return_depth=False)
dest = out / "video-path"; dest.mkdir(parents=True, exist_ok=True)
(dest / "request.json").write_text(json.dumps(body, indent=1))
e = c.submit("atlasGenerate", body, f"video:{a.slug}:path192", expect_price=1568)
print(f"submitted: operation {e['operation']} price {e['price']} | {c.summary()}", flush=True)
op = c.wait(e, timeout_s=3600, poll_s=20); c.save_operation(op, dest)
if not op.get("done") or op.get("error"):
    print("NOT DONE or ERROR:", json.dumps(op.get("error"))[:800]); print(c.summary()); sys.exit(1)
for k, f in enumerate(op["response"]["frames"]):
    c.download(f["imageAsset"]["assetId"], dest, f"frame-{k:03d}")
ext = next(dest.glob("frame-000.*")).suffix
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "24", "-i", str(dest / f"frame-%03d{ext}"),
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", str(dest / "path.mp4")], check=True)
print(f"done in {e.get('seconds')} s | {c.summary()}")
