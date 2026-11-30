#!/usr/bin/env python3
"""Render the Giza flight frame by frame with x3d.wgpu (x3d-view render), then encode it with ffmpeg.

x3d.wgpu fixes a Viewpoint's world matrix when it parses the file, so a Viewpoint under an animated Transform does not move
yet (giza-tour.x3d's rig flies in X_ITE, not in x3d.wgpu). Here each frame gets its own small X3D file: the same sky and
Giza Inlines, and one Viewpoint at the pose make_tour.py's spline gives for that time. x3d.wgpu draws every pixel.

    python3 render_frames.py --probe 0 9 12.5 17 21 24.5 27.5 29.9   # a few frames, half size, to check the path
    python3 render_frames.py --fps 30 --jobs 3                       # all frames, then giza-flight.mp4
"""
import argparse, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from make_tour import WAYPOINTS, DURATION, pose, look_rotation, quat_to_aa, f

HERE = os.path.dirname(os.path.abspath(__file__))
VIEW = os.environ.get("X3D_VIEW", "x3d-view")   # the x3d.wgpu viewer: set X3D_VIEW or put it on PATH
LOOK = ["--load-all-inlines", "--msaa", "4", "--tone-map", "agx", "--bloom", "0.18", "--shadows"]


def frame_x3d(t):
    e, a = pose(t)
    aa = quat_to_aa(look_rotation(e, a))[1]
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<X3D profile="Immersive" version="4.0"><head><meta name="description" content="Giza flight, t = {t:.3f} s"/></head><Scene>
<NavigationInfo headlight="false"/><Background skyColor="0.05 0.06 0.12"/>
<Viewpoint description="t {t:.3f}" position="{' '.join(f(v) for v in e)}" orientation="{' '.join(f(v) for v in aa)}" fieldOfView="0.85"/>
<Transform scale="11000 11000 11000"><Inline url='"../giza/sky.x3d"'/></Transform>
<Inline url='"../giza/giza-nest.x3d"'/>
</Scene></X3D>
"""


def render(k, t, out_dir, size):
    src = os.path.join(HERE, ".frames", f"f{k:05d}.x3d")
    with open(src, "w") as fh:
        fh.write(frame_x3d(t))
    png = os.path.join(out_dir, f"f{k:05d}.png")
    r = subprocess.run([VIEW, "render", src, "--viewpoint", "0", "--size", size, *LOOK, "-o", png], capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(png):
        return f"frame {k} t={t:.2f}: {r.stderr.strip().splitlines()[-1] if r.stderr.strip() else 'no image'}"
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--probe", nargs="*", type=float)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--size", default="1920x1080")
    args = ap.parse_args()
    os.makedirs(os.path.join(HERE, ".frames"), exist_ok=True)
    if args.probe:
        out = os.path.join(HERE, "probe"); os.makedirs(out, exist_ok=True)
        for i, t in enumerate(args.probe):
            err = render(9000 + i, t, out, "960x540")
            print(f"probe t={t}: " + (err or f"probe/f{9000 + i:05d}.png"))
        return
    out = os.path.join(HERE, "frames"); os.makedirs(out, exist_ok=True)
    n = int(DURATION * args.fps)
    with ThreadPoolExecutor(args.jobs) as pool:
        errs = [e for e in pool.map(lambda k: render(k, k / args.fps, out, args.size), range(n)) if e]
    print(f"{n - len(errs)} of {n} frames rendered" + ("; " + "; ".join(errs[:5]) if errs else ""))
    if errs:
        sys.exit(1)
    mp4 = os.path.join(HERE, "giza-flight.mp4")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(args.fps), "-i", os.path.join(out, "f%05d.png"),
                    "-vf", f"fade=t=in:st=0:d=0.8,fade=t=out:st={DURATION - 1.2}:d=1.2", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-crf", "18", "-preset", "slow", "-movflags", "+faststart", mp4], check=True)
    print("wrote", mp4)


if __name__ == "__main__":
    main()
