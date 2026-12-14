// probe.mjs: drive the geo-bim v3 page in headless Chrome and fail loudly.
//   node probe.mjs http://localhost:8765/demos/geo-bim/v3/ OUT_DIR
// Needs playwright-core and a Chrome (CHROME env var, default /usr/bin/google-chrome).
//
// Per site (Confluence, House, Bridge): the IFC tile has as many features as its table has rows; the ENU root frame
// (turned by the file's IfcMapConversion angle) agrees with Cesium's own to 1e-6; the three.js bounds equal the IFC
// index bounds; CesiumJS picks at element tops return IFC identities and three.js raycasts at the same points return
// the SAME GlobalIds; the building is clamped onto the Drillfield. Then the v3 layers: the IfcOpenShell run (IDS before
// and after, quantities against the author's own Qto, every recorded step ok), the 4D date, the colour modes, the
// simulated live feed, the open-terrain switch, the xgpu and X_ITE lanes on two sites, the range, and no page errors.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2] || 'http://localhost:8765/demos/geo-bim/v3/';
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
const check = (k, ok, detail) => { result.checks[k] = { ok, detail }; console.log((ok ? 'PASS ' : 'FAIL ') + k + ' ' + JSON.stringify(detail).slice(0, 400)); };
const shot = async name => { await page.screenshot({ path: `${out}/${name}.png` }); console.log('shot ' + name); };
const ev = (fn, arg) => page.evaluate(fn, arg);

await page.goto(url);
await page.waitForFunction(() => window.__geobim?.booted, null, { timeout: 300000 });
await page.waitForTimeout(5000);
const sites = await ev(() => Object.values(window.__geobim.sites).map(s => ({ id: s.id, n: s.index.count, tris: s.sum.triangles })));
check('three-sites', sites.length === 3 && sites.map(s => s.id).join() === 'confluence,house,bridge', sites);
const enu = await ev(() => window.__geobim.enu);
check('enu-witness', Object.values(enu).length >= 6 && Object.values(enu).every(v => v < 1e-6), enu);
await shot('01-confluence');

// ---------------------------------------------------------------------------------------------- per site
for (const s of sites) {
  await ev(id => window.__geobim.api.setSite(id), s.id);
  await page.waitForFunction(id => { const x = window.__geobim.sites[id]; return x.ifc.root?.content?.featuresLength > 0 && window.__geobim.api.lanes.three?.stats?.().features > 0; }, s.id, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(4000);
  const f = await ev(id => { const g = window.__geobim, x = g.sites[id]; const t = g.api.lanes.three.stats();
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const e of x.index.elements) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], e.boundsScene[0][i]); hi[i] = Math.max(hi[i], e.boundsScene[1][i]); }
    const worst = Math.max(...[0, 1, 2].flatMap(i => [Math.abs(lo[i] - t.bounds[0][i]), Math.abs(hi[i] - t.bounds[1][i])]));
    return { features: x.ifc.root.content.featuresLength, table: x.index.count, tris: t.triangles, threeFeatures: t.features, worst, clamp: x.clamp && { layer: x.clamp.layer, offset: +x.clamp.offset?.toFixed(2) } }; }, s.id);
  check(`${s.id}:features`, f.features === s.n && f.table === s.n, f);
  check(`${s.id}:three-loaded`, f.tris === s.tris && f.threeFeatures === s.n, { tris: f.tris, want: s.tris });
  check(`${s.id}:glb-frame-equals-x3d-frame`, f.worst < 0.01, { worst: f.worst });
  check(`${s.id}:clamped-on-drillfield`, f.clamp?.layer === 'drillfield' && Math.abs(f.clamp.offset) < 6, f.clamp);

  const picks = await ev(async () => {
    const g = window.__geobim, api = g.api, three = api.lanes.three;
    three.setLinked(true);
    const c = g.ifc.boundingSphere.center, r = g.ifc.boundingSphere.radius;
    viewer.scene.camera.lookAt(c, new Cesium.HeadingPitchRange(0.5, Cesium.Math.toRadians(-89), Math.max(45, r * 2.6)));
    for (let i = 0; i < 30; i++) { viewer.scene.render(); await new Promise(r => setTimeout(r, 60)); }
    const cam = api.cesiumCameraLocal(); three.setCamera(cam.pos, cam.dir, cam.up, cam.fovy); three.camera.updateMatrixWorld();
    const rows = [];
    const big = [...g.index.elements].sort((a, b) => (b.volume) - (a.volume)).slice(0, 26);
    for (const e of big) {
      const [a, b] = e.boundsScene, top = [(a[0] + b[0]) / 2, b[1] - 0.01, (a[2] + b[2]) / 2];
      const w = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, api.sceneToWorld(top)); if (!w) continue;
      const p = viewer.scene.pick(w);
      const cesium = p instanceof Cesium.Cesium3DTileFeature ? p.getProperty('globalId') : null;
      const v = new three.camera.position.constructor(...top).project(three.camera);
      rows.push({ want: e.globalId, cesium, three: three.pickAt({ x: v.x, y: v.y }) });
    }
    const off = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, api.sceneToWorld([400, 0, 0]));
    const ov = new three.camera.position.constructor(400, 0.5, 0).project(three.camera);
    return { rows, ctlC: off ? (viewer.scene.pick(off) ? 'HIT' : null) : 'offscreen', ctlT: three.pickAt({ x: ov.x, y: ov.y }) };
  });
  const both = picks.rows.filter(r => r.cesium && r.three), agree = both.filter(r => r.cesium === r.three).length;
  check(`${s.id}:cesium-picks-ifc`, picks.rows.filter(r => r.cesium).length >= Math.min(8, s.n / 3), { attempted: picks.rows.length, hit: picks.rows.filter(r => r.cesium).length });
  check(`${s.id}:three-and-cesium-agree`, both.length >= 6 && agree / both.length >= 0.8, { bothHit: both.length, agree });
  check(`${s.id}:control-off-building`, (picks.ctlC === null || picks.ctlC === 'offscreen') && picks.ctlT === null, { cesium: picks.ctlC, three: picks.ctlT });
  await ev(() => window.__geobim.api.lanes.three.setLinked(false));
  if (s.id !== 'confluence') await shot(`0${s.id === 'house' ? 2 : 3}-${s.id}-plan`);
}

