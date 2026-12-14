# Notice: Geo-BIM v3

- **Page, tools and data files** (`index.html`, `app/`, `tools/`, `data/`): written for this site (x3d.demo), 14 Dec 2026 (v1, v2, then v3 the same day).
- **Sites** (`data/sites/<id>/`): all three are written by `tools/site_pipeline.py` from the IFC files in `source/`, with
  IfcOpenShell (LGPL-3.0, `pip install ifcopenshell`), ifctester and ifcclash (the same project), pyproj, numpy.
  - **Confluence**: HagopJay's own Confluence studio model (IFC4, `source/confluence.ifc`, from `../../confluence-ifc/v1/snapshot/`).
    It had no materials, quantities, classification or georeference; the pipeline added them and marks every addition in
    a `GBIM_Provenance` property set. Its placement on the Virginia Tech Drillfield (37.2284, -80.4234, 592.4 m
    ellipsoidal) is a **demonstration only**: the Confluence studio is not a real building there.
  - **House** (federated Architecture + Structural + Hvac, IFC4) and **Bridge** (road and rail bridge, IFC4X3): sample files
    from [buildingSMART/Sample-Test-Files](https://github.com/buildingSMART/Sample-Test-Files), licence **CC BY 4.0**,
    (C) buildingSMART International Ltd., https://creativecommons.org/licenses/by/4.0/ . They are used unchanged as
    `source/*.ifc`; the enriched copies next to them (`*-enriched.ifc`) are adaptations (materials, quantities,
    classification, cost items, work schedule, sensors and a provenance set added; nothing removed) and carry the same
    licence and attribution. Each file's own IfcMapConversion (EPSG:32760, near 8.46 S, 179.08 E) is shown in the page; the
    demo **places** them on the Drillfield and says so.
  - **Rates** (`data/rates/rates.csv`): round numbers of the order of published embodied-carbon inventories (ICE v3 class
    values); **not copied from any dataset and illustrative only**. Costs and carbon are therefore illustrative, the
    programme dates and the live sensor feed are **simulated**, and each is labelled so in the page.
  - **Classification**: Uniclass 2015 codes at the EF group level for structure, walls and roofs/floors, an illustrative
    mapping; Geo-BIM group codes elsewhere. Uniclass is (C) NBS; only a few group codes are named here.
- **Conformance range**: generated terrain from the owner's cesium-x3d demo (`make_assets.py`, deterministic value
  noise, not real geography), re-anchored to 37.2196, -80.4385; the geometry bytes are unchanged.
- **Shared with v1, not copied:** v2 loads CesiumJS, three.js and the conformance range from `../v1/` (`vendor/cesium/`, `vendor/three/`, `data/range/`); v1 is frozen, so the bytes are the same ones described below.
- **CesiumJS 1.148.1** (`vendor/cesium/`): Apache-2.0, copied from the npm package `cesium@1.148.1` `Build/Cesium`
  (the cesium-x3d demo's copy was checked byte for byte against it; `Assets/Textures/maki` is left out). No Cesium ion
  token is used and no ion asset is requested; the "Cesium ion" logo is CesiumJS's default credit.
- **IDS**: the five requirements in `tools/site_pipeline.py` follow the buildingSMART Information Delivery Specification (checked with ifctester).
- **three.js r187** (`vendor/three/`): MIT, copied from the npm package `three@0.187.0` (`build/` and the
  `examples/jsm` files the page imports).
- **Base map**: Natural Earth II, bundled with CesiumJS (public domain, naturalearthdata.com).
- **X_ITE 16.6.0** is loaded from `../../blender-x3d-io/v1/vendor/x_ite/` by reference, under its own notice there.
- **x3d.wgpu (wasm)** (`vendor/xgpu/pkg/`): MIT OR Apache-2.0, built from hagopjay/x3d.wgpu branch
  `feat/glb-inline-geometry` (see `vendor/xgpu/BUILD.txt`) with its `web/build.sh` steps; without it the lane falls back
  to `../../wgpu-web/v1/pkg/`.
- **Region tiles**: loaded from [`../../geotiling/v1/tileset.json`](../../geotiling/v1/NOTICE.md) by reference, no copy;
  the "above" inset draws the same pyramid's `tex/` images. Their satellite textures are derived from Google Map Tiles
  API imagery ("Imagery and data: Google"), used at the owner's decision (14 Dec 2026: shown by default) for an
  academic, non-commercial proof of concept only. The page shows the credit whenever they are on. The card image
  (`card.jpg`, `../../../assets/geo-bim.jpg`) does not include them.
- **Drillfield ground** (`data/ground/`): built by `tools/build_ground.py` from the Google Solar API dataLayers DSM and
  0.25 m orthophoto (imagery 2019-06-02) already in this site at `../../gobbler-worlds-within/v1/data/worlds/drillfield/`.
  The photo is **copied** here (inside both glb files and as `drillfield.jpg`, flipped north-up and re-encoded), and the
  heights are resampled and filtered. Same terms as the region tiles: "Imagery and data: Google", academic
  non-commercial proof of concept only, at the owner's decision; nothing here is a licence to reuse them.
- **Google Photorealistic 3D Tiles**: not stored anywhere in this folder. With the layer on, CesiumJS streams them from
  Google with the viewer's own API key; the key stays in that browser (localStorage, removed by **Forget key**) and
  Google's logo and credits are shown by CesiumJS while they draw.
- **Takedown**: anyone with a rights concern about any file here can open an issue on hagopjay/x3d.demo; the file comes
  down first and the question is settled after.
