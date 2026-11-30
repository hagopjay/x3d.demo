# Blenderizer Live v1 (Demo 95)

One X3D scene held by four peers at once: a **simulated** Blender workbench, X_ITE 16.6.0, Babylon.js 9.32.0 and x3d.wgpu (Rust on WebGPU). An edit in any of them travels to the other three, and a referee reads back what each one really holds.

**No Blender runs here.** The workbench is an X3D document (about 640 nodes: Rectangle2D, Text, TouchSensor, PlaneSensor) played by Babylon.js, over a store kept Blender's way: Z up, linear colours. "Bloom" stands in for a Geometry Nodes tree.

| Peer | Takes edits by | Makes edits by | Is read back from |
|---|---|---|---|
| Blender (simulated) | its own store, converted from X3D | sliders, gizmos, keys, timeline | that store, converted back |
| X_ITE | the SAI | its own PlaneSensors | the nodes' fields |
| Babylon.js | meshes and PBR materials | its gizmos | the meshes and materials |
| x3d.wgpu | `set_trs`, `set_materials` (new, see `src/x3d.wgpu-live-edit.patch`) | a pointer drag on its canvas | its engine state, from WebAssembly |

- **Paste your X3D** (XML encoding) and it replaces the scene in all four: nested Transforms, DEF / USE, primitives, IndexedFaceSet, IndexedTriangleSet, TriangleSet, the three material types, and ROUTEd Position, Orientation and Color interpolators. What is not carried is listed on the page. Nothing is fetched and no script runs.
- **Copy** the scene as X3D 4.0 with its own TimeSensor and ROUTEs, or copy the workbench itself as X3D.
- **Cut and scramble** an engine, then **import** it. X_ITE is imported from its own `toXMLString()`.
- **Plant a fault** in any peer, or **race** two peers for one field.

## Measured

| Check | Result | Behind it |
|---|---|---|
| Edit made in each of the four peers | 3,772 of 3,772 readable fields AGREE each time | the page's referee, 164 objects |
| Planted faults: swap axes, scale, double gamma, drop, late, in each peer | 20 of 20 seen in the planted peer and in no other; all clean after healing | same |
| Scramble one engine, then import it | X_ITE, Babylon and x3d.wgpu: about 480 fields off while cut, 0 off after | same |
| Real mouse drags in X_ITE and in x3d.wgpu | the object moves, the edit is credited to that engine, 0 fields off | Playwright mouse |
| Two peers, one field, one moment | a conflict is counted, the chosen policy decides, 0 fields off after | both policies |
| Pasted motion against X_ITE playing the same file | at most 2.1e-14 apart over 14 samples on a radius-5 orbit; shifting time by a tenth of a cycle gives 3.09 | nested orrery example, X_ITE's own fractions |
| Playback of the bloom | 48 and 53 fps in two runs, 36,800 and 40,800 edits a second, 0 fields off | headless Chromium 147, Metal, Apple M3, on a machine also doing other work |
| x3d.wgpu | 164 objects in 8 draw calls | its own counters |
| Page | 0 console errors, 0 failed requests, 0 requests to other sites; no sideways scroll at 400 px | Chromium 147 |
| Core rules | 9 of 9 | `node --test src/core.test.mjs` |
| x3d.wgpu scene crate, with the patch | 92 pass (3 new) | `cargo test -p x3d-scene` |

AGREE is within 2 % of the scene's extent, 2° or 0.02 of a colour; NEAR within 8 %.

Grades: **Confirmed** on that rig only. **Not measured:** Safari, Firefox, phones' GPUs, and the WebGL2 fallback of x3d.wgpu. x3d.wgpu does not report metallic or roughness, so those two fields are ungraded there. Agreement is of state, not pixels: each engine lights and tone-maps its own way. Picking in the x3d.wgpu view uses Babylon's copy of the triangles.

**The real add-on,** on files rather than live (x3d.loom `x3d.export` receipts, x3d-blender-io 2.9.1): the same behaviour in 15 of 15 scenes through X3D → Blender → X3D → glTF; a second X3D round trip changed nothing in 242 of 256.

## Files
`index.html` is the built page (x3d.wgpu inlined as gzipped WebAssembly). `src/` is what it is built from: `core.js` (document, link, referee), `paste.js`, `x3dui.js` (the X3D interface player), `workbench.js`, `peers.js`, `app.js`, `page.html`, `build.mjs`. x3d.wgpu is `624d7ca` of hagsmac/x3d.wgpu (branch `director-webgpu`) plus the patch. Credits: `NOTICE.md`.