// ---------------------------------------------------------------------------------------------- IfcOpenShell data layer
const data = await ev(() => Object.values(window.__geobim.sites).map(s => ({ id: s.id, steps: s.run.steps.length, bad: s.run.steps.filter(x => !x.ok).map(x => x.title),
  ifcopenshell: s.run.versions.ifcopenshell, before: s.sum.idsBefore, after: s.sum.idsAfter, q: s.graph.quantityCheck, rel: Object.keys(s.graph.relationships).length,
  clashes: s.graph.clashCount, mats: Object.keys(s.graph.materials).length })));
check('ifcopenshell-run-recorded', data.every(d => d.steps >= 7 && d.bad.length === 0 && /^0\./.test(d.ifcopenshell)), data.map(d => ({ id: d.id, steps: d.steps, bad: d.bad, v: d.ifcopenshell })));
check('ids-before-after', data.every(d => d.after === 100 && d.before < d.after), data.map(d => [d.id, d.before, d.after]));
check('quantities-match-author-qto', data.filter(d => d.q.declaredQtoElements > 0).every(d => Math.abs(d.q.volumeRatioMedian - 1) < 0.01 && d.q.volumeRatioMin > 0.95 && d.q.volumeRatioMax < 1.05) && data.filter(d => d.q.declaredQtoElements > 0).length === 2, data.map(d => [d.id, d.q]));
check('relationships-and-materials', data.every(d => d.rel >= 5 && d.mats >= 4), data.map(d => [d.id, d.rel, d.mats]));
check('clash-run', data.find(d => d.id === 'confluence').clashes > 0, data.map(d => [d.id, d.clashes]));

