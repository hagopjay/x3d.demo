# Giza v2.1, flown in x3d.wgpu v1 (Demo 94)

A 30-second flight over the Giza plateau of Giza v2.1, the scene `gobbler-worlds-within` nests. Every pixel was rendered by **x3d.wgpu**, a Rust X3D renderer on wgpu, on Metal.

- **Geometry:** 232k triangles over 5 Inlined files.
- **Materials:** PhysicalMaterials with baked albedo, normal and ORM maps.
- **The Sphinx:** a 160k-triangle mesh.
- **The Osiris Shaft:** torches scoped with `global='false'`.
- **The look:** 4× MSAA, sun shadows from the first DirectionalLight, bloom 0.18, and AgX tone mapping.

`index.html` plays `giza-flight.mp4`, with six stills as chapters.

## Measured

| Check | Result | Behind it |
|---|---|---|
| Frames | 900 of 900, 1920 × 1080, 30 fps, then H.264 (CRF 18), 30.0 s, 23.7 MB | `x3d-view render`, x3d.wgpu at `fa76105` (the behaviour branch, PR hagopjay/x3d.wgpu#11), release build; ffmpeg; `ffprobe` |
| Speed | 0.73 s for one full-HD frame, scene load included; 417 s wall for all 900 with 3 at a time | Apple M3, Metal (`x3d-view adapters`), `/usr/bin/time` |
| Load | the whole plateau in 274 ms: 165 shapes, 232,448 triangles, 12 lights, 72 ROUTEs | `x3d-view info giza-nest.x3d --load-all-inlines` |
| What x3d.wgpu did not draw | 16 ParticleSystems, 7 Text, 1 LocalFog, 36 TextureProperties, 4 MultiTextureTransform; 8 Billboards drawn as Groups; the 8 Khufu splat Inlines are not in the asset set | the same `info` loss report |

Grades: **Confirmed** on that machine. The film is a render, not a live view: no other GPU, and no browser (x3d.wgpu also builds for WebAssembly, see `wgpu-web`), is measured here.

## How it was made

- **`make_tour.py`** writes `giza-tour.x3d`.
  - The camera is a Viewpoint in a Transform. One TimeSensor (30 s, loop) drives a PositionInterpolator and an OrientationInterpolator on that Transform.
  - The keys come from a Catmull-Rom spline through hand-placed waypoints, each with its own look-at point, sampled 8 times a second and kept on one quaternion hemisphere.
  - There are three shots: the pyramids, the Sphinx, and inside the Osiris Shaft. The cuts are repeated keys, because no camera path flies from the sand into the Shaft.
  - The file is plain X3D 4.0, and any browser with Inline support flies it, given the assets.
- **`render_frames.py`** renders the flight frame by frame.
  - x3d.wgpu fixes a Viewpoint's world matrix when it reads the file, so it does not yet move a Viewpoint under an animated Transform. This is a known gap and a follow-up for x3d.wgpu.
  - Each frame therefore gets a small X3D file: the same sky and Giza Inlines, plus one Viewpoint at that frame's pose on the same spline.
  - It renders them with `x3d-view render` (`X3D_VIEW` points at the binary) and encodes them with ffmpeg.
  - `--probe` renders a handful of half-size frames to check the path first.
- **Landmarks** were taken from `x3d-view info --shapes`: Khufu at the origin, Khafre (−340, 58, 343), Menkaure (−581, 41, 740), the Sphinx (312, −30, 430), and the Osiris Shaft (224, −44, 446).

**The Giza assets are not in this folder.** The meshes and the 41 baked textures are x3d.demo's Giza v2.1 sources and are kept private. To render the flight yourself, put `giza-tour.x3d` and the scripts next to a `giza/` folder holding them.

Credits: `NOTICE.md`.
