// probe.mjs: drive the geo-bim v4 page in headless Chrome and fail loudly.
//   node probe.mjs http://localhost:8765/demos/geo-bim/v4/ OUT_DIR
// Needs playwright-core and a Chrome (CHROME env var, default /usr/bin/google-chrome).
//
// Checks: four sites load (the tower from v4, three from v3); the tower tile has one feature per index row; for every
// revision the Cesium style shows exactly the element versions that tower_site.py's union check says stand in it,
// counted on the loaded tile features themselves; the change colours put each changed version in its class; the
// clash list per revision matches graph.json; the v3 sites still show under their own date filter; no page errors.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const url = process.argv[2] || 'http://localhost:8765/demos/geo-bim/v4/';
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
await page.waitForTimeout(4000);
const sites = await ev(() => Object.values(window.__geobim.sites).map(s => ({ id: s.id, n: s.index.count, base: s.base })));
check('four-sites', sites.map(s => s.id).join() === 'tower,confluence,house,bridge', sites);

// every loaded feature of the tower tileset, with the style the page set, evaluated by Cesium itself
const styled = () => ev(() => {
  const s = window.__geobim.sites.tower, style = s.ifc.style, feats = [];
  const walk = t => { const c = t.content; if (c && c.featuresLength) for (let i = 0; i < c.featuresLength; i++) feats.push(c.getFeature(i)); (t.children || []).forEach(walk); };
  walk(s.ifc.root);
  const shown = feats.filter(f => style.show.evaluate(f));
  const colour = f => style.color.evaluateColor(f).toCssHexString();
  return { features: feats.length, shown: shown.length,
           byColour: shown.reduce((m, f) => (m[colour(f)] = (m[colour(f)] || 0) + 1, m), {}),
           wrong: shown.filter(f => !(f.getProperty('revFrom') <= window.__geobim.rev && f.getProperty('revTo') >= window.__geobim.rev)).length };
});
const tower = await ev(() => { const s = window.__geobim.sites.tower; return { count: s.index.count, union: s.sum.unionCheck.revisions, clashes: s.graph.clashes, revs: s.sum.revisions.length }; });
let st = await styled();
check('tower-features', st.features === tower.count, { features: st.features, index: tower.count });

const perRev = [];
for (let k = 0; k < tower.revs; k++) {
  await ev(k => window.__geobim.api.setRev(k), k);
  const s = await styled();
  const want = tower.union[k].shown;
  const cl = await ev(() => document.querySelectorAll('#revClash a').length / 2);
  const wantCl = tower.clashes.filter(c => c.revFrom <= k && c.revTo >= k).length;
  perRev.push({ k, shown: s.shown, want, wrong: s.wrong, clashLinks: cl, wantClashes: Math.min(12, wantCl) });
}
check('revision-filter', perRev.every(r => r.shown === r.want && r.wrong === 0), perRev);
check('revision-clashes', perRev.every(r => r.clashLinks === r.wantClashes), perRev.map(r => [r.k, r.clashLinks, r.wantClashes]));
await ev(() => window.__geobim.api.setRev(6)); await page.waitForTimeout(1500); await shot('01-tower-r06-class');

// change colours: count per class at r01 against the index, then look at it
await ev(() => document.querySelector('#cbSeg button[data-m="change"]').click());
await ev(() => window.__geobim.api.setRev(1));
const chg = await ev(() => {
  const s = window.__geobim.sites.tower, want = {};
  for (const e of s.index.elements) if (e.revFrom === 1 && e.change > 0) want[e.change] = (want[e.change] || 0) + 1;
  return want;
});
st = await styled();
const C = { 1: '#3cc85a', 3: '#f0b428', 4: '#3c82f0' };
check('change-colours-r01', Object.entries(chg).every(([c, n]) => st.byColour[C[c]] === n), { index: chg, styled: st.byColour });
await page.waitForTimeout(1500); await shot('02-tower-r01-change');
await ev(() => window.__geobim.api.setRev(5)); await page.waitForTimeout(1500); await shot('03-tower-r05-change');
await ev(() => document.querySelector('#cbSeg button[data-m="built"]').click());
await ev(() => window.__geobim.api.setRev(4)); await page.waitForTimeout(1500); await shot('04-tower-r04-built');
st = await styled();
const bWant = await ev(() => window.__geobim.sites.tower.index.elements.filter(e => e.revFrom <= 4 && e.revTo >= 4 && e.buildingFrom <= 4).length);
check('built-r04', st.shown === bWant && bWant > 0, { shown: st.shown, want: bWant, byColour: st.byColour });

// the v3 sites keep their own date filter
await ev(() => document.querySelector('#cbSeg button[data-m="class"]').click());
await ev(() => window.__geobim.api.setSite('confluence'));
await page.waitForTimeout(3000);
const conf = await ev(() => ({ box: getComputedStyle(document.querySelector('#revBox')).display, show: window.__geobim.sites.confluence.ifc.style.show.expression }));
check('v3-site-date-filter', conf.box === 'none' && /startDay/.test(conf.show), conf);
await shot('05-confluence');

check('no-page-errors', errors.length === 0, errors.slice(0, 8));
result.ok = Object.values(result.checks).every(c => c.ok);
fs.writeFileSync(`${out}/probe.json`, JSON.stringify(result, null, 1));
await browser.close();
console.log(result.ok ? 'OK' : 'FAILED');
process.exit(result.ok ? 0 : 1);
