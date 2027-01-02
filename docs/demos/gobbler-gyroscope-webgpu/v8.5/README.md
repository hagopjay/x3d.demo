# Gobbler Gyroscope v8.5: Demo World 3000 (Demo 23, version 8.5)

v1 to v8 are unchanged. v8.5 keeps every picture of v8, makes Works the showcase, and adds two new pictures: World and Turns.

![Ada and Rex in the showcase](shots/6-dancers.jpg)

## What is new since v8

| New | What it is |
|---|---|
| Works (key 6) | 27 real models, 15 of them new: a glass head that talks, two captured salsa dancers, a falling stone hall, a brain, the winter market, the Eiffel Tower, a 292 metre battery factory, sixteen orbitals. Search them, or pick a hall |
| Tools | Explode, X-ray, cut on three axes, hold and scrub the recorded motion, real size with a person of 1.70 m beside it. Point at a part to read its name and measures; an IFC part also gives its class, material and GlobalId |
| Save as X3D | The model on show as an X3D 4.0 file, made in the browser: part names, colours or picture, and rigid motion as interpolators. Skinned bodies and the talking head are saved as they stand |
| World (key 0) | 105 public demos with a picture, hung round the stage in the order they were published. Each lights up on its own day |
| Turns (key 9) | What a flywheel of work would have to show: a lesson used again by somebody else. 14 lessons followed from commit to commit through five stations. Six are closed and spin, eight are open |
| Midnight | When the replay crosses 1 January thirteen shells go up, one for each wheel, one streak for each commit |
| Film | A new cut of three minutes |
| Record | Refreshed on 2 January, with three more repositories |

![Six closed rings and eight open ones](shots/2-turns.jpg)

**Turns is the honest part.** The speed of a wheel counts commits, and commits are work, not learning. The project's own rule is that only reuse turns the wheel. The Gobbler's automatic loop has drafted 35 lessons in a simulated day and none has been reused, so its counter stays at 0. The tab also says where the flywheel comparison breaks.

**Part of the work is not on GitHub yet.** Those models are marked on the page, and the wheels, flames and lanes do not count them.

## Data

| Script in `source/` | Writes |
|---|---|
| `build_data.py`, `build_flame.py` | 1,903 commits, 47,796 file changes and 1,026 merges in 35 public repositories, 8 October to 2 January; 149 commits and merges by outside contributors are left out |
| `build_turns.py` | the 14 lessons. It stops if a commit is not on its repository's default branch. Which commits belong to one lesson was judged by hand |
| `build_world.py` | the wall, from the demo page's own cards and pictures |
| `build_week.py` | the texts for Works and Next. It stops if a number it quotes is no longer in its source file; some of those files are not public |
| `build_works.py`, `record/` | the models, from X3D, glTF and USD files and from motion recorded by running each demo's own solver |
| `build_splats.py` | 300,934 Gaussians from the Loomhall's triangles. Nothing was trained or captured |
| `build_twin.py`, `build_thumbs.py` | the X3D file of the wheels; the small pictures |

Chosen for the eye and not measured: the wheels' masses, the strength of a merge's blow, the light, how parts fly in and how far they explode.

## Checked

| Check | Result |
|---|---|
| X3D file of the wheels | x3d_mcp: valid against the X3D 4.0 schema, 0 errors, 0 warnings |
| Save as X3D | four models saved and checked (dancers, Topple, drill, robotics lab): all valid, 0 errors. The lab's file kept a few triangles without area; they are now left out |
| WebGL2 | all ten pictures, every tool, film, phone size, hover, click, search: no page errors |
| WebGPU | works with skin, speech, cut, X-ray and part picking, and Turns, drawn to a texture and read back: no console errors |
| Sound | the whole score rendered offline: 572 bells over 696 steps, no clipping |

All in headless Chrome on a software renderer. **Not tested:** a real graphics card, so no frame rate is quoted; Safari and Firefox; how it sounds on speakers. Below 32 frames a second the page gives up, in order, light shafts, the ice mirror, resolution, then sparks. Models load when first opened, up to 5 MB each.

`?gl=1` forces WebGL2. `?t=0.6&mode=flames` opens at a point on the record in a picture (3, 4, 8, 24, tree, flames, works, next, turns, world); `&work=car` picks a model.

## Third-party

three.js r188 (MIT), Marcellus and IBM Plex Sans Condensed (OFL); licences in `vendor/`. Other people's work in the models is credited in [works/licences/CREDITS.md](works/licences/CREDITS.md). `twin.html` uses the X_ITE copy in `demos/blenderizer-live/v1/vendor/x_ite/` (MIT). The carol is Lowell Mason's 1839 setting (public domain). The bird is `bird/gobbler.bin`, unchanged from v6.
