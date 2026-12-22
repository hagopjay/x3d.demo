# Town Square Wonders

Six landmarks at their real size, standing in your own town square.

| Wonder | Source | Size | Triangles | GLB (meshopt) | USDZ |
|---|---|---|---|---|---|
| Tour Eiffel | `structures/eiffel/eiffel_engineering.x3d` (the repo's masterclass) | 334.5 m to the antenna tip | 93,948 | 1.15 MB | 4.2 MB |
| Observation wheel (Aurelia Horizon 250) | `structures/ferris/ferris_engineering.x3d` | 250 m rim, 269.7 m to the top capsule | 74,308 | 0.56 MB | 1.7 MB |
| Geodesic sphere | procedural, after Spaceship Earth (EPCOT, 1982) | 50.3 m sphere, 54.9 m tall | 18,360 | 0.43 MB | 1.3 MB |
| Pantheon | `gobbler-worlds-within/.../pantheon.x3d`, 50,058 Gaussian splats, converted to mesh | 43.3 m rotunda | 31,332 | 0.65 MB | 1.5 MB |
| Giza | `masonic-lodge/v4/giza-lodge.x3d` (Cycles bake) | Khufu 230 m base, 138.5 m today | 5,641 + baked textures | 1.69 MB | 2.3 MB |
| Suspension bridge | procedural, Golden Gate proportions | 1,280 m main span, 227 m towers, 3.1 km overall | 18,788 | 0.21 MB | 0.75 MB |

All six download as 5.6 MB of GLB, one at a time and the one you picked first.

## Four ways to see it

- **The fair (any browser).** All six on one 3 km plaza at true relative scale. Orbit, fly to each one, scrub the sun through 21 June (solar time), switch on **Night lights**: the tower sparkles, the wheel's rim runs a rainbow chase and turns once every 90 s with its 36 capsules held level, the sphere's facets glint, the bridge wears its necklace, and Giza gets a slow son et lumière colour wash. Bloom runs at night only.
- **Town Square (any phone).** Camera, GPS and compass. `town-center.js` (from the Eiffel AR kit) asks OpenStreetMap for the nearest city hall, then courthouse, police or fire station, post office, library or town node, and stands the chosen wonder there. "All six" lays out the whole fair with you at its Belvedere, 420 m south of the tower, turned so the tower is ahead of you. Labels give each wonder's distance; an arrow points to the ones behind you; a mini-map shows all six and your view cone. The real sun at your place and time lights the models and casts their shadows onto a shadow catcher at street level. Drag sideways to trim the compass, pinch or use the slider to scale up to 6x. 📷 saves or shares a photo with the camera image composited.
- **WebXR (Android Chrome, Quest).** Hit-test placement at life size, 1:10, 1:100 or 1:1000. At life size the wonder is pushed back so its nearest edge lands where you tapped, and the camera's far plane goes to 20 km so the whole bridge draws.
- **Quick Look (iPhone, iPad).** Each card gets an **AR life size** tile: a real `<a rel="ar">` to a 1:1 USDZ. Pinch to shrink it. The wheel animates in Quick Look too (rotor and counter-rotating capsules as USD time samples).

## The Pantheon: Gaussian splats to mesh

The capture is a 50,058-splat World Labs Marble world (via x3d-blender-io). It is not survey data, so it is scaled once, isotropically, so floor to dome top is 43.3 m (factor 2.20). Then:

1. **Fit a surface.** A surface of revolution is fitted to the splats: the drum by 1.5 m height bands (55th percentile of radius, so columns in front of the wall do not pull it in), the dome by 4-degree bands of angle about its springing (20.4 m). The wall comes out at 22.9 m radius (the real one is 21.65 m).
2. **Bake the splats into its texture.** Each of the 13,580 splats within 4.5 m of that surface is drawn into a 2048 x 1024 texture with its own Gaussian footprint (geometric mean of its two widest axes), weighted by its opacity and by its distance from the surface. The 21,469 floor splats are baked top-down into a separate 1024 x 1024 texture. The capture saw 51% of the room. The rest is filled from the building's own symmetry, eight bays in the drum and 28 coffers to a ring in the dome (the real Pantheon's counts), which brings coverage to 99.9%. A pull-push pass fills what is left.
3. **Keep what stands free.** Splats more than 0.8 m in front of the surface (columns, aediculae, altars) stay as surfels: flat hexagons on their two widest axes, cut at their alpha 0.15 contour, coloured through a 32-level palette texture that Quick Look can read. 4,392 of them.
4. **Build the building.** The drum, its string courses, the stepped rings, the low outer dome, the oculus rim, and a portico with 16 columns, entablature and pediment are procedural at real dimensions. A 104-degree wedge is cut open toward you, and its two section faces are drawn, so you can see in from the street. In daylight a shaft of sun falls through the oculus along the real sun direction.

Splat source and licence: the scene's metadata says `license NONE`, and `SOURCES.md` notes that the Pantheon splats' source is not stated. It is already published in this repo under `gobbler-worlds-within`; this page shows a derived mesh of it.

## Rebuild

```
pip install numpy pillow usd-core
python3 tools/build_landmarks.py                      # all six -> assets/*.glb, assets/*.usdz, assets/manifest.json
npm i three@0.188 esbuild qrcode-generator @gltf-transform/cli
tools/compress.sh "$PWD/node_modules"                 # meshopt + quantisation; Giza's textures to WebP
tools/build.sh "$PWD/node_modules"                    # src/*.js + three.js -> app.js
node tests/sun-layout.test.mjs && node tests/town-center.test.cjs
```

`tools/bakelib.py` is a small dependency-light baker: an X3D reader (DEF/USE, Transform with center and scaleOrientation, Switch, IndexedFaceSet with or without texCoordIndex, Box, Sphere, Cylinder, PhysicalMaterial with sRGB decoding, UnlitMaterial with textures), a glTF 2.0 writer (KHR_materials_unlit, KHR_materials_emissive_strength, rotation animations) and an ARKit USDZ writer (UsdPreviewSurface, UsdUVTexture, rotate time samples). `assets/manifest.json` records each model's triangle count, bounds and file sizes, plus the Pantheon fit numbers.

## Checked, and not checked

Checked in headless Chromium with software WebGL: all six load and render (fair by day and by night, each wonder framed on its own), the phone layout at 390 x 800, Town Square with a fake camera and a fixed position (`?lat=..&lon=..`) with OpenStreetMap unreachable (it falls back to your own position and says so), every USDZ opens in OpenUSD with its default prim and the wheel's 2,160 time codes, `node tests/sun-layout.test.mjs` (solar noon in Rome on 21 June: 71.5 degrees at azimuth 180, matching NOAA) and the 11 town-centre tests.

Not checked: a physical iPhone, Android phone or headset, compass accuracy outdoors, and frame rate on real GPUs. The GPS anchoring is metres-accurate at best, which is fine for a 330 m tower and not for a facade.

URL options: `?w=eiffel|ferris|geosphere|pantheon|giza|bridge|all`, `&night`, `&hour=8.8`, `&lat=..&lon=..` (test position), `&nocache`, `?poster=<id>` (no UI, for screenshots).

Data: town centres © OpenStreetMap contributors (ODbL). three.js (MIT). The Eiffel and wheel models come from the repo's X3D 4.0 engineering masterclasses; they are educational reconstructions, not for construction.
