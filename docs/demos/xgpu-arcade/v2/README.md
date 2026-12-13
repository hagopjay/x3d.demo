# x3d.wgpu arcade (v2)

v2 adds six pages and a new gallery; every v1 page stays in `../v1/` and the gallery links to it there.

| Folder | What | Renderer |
|---|---|---|
| `dis-scope/` | DIS tactical scope with live track, wire and engagement feeds ([README](dis-scope/README.md)) | x3d.wgpu wasm |
| `light-organ/` | Light Organ, WebGPU instrument played from the typing keyboard (+ `light-organ-v2.x3d`) | hand-written WebGPU |
| `organ-x3d/` | The same organ as one X3D 4.0 file (KeySensor, ECMAScript Script, X3D Sound) | x3d.wgpu wasm |
| `bench/` | Live A/B bench: each renderer feature off and on, medians, 95 % bootstrap interval, per-pass GPU split | x3d.wgpu wasm |
| `benchmark/` | Sample HTML report from the native `x3d-view abtest` (llvmpipe, 640x360) | static |
| `x3d-live/` | All 50 scenes in x3d.wgpu's `scenes/`, grouped, with Truth mode (path tracer; `T` key or `?truth=1`) | x3d.wgpu wasm |
| `img/raster-vs-truth.png` | Raster vs path-traced comparison from the path tracer branch | static |

`x3d/pkg` is x3d.wgpu main 4e213cf plus the path tracer branch (pathtrace-complete fd89280), with four changes: `scene.wgsl` line 210 parenthesised
(Chrome's WGSL compiler rejects `a * b ^ c * d`, so on main the scene pipeline is invalid in browsers), and
`Viewer::gpu_passes()` (per-pass GPU ms) added to `x3d-web`, and a Truth binding in `x3d-web` (`set_truth`, `set_denoise`, `truth_info`) that swaps the raster frame for the progressive path tracer. Truth mode needs WebGPU and GPU culling. Fourth, x3d.wgpu 652cd85 (fix/wgsl-tint): every array texture gets at least two layers, so WebGL2 keeps it an array; without it the WebGL2 fallback drew an empty canvas. Built with `web/build.sh`'s steps, rustc 1.97.0,
wasm-bindgen 0.2.130. `x3d/sound.mjs` and `x3d/scenes/26_abtest_city.x3d` are from the same commit.

Checked in headless Chrome 158 on SwiftShader (CPU), WebGPU: all four pages start with no console errors. Real-GPU
numbers were not measured.


WebGL2 (Chrome 158, ANGLE on SwiftShader, `?backend=gl`): all 50 Live scenes load with 0 GL errors and 0 page errors.
