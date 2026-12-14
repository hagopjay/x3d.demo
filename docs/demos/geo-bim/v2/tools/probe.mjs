// probe.mjs: drive the geo-bim page in headless Chrome and fail loudly.
//   node probe.mjs http://localhost:8765/demos/geo-bim/v2/ OUT_DIR
// Needs playwright-core and a Chrome (CHROME env var, default /usr/bin/google-chrome).
//
// Checks: boot without page errors; the IFC tile has 111 features matching the 111-row table; our
// ENU root frames agree with Cesium's eastNorthUpToFixedFrame to 1e-6; CesiumJS picks at element
// tops return IFC identities, and three.js raycasts at the same elements return the SAME GlobalIds
// (two engines, two pick methods, one table); a pick 200 m off the building returns nothing in both;
// the three.js bounds equal the IFC index bounds (glb frame == X3D frame); both range tilesets
// (1.1 glTF, 1.0 b3dm) reach all 9 tiles; the xgpu and X_ITE lanes load; the region and Drillfield ground are on, the
// building is clamped onto the Drillfield, and the 'above' inset shows two levels up. Screenshots of each.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2] || 'http://localhost:8765/demos/geo-bim/v2/';
const out = process.argv[3] || 'probe-out';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
const result = { url, checks: {} };
const check = (k, ok, detail) => { result.checks[k] = { ok, detail }; console.log((ok ? 'PASS ' : 'FAIL ') + k + ' ' + JSON.stringify(detail)); };
const shot = async name => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot ' + name); };

await page.goto(url);
await page.waitForFunction(() => window.__geobim?.booted, null, { timeout: 240000 });
await page.waitForFunction(() => window.__geobim.ifc?.root?.content?.featuresLength > 0, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(5000);
const facts = await page.evaluate(() => {
  const s = window.__geobim;
  return { features: s.ifc.root.content.featuresLength, table: s.index.count, enu: s.enu, three: s.api.lanes.three?.stats() };
});
check('features', facts.features === 111 && facts.table === 111, { features: facts.features, table: facts.table });
check('enu-witness', Object.values(facts.enu).length === 3 && Object.values(facts.enu).every(v => v < 1e-6), facts.enu);
check('three-loaded', facts.three?.triangles === 11292 && facts.three?.features === 111, facts.three);
const bounds = await page.evaluate(() => {
  const s = window.__geobim; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const e of s.index.elements) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e.boundsScene[0][i]); hi[i] = Math.max(hi[i], e.boundsScene[1][i]); }
  const t = s.api.lanes.three.stats().bounds;
  return { index: [lo, hi], three: t, worst: Math.max(...[0, 1, 2].flatMap(i => [Math.abs(lo[i] - t[0][i]), Math.abs(hi[i] - t[1][i])])) };
});
check('glb-frame-equals-x3d-frame', bounds.worst < 0.01, bounds);
await shot('01-building-three');

// Picks in both engines at the same element tops
const picks = await page.evaluate(async () => {
  const s = window.__geobim, api = s.api, three = api.lanes.three;
  three.setLinked(true);
  const c = s.ifc.boundingSphere.center;
  viewer.scene.camera.lookAt(c, new Cesium.HeadingPitchRange(0.5, Cesium.Math.toRadians(-89), 45));
  for (let i = 0; i < 30; i++) { viewer.scene.render(); await new Promise(r => setTimeout(r, 60)); }
  const cam = api.cesiumCameraLocal(); three.setCamera(cam.pos, cam.dir, cam.up, cam.fovy);
  three.camera.updateMatrixWorld();
  const rows = [];
  for (const e of s.index.elements.filter(e => ['IfcRoof', 'IfcSlab', 'IfcFurnishingElement', 'IfcColumn', 'IfcBeam'].includes(e.ifcClass))) {
    const [a, b] = e.boundsScene;
    const top = [(a[0] + b[0]) / 2, b[1] - 0.01, (a[2] + b[2]) / 2];
    const w = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, api.sceneToWorld(top));
    if (!w) continue;
    const p = viewer.scene.pick(w);
    const cesium = p instanceof Cesium.Cesium3DTileFeature ? p.getProperty('globalId') : null;
    const v = new three.camera.position.constructor(...top).project(three.camera);
    const threeGid = three.pickAt({ x: v.x, y: v.y });
    rows.push({ want: e.globalId, cls: e.ifcClass, cesium, three: threeGid });
  }
  const off = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, api.sceneToWorld([200, 0, 0]));
  const ctlC = off ? (viewer.scene.pick(off) ? 'HIT' : null) : 'offscreen';
  const ov = new three.camera.position.constructor(200, 0.5, 0).project(three.camera);
  const ctlT = three.pickAt({ x: ov.x, y: ov.y });
  return { rows, ctlC, ctlT };
});
const both = picks.rows.filter(r => r.cesium && r.three);
const agree = both.filter(r => r.cesium === r.three).length;
check('cesium-picks-ifc', picks.rows.filter(r => r.cesium).length >= 10, { attempted: picks.rows.length, hit: picks.rows.filter(r => r.cesium).length, exact: picks.rows.filter(r => r.cesium === r.want).length });
check('three-and-cesium-agree', both.length >= 10 && agree / both.length >= 0.9, { bothHit: both.length, agree, disagree: both.filter(r => r.cesium !== r.three).slice(0, 4) });
check('control-off-building', (picks.ctlC === null || picks.ctlC === 'offscreen') && picks.ctlT === null, { cesium: picks.ctlC, three: picks.ctlT });
result.picks = picks.rows;
await shot('02-linked-plan');

