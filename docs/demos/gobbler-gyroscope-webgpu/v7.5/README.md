# Gobbler Gyroscope v7.5: the same record, pushed further (Demo 23, version 7.5)

v1 to v7 are unchanged. v7.5 keeps v7's data rules and wheels and adds two pictures, real motion, sound, a film and an X3D file.

![The tree](shots/4-tree.jpg)

## What is new since v7

| New | What it is |
|---|---|
| Sparks with inertia | Each of the 44,886 sparks has a position and a velocity on the GPU (a compute shader on WebGPU, transform feedback on WebGL2, one source). Springs pull it to its place, a merge's shock passes through it, the mouse stirs it |
| Gyroscope equations | Each wheel is a symmetric top in soft gimbals. Axle and angular momentum are integrated; precession and nutation follow. A merge strikes its wheel across the axle |
| 24D | All 196,560 shortest vectors of the Leech lattice, built in `js/leech.js` from the squares modulo 23. In time order each is one 33-second slice of the record; 1,993 hold a commit or a merge |
| The 25th | Each wheel is a tier of a Christmas tree. Glass balls are the Loom's 44 laws, candles the 72 theorems Lean has checked, snowflakes the 636 failure modes, the garland the threads below |
| Threads | 170 commits on one wheel that name a repository living on another, read from full commit messages, with a chord diagram |
| 4D sister circles | On each wheel's torus, one circle per hour of the day (UTC), as bright as that wheel's commits in that hour |
| Sound | A day is a bar of eight three-hour steps; a wheel rings when it had commits in them. Synthesised in the page, no samples. Under the finished tree the bells play "Joy to the World" (1839) |
| Film | A 93-second directed pass. Shift-click Film also saves the picture as a video, without the captions |
| Read a commit | Point at a plume to read its commit, click to open it on GitHub |
| X3D twin | `gobbler-wheels.x3d`, one X3D 4.0 file with 1,827 commit lines, a TimeSensor per wheel and links; `twin.html` shows it in X_ITE |

What is chosen for the eye and not measured: the wheels' masses, the strength of a merge's blow, spring stiffness, the places of balls, candles and flakes. On the tree a spark keeps its wheel but not its day.

## Data

`source/build_data.py` writes `data/*.json` from clones of the repositories (git only, no network, no model) and stops if an evidence file or a quoted result is gone. 1,827 commits, 44,886 file changes and 987 merges in 32 public repositories, 8 October to 22 December 2026. 143 commits and merges by outside contributors are left out. Commits in the four shared repositories are sorted onto wheels by their words, so some sit on a neighbouring wheel. A name in a commit message counts as a thread only if it is not also a file or folder in that commit's own repository (95 left out). `source/build_twin.py` writes the X3D file from the same data.

## Checked

| Check | Result |
|---|---|
| Leech lattice | 196,560 distinct vectors of one length; from three of them the inner products come out as 1, 4,600, 47,104, 93,150, 47,104, 4,600, 1, as they must; the drawn picture has exact 12-fold symmetry |
| Gyroscope step | free precession within 0.1 % of the closed-form rate for a symmetric top, at two spins |
| X3D file | x3d_mcp: valid against the X3D 4.0 schema; semantic check 0 errors, 0 warnings. Its first run found a wrong `containerField` on 13 metadata nodes, now fixed. X_ITE 16.6 loads it with no console message and the wheels turn |
| Picture on WebGL2 | five views, film, phone size, hover, click, sound on, saving a video: no page errors |
| Picture on WebGPU | 3D, 4D, 24D and tree, rendered to a texture and read back: same picture, no console errors |
| Sound | the whole score rendered offline: 531 bells over 608 steps, no clipping |

All in headless Chrome on SwiftShader. **Not tested:** a real GPU, so no frame rate is quoted; WebGPU presenting to the screen; Safari and Firefox; how it sounds on speakers. Below 32 frames a second the page gives up, in order, light shafts, the ice mirror, resolution, then sparks. Phones draw 60,000 of the lattice's points.

`?gl=1` forces WebGL2. `?t=0.6&mode=4` opens at a point on the record in a mode (3, 4, 8, 24, tree).

## Third-party

three.js r188 (MIT), Marcellus and IBM Plex Sans Condensed (OFL); licences in `vendor/`. `twin.html` uses the X_ITE copy in `demos/blenderizer-live/v1/vendor/x_ite/` (MIT). The bird is `bird/gobbler.bin`, unchanged from v6.
