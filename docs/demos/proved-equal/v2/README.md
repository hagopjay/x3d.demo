# Proved equal, drawn differently, version 2

A test for 3D engines that needs no reference picture. Two files that must mean the same scene, by a law of glTF or X3D, are drawn by one
engine. If the pictures differ, the engine is wrong.

New in version 2: 131 laws of glTF next to the 106 of X3D, eight glTF engines, your own .glb against every law, chains of 30 rewrites,
13 repairs that were tried inside other people's engines, planted faults, and a report that names the graphics card.
120 faults were planted in the glTF loader of three.js, and 69 of the 72 that change a picture were noticed.

Open `index.html` through any web server (`python -m http.server`). The live parts need WebGL 2. Version 1 must stay beside this folder,
because its `eng/` is used for the X3D engines.

| File | What it is |
|---|---|
| `app.js` | the page |
| `laws.js` | the glTF laws, the scene maker and the reader for your own model, bundled from `x3dlaws/gltf` |
| `drive.html` | a frame that holds one glTF engine |
| `live.html` | a frame that holds one X3D engine |
| `data.json` | the laws, the causes with their files, the planted faults, and the counts for each engine |
| `gl/`, `eng/xite/` | builds of the glTF engines |
| `models/` | five sample models |

## Licences

`gl/` holds npm builds: three.js 0.188.0 (MIT), Babylon.js 9.40.0 (Apache 2.0), PlayCanvas 2.25.0 (MIT), Filament 1.53.4 (Apache 2.0)
and the Khronos glTF Sample Renderer 1.2.0 (Apache 2.0). three.js and the Khronos renderer are bundled into one file each. X_ITE 16.9.3 is MIT. Filament's JavaScript has two functions changed so that it makes no code from text.

Models are from [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), with their pictures made smaller. Fox: PixelMannen (CC0),
rigged by tomkranis (CC BY 4.0), converted by @AsoboStudio and @scurest (CC BY 4.0). Lantern, boom box and barramundi fish: Microsoft (CC0).
Antique camera: UX3D (CC0). The font is Gabarito (SIL Open Font License, `gabarito-OFL.txt`).
