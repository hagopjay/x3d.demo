# Gobbler Gyroscope v7: the flywheels, on the real record (Demo 23, version 7)

v1 to v6 are unchanged. v7 is a new scene. It keeps the idea (flywheels round the Gobbler) and replaces what turned them.

![v7, 3D](shots/1-gyroscope.jpg)

## What replaced the simulation

| In v6 | In v7 |
|---|---|
| 30,000 replicas of the Gobbler graph, moved by a random generator tuned to five simulated days | 44,807 sparks, one per file changed by 1,825 commits in 32 public repositories, 8 October to 22 December 2026 |
| Simulated Haiku calls and a projected price per day | removed; the Gobbler repository holds no recorded run with a real model |
| Admissions falling into the core at a modelled rate | 985 merged pull requests, each at the time it was merged |
| Refusal rates from the same simulated tapes | blind-court scores, the flywheel ledger and the weekly Blender run, read from x3d.loom |
| 273 failure modes, typed in | 636, counted from `LOOM-v1.md` day by day |
| Ten wheels from an October graph | thirteen, sorted from where the commits went |
| 27 lanes graded on 25 November | 36 lanes regraded on 22 December. Two went down: the Assayer and the Gobbler graph were "live" in v6 on simulated days only |

## The three pictures

- **3D**: a nested gyroscope. Heavier wheels hold more commits. Spin follows commits in the trailing seven days; precession and wobble grow as spin falls, as on a real gyroscope. The units are not physical.
- **4D**: the same wheels as fibres of the Hopf fibration, by stereographic projection. Every pair of the thirteen circles was checked to be linked exactly once, at both ends and the middle of the 4D swing (234 Gauss linking integrals).
- **8D**: the 240 roots of E8 on their Coxeter plane, 8 rings of 30 with 6,720 edges. In time order each root is 1/240 of the record.

The cage round the bird is a 24-cell, the regular solid that exists only in four dimensions. Its 24 corners are the hours of the day (UTC), as bright as the commits in that hour.

## Data

`source/build_data.py` writes `data/*.json` from clones of the repositories (git only, no network, no model). It stops if an evidence file is missing or a quoted result is no longer in the file it came from.

- Commits by outside contributors are left out and counted (143 commits and merges). No author name is written.
- A commit goes to its repository's wheel. Commits in `x3d.loom`, `x3d.demo`, `x3d.docs` and `x3d.lab` are sorted by words in their subject and paths, so some will sit on a neighbouring wheel.
- Copied-in libraries count as file changes.
- "Fix" means the subject says so.
- On load the page asks GitHub's public events endpoint once for anything newer. If that fails it says so and keeps the snapshot.

## Tested, and on what

| Check | Result |
|---|---|
| WebGL2, live loop, 1280 x 760: replay, modes, isolate a wheel, scrub, tabs, keys | works, no page errors |
| WebGPU, rendered to a texture and read back | same picture as WebGL2, no console errors |
| Phone size, 390 x 844 | laid out, no sideways scroll |
| GitHub events | read live once from this page; the refused case (HTTP 403) shows the snapshot |

All in headless Chrome for Testing 159 on SwiftShader. **Not tested:** a real GPU, so no frame rate is quoted; WebGPU presenting to the screen, which this rig cannot do; Safari and Firefox. If the page runs below 32 frames a second it lowers resolution, then draws fewer sparks, and the About tab says how many.

`?gl=1` forces WebGL2. `?t=0.6&mode=4` opens at a point on the record in a mode.

## Third-party

three.js r188 (MIT), Marcellus and IBM Plex Sans Condensed (OFL); licences in `vendor/`. The bird is `bird/gobbler.bin`, unchanged from v6, from the X3D in x3d.gobbler `mascot/glass/`.
