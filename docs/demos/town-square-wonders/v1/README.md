# World's Fair v2 · Town Square Wonders

Six landmarks at their real size, or up to ten times it. Fly over them, stand inside them, then put them in your own town square.

| Wonder | Source | Size | GLB | USDZ |
|---|---|---|---|---|
| Tour Eiffel | the repo's X3D 4.0 engineering masterclass | 334.5 m to the antenna tip | 1.15 MB | 4.2 MB |
| Observation wheel | the repo's wheel masterclass | 250 m rim, 269.7 m to the top capsule | 0.56 MB | 1.7 MB |
| Geodesic sphere | procedural, after Spaceship Earth (EPCOT, 1982) | 50.3 m sphere, 54.9 m tall | 1.39 MB | 1.3 MB |
| Pantheon | interior: the capture in `x3d.poc/pantheon.html`; shell and portico procedural | 43.3 m rotunda | 4.3 MB (+7.4 MB for live splats, only if you ask) | 5.3 MB |
| Pyramids of Giza | Masonic Lodge v4 Cycles bake | Khufu 230 m base, 138.5 m today | 1.69 MB | 2.3 MB |
| Suspension bridge | procedural, Golden Gate proportions | 1,280 m main span, 227 m towers | 0.21 MB | 0.75 MB |

All six come to 9.3 MB of GLB, loaded one at a time, the one you picked first.

## What is new in v2

- **Glass.** A shell slider for every wonder, a separate one for the Pantheon's interior, a section cut that slides in from the front, and a wireframe switch. The Pantheon and the sphere start see-through. The near wall of the Pantheon drops away when you look from outside, so the interior is always visible. Inside the sphere there is now a spiral ramp and a ride deck (invented, not EPCOT's).
- **Over-scale, x1 to x10,** per wonder or all six. Bigger wonders slide back along their own sight line until nothing overlaps (`src/layout.js`, tested on 2,000 random mixes). People and cars stay at true size, which is what makes the scale read.
- **Eight directions, twice.** Which way the fair (or, in Town Square, the wonder) stands from you, and which way each front faces. Auto keeps the v1 behaviour. In WebXR there is no compass, so there only the facing applies, relative to you.
- **Foundation, -10 m to +10 m.** Raised ones get a stepped stone plinth. Sunk ones go into the ground, also over a camera feed, through a depth-only street.
- **Stand here.** 29 first-person spots with your eyes 1.7 m above the floor: under the oculus, through the bronze doors, on the oculus rim, at the foot of the bridge tower, on the roadway, on the tower top, along the main cable, in the King's Chamber, in a wheel capsule, on the sphere's ramp and more. At street spots you keep your true distance from the building, so x4 looms four times taller. Works in the fair, in Town Square and in life-size WebXR.
- **Three interfaces.** Clean (H: nothing but the scene and one small dot), Standard, and Mission control (M: compass tape, heights at your scale, a live table of distance, bearing and apparent size, the sun's day, renderer stats, dimension lines, range rings, and the view as X3D you can copy).
- **Links hold everything.** The address bar always reproduces the view.
- **iPhone AR, on a table or at life size.** Every wonder ships as two USDZ files, `<id>-table.usdz` (30 to 75 cm, the bridge 1.25 m) and `<id>.usdz` (metres), plus `fair-table.usdz` with all six. The AR tab makes any other size from 1:1000 to x10 with your heading and foundation: `src/quicklook.js` changes the one placement matrix inside the shipped file, so the result is still a single plain USDZ. On a computer the same buttons download the file.

## The Pantheon's interior

The linked page is not a mesh: it is 500,000 Gaussian splats (a World Labs Marble world, drawn by X_ITE). To get a mesh out of it (`tools/pantheon/`):

1. **Level and scale it** (`align.py`, `metric.py`). The floor was 4.1 degrees off level and the dome leaned; both are corrected and the room is scaled once so floor to dome top is 43.3 m.
2. **Fuse it** (`tsdf.py`). Depth is rendered from 21 points inside the room and fused in a truncated signed distance field at 13 cm, then turned into triangles with marching cubes and simplified to about 200,000.
3. **Bake it** (`tex.py`). Each triangle takes its colour from the point that sees it best, into one 4096 x 4608 atlas. 82% of the triangles are textured that way; the rest get a flat colour from the nearest splats.
4. **House it** (`build_pantheon.py`). Drum, stepped dome, portico, doors and oculus rim at real dimensions. The plain band around the oculus was blown out by glare in the capture, so it is modelled. Surfaces the capture never saw (behind the columns) are plain.

**Live splats** draws 485,470 of the original Gaussians in your browser, sorted in a worker and drawn with their own shader (`src/splats.js`). It is sharper than the mesh and much heavier.

The sun's disc on the coffers and floor is computed per pixel from the real sun direction through an 8.2 m oculus. The capture's own light is baked in, so it does not move with the slider.

Licence: the source page's metadata says `license NONE`.

## Keys and URL

H clean · M mission control · N night · 0 to 6 pick a wonder · + and - size · W A S D or arrows walk, Shift runs · Esc step back.

`?w=<id|all>` · `&spot=pantheon.oculus` · `&ui=clean|std|busy` · `&cfg=giza~4~-5~90~1` (id, scale, foundation, front bearing or `a`, solidity; join several with `_`) · `&to=NE` · `&dist=400` · `&rep=splats` · `&ia=` `&cut=` (0 to 1) · `&night` · `&hour=8.8` · `&lat=..&lon=..` (test position) · `&nocache`. v1 links still work.

## Rebuild

```
npm i three@0.188 esbuild qrcode-generator @gltf-transform/cli meshoptimizer
tools/build.sh "$PWD/node_modules"                    # src/*.js + three.js -> app.js
node tests/sun-layout.test.mjs && node tests/town-center.test.cjs

pip install numpy scipy pillow scikit-image numba usd-core     # the Pantheon, from the saved x3d scene; run in one scratch folder
python3 look.py pantheon.x3d && python3 align.py && python3 tsdf.py && python3 tex.py 240000 && python3 build_pantheon.py out && python3 pack.py
gltf-transform webp out/pantheon.glb a.glb --quality 86 && gltf-transform meshopt a.glb pantheon.glb --level high
```

`python3 tools/ar.py <folder of per-wonder usdz> assets` writes the iPhone files (life size, table, fair). For AR the Pantheon's interior is baked at 85,000 triangles (`tex.py 85000`) with a 2048 x 2304 atlas.

`tools/build_landmarks.py` bakes the other five. Its Pantheon and its opaque sphere USDZ are v1's: do not overwrite the v2 files with them.

## Checked, and not checked

Checked in headless Chromium with software WebGL: every slider and button, all 29 spots at x1 and x5, all eight headings both ways, the tours, WebXR placement maths with a stand-in hit test, Town Square with a fake camera and position, the layout at 390 px, and the rebuilt USDZ files in OpenUSD.

Not checked: a physical iPhone, Android phone or headset, compass accuracy outdoors, and frame rate on a real GPU. GPS anchoring is metres-accurate at best.

Data: town centres © OpenStreetMap contributors (ODbL). three.js (MIT). Educational reconstructions, not for construction.
