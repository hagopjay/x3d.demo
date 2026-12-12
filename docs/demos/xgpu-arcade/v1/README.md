# x3d.wgpu arcade (v1)

Nine playable pages from the x3d.wgpu project, one folder each, with a gallery at `index.html`.

| Folder | What | Renderer |
|---|---|---|
| `phosphor-treads/` | Phosphor Treads, tank arena shooter | three.js r171 WebGPURenderer (jsDelivr) |
| `rain-delay/` | Rain Delay, rain street racer with netcode smoothing | three.js r171 WebGPURenderer |
| `lantern-drift/` | Lantern Drift, kite game (new) | x3d.wgpu wasm |
| `x3d-live/` | x3d.wgpu Live, renderer feature tour, 15 scenes (new) | x3d.wgpu wasm |
| `studio-v5/`, `agent-studio/`, `arena/`, `stadium/` | Spatial Agent Studio v5, v6, v7 (arena), v8 (stadium): the Web of Worlds series | three.js r171 WebGPURenderer |
| `shader-atlas/` | Spatial Agent Studio v9, Shader Atlas: the v8 stadium plus a live shader compile panel (added later) | three.js r171 WebGPURenderer |
| `field-study/` | Field Study compute lab v6 | hand-written WebGPU |

The game and showpiece pages (v1 to v8) are byte-for-byte the files in `hagopjay/x3d.wgpu` `web/demos/` on main (b7cc7cf).

`x3d/` is shared by the two x3d.wgpu pages: `pkg/` is x3d.wgpu branch `nodes/ecmascript` at 1427ba9 built with `web/build.sh`
(rustc 1.97.0, wasm-bindgen 0.2.130, profile `web`, feature `ecmascript`), `sound.mjs` and `scenes/` come from the same commit,
and `boot.mjs` is the WebGPU-then-WebGL2 start-up both pages use.

Checked in headless Chrome 158 on SwiftShader (CPU): both x3d.wgpu pages render on WebGPU and on WebGL2, all 15 Live scenes
load with 0 console errors, and Lantern Drift's autopilot collects lanterns over a simulated 40 s run. The three.js pages
were not re-run here (they were checked where they were built). Real-GPU frame rates were not measured.

x3d.wgpu is MIT OR Apache-2.0.

`shader-atlas/index.html` is x3d.wgpu `web/demos/agent-studio-shader-atlas.html` with one change: its masterclass link points at
`../../../gpu-masterclass/v1/` on this site instead of the Pages URL.
