# Notice: Geo-BIM v1

- **Page, tools and data files** (`index.html`, `app/`, `tools/`, `data/`): written for this site (x3d.demo), 14 Dec 2026.
- **Building**: HagopJay's own Confluence studio model (IFC4, sha256 32dc7211...eef0fb), carried to X3D by x3d.loom
  `x3d.engineering/ifc-loop/ifc2x3d.py` and to glb by x3d-blender-io; the inputs are `../../cesium-twin/v1/data/` and
  `../../confluence-ifc/v1/snapshot/`. Its placement on the Virginia Tech Drillfield (37.2284, -80.4234, 592.4 m
  ellipsoidal) is a **demonstration only**: the Confluence studio is not a real building there.
- **Conformance range**: generated terrain from the owner's cesium-x3d demo (`make_assets.py`, deterministic value
  noise, not real geography), re-anchored to 37.2196, -80.4385; the geometry bytes are unchanged.
- **CesiumJS 1.148.1** (`vendor/cesium/`): Apache-2.0, copied from the npm package `cesium@1.148.1` `Build/Cesium`
  (the cesium-x3d demo's copy was checked byte for byte against it; `Assets/Textures/maki` is left out). No Cesium ion
  token is used and no ion asset is requested; the "Cesium ion" logo is CesiumJS's default credit.
- **three.js r187** (`vendor/three/`): MIT, copied from the npm package `three@0.187.0` (`build/` and the
  `examples/jsm` files the page imports).
- **Base map**: Natural Earth II, bundled with CesiumJS (public domain, naturalearthdata.com).
- **X_ITE 16.6.0** and **x3d.wgpu (wasm)** are loaded from `../../blender-x3d-io/v1/vendor/x_ite/` and
  `../../wgpu-web/v1/pkg/` by reference, under their own notices there.
- **Region tiles**: loaded from [`../../geotiling/v1/tileset.json`](../../geotiling/v1/NOTICE.md) by reference, no copy.
  Their satellite textures are derived from Google Map Tiles API imagery ("Imagery and data: Google"), used at the
  owner's decision for an academic, non-commercial proof of concept only. They are off until the Region layer or
  button is used, the page then shows the credit, and the card image does not include them.
- **Takedown**: anyone with a rights concern about any file here can open an issue on hagopjay/x3d.demo; the file comes
  down first and the question is settled after.
