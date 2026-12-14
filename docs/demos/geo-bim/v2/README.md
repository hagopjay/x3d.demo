# Geo-BIM v2: IFC elements on the Cesium globe, with a three.js / xgpu / X3D studio

**v2 (14 Dec 2026)** puts the building on real ground and makes the page denser: the geotiling region and the
Drillfield 0.25 m Google Solar ground are on by default (Google Photorealistic 3D Tiles with your own key), the
building is cut into and set on the finest ground, a HUD reads out CesiumJS, the camera, the IFC model and every
tileset, an inset shows the geotiles two levels above the view, a Tour runs Earth to element, and the xgpu lane uses
a new x3d.wgpu build that reads `.glb` in `InlineGeometry`. [v1](../v1/) is kept as it was.

One building and one terrain range, one georeference, three renderers. Every IFC product in the
building is a **feature** of its 3D Tiles 1.1 tile, so CesiumJS picks, colours, hides and searches it by
IFC GlobalId, and the studio pane beside the globe shows the same element in three.js, x3d.wgpu or X_ITE.

Open `index.html` from the site (it reads CesiumJS, three.js and the range from `../v1/`, `../../blender-x3d-io/v1/vendor/x_ite/`, `../../geotiling/v1/` for the
region ground and its inset, and `../../wgpu-web/v1/pkg/` only if its own `vendor/xgpu/pkg/` is missing).
Locally: serve `docs/` (`python3 -m http.server -d docs 8000`) and open `/demos/geo-bim/v2/`.

## What is on screen

