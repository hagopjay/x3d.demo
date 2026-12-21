# La Tour Eiffel in AR

The `structures/eiffel` X3D model, baked for augmented reality. One source, three ways to see it.

| Where | What you get | How |
|---|---|---|
| **iPhone (Safari)** | Real surface-tracked AR, walk around it | Tap a tile: Apple AR Quick Look opens `eiffel-desk.usdz` (1:1000, 33 cm) or `eiffel-room.usdz` (1:200, 1.7 m). Pinch to resize. |
| **Any phone** | **Town Square**: the full-size 334 m tower stands at your town centre (nearest city hall, else courthouse, police, fire station, OSM town node), seen through the camera with GPS + compass | `Town Square` button. Drag sideways to trim the compass. Candidates are listed so you can pick another anchor. |
| **Android Chrome / Quest** | WebXR hit-test AR, tap to place, 1:1000 to 1:100 | `Enter AR` button (only shown if `immersive-ar` is supported). |
| **Laptop** | Webcam backdrop + tower, drag to turn, scroll to resize, 📷 saves a photo. A QR code on the page opens it on your phone. | `Camera desk` button. Not tracked, honestly labelled. |

Why no WebXR on iPhone: iOS Safari does not ship WebXR AR. Quick Look is Apple's route.

## Files
- `index.html`, `app.js` (bundled three.js r18x + QR, no CDN), `town-center.js`
- `eiffel.glb` (real size, 1 unit = 1 m), `eiffel-desk.usdz`, `eiffel-room.usdz`, `poster.png`
- `tools/x3d_to_ar.py` regenerates the three models from `../eiffel/eiffel_engineering.x3d`
- `tools/build.sh` rebuilds `app.js` from `src/main.js`
- `tests/town-center.test.js` (`node tests/town-center.test.js`)

## Rebuild
```
pip install usd-core numpy trimesh
python3 tools/x3d_to_ar.py
npm i three esbuild qrcode-generator && tools/build.sh "$PWD/node_modules"
```

## Model notes
93,612 triangles, 11 PBR materials. Ground, Seine and trees are dropped (they would hide your real floor); foundations are clipped at the file's ground datum (y = -3). Colours are decoded from sRGB (the file's own metadata says so). Iron gets a faint self-illumination so it holds up in a bright room. Height is as authored: 334.5 m from datum to antenna tip.
Checks run: 16 OpenUSD validators (geom, shade), 0 errors; USDZ is a single 64-byte-aligned `.usdc` (ARKit packaging).

## Honest limits
Not tested on a physical iPhone, Android or headset. Tested in headless Chromium: GLB load, rendering, night mode, camera + GPS + synthetic compass events, Overpass failure handling (mocked), snapshot. Compass accuracy on iOS depends on Safari's `webkitCompassHeading` (magnetic, can be ~10 degrees off; use the drag trim). GPS anchoring is metres-accurate at best, fine for a 334 m tower, not for a facade.
Serve over HTTPS (GitHub Pages is). Quick Look needs the server to send `.usdz` as `model/vnd.usdz+zip`; Pages does.
Town centres: (c) OpenStreetMap contributors, ODbL.
