# Geo-BIM v4: a tower on the Drillfield through seven IFC revisions

v4 adds a fourth site to the [v3](../v3/README.md) globe: **Drillfield Tower**, a synthetic 14-storey residential
tower on the VT Drillfield lawn whose IFC model changes over seven revisions, from schematic design to an as-built
survey and a change order. The revisions come from x3d.loom's `x3d.engineering/ifc-revisions` (`synth_tower.py`,
checked there by `ifc_rev_diff.py`, with its change-detection dataset). The three v3 sites (Confluence, House,
Bridge) load from `../v3` unchanged.

Open `/demos/geo-bim/v4/` (serve `docs/`). The tower is the default site; `?site=confluence` opens a v3 site.

## What is new

- **Revision slider.** r00 to r06, with the date, the stage, each change order (ASI, RFI, VE, PR, SV, CO) and the
  IFC diff counts. ▶ Revisions steps through them. CesiumJS shows exactly the element versions standing in that
  revision, and so does the three.js lane.
- **Change colours.** What the revision on the slider changed: green added, amber geometry (moved or reshaped),
  blue appearance (material or type), grey unchanged. These are the classes of x3d.loom's change-detection masks.
- **Built colours.** `DT_Status` at that revision: installed green, under construction amber. Elements not yet on
  site are hidden, so r04 → r05 shows the structure growing from L07 to L11.
- **Clashes per revision.** ifcclash (intersection, 2 mm) runs on the tower. The list under the slider shows the
  clashes standing in that revision; click a name to select the element.

## How it is built (`tools/tower_site.py`)

A tileset shows one model, so the seven revisions become one **union** IFC (`data/sites/tower/source/tower-union.ifc`).
A version of an element is its GlobalId over the consecutive revisions in which its placement, body, material and
type stay the same. Each version is copied in with a `DT_Revision` property set: `BaseGlobalId`, `RevFrom`, `RevTo`,
`Change`, `InstalledFrom`, `BuildingFrom` and `Orders`. The latest version keeps the element's own GlobalId and
earlier ones get a derived one. The v3 pipeline (`../v3/tools/site_pipeline.py`, unchanged) then runs IDS,
enrichment, 3D Tiles 1.1 with EXT_structural_metadata, the X3D twin and the graph, and the revision fields join
the feature table. A page shows revision k with the style `${revFrom} <= k && ${revTo} >= k`.

`tools/make_page.py` writes `index.html` from v3's page: path changes, the tower's pin, the slider and the two
colour modes. Every replacement must match exactly once, so a change to v3 fails there and not in the browser.

## Checked

`tower_site.py`, on the seven revisions:
- **Union check:** for every revision, the versions shown are exactly its elements by BaseGlobalId, at its
  placements. That is 903 versions; 490 to 734 elements shown per revision (IfcSpace is not drawn); 0 missing,
  extra, duplicated or misplaced.
- **IDS:** 40 % of requirements met as received, 100 % after enrichment.
- **Clashes:** 22 in r05 and r06, all from the as-built survey. Slab L03 was surveyed 18 mm low, into the L02
  columns and walls under it. 10 more pairs touch only between versions that never stand in the same revision,
  and are left out.

`tools/probe.mjs` in headless Chrome (SwiftShader), 8 of 8 checks pass (`receipts/probe.json`):
- Four sites load: the tower from v4, the three v3 sites from `../v3`.
- The tower tile has 903 features, one per index row.
- For each of the seven revisions, Cesium's own style evaluation on the loaded features shows the same count as
  the union check, with no feature outside its span.
- The clash links under the slider match graph.json for each revision.
- At r01 the change colours give 244 added and 130 geometry, as the index does.
- At r04 the built view shows 160 elements: 120 installed and 40 under construction.
- The v3 sites keep their date filter, and the revision row hides.
- 0 page errors.

Screens: [r01 change](receipts/r01-change.jpg), [r05 change with clashes](receipts/r05-change-clashes.jpg),
[r04 built](receipts/r04-built.jpg).

## Found while building it

- **The synthetic tower had real clashes.** In the first union, ifcclash found 244. Windows were centred on grid
  lines, so they ran into columns and party walls. The taller W-C windows reached the slab above. The facade ran
  through the columns. The generator in x3d.loom is fixed: the facade is outboard of the columns, and windows sit
  at the quarter points of each bay. Now r00 to r04 are clean, and the only clashes left are the ones the survey
  should cause.
- **-1 means "no data" in the feature table.** EXT_structural_metadata's noData of -1 reads as undefined in a
  Cesium style, so `${installedFrom} >= 0` stopped rendering. "Never built" goes out as 99.

## Honest labels

- The tower and its revisions are synthetic, not a real project. Its placement on the Drillfield is hypothetical.
- The programme dates, rates and sensors come from the v3 pipeline, and are illustrative or simulated as there.
- The xgpu and X_ITE lanes draw the union X3D, every version at once. Only CesiumJS and three.js follow the
  revision slider.
- The tower is drawn without the Drillfield ground in the xgpu lane.

## Rebuild

```
python3 tools/tower_site.py <x3d.loom>/x3d.engineering/ifc-revisions/revisions   # ~15 s
python3 tools/make_page.py ../v3/index.html index.html
node tools/probe.mjs http://localhost:8765/demos/geo-bim/v4/ probe-out          # playwright-core + Chrome
```
