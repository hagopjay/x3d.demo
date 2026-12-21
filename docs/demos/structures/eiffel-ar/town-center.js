/*
 * town-center.js - "where is the middle of this town?" from public OpenStreetMap data.
 * Replaces the masonic-lodge query. No lodge or membership data is touched; only civic landmarks.
 *
 *   const r = await TownCenter.find(lat, lon);
 *   r.anchor   -> { name, kind, lat, lon, dist, osm }   the chosen centre
 *   r.others   -> the next few candidates (so a person can pick a different one)
 *   r.method   -> 'overpass' | 'nominatim' | 'you'       how it was found
 *
 * Why the old query produced "malformed JSON": it ran fetch(...).json() on whatever Overpass returned. Overpass
 * answers overload, rate limits and timeouts with an HTML/XML page (or a JSON body carrying a "remark"), and the
 * old query also regex-scanned the name of every building in 2 km, which is exactly the kind of query that times out.
 * This module reads the body as text, checks it, rotates mirrors, and only ever asks for indexed tags.
 *
 * Data: (c) OpenStreetMap contributors, ODbL 1.0. Please keep the attribution in the UI.
 * UMD: works as window.TownCenter and as module.exports (node tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.TownCenter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
  ];
  const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse';
  const RADII = [3000, 10000, 30000];           // metres; widen for villages
  // Lower penalty = more "town centre"-like. score = distance(m) + penalty. Tunable, shown to the user.
  const KINDS = [
    { kind: 'City hall',      penalty: 0,    q: '["amenity"="townhall"]' },
    { kind: 'Courthouse',     penalty: 300,  q: '["amenity"="courthouse"]' },
    { kind: 'Police station', penalty: 500,  q: '["amenity"="police"]' },
    { kind: 'Fire station',   penalty: 600,  q: '["amenity"="fire_station"]' },
    { kind: 'Post office',    penalty: 900,  q: '["amenity"="post_office"]' },
    { kind: 'Library',        penalty: 900,  q: '["amenity"="library"]' }
  ];
  const PLACE = { kind: 'Town centre (OSM place)', penalty: 400, q: '["place"~"^(city|town|village|hamlet)$"]' };

  const rad = d => d * Math.PI / 180;
  function distance(a, b) { // haversine, metres
    const R = 6371008.8, dl = rad(b.lat - a.lat), dn = rad(b.lon - a.lon);
    const h = Math.sin(dl / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dn / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) { // degrees clockwise from true north
    const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
    const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  // east/north offset in metres of b relative to a (equirectangular; fine under ~30 km)
  function enu(a, b) {
    const R = 6371008.8, lat0 = rad(a.lat);
    return { e: rad(b.lon - a.lon) * Math.cos(lat0) * R, n: rad(b.lat - a.lat) * R };
  }

  function buildQuery(lat, lon, r) {
    const a = `(around:${r},${lat.toFixed(6)},${lon.toFixed(6)})`;
    const sets = KINDS.concat([PLACE]).map((k, i) => `(nwr${k.q}${a};)->.s${i};.s${i} out tags center ${i === 0 ? 20 : 40};`);
    return `[out:json][timeout:20];\n${sets.join('\n')}`;
  }

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  /** Fetch + parse JSON defensively. Throws an Error whose message says what the server actually sent. */
  async function fetchJSON(url, init, timeoutMs, fetchImpl) {
    const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) throw new Error('fetch is not available');
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), timeoutMs || 25000);
    let host = url; try { host = new URL(url).host; } catch (e) { /* keep url */ }
    try {
      const res = await f(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {}));
      const text = await res.text();
      if (!res.ok) throw new Error(`${host} answered HTTP ${res.status}${/<|overload|too many|rate/i.test(text.slice(0, 400)) ? ' (busy / rate limited)' : ''}`);
      let j;
      try { j = JSON.parse(text); } catch (e) {
        const looksHtml = /^\s*</.test(text);
        throw new Error(`${host} sent ${looksHtml ? 'an HTML/XML error page' : 'a truncated or non-JSON reply'} instead of JSON (${text.length} bytes: "${text.replace(/\s+/g, ' ').slice(0, 80)}")`);
      }
      if (j && typeof j.remark === 'string' && /runtime error|timed out|out of memory|too busy/i.test(j.remark)) throw new Error(`${host}: ${j.remark.slice(0, 120)}`);
      return j;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(`${host} timed out`);
      throw e;
    } finally { if (timer) clearTimeout(timer); }
  }

  function classify(el, origin) {
    const t = el.tags || {};
    const c = el.type === 'node' ? { lat: el.lat, lon: el.lon } : el.center;
    if (!c || c.lat == null) return null;
    let spec = null;
    if (t.amenity) spec = KINDS.find(k => k.q === `["amenity"="${t.amenity}"]`);
    else if (t.place) spec = PLACE;
    if (!spec) return null;
    const dist = distance(origin, c);
    return { name: t.name || t['official_name'] || spec.kind, kind: t.place ? 'Town centre (' + t.place + ')' : spec.kind, lat: c.lat, lon: c.lon,
             dist, score: dist + spec.penalty, osm: el.type + '/' + el.id };
  }

  async function overpassCandidates(lat, lon, opts) {
    const origin = { lat, lon }, errs = [];
    const radii = opts.radii || RADII, endpoints = opts.endpoints || ENDPOINTS;
    for (const r of radii) {
      let j = null;
      for (const ep of endpoints) {
        try {
          j = await fetchJSON(ep, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(buildQuery(lat, lon, r)) }, opts.timeoutMs, opts.fetch);
          if (!j || !Array.isArray(j.elements)) throw new Error(ep + ' reply had no "elements" array');
          break;
        } catch (e) { errs.push(e.message); j = null; if (opts.retryDelayMs) await sleep(opts.retryDelayMs); }
      }
      if (!j) continue;
      const seen = new Set(), list = [];
      for (const el of j.elements) {
        const id = el.type + '/' + el.id; if (seen.has(id)) continue; seen.add(id);
        const c = classify(el, origin); if (c) list.push(c);
      }
      if (list.length) return { list: list.sort((a, b) => a.score - b.score), radius: r, errs };
    }
    return { list: [], radius: null, errs };
  }

  async function nominatimCenter(lat, lon, opts) {
    // zoom 12 ~ the town/suburb; its lat/lon is the place node, which OSM mappers put at the centre
    const u = `${NOMINATIM}?format=jsonv2&zoom=12&lat=${lat}&lon=${lon}`;
    const j = await fetchJSON(u, { headers: { Accept: 'application/json' } }, opts.timeoutMs, opts.fetch);
    if (!j || j.lat == null) throw new Error('nominatim had no place for this position');
    const o = { lat: +j.lat, lon: +j.lon };
    return { name: (j.name || (j.address && (j.address.town || j.address.city || j.address.village)) || 'Town centre'), kind: 'Town centre (Nominatim)',
             lat: o.lat, lon: o.lon, dist: distance({ lat, lon }, o), osm: (j.osm_type || '') + '/' + (j.osm_id || '') };
  }

  const cacheKey = (lat, lon) => 'towncenter:v1:' + lat.toFixed(2) + ':' + lon.toFixed(2);

  /** Main entry. Never throws for network trouble: it degrades to Nominatim, then to "your own position". */
  async function find(lat, lon, opts) {
    opts = opts || {};
    const store = opts.storage !== undefined ? opts.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    if (store && !opts.noCache) {
      try { const c = JSON.parse(store.getItem(cacheKey(lat, lon))); if (c && Date.now() - c.t < 86400000) return Object.assign({ cached: true }, c.v); } catch (e) { /* ignore */ }
    }
    const notes = [];
    let out;
    const ov = await overpassCandidates(lat, lon, opts);
    notes.push(...ov.errs);
    if (ov.list.length) {
      out = { method: 'overpass', anchor: ov.list[0], others: ov.list.slice(1, 6), radius: ov.radius, notes };
    } else {
      try {
        const n = await nominatimCenter(lat, lon, opts);
        out = { method: 'nominatim', anchor: n, others: [], radius: null, notes };
      } catch (e) {
        notes.push(e.message);
        out = { method: 'you', anchor: { name: 'Your position', kind: 'No civic landmark found', lat, lon, dist: 0, osm: '' }, others: [], radius: null, notes };
      }
    }
    if (store && out.method !== 'you') { try { store.setItem(cacheKey(lat, lon), JSON.stringify({ t: Date.now(), v: out })); } catch (e) { /* quota */ } }
    return out;
  }

  return { find, buildQuery, fetchJSON, distance, bearing, enu, ENDPOINTS, KINDS, PLACE };
});