// ---------------------------------------------------------------------------------------------- 4D, colour modes, KPIs
await ev(id => window.__geobim.api.setSite(id), 'confluence');
await page.waitForTimeout(6000);
const fourD = await ev(async () => {
  const g = window.__geobim, api = g.api, c = g.ifc.root.content, n = c.featuresLength;
  const shown = () => { let k = 0; for (let i = 0; i < n; i++) if (c.getFeature(i).show !== false) k++; return k; };
  const tick = async () => { for (let i = 0; i < 4; i++) { viewer.scene.render(); await new Promise(r => setTimeout(r, 120)); } };
  api.setDay(g.dayMin); await tick(); const early = shown();
  api.setDay(g.dayAsOf); await tick(); const mid = shown();
  api.setDay(g.dayMax); await tick(); const late = shown();
  const e0 = api.earned(api.activeSite(), g.dayMin), e1 = api.earned(api.activeSite(), g.dayMax);
  api.setDay(g.dayAsOf);
  return { n, early, mid, late, evMin: e0.pct, evMax: e1.pct };
});
check('4d-date-hides-and-reveals', fourD.early < fourD.mid && fourD.mid < fourD.late && fourD.late === fourD.n && fourD.evMin < 1 && fourD.evMax > 99, fourD);
const modes = await ev(async () => {
  const g = window.__geobim, c = g.ifc.root.content, n = c.featuresLength, out = {};
  for (const m of ['carbon', 'cost', 'phase', 'progress']) {
    document.querySelector(`#cbSeg button[data-m=${m}]`).click();
    for (let i = 0; i < 4; i++) { viewer.scene.render(); await new Promise(r => setTimeout(r, 120)); }
    const cols = new Set(); for (let i = 0; i < n; i++) cols.add(c.getFeature(i).color.toCssHexString());
    out[m] = cols.size;
  }
  const idx = g.index.elements, top = idx.reduce((a, b) => b.carbon > a.carbon ? b : a), api = g.api;
  document.querySelector('#cbSeg button[data-m=carbon]').click();
  for (let i = 0; i < 4; i++) { viewer.scene.render(); await new Promise(r => setTimeout(r, 120)); }
  let topCol = null; for (let i = 0; i < n; i++) { const f = c.getFeature(i); if (f.getProperty('globalId') === top.globalId) topCol = f.color.toCssHexString(); }
  out.topCarbonColour = topCol; out.expected = api.colorOf(top, 'carbon', api.activeSite()); out.topName = top.name;
  document.querySelector('#cbSeg button[data-m=class]').click();
  return out;
});
check('colour-modes', modes.carbon >= 4 && modes.cost >= 4 && modes.phase >= 3 && modes.progress >= 2 && modes.topCarbonColour === modes.expected, modes);
await shot('04-4d-carbon');
await ev(() => document.querySelector('#audSeg button[data-a=biz]').click());
await page.waitForTimeout(1500);
const biz = await ev(() => document.querySelector('#biz').innerText);
check('business-view-kpis', /capital cost/i.test(biz) && /embodied carbon/i.test(biz) && /IDS/.test(biz) && /% complete/i.test(biz) && /illustrative/i.test(biz), { chars: biz.length });
await shot('05-business');
await ev(() => document.querySelector('#audSeg button[data-a=tech]').click());

// ---------------------------------------------------------------------------------------------- live feed (simulated)
const live = await ev(() => {
  const g = window.__geobim, api = g.api, site = api.activeSite(), s = site.graph.sensors;
  const a = s.map(x => api.simValue(x, 14, 1000)), b = s.map(x => api.simValue(x, 14, 1000)), night = s.map(x => api.simValue(x, 3, 1000));
  document.querySelector('#lLive').checked = true; document.querySelector('#lLive').dispatchEvent(new Event('change'));
  return { n: s.length, deterministic: JSON.stringify(a) === JSON.stringify(b), day: a, night, types: s.map(x => x.type),
           labelled: document.querySelector('#liveMsg').textContent.includes('"simulated":true') };
});
await page.waitForTimeout(1500);
const liveRows = await ev(() => document.querySelector('#liveRows').innerText);
check('live-feed-simulated', live.n >= 4 && live.deterministic && live.labelled && /degC/.test(liveRows) && live.day.join() !== live.night.join(), { ...live, rows: liveRows.slice(0, 80) });
await shot('06-live');
await ev(() => { document.querySelector('#lLive').checked = false; document.querySelector('#lLive').dispatchEvent(new Event('change')); });

// ---------------------------------------------------------------------------------------------- run replay modal
await ev(() => { window.__geobim.fastRun = true; document.querySelector('#bRun').click(); });
await page.waitForFunction(() => /done ·/.test(document.querySelector('#runLog').innerText), null, { timeout: 60000 }).catch(() => {});
const runTxt = await ev(() => document.querySelector('#runLog').innerText);
check('run-replay', /ifcopenshell\.api|ifcopenshell\.open/.test(runTxt) && /IDS after enrichment/.test(runTxt) && /clash detection/.test(runTxt) && /done ·/.test(runTxt), { chars: runTxt.length });
await shot('07-run-replay');
await ev(() => document.querySelector('#runClose').click());

