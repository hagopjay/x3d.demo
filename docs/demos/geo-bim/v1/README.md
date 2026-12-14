# Geo-BIM v1: IFC elements on the Cesium globe, with a three.js / xgpu / X3D studio

One building and one terrain range, one georeference, three renderers. Every IFC product in the
building is a **feature** of its 3D Tiles 1.1 tile, so CesiumJS picks, colours, hides and searches it by
IFC GlobalId, and the studio pane beside the globe shows the same element in three.js, x3d.wgpu or X_ITE.

Open `index.html` from the site (it reads `../../blender-x3d-io/v1/vendor/x_ite/`,
`../../wgpu-web/v1/pkg/` and, when the Region button is pressed, `../../geotiling/v1/tileset.json`).
Locally: serve `docs/` (`python3 -m http.server -d docs 8000`) and open `/demos/geo-bim/v1/`.

## What is on screen

| part | engine | what it shows |
|---|---|---|
| globe | CesiumJS 1.148.1, WebGL2, offline (no ion token, Natural Earth II base map bundled with CesiumJS) | the Confluence studio (IFC4, 111 products) as 3D Tiles 1.1 with `EXT_mesh_features` + `EXT_structural_metadata`; the conformance range (9 tiles, as 1.1 glTF **and** 1.0 b3dm); the geotiling region pyramid on request |
| studio: **three.js** (default) | three.js r187, WebGL2 | the same glb CesiumJS streams, drawn for look: physical materials by the IFC Pset `Surface` (bronze, oak, stone, glass with transmission, water), room-environment reflections, the sun CesiumJS computes for 21 June at the time on the **Sun** slider (default 18:30 EDT; it moves both views), 4k shadow map, GTAO, ACES, 4x MSAA. **Link camera** drives it from the Cesium camera; **High / Medium / Low** turns the expensive steps down |
| studio: **xgpu** | x3d.wgpu (Rust, wasm), WebGPU first, WebGL2 fallback | the X3D twin (`data/x3d/confluence-local.x3d`) with no JavaScript renderer. View only: the x3d-web API has no pick call yet |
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
```

The same steps are now tools in **x3d_mcp** (`geo_place_x3d`, `tileset_from_geo_x3d`,
`ifc_features_glb`, `tileset_inspect`); `tileset_inspect` on the original zip tilesets reports both bugs
below, and on the files here reports none.

```
python3 -I tools/ifc_tiles.py ../../cesium-twin/v1/data/confluence.glb ../../cesium-twin/v1/data/tileset.json data/ifc \
        --snapshot ../../confluence-ifc/v1/snapshot/snapshot.json
python3 -I tools/build_x3d.py ../../cesium-twin/v1/data/confluence-geo.x3d data/x3d/confluence-local.x3d
python3 -I tools/build_range.py <cesium-x3d demo>/data data/range
node tools/probe.mjs http://localhost:8000/demos/geo-bim/v1/ probe-out     # playwright-core + Chrome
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
| xgpu lane | loads, 10,956 triangles, WebGL2 after WebGPU found no adapter (headless) |
| X_ITE lane | loads; its hit-point lookup names the same element |
| range, both formats | 9 / 9 tiles ready as 1.1 glTF and as 1.0 b3dm |
| 3d-tiles-validator 0.x | building 0 errors 0 warnings; range 1.1 and 1.0 0 errors |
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
  terrain provider to clamp to). The geotiling region tiles sit 0.7 to 2.3 m above the building floor up
  close, so the page hides them within 600 m of it.
- The three.js lane reads the property table from `ifc-index.json` (written by the same run as the glb)
  rather than decoding `EXT_structural_metadata` itself.
