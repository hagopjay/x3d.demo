# Gobbler Gyroscope v8: the flames, the works and what comes next (Demo 23, version 8)

v1 to v7.5 are unchanged. v8 keeps everything in v7.5 and adds three pictures that stand on the ice.

![The flame graph](shots/5-flames.jpg)

## What is new since v7.5

| New | What it is |
|---|---|
| Flames (key 5) | Progress in all 32 repositories as a ring-shaped flame graph, laid out again at every moment of the replay. A block is a folder: as wide as its share of the commits, as hot as it is fresh (two thirds of the heat gone in four days). A commit that touched several folders is shared between them by files. Click a block to look inside; a small graph of each of the 14 busiest repositories stands in the panel |
| Works (key 6) | Twelve real models from 22 to 28 December, each with its checks and its limits: an exact-CAD gearbox, the Loomhall (IFC), a robotics lab and a robot arm in USD Physics, a tensegrity tower, a solver-grown bridge, the proving ground's dominoes, the climbing printer, two humanoids, the Gobbler GT and GT-D, the town. The sparks of the record settle on a model, then its parts fly in |
| Faults planted, faults caught | Ten sets of deliberate mistakes from the week. Two were held back from whoever wrote the checks and are drawn apart, because they score far lower and mean more |
| Next (key 7) | The Loomhall as 300,934 Gaussian splats with ten cameras round it. Each camera is a direction still to explore (validation, OpenUSD, physics, Blenderizer, xgpu, JEPA, Lean, DSPy, ontology, reality) with today's state, a first experiment and what would prove the idea wrong. World Labs' Atlas is the hub |
| Film | A new cut of 151 seconds |
| Record | Refreshed on 28 December |

![The splats and their cameras](shots/7-next.jpg)

**Most of the week's work is not on GitHub yet.** Those pieces are marked so on the page, and the wheels, flames and lanes do not count them.

## Data

`source/build_data.py` writes the record: 1,849 commits, 45,596 file changes and 998 merges in 32 public repositories, 8 October to 25 December 2026; 143 commits and merges by outside contributors are left out. `source/build_flame.py` counts the folders. `source/build_week.py` holds the texts for Works and Next, and stops if a number it quotes is no longer in its source file; it needs the project's files, which are not public. `source/build_works.py` turns X3D and USD models into compact meshes with their recorded motion. `source/build_twin.py` writes the X3D file.

`source/build_splats.py` makes the splats from the Loomhall's triangles: each is halved until its longest edge is about 1 % of the model, then replaced by the Gaussian with the same centre and spread, widened a little. Nothing was trained or captured. So the cloud's true shape is known, which is what an exam for made-up worlds needs.

Chosen for the eye and not measured: the wheels' masses, the strength of a merge's blow, spring stiffness, the light baked into the splats, how parts fly in, and the pace at which the Loomhall grows. Car, drone and several other models are thinned; the page says by how much.

## Checked

| Check | Result |
|---|---|
| X3D file | x3d_mcp: valid against the X3D 4.0 schema; semantic check 0 errors, 0 warnings |
| Splat renderer | its projection was compared by eye with a separate NumPy renderer on another cloud. That led to a sorting bug, now fixed |
| Picture on WebGL2 | all eight pictures, film, phone size, hover, click, zoom, stepping through works and cameras: no page errors |
| Picture on WebGPU | flames, works, splats and tree, rendered to a texture and read back: no console errors |
| Sorting 300,934 splats | 3.5 ms on this machine's processor |
| Sound | the whole score rendered offline: 540 bells over 632 steps, no clipping |

All in headless Chrome on SwiftShader. **Not tested:** a real GPU, so no frame rate is quoted; WebGPU presenting to the screen; Safari and Firefox; how it sounds on speakers. Below 32 frames a second the page gives up, in order, light shafts, the ice mirror, resolution, then sparks. Works and splats load when first opened, 0.1 to 11 MB each.

`?gl=1` forces WebGL2. `?t=0.6&mode=flames` opens at a point on the record in a picture (3, 4, 8, 24, tree, flames, works, next); `&work=car` picks a work.

## Third-party

three.js r188 (MIT), Marcellus and IBM Plex Sans Condensed (OFL); licences in `vendor/`. Robot models in `works/`: Franka Panda (Franka Robotics, Apache-2.0), ROBOTIS K1 (Apache-2.0), Unitree G1 (BSD-3-Clause); licences in `works/licences/`. Names and logos belong to their makers, who neither made nor endorse this page. `twin.html` uses the X_ITE copy in `demos/blenderizer-live/v1/vendor/x_ite/` (MIT). The carol is Lowell Mason's 1839 setting (public domain). The bird is `bird/gobbler.bin`, unchanged from v6.