// ---------------------------------------------------------------------------------------------- ground: Google default, open terrain a switch
const gnd = await ev(async () => {
  const g = window.__geobim, b = [...document.querySelectorAll('#gndSeg button')];
  const defaultGoogle = b.find(x => x.dataset.g === 'google').classList.contains('on') && !g.openGround && !g.region.customShader && !g.drillTerrain.customShader;
  b.find(x => x.dataset.g === 'open').click();
  const open = !!g.region.customShader && !!g.drillTerrain.customShader && g.openGround === true;
  b.find(x => x.dataset.g === 'google').click();
  const back = !g.region.customShader && !g.drillTerrain.customShader && g.openGround === false;
  return { defaultGoogle, open, back, regionHoles: g.region.clippingPolygons.length };
});
check('ground-toggle-google-default-open-switch', gnd.defaultGoogle && gnd.open && gnd.back && gnd.regionHoles === 4, gnd);
const ground = await ev(() => { const s = window.__geobim; return { region: !!s.region?.show, drill: !!s.drill?.show, reg: s.drillReceipt?.registration, above: s.above, hud: document.querySelector('#hud').innerText.length }; });
check('drillfield-registered', ground.reg && ground.reg.peak > 0.8, ground.reg);
check('above-inset', ground.above && ground.above.shown === ground.above.cur - 2, ground.above);
check('hud-dense', ground.hud > 1500, { chars: ground.hud });

// ---------------------------------------------------------------------------------------------- studio lanes on two sites, range
for (const id of ['confluence', 'house']) {
  await ev(id => window.__geobim.api.setSite(id), id);
  await page.click('#eXgpu');
  await page.waitForFunction(() => window.__geobim.api.lanes.xgpu, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(5000);
  const xg = await ev(() => window.__geobim.api.lanes.xgpu?.stats());
  check(`${id}:xgpu-lane-loads`, !!xg && !xg.failed && !xg.lastError && xg.frames > 0 && /tris/.test(xg.load || ''), { pkg: xg?.pkg, ground: xg?.ground, load: xg?.load, frames: xg?.frames, err: xg?.lastError });
  if (id === 'confluence') { check('xgpu-ground-glb', xg?.pkg === 'geo-bim build' && /^drillfield/.test(xg?.ground || ''), { ground: xg?.ground }); await page.click('#tBig'); await page.waitForTimeout(2500); await shot('08-split-xgpu'); await page.click('#tBig'); }
  await page.click('#eXite');
  await page.waitForFunction(() => window.__geobim.api.lanes.xite, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const xi = await ev(() => {
    const s = window.__geobim, e = [...s.index.elements].sort((a, b) => b.volume - a.volume)[0], [a, b] = e.boundsScene;
    return { stats: s.api.lanes.xite?.stats(), want: e.globalId, looked: s.api.elementAt([0, 1, 2].map(i => (a[i] + b[i]) / 2)) };
  });
  check(`${id}:xite-lane-and-lookup`, !xi.stats?.failed && xi.looked === xi.want, { want: xi.want, looked: xi.looked, failed: xi.stats?.failed });
  await page.click('#eThree');
}
await ev(id => window.__geobim.api.setSite(id), 'confluence');
await page.click('#bRange');
await page.waitForFunction(() => (window.__geobim.range11?.statistics?.numberOfTilesWithContentReady ?? 0) >= 9, null, { timeout: 180000 }).catch(() => {});
await page.click('#f10');
await page.waitForFunction(() => (window.__geobim.range10?.statistics?.numberOfTilesWithContentReady ?? 0) >= 9, null, { timeout: 180000 }).catch(() => {});
const rr = await ev(() => ({ r11: window.__geobim.range11.statistics.numberOfTilesWithContentReady, r10: window.__geobim.range10.statistics.numberOfTilesWithContentReady }));
check('range-both-formats', rr.r11 === 9 && rr.r10 === 9, rr);
await shot('09-range');

const pageErrors = await ev(() => window.__geobim.errors);
check('no-page-errors', errors.length === 0 && pageErrors.length === 0, { errors: errors.slice(0, 6), pageErrors });
result.ok = Object.values(result.checks).every(c => c.ok);
fs.writeFileSync(`${out}/probe-result.json`, JSON.stringify(result, null, 1));
await browser.close();
process.exit(result.ok ? 0 : 1);