// Select a window from the list, unlink, and look
await page.evaluate(() => { const s = window.__geobim; s.api.lanes.three.setLinked(false); });
await page.evaluate(() => { const s = window.__geobim; s.api.select(s.index.elements.find(e => e.ifcClass === 'IfcWindow').globalId, 'list'); });
await page.waitForTimeout(4000);
const hl = await page.evaluate(() => {
  const s = window.__geobim, c = s.ifc.root.content; const out = {};
  for (let i = 0; i < c.featuresLength; i++) { const f = c.getFeature(i); if (f.getProperty('globalId') === s.sel) out.selected = f.color.toCssHexString(); else if (i === 50) out.other = f.color.toCssHexString(); }
  return out;
});
check('cesium-highlight', hl.selected === '#ffa31a' && hl.other !== '#ffa31a', hl);
await shot('03-selected-window');
await page.click('#tBig');
await page.waitForTimeout(2500);
await shot('04-split-three');

// xgpu lane
await page.click('#eXgpu');
await page.waitForFunction(() => window.__geobim.api.lanes.xgpu, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(5000);
const xg = await page.evaluate(() => window.__geobim.api.lanes.xgpu?.stats());
check('xgpu-lane-loads', !!xg && !xg.failed && !xg.lastError && xg.frames > 0, xg);
check('xgpu-ground-glb', xg?.pkg === 'geo-bim build' && /^drillfield/.test(xg?.ground || '') && /tris/.test(xg?.load || '') && !/InlineGeometry|no texture/.test(xg?.losses || ''), { pkg: xg?.pkg, ground: xg?.ground, load: xg?.load, losses: (xg?.losses || '').slice(0, 300) });
await shot('05-split-xgpu');

// X_ITE lane
await page.click('#eXite');
await page.waitForFunction(() => window.__geobim.api.lanes.xite, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(6000);
const xi = await page.evaluate(() => {
  const s = window.__geobim; const e = s.index.elements.find(e => e.ifcClass === 'IfcWindow');
  const [a, b] = e.boundsScene;
  return { stats: s.api.lanes.xite?.stats(), want: e.globalId, looked: s.api.elementAt([0, 1, 2].map(i => (a[i] + b[i]) / 2)) };
});
check('xite-lane-and-lookup', !xi.stats?.failed && xi.looked === xi.want, xi);
await shot('06-split-xite');
await page.click('#eThree');
await page.click('#tBig');

// Range, both formats
await page.click('#bRange');
await page.waitForFunction(() => (window.__geobim.range11?.statistics?.numberOfTilesWithContentReady ?? 0) >= 9, null, { timeout: 180000 }).catch(() => {});
await page.click('#f10');
await page.waitForFunction(() => (window.__geobim.range10?.statistics?.numberOfTilesWithContentReady ?? 0) >= 9, null, { timeout: 180000 }).catch(() => {});
const rr = await page.evaluate(() => ({ r11: window.__geobim.range11.statistics.numberOfTilesWithContentReady, r10: window.__geobim.range10.statistics.numberOfTilesWithContentReady }));
check('range-both-formats', rr.r11 === 9 && rr.r10 === 9, { ...rr, tilesInEachTileset: 9 });
await page.waitForTimeout(2000);
await shot('07-range');

const pageErrors = await page.evaluate(() => window.__geobim.errors);
// Ground layers: region + Drillfield on by default, building clamped onto the finest one; the "above" inset tracks the view
const ground = await page.evaluate(async () => {
  const s = window.__geobim; await s.api.reclamp?.();
  return { region: !!s.region?.show, drill: !!s.drill?.show, drillReady: s.drill?.statistics?.numberOfTilesWithContentReady ?? 0,
           clamp: s.clamp, reg: s.drillReceipt?.registration, above: s.above,
           regionHoles: s.region?.clippingPolygons?.length ?? 0, hud: document.querySelector('#hud').innerText.length };
});
check('ground-default-and-clamp', ground.region && ground.drill && ground.clamp?.layer === 'drillfield' && Math.abs(ground.clamp.offset) < 5 && ground.regionHoles === 2, ground);
check('drillfield-registered', ground.reg && ground.reg.peak > 0.8, ground.reg);
check('above-inset', ground.above && ground.above.shown === ground.above.cur - 2, ground.above);
const tg = await page.evaluate(() => ({ ground: window.__geobim.api.lanes.three?.stats().ground, pressed: window.__geobim.threeGround }));
check('three-on-drillfield', tg.ground === 'drillfield', tg);
check('hud-dense', ground.hud > 1200, { chars: ground.hud });
check('no-page-errors', errors.length === 0 && pageErrors.length === 0, { errors: errors.slice(0, 6), pageErrors });
result.ok = Object.values(result.checks).every(c => c.ok);
fs.writeFileSync(`${out}/probe-result.json`, JSON.stringify(result, null, 1));
await browser.close();
process.exit(result.ok ? 0 : 1);
