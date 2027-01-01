# Four formats meet in one X3D scene, and each gets its own file back

One X3D scene carries a USD car kit, a glTF lantern, a ROS robot and an IFC building, 68 files together. The robot stands on the USD truck and holds the glTF lantern in front of the IFC house. All 68 files come back byte for byte. Change a car, a joint, a colour or the chimney, and the change is written into the right line of the right file. Your own .usda, .glb, .urdf or .ifc file can make the same trip in the page.

Open `index.html` through any web server (`python -m http.server`). The picture needs WebGL 2, and SHA-256 needs `localhost` or https.

| File | What it is |
|---|---|
| `meeting-place.txt` | the X3D scene. Rename it to `.x3d` to open it elsewhere, or use Download X3D in the page |
| `m/lens.js`, `m/scene.js` | source files into X3D and back |
| `m/usd.js`, `m/glb.js`, `m/urdf.js`, `m/ifc.js` | the four readers |
| `m/world.js`, `picture.js` | the picture, drawn from the text of the scene |
| `list.json` | size and SHA-256 of the 68 source files |

## Limits

2,655 public files came back unchanged in tests, and 14 theorems in Lean 4 say why. Parts that are added or deleted in the scene are not written back, and the pose of the robot stays in X3D. IFC openings are not cut in the picture. Software that saves X3D with fewer than nine digits loses digits that some files need.

## Licences

Cars: USD Mini Car Kit by Robin-Yann Storm, models by Kenney (CC0). Lantern: Khronos glTF sample by Microsoft (CC0), with smaller pictures. Robot: UFACTORY xArm7 from example-robot-data (BSD-3-Clause). Building: buildingSMART sample files (CC BY 4.0). three.js (MIT). Fonts Schibsted Grotesk and Sometype Mono (SIL Open Font License).
