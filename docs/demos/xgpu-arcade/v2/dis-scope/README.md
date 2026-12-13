# DIS Tactical Scope

A radar picture drawn by x3d.wgpu from `scenes/27_dis_scope.x3d`, fed by DIS (IEEE 1278.1) traffic the page makes itself: 31 invented
tracks over all nine dead-reckoning algorithms, and a raid on the centre with two ways to defend it. No server, gateway or recorded
traffic; every PDU is encoded to octets and goes through the same decoder a network packet would.

Keys: `V` one big volley, space pause, `L` labels. `?backend=gl` forces WebGL2.

## Build

`pkg/`, the page and the scenes are `web/dis/build.sh` from x3d.wgpu `a0b2fc7` (branch `feat/dis-scope-show`, proposed upstream in
[hagopjay/x3d.wgpu#62](https://github.com/hagopjay/x3d.wgpu/pull/62)), rustc 1.94.0, wasm-bindgen 0.2.130, with the builder's home directory remapped out of the module's source paths. The one change for the
arcade is the link back to it in `index.html`.

## Checked

Headless Chrome on an Apple M3, WebGPU and `?backend=gl`: the page starts, the volley lands, no console errors apart from a missing
favicon. No timings were taken, and no other browser or GPU was tried.

`../img/dis-scope.jpg` is a screenshot of this page on WebGPU (1440 x 810, scaled to 960 x 540).