| part | engine | what it shows |
|---|---|---|
| globe | CesiumJS 1.148.1, WebGL2, offline (no ion token, Natural Earth II base map bundled with CesiumJS); HDR with PBR-neutral tone mapping, sun-lit atmosphere, 4k soft shadows, MSAA x4 + FXAA | the Confluence studio (IFC4, 111 products) as 3D Tiles 1.1 with `EXT_mesh_features` + `EXT_structural_metadata`; the conformance range (9 tiles, as 1.1 glTF **and** 1.0 b3dm) |
| ground, finest first | CesiumJS | **Google Photorealistic 3D Tiles** (off; streamed from Google with your own Map Tiles API key, typed into the page and kept only in this browser's localStorage; a refused key is not kept; **Forget key** removes it). **Drillfield 0.25 m** (on): the Google Solar orthophoto draped on bare earth filtered from its 1 m surface model, 400 x 300 m, 3D Tiles 1.1 built here; a switch shows the surface model itself (trees and roofs standing). **Geotiling region** (on): the z7 to z15 pyramid. The finest ground on is cut away under the building's footprint (`ClippingPolygon`) and the building is set on it (`sampleHeightMostDetailed`, 28 points on a ring 2.5 m outside the footprint; the HUD shows the shift) |
| HUD (top left; **H** folds it) | | CesiumJS and GPU, frame time, HDR/tone map/MSAA/shadows, sun altitude and azimuth; camera position, height, attitude, look-at, metres per pixel and the geotile level in view; the IFC model (feature count against the table, class bar, tallies of classes, storeys, status, roles, psets, extent); the selected element's IFC row, size and its latitude, longitude and height; per tileset: on/off, tiles ready, tiles drawn, GPU memory, screen-space error |
| **above** inset (top right) | 2D canvas | the geotiling tiles **two levels above** the deepest level CesiumJS drew at the look-at point, with the tiles in view outlined, the view footprint, the camera and its heading, the Drillfield and the building. Missing tiles fall back to the nearest coarser one. Click to fly there |
| **Tour** | | six steps: Earth, region, Drillfield, building, one element in two engines, your turn |
| studio: **three.js** (default) | three.js r187, WebGL2 | the same glb CesiumJS streams, standing on the same Drillfield ground (pressed under the slab instead of clipped), drawn for look: physical materials by the IFC Pset `Surface` (bronze, oak, stone, glass with transmission, water), room-environment reflections, the sun CesiumJS computes for 21 June at the time on the **Sun** slider (default 18:30 EDT; it moves both views), 4k shadow map, GTAO, ACES, 4x MSAA. **Link camera** drives it from the Cesium camera; **High / Medium / Low** turns the expensive steps down |
| studio: **xgpu** | x3d.wgpu (Rust, wasm), WebGPU first, WebGL2 fallback | the X3D twin (`data/x3d/confluence-local.x3d`) with no JavaScript renderer, on the Drillfield ground as X3D: `InlineGeometry url="drillfield.glb"` + `ImageTexture` (x3d.wgpu now reads `.glb` and files the page hands over). View only: the x3d-web API has no pick call yet |
| studio: **X3D · X_ITE** | X_ITE 16.6.0 | the X3D twin itself, with its 285 IFC `MetadataSet`s; a TouchSensor pick is mapped to the IFC element by its bounds |

A pick in any view selects in all of them (one selection owner, `state.sel`). The class list hides
classes in CesiumJS (a `Cesium3DTileStyle` `show` expression) and in the studio. Search matches name,
class or GlobalId and flies both views to the element. The inspector lists the property-table row.

## How the files were made

```
IFC4 (confluence model, sha256 32dc7211…)
  └ x3d.loom x3d.engineering/ifc-loop/ifc2x3d.py      → X3D, one MetadataSet name="IFC" per product
     └ x3d.loom x3d.geo/cesium-leg/geo_place.py        → GeoLocation 37.2284 -80.4234 592.4 (GD WE)
        └ Blender 5.3 + x3d-blender-io                 → confluence.glb (node extras keep the MetadataSets)
           └ tools/ifc_tiles.py   (this folder)        → data/ifc/confluence-features.glb + tileset.json + ifc-index.json
           └ tools/build_x3d.py   (this folder)        → data/x3d/confluence-local.x3d (GeoLocation removed, pick + selection added)
cesium-x3d demo (zip, Suwanee GA)  └ tools/build_range.py → data/range/* re-anchored to Blacksburg, boxes and b3dm fixed
Drillfield DSM + photo (gobbler)    └ tools/build_ground.py → data/ground/* registered to the z15 tiles, bare earth + surface
```

**Drillfield registration (`data/receipts/ground-receipt.json`).** The source scene put the grid centre on the
building anchor and stored the photo south-up. Both were measured: the DSM's gradient matches the photo's only
when the photo is flipped (0.30 against 0.01), and the flipped photo matches the geotiling z15 Google tiles at a
peak of 0.87 (0.15 where it was placed) **59.2 m east and 1.5 m north** of the anchor, to about one z15 pixel
(4 m). Heights are 617 m above sea level plus the EGM geoid at Blacksburg (-32.6 m). Bare earth: a progressive
morphological filter (windows 5 to 81 m) takes out trees and roofs (34 % of the cells stand more than 1 m above
it), and those cells are refilled smoothly from the ground around them.

The same steps are now tools in **x3d_mcp** (`geo_place_x3d`, `tileset_from_geo_x3d`,
`ifc_features_glb`, `tileset_inspect`); `tileset_inspect` on the original zip tilesets reports both bugs
below, and on the files here reports none.

```
python3 -I tools/ifc_tiles.py ../../cesium-twin/v1/data/confluence.glb ../../cesium-twin/v1/data/tileset.json data/ifc \
        --snapshot ../../confluence-ifc/v1/snapshot/snapshot.json
python3 -I tools/build_x3d.py ../../cesium-twin/v1/data/confluence-geo.x3d data/x3d/confluence-local.x3d
python3 -I tools/build_range.py <cesium-x3d demo>/data data/range
python3 -I tools/build_ground.py ../../gobbler-worlds-within/v1/data/worlds/drillfield ../../geotiling/v1 data   # numpy + Pillow
node tools/probe.mjs http://localhost:8000/demos/geo-bim/v2/ probe-out     # playwright-core + Chrome
```

## Measured (headless Chrome, SwiftShader, no GPU; `data/receipts/probe-swiftshader.json`)

| check | result |
|---|---|
| IFC tile features vs property table | 111 / 111 |
| our east-north-up root vs `Transforms.eastNorthUpToFixedFrame` | 2.4e-7 (building), 2.9e-7 (range) |
| three.js bounds vs IFC index bounds (glb frame = X3D frame) | 3.8e-7 m worst |
| CesiumJS picks at 51 element tops | 51 hit an IFC feature |
| three.js raycast at the same 51 points | 50 of 51 name the same GlobalId (the miss is a beam edge one pixel from a coping) |
| pick 200 m off the building (control) | nothing, in both engines |
| selection colour on the picked feature in CesiumJS | `#ffa31a`; another feature keeps its class colour |
| xgpu lane | loads its own build, 72,704 triangles (building + Drillfield ground read through `InlineGeometry` .glb), WebGL2 after WebGPU found no adapter (headless) |
| X_ITE lane | loads; its hit-point lookup names the same element |
| range, both formats | 9 / 9 tiles ready as 1.1 glTF and as 1.0 b3dm |
| 3d-tiles-validator 0.x | building 0 errors 0 warnings; range 1.1 and 1.0 0 errors |
| ground on at boot | region + Drillfield; building set on the Drillfield bare earth (+0.78 to +0.90 m, lower quartile of 28) |
| region holes | 2 clipping polygons (footprint + Drillfield rectangle) |
| Drillfield tilesets (bare earth, surface) | 3d-tiles-validator 0 errors 0 warnings each |
| above inset | shows level 13 while the view draws level 15 |
| Google key path | a wrong key: "key refused", nothing stored, no page error |
| console | 0 errors |

**Not measured:** a real GPU, Safari or Firefox, macOS, phones, frame rates. The xgpu WebGPU path was
not seen (headless has no adapter); on a Mac it should take WebGPU when Safari or Chrome offers it and
fall back to WebGL2 when not. The three.js lane uses WebGL2 on purpose, so it does not depend on WebGPU.

## Two bugs found in the cesium-x3d demo and fixed here

1. **Bounding boxes written Y-up in a Z-up tile frame.** Root `[300, 60, 300]`, children `[100, 40, 100]`
   as (east, north, up) half axes, while each tile's terrain spans ±100 m north and about 30 m of height.
   Cesium culls and computes screen-space error from these boxes. The README's bug 6 fixed the same slip
   in the transforms but not in the boxes. 3d-tiles-validator does not see it.
2. **b3dm sections not 8-byte aligned** (5 validator errors per tile). Repacked, GLB bytes unchanged.

## Known gaps

- One storey, one building, one tile: the feature path is proven, a tiler for large IFC models is not
  (see `ASSESSMENT.md`).
- The terrain range is synthetic value noise and floats about 120 m above local ground (it has no
  terrain provider to clamp to).
- The ground clamp moves the building by under a metre and is shown, not hidden; the X3D geoCoords stay as
  written. Region terrain and the Drillfield disagree by 1 to 2 m (10 m class terrain against a 1 m DSM).
- Google Photorealistic 3D Tiles were tested with a wrong key only (refused cleanly); with a real key they
  are untested here. Nothing from them is stored: they stream.
- The three.js lane reads the property table from `ifc-index.json` (written by the same run as the glb)
  rather than decoding `EXT_structural_metadata` itself.
