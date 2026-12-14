# Geo-BIM v3: three IFC sites on the Cesium globe, with enriched IFC data, a 4D programme and a three.js / xgpu / X3D studio

**v3 (14 Dec 2026)** turns the single building into a three-site geo-BIM demo whose data comes from a real IfcOpenShell run:

| site | IFC | source | what it shows |
|---|---|---|---|
| **Confluence** | IFC4, 111 elements | this project's own demo model | enriched: georeference, 9 materials, quantities, classification, cost, schedule, sensors, all marked as added |
| **House** | IFC4, three federated files (Architecture, Structural, Hvac), 28 elements | buildingSMART Sample-Test-Files, CC BY 4.0 | the file's own IfcMapConversion (60° rotation) honoured; quantities checked against the author's Qto |
| **Bridge** | IFC4X3, 48 elements | buildingSMART Sample-Test-Files, CC BY 4.0 | an infrastructure schema, assemblies, earthworks, signs |

Pick any element in CesiumJS or in the studio, or switch site in the header: the active site drives the studio, the inspector,
the search, the KPIs and the clamp. [v1](../v1/) and [v2](../v2/) are kept as they were.

## What is new

- **A real IfcOpenShell 0.9 run** (`tools/site_pipeline.py`): open and validate, IDS before, triangulate, enrich with
  `ifcopenshell.api` (georeference, material, pset/qto, classification, cost, sequence, root/spatial for sensors), IDS after,
  `ifcclash`, then write the glTF, the 3D Tiles tileset, an X3D twin, a property graph and the recorded run. The page replays
  that recording (**IfcOpenShell run**, left panel) and offers the enriched `.ifc` files to download. Every added value sits in a
  `GBIM_Provenance` property set, so author data and pipeline data are never mixed.
- **Computed against declared**: where a file declares its own `Qto_*` volumes (House 17, Bridge 15 elements) the volumes
  computed from the mesh match them (ratio 1.000).
- **IDS**: five requirements (named, material, classification, quantities, embodied carbon). As received the files meet 20 to 48 %;
  after enrichment 100 %.
- **Clashes** by `ifcclash` (Confluence: structure against furnishing 8; House and Bridge 0).
- **4D**: a date slider; every element has start and finish days from its `IfcTask`. Both engines hide what is not built yet.
  Colour modes: class, natural, phase, progress at the date, embodied carbon, cost (the same bins in CesiumJS and three.js).
- **Business view**: cards for capital cost, embodied carbon, programme %, IDS readiness, coordination and the quantities check,
  phase bars and the carbon by material, in plain language. **Technical** is the dense HUD plus an IfcOpenShell data section.
- **Live feed (simulated)**: IfcSensor channels with deterministic day curves, a message line and labels in CesiumJS. Labelled simulated.
- **Ground source switch (header)**: **Google imagery** is the default; **Open terrain** swaps the region and Drillfield imagery for a
  hypsometric tint, 10 m and 2 m contours and slope shading computed in a `CustomShader` from the same heights, no imagery.
- Per-site footprint clip and clamp; the rotated House is placed with ENU x Rz(theta) and verified against Cesium's own frame (2.4e-7).

## Honest labels

Costs and carbon use round, illustrative rates (`data/rates/rates.csv`) applied to quantities measured from the geometry. The programme
dates and the sensor values are simulated; progress is as of 14 Dec 2026. The House and Bridge are placed on the Drillfield by the
demo; their declared georeference (EPSG:32760) is shown beside the placement. Grid convergence is ignored (the map rotation is applied as given).

## Rebuild

```
pip install ifcopenshell ifctester ifcclash pyproj numpy networkx
python3 tools/site_pipeline.py data/sites          # sites.json for the placement, rates.csv for the rates
npx 3d-tiles-validator --tilesetFile data/sites/house/tileset.json
node tools/probe.mjs http://localhost:8000/demos/geo-bim/v3/ probe-out
```

The Drillfield ground (`tools/build_ground.py`), the range (`tools/build_range.py`) and the xgpu build are as in [v2](../v2/README.md).
Serve `docs/` and open `/demos/geo-bim/v3/`.
