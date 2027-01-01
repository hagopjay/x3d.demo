# Proved equal, drawn differently

A proof of concept: a test for X3D engines that needs no reference picture. Two files that must mean the same scene, by laws of
ISO/IEC 19775-1 proved in Lean 4, are drawn by one engine. If the pictures differ, the engine is wrong.

Open `index.html` through any web server (`python -m http.server`). The page itself needs nothing. The live check needs WebGL 2.

| File | What it is |
|---|---|
| `app.js` | the page |
| `live.html` | a frame that holds one engine and gives back what its canvas shows |
| `data.json` | the laws, the 20 causes with their files, and the counts for each engine |
| `pairs.json` | 318 pairs for the live check, three for each law |
| `img/` | the pictures of the causes, and a wall of all laws for each engine, before and after the fixes |
| `eng/` | the engines: x3d.threejs and x3d.babylonjs as found (`three.js`, `babylon.js`) and repaired (`three2.js`, `babylon2.js`), X3DOM and X_ITE |

The harness, the laws, the proofs and the shrinker are `x3dlaws`, in a repository of its own.

## Licences

`eng/` holds builds of other projects, unchanged: X_ITE 16.9.3 (MIT, `eng/xite/LICENSE.md`),
X3DOM 1.8.4-dev at 4b27e03 (MIT or GPL, https://github.com/x3dom/x3dom), and x3d.threejs and x3d.babylonjs (MIT), which contain
three.js (MIT) and Babylon.js (Apache 2.0). The font is Gabarito (SIL Open Font License, `gabarito-OFL.txt`).
