# Assessment: the cesium-x3d zip, and what "tier 1" means for Cesium and IFC

## v3 assessment (14 Dec 2026): what was measured and what was not

**C** = a tool ran and showed it. **L** = read in code. **S** = a judgement.

| claim | grade | evidence |
|---|---|---|
| The data layer is a real IfcOpenShell 0.9.0.post1 run, not a mock-up | C | `data/sites/*/run.json` holds each step's call, output and milliseconds; the page replays it and says so |
| Mesh-computed volumes equal the authors' own `Qto_*` volumes | C | House 17 and Bridge 15 elements, ratio 1.000 (min and max within 0.1 %), `graph.json` `quantityCheck` |
| The files, as received, miss most of what a client briefing needs; enrichment closes it | C | ifctester, five specifications: 20 / 48 / 45 % pass as received, 100 % after, every addition marked in `GBIM_Provenance` |
| Tilesets and glTF are valid 3D Tiles 1.1 with EXT_mesh_features and EXT_structural_metadata | C | 3d-tiles-validator 0 errors, 0 warnings for all three (`data/receipts/site-*-3d-tiles-validator.json`); a column that is empty for every element is left out of the table, because the validator rejects a zero-length string buffer |
| The rotated House (60 deg, IfcMapConversion) sits where the file says relative to the ENU frame | C | ENU x Rz(theta) agrees with Cesium's `eastNorthUpToFixedFrame` x Rz to 2.4e-7; grid convergence is **not** applied (S) |
| CesiumJS and three.js agree on every site | C | probe: picks at element tops, same GlobalIds |
| Cost and carbon are decision-grade | **no** | the rates are round illustrative numbers; the page says so on every card. What is measured is the quantity |
| Programme dates and sensor values | simulated | deterministic, labelled; no live source is connected |
| Real GPU, Safari/macOS, WebGPU path, phones, the Google Photorealistic layer with a real key | **not measured** | the probe runs headless on SwiftShader; a Mac probe is offered |

Open-terrain mode (header switch) is a `CustomShader` on the region and Drillfield tilesets; it was checked for loading and switching,
and looked at in screenshots, not against a reference map. The Google imagery stays the default.

14 Dec 2026. Grades as in the masterclass: **C** a tool ran and showed it (tool named), **L** read in code or a
document, **S** a judgement.

## 1. What the zip holds

| part | size | verdict |
|---|---|---|
| `demo/` three-engine page (CesiumJS 1.148.1, X3DOM 1.8.3, three.js r187), offline | 24 MB, 342 files | Good teaching page. Its HUD reports only what it measured, and its README's eleven-bug log is the most useful part. |
| `demo/vendor/` CesiumJS and three.js | 14 MB | **C:** byte-identical to npm `cesium@1.148.1` (Cesium.js, Workers, ThirdParty, Widgets; Assets minus LensFlare and maki) and `three@0.187.0` (GLTFLoader differs only in its import path). Safe to vendor. |
| `demo/tools/` geolib, glb writer, asset builder, Chrome probe | 1.2k lines | Sound. The asset builder asserts seams, winding and the b3dm header rather than hoping. |
| `demo/data/` nine 200 m terrain tiles as 3D Tiles 1.1 glTF and 1.0 b3dm, knot, geodesic, earth | 6 MB | Two real defects, below. |
| `masterclass/` Volumes I and II + six drills | 2,150 lines | Strong. Volume I §0.1 is the correct strategic call (see §3). |

### Defects found (both **C**, both fixed in this folder)

1. **Bounding boxes are Y-up in a Z-up tile frame.** Every tile's box has its north and up half axes swapped
   (child `[100, 40, 100]` against content spanning ±100 m north and about 30 m up). The demo's own bug 6 fixed this
   slip in the transforms; the boxes kept it. Cesium culls and refines from boxes, so a view of only the uncovered
   40-100 m band can drop a tile. 3d-tiles-validator reports 0 errors for it. x3d_mcp `tileset_inspect` now catches
   it and says the box was probably written Y-up.
2. **b3dm sections are not 8-byte aligned.** 3d-tiles-validator: 9 errors (5 causes per tile). Repacked.

### Overlap with what already existed

| already in the repos | relation to the zip |
|---|---|
| x3d.demo `cesium-twin/v1` (Demo 88): Confluence IFC → X3D → GeoLocation → glb → 3D Tiles 1.1 in CesiumJS, 45/45 roof rays | Same idea at building scale, with the stronger proof (runtime ray agreement and three planted faults). Loads CesiumJS 1.147 from a CDN. |
| x3d.demo `geotiling/v1`: Burruss Hall to Earth, 132 GeoLOD tiles and the same pyramid as 3D Tiles 1.1, plus a 3D Tiles → GeoLOD converter | The region scale. The masterclass is right that the GeoLOD conversion is lossy (4 children, ADD as REPLACE, no unload). |
| x3d.demo `confluence-ifc/v1`: IFC ↔ X3D live studio (IfcOpenShell server, WebSocket revisions) | The IFC authority. Its snapshot index gives each product's bounds, storey and surface. |
| x3d.loom `x3d.geo/cesium-leg`, `x3d.engineering/ifc-loop` | The receipted pipelines everything above uses. |
| x3d.wgpu | Geospatial f64, GeoLOD and GeoLocation are in `x3d-scene`; **no glTF reader** (**L:** `parse.rs` only lists `.glb` as an Anchor target). |

