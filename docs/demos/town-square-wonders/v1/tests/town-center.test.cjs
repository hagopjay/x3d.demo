// node tests/town-center.test.js  - exercises the failure modes behind "malformed JSON" with a mocked fetch.
const T = require('../town-center.js'); const assert = require('assert');
const mk = (status, body, ct) => async () => ({ ok: status < 400, status, text: async () => body, headers: { get: () => ct || 'application/json' } });
const seq = (...fs) => { let i = 0; const calls = []; const f = async (u, o) => { calls.push(u); return fs[Math.min(i++, fs.length - 1)](u, o); }; f.calls = calls; return f; };
const origin = { lat: 38.9, lon: -77.03 };
const els = { elements: [
  { type: 'node', id: 1, lat: 38.9005, lon: -77.03, tags: { amenity: 'police', name: 'Precinct 1' } },
  { type: 'way', id: 2, center: { lat: 38.9040, lon: -77.03 }, tags: { amenity: 'townhall', name: 'City Hall' } },
  { type: 'node', id: 3, lat: 38.91, lon: -77.03, tags: { place: 'town', name: 'Metropolis' } },
  { type: 'node', id: 4, lat: 38.9, lon: -77.03, tags: { shop: 'bakery' } } ] };
(async () => {
  const run = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message); process.exitCode = 1; } };
  const base = { storage: null, radii: [3000], timeoutMs: 500 };
  await run('HTML error page (the old crash) rotates to next mirror', async () => {
    const f = seq(mk(200, '<?xml version="1.0"?><html><body>The server is probably too busy</body></html>', 'text/html'), mk(200, JSON.stringify(els)));
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: f });
    assert.equal(r.method, 'overpass'); assert.equal(f.calls.length, 2); assert(/HTML\/XML error page/.test(r.notes[0]), r.notes[0]);
  });
  await run('truncated JSON is reported, not thrown', async () => {
    const f = seq(mk(200, '{"elements":[{"type":"node","id":1,"la'), mk(200, JSON.stringify(els)));
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: f }); assert.equal(r.method, 'overpass'); assert(/truncated or non-JSON/.test(r.notes[0]));
  });
  await run('HTTP 429 / 504 rotate', async () => {
    const f = seq(mk(429, 'Too Many Requests'), mk(504, '<html>timeout</html>'), mk(200, JSON.stringify(els)));
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: f }); assert.equal(f.calls.length, 3); assert.equal(r.method, 'overpass');
  });
  await run('JSON with runtime-error remark is treated as failure', async () => {
    const f = seq(mk(200, JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 3' })), mk(200, JSON.stringify(els)));
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: f }); assert.equal(r.method, 'overpass'); assert(/timed out/.test(r.notes[0]));
  });
  await run('ranking: city hall 400 m away beats police 55 m away? (score = dist + penalty)', async () => {
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: seq(mk(200, JSON.stringify(els))) });
    // police 55 m + 500 = 555 ; townhall 445 m + 0 = 445 -> townhall wins; place node ~1.1 km + 400
    assert.equal(r.anchor.name, 'City Hall'); assert.equal(r.others[0].name, 'Precinct 1'); assert(r.others.length === 2, 'shop node ignored');
  });
  await run('rural: widens radius when 3 km is empty', async () => {
    const f = seq(mk(200, JSON.stringify({ elements: [] })), mk(200, JSON.stringify(els)));
    const r = await T.find(origin.lat, origin.lon, { storage: null, radii: [3000, 10000], timeoutMs: 500, fetch: f }); assert.equal(r.radius, 10000);
  });
  await run('all Overpass mirrors down -> Nominatim centre', async () => {
    const f = async (u) => u.includes('nominatim') ? mk(200, JSON.stringify({ lat: '38.91', lon: '-77.04', name: 'Smallville', osm_type: 'node', osm_id: 9 }))() : mk(200, '<html>busy</html>')();
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: f }); assert.equal(r.method, 'nominatim'); assert.equal(r.anchor.name, 'Smallville');
  });
  await run('everything down -> falls back to your own position, never throws', async () => {
    const r = await T.find(origin.lat, origin.lon, { ...base, fetch: async () => { throw new Error('offline'); } }); assert.equal(r.method, 'you'); assert.equal(r.anchor.lat, origin.lat);
  });
  await run('cache: second call makes no requests; "you" fallback is not cached', async () => {
    const mem = { d: {}, getItem(k) { return this.d[k] || null; }, setItem(k, v) { this.d[k] = v; } };
    const f = seq(mk(200, JSON.stringify(els))); await T.find(origin.lat, origin.lon, { ...base, storage: mem, fetch: f });
    const r2 = await T.find(origin.lat, origin.lon, { ...base, storage: mem, fetch: f }); assert.equal(f.calls.length, 1); assert(r2.cached);
    const mem2 = { d: {}, getItem(k) { return this.d[k] || null; }, setItem(k, v) { this.d[k] = v; } };
    await T.find(1, 1, { ...base, storage: mem2, fetch: async () => { throw new Error('x'); } }); assert.deepEqual(mem2.d, {});
  });
  await run('query is valid-looking OverpassQL and indexed tags only (no name regex)', async () => {
    const q = T.buildQuery(38.9, -77.03, 3000); assert(/^\[out:json\]\[timeout:20\]/.test(q)); assert(!/~"[^^]/.test(q.replace(/\["place"~"\^\(.*?\)\$"\]/, ''))); assert((q.match(/out tags center/g) || []).length === 7);
  });
  await run('geometry: enu + bearing', async () => {
    const b = { lat: origin.lat + 0.01, lon: origin.lon }; const o = T.enu(origin, b); assert(Math.abs(o.n - 1111.95) < 1 && Math.abs(o.e) < 1e-6); assert(Math.abs(T.bearing(origin, b)) < 1e-6);
    assert(Math.abs(T.bearing(origin, { lat: origin.lat, lon: origin.lon + 0.01 }) - 90) < 0.1);
  });
})();
