# Six X3D engines play 58 laws of time, and every slip is on paper

Pictures of still scenes cannot show a clock that never starts or an event heard twice. Here every scene is played on a clock that the test holds, and a coloured square writes down where it is. All 522 recordings can be played in the page, with the cause of each broken law. The two scenes of a law can also run live in the repaired x3d.threejs.

Open `index.html` through any web server (`python -m http.server`).

| File | What it is |
|---|---|
| `laws.json` | the 58 laws: both scenes, and the curve that the standard asks for |
| `tapes.json` | the recordings, in hundredths of a unit: `a` and `b` at 10 frames a second, `fast` at 40 |
| `app.js` | the chart |
| `x3d-three.js` | the repaired x3d.threejs, loaded only when a law is played live |

`T` in a scene is the moment at which the test begins. Copy puts the time of your own clock there.

## Limits

No engine kept all 58 laws. x3d.threejs, x3d.babylonjs and x3d.wgpu broke 8, 9 and 3 of them, and after the repairs they keep every one that could be recorded. 31 theorems in Lean 4 prove the rules for events and clocks. Nine laws could not be recorded in x3d.wgpu and nine in view3dscene, most of them for want of a pointer. view3dscene is the release of 2022 in Ubuntu. Everything ran on a software renderer.

## Licences

Page, scenes and recordings: this project. x3d.threejs contains three.js (MIT). Font Archivo (SIL Open Font License).
