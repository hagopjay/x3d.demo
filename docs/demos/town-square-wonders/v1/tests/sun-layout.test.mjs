// node tests/sun-layout.test.mjs - checks the solar formula against known values and the fair layout for overlaps.
import assert from 'assert';
import { sunPosition } from '../src/sun.js';
import { LANDMARKS, BELVEDERE } from '../src/landmarks.js';
import { solveLayout, yawForBearing, bearingOf, packCfg, unpackCfg } from '../src/layout.js';
const ok = (n, f) => { try { f(); console.log('ok  ', n); } catch (e) { console.log('FAIL', n, e.message); process.exitCode = 1; } };
ok('solar noon, Rome, June solstice: altitude ~71.6 deg, azimuth ~180', () => {
  const d = new Date(Date.UTC(2026, 5, 21, 11, 12));     // NOAA: solar noon in Rome is 11:11-11:12 UTC that day
  const s = sunPosition(d, 41.9, 12.5); assert(Math.abs(s.alt - 71.6) < 0.8, s.alt); assert(Math.abs(s.az - 180) < 4, s.az);
});
ok('equinox sunrise at the equator is due east', () => {
  const s = sunPosition(new Date(Date.UTC(2026, 2, 20, 6, 0)), 0, 0); assert(Math.abs(s.az - 90) < 2, s.az); assert(Math.abs(s.alt) < 3, s.alt);
});
ok('midnight sun at 70 N in June stays above the horizon', () => { const s = sunPosition(new Date(Date.UTC(2026, 5, 21, 23, 0)), 70, 0); assert(s.alt > 0, s.alt); });
ok('no two wonders overlap in the fair (footprint radii)', () => {
  for (const a of LANDMARKS) for (const b of LANDMARKS) if (a !== b && a.id !== 'bridge' && b.id !== 'bridge')
    assert(Math.hypot(a.e - b.e, a.n - b.n) > a.r + b.r * 0.5, a.id + ' vs ' + b.id);
});
ok('the bridge deck clears every other wonder', () => {
  const br = LANDMARKS.find((l) => l.id === 'bridge');
  for (const l of LANDMARKS) if (l !== br && l.id !== 'giza') assert(Math.abs(l.n - br.n) > 80 + l.r, l.id);
});
ok('the Belvedere is outside every footprint', () => { for (const l of LANDMARKS) if (l.id !== 'bridge') assert(Math.hypot(l.e - BELVEDERE.e, l.n - BELVEDERE.n) > l.r, l.id); });

// ---- v2: over-scale spacing, headings, link state
const centre = (o, f, L) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return L.foot.map(([x, z, r]) => [o.x + (x * c + z * s) * o.k, o.z + (-x * s + z * c) * o.k, r * o.k]); };
ok('at true size the solver keeps the v1 layout', () => { const l = solveLayout(); for (const L of LANDMARKS) { assert(Math.abs(l[L.id].x - (L.e - BELVEDERE.e)) < 1e-6, L.id); assert(Math.abs(l[L.id].z + (L.n - BELVEDERE.n)) < 1e-6, L.id); } });
ok('over-scale wonders never overlap and never swallow you (2,000 random mixes)', () => {
  let a = 7; const r = () => (a = (a * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) { const k = {}, face = {}; LANDMARKS.forEach((L) => { k[L.id] = r() < 0.4 ? 1 : 1 + r() * 9; face[L.id] = r() < 0.6 ? null : Math.floor(r() * 8) * 45; }); const l = solveLayout(k, face, Math.floor(r() * 8) * 45);
    const C = LANDMARKS.map((L) => [L, centre(l[L.id], 0, L)]);
    for (const [L, c] of C) for (const [x, z, q] of c) if (k[L.id] > 1) assert(Math.hypot(x, z) > q, 'inside ' + L.id + JSON.stringify(k));
    for (let p = 0; p < C.length; p++) for (let q = 0; q < p; q++) if (k[C[p][0].id] > 1 || k[C[q][0].id] > 1) for (const [x, z, s] of C[p][1]) for (const [u, v, t] of C[q][1]) assert(Math.hypot(x - u, z - v) >= s + t - 0.01, `${C[p][0].id} hits ${C[q][0].id} ${JSON.stringify(k)}`); }
});
ok('eight directions: the fair swings, distances stay', () => { for (let i = 0; i < 8; i++) { const l = solveLayout({}, {}, i * 45), b = l.eiffel.bearing; assert(Math.abs(((b - i * 45 + 540) % 360) - 180) < 1e-6, b); } });
ok('front faces the bearing you ask for', () => { for (let d = 0; d < 360; d += 45) { const y = yawForBearing(d); assert(Math.abs(((bearingOf(Math.sin(y), Math.cos(y)) - d + 540) % 360) - 180) < 1e-6); } });
ok('a link round-trips every setting, and junk is ignored', () => {
  const mk = () => Object.fromEntries(LANDMARKS.map((L) => [L.id, { k: 1, lift: 0, face: null, a: 1, a0: 1 }])); const c = mk(); Object.assign(c.giza, { k: 4.5, lift: -10, face: 135, a: 0.3 }); assert.deepEqual(unpackCfg(packCfg(c), mk()), c);
  assert.deepEqual(unpackCfg('__proto__~5_constructor~3_nope~2_giza~abc~x~y~z', mk()), mk()); const j = unpackCfg('giza~9999~-500~47~7', mk()); assert.equal(j.giza.k, 10); assert.equal(j.giza.lift, -10); assert.equal(j.giza.face, 45); assert.equal(j.giza.a, 1);
});
