# One behaviour, two standards v1 (Demo 93)

An X3D 4.0 event graph and the glTF 2.0 + KHR_interactivity file made from it, playing side by side and graded live.

- **Left:** X_ITE 16.6.0 plays each X3D scene with its ROUTEs (TimeSensor, TouchSensor, interpolators, Switch).
- **Right:** Babylon.js 9.32.0 plays the glTF that x3d.loom's `x3d.export` wrote from that scene: animations, a KHR_interactivity graph, KHR_node_selectability for clicks, KHR_animation_pointer and KHR_node_visibility.
- **Clicks reach both engines.**
  - A click in X_ITE fires the real TouchSensor, and is forwarded to Babylon as a pointer pick on the same node, so Babylon's own `event/onSelect` fires.
  - A click in Babylon is forwarded to X_ITE as the `touchTime → startTime` event its ROUTE carries.
- **The referee:** each moving channel is graded under the behaviour judge's pre-registered rules, next to the grade that judge recorded.

| Scene | What it carries |
|---|---|
| Two buttons | two TouchSensors, two clocks → `event/onSelect` → `animation/start` |
| Glow on click | ColorInterpolator → `emissiveFactor` (pointer tier) |
| Colour across hue 0 | X3D interpolates colour in HSV, glTF in RGB: the writer resamples until every chord is within 0.002 of the HSV path |
| Switch cycle | IntegerSequencer → Switch.whichChoice → `KHR_node_visibility` (with Babylon's bug and the workaround, toggle) |
| One clock, two targets | one TimeSensor drives a position and an orientation |
| Tumble | OrientationInterpolator about changing axes (slerp, one hemisphere) |
| Fade and tint | colour and transparency merged into one `baseColorFactor` channel |

## Measured

| Check | Result | Behind it |
|---|---|---|
| X3D → glTF, every case | 16 of 16 cases, every ROUTE mapped (2 to 6 per scene), convergence exact (the behaviour read back from the glTF equals the X3D's) | x3d.loom `x3d.export/tools/behaviour_roundtrip.js` (kit v3), three.js 0.187.0 GLTFExporter, Chromium 147 headless; `scenes/behaviour.json` |
| Live referee, the 7 scenes here | every channel grades as the judge recorded: 11 AGREE, and Switch cycle FAR on its 3 channels (0.79, 0.50, 0.29 of samples; the judge: 0.73, 0.45, 0.26), AGREE with the workaround | this page in headless Chromium 147 (SwiftShader), real mouse clicks, 30 Nov 2026 |
| Babylon vs X_ITE, judge's corpus | 69 AGREE, 6 NEAR, 8 FAR over 83 channels in 38 scenes; the 8 FAR are one Babylon visibility bug (FM 626), 11 / 11 AGREE with the workaround | x3d.loom `x3d.export/receipts/behaviour/`, 29 Nov 2026 |
| Noise floor | 83 / 83 AGREE, X_ITE against a second X_ITE | same |
| Planted faults | retarget 20 / 20, reverse 18 / 18, speed ×2 28 / 28, never start 28 / 28 caught | same |
| Page | 0 console errors over all 7 scenes and the workaround toggle | headless Chromium 147 |

Grades: the rows above are **Confirmed** on that rig. Real GPUs, phones, Safari and Firefox are **not measured**. The live referee compares the two engines at the same clock fraction over a rolling 3 s window, so its p95s differ in the last digits from the judge's recorded ones, which come from full recordings.

## How the referee reads it

These are the judge's rules (`x3d.export/tools/behaviour_judge.py`), written before its first graded run:

- **Translation and scale:** error over R, the extent of X_ITE's motion.
- **Rotation:** the angle, in degrees.
- **Colour:** the largest component difference.
- **Visibility:** the share of samples that differ.
- **Grades:** AGREE ≤ 2 % (2°, 0.02 colour units); NEAR ≤ 8 %; FAR above.
- **Loops** are compared on phase. An X3D loop with startTime 0 runs on the epoch, while glTF's `onStart` runs from load; that's a documented difference.
- **HOLD:** before a click, nothing may move.

When a file has no camera, the page says so: Babylon gets a fallback orbit camera, and X_ITE shows its default view.

## Where the parts live

- **The mapping and its judge:** x3d.loom `x3d.export/` (BEHAVIOUR.md, INTERACTIVITY.md).
- **This page:** `index.html`, `app.js` (no build step), `style.css`.
- **Scenes:** `scenes/`, the X3D sources from `x3d.export/cases/behaviour/`, their glTFs, `behaviour.json`, and `switch-cycle-compat.gltf` made by the judge's own `compatVisMeshes`.

Credits and licences: `NOTICE.md`.
