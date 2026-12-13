# Spatial Agent Studio v9 and v10: Shader Atlas and Shader Lab

The stadium demo (X3D 4.0 document edited by an on-device agent, Rapier physics, crowd, light show, portal tour through X3D worlds), with a layer that shows how its shaders reach the GPU. Press **S** in either page.

## v9 · Shader Atlas (`../studio-v9/`)
- **Route:** the compile chain this browser actually takes, detected live: WGSL through Tint (Chrome, Edge), Naga (Firefox) or WebKit's compiler (Safari, every iOS browser), to MSL, HLSL or SPIR-V; and the WebGL2 fallback through ANGLE, read from its renderer string. The LED ribbon around the arena shows the same chain.
- **Compiler at work:** every shader module and pipeline three.js asks for is counted as it compiles (lines, p50/p95 pipeline time, compiler messages). Each portal on the tour (T) reports what its new world cost the compiler.
- **X-ray, ANGLE peek, compute lab:** the generated shader for any object; an X3D ComposedShader-style GLSL shader shown after ANGLE's translation; a 4 M-float WGSL reduction with and without `subgroupAdd`, checked against JavaScript.

## v10 · Shader Lab (this folder)
- **Shader lab:** type a `shade(uv, t, beat)` function in WGSL (WebGPU) or GLSL ES (WebGL2). The browser's own compiler checks it first, with errors by line; three.js then builds it on a scratch material; only then does it replace the live one on the jumbotron, a sky dome, or both. Five presets, including one broken on purpose with the `*`/`^` precedence rule that Tint enforces and Naga did not.
- **Warm-up:** every pipeline is compiled behind the loading screen (`renderer.compileAsync`), and the atlas reports how many and how long.
- **Frame pacing:** the last 240 frame times, with 60 and 30 fps lines; compile hitches show up as spikes.
- **Bandwidth sweep:** 1 M, 4 M and 16 M floats, read back to JS against kept on the GPU, in GB/s, with a 2D dispatch for 16 M (65,536 workgroups is one past the per-dimension limit).
- **X-ray:** syntax highlighting, line numbers, search, copy, and a short anatomy of each shader (bindings, functions, entry points, texture reads).

The [GPU shader ecosystem masterclass](../gpu-masterclass/) explains every layer the atlas measures.

## Tested
Headless Chrome on SwiftShader (a CPU renderer), Linux:
- WebGL2 lane: the full page; all lab presets accepted by ANGLE and the broken one rejected with line numbers; warm-up 67 modules in 1.7 s; route, X-ray and ANGLE translation work.
- WebGPU lane: all four WGSL presets pass Tint and the broken one is rejected at line 3; both compute kernels match JavaScript exactly, including the 2D dispatch path. The full stadium loses its WebGPU device after about 6 s in this emulator (v8 does too), so the WebGPU panels were not watched on the full scene.
- Not measured on a real GPU, Safari or phones.