The zip's real contribution is the **conformance pair** (the same geometry as 1.0 b3dm and 1.1 glTF), the
offline vendoring, and the masterclass. Its X3DOM pane is the one part I did not carry forward: the rest of the
framework draws X3D with X_ITE and x3d.wgpu, and you asked for three.js or xgpu for look.

## 2. What this folder makes tier 1 now

**Cesium.** Every layer of the site's geo work loads in one CesiumJS view with one georeference: the IFC building,
the zip's range (both formats), the geotiling region. The ENU frame is witnessed against CesiumJS's own at runtime
(2.4e-7) on every page load, not only in a build receipt.

**IFC.** An IFC product is a first-class object in the tile, not just geometry that happens to be there:
`EXT_mesh_features` + `EXT_structural_metadata` carry GlobalId, class, name, storey, status, surface, role and
pset. Any 3D Tiles runtime (CesiumJS, Cesium for Unreal/Unity/Omniverse) can pick, style and filter by them
without knowing about X3D. Three renderers agree on identity: CesiumJS feature table, three.js featureId
raycast (50 of 51 identical at the same pixels), X3D bounds lookup.

**Tools.** x3d_mcp gains `geo_place_x3d`, `tileset_from_geo_x3d`, `ifc_features_glb` and `tileset_inspect`
(17 tests), so an agent can take an ifc2x3d scene to a placed, inspected, feature-carrying tileset.

## 3. Roadmap to finish tier 1 (S; ordered by payoff)

1. **x3d.wgpu glTF reader** (*done for geometry*, 14 Dec: `InlineGeometry` reads `.glb`, and the browser build takes
   files the page hands over; the xgpu lane now stands on the Drillfield ground through it), **then a `GeoTileset` node.** The masterclass's §0.1 call, and I agree: stream the
   tileset, convert the primitives, keep the index in 3D Tiles. Without a glTF reader x3d.wgpu cannot draw any
   3D Tiles content, so this is the gate for xgpu being tier 1 for geo. Start with core glTF 2.0 + the extensions
   this folder uses (`KHR_materials_specular`, `EXT_mesh_features`), and make this page's tile the first
   acceptance test (three.js and CesiumJS already agree on it).
2. **A pick call in x3d-web** (`Viewer::pick(x, y) -> featureId/DEF`). Then the xgpu lane joins the selection
   sync instead of being view-only.
3. **IFC → tiles at scale.** Today one model is one tile. A real tiler (spatial split by storey and by
   element bounds, per-tile geometric error, implicit tiling for sites) is needed before a hospital-sized IFC
   model can stream. Keep the identity contract from this folder unchanged so the page and tools still work.
4. **IFC in, from the browser.** Decide whether the browser reads `.ifc` (web-ifc, WASM) or always goes through
   IfcOpenShell on the server as now. My recommendation is to keep IfcOpenShell as the authority (it is what the
   loom receipts), and add web-ifc only as a quick-look importer whose output is checked against it.
5. **Ground truth for placement.** Height is ellipsoidal everywhere here. Add a geoid (EGM2008) conversion in
   `geo_place_x3d` so a user can give "metres above sea level" safely, and clamp to a terrain provider when one
   is available.
6. **Run it on your Mac.** Every number here is SwiftShader. A Safari and a Chrome run on the Mac, with the
   xgpu lane on WebGPU, is the measurement still missing.

## 4. Things I chose that you may want different

- **Location:** the range moved from Suwanee to Blacksburg (1.3 km south-west of the Drillfield) so one region
  holds everything. `tools/build_range.py --at LAT LON H` moves it anywhere.
- **Ground (changed 14 Dec at your request):** the geotiling region and the Drillfield 0.25 m Google Solar ground are
  **on by default**, under your academic licence, with the credit shown. Google Photorealistic 3D Tiles are a layer
  you switch on with your own key in the page; they stream and are never copied, because Google's terms forbid
  caching them and no tile bodies exist anywhere in the project to import. Still no ion.
- **Bare earth by default** for the Drillfield: the 1 m DSM drapes trees into green walls up close, so the default is
  the filtered terrain with the photo on it; the surface model is one switch away.
- **WebGL2 for the three.js lane**, so the best-looking view does not depend on WebGPU on the Mac.
