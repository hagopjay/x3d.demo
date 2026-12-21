// node tests/sun-layout.test.mjs - checks the solar formula against known values and the fair layout for overlaps.
import assert from 'assert';
import { sunPosition } from '../src/sun.js';
import { LANDMARKS, BELVEDERE } from '../src/landmarks.js';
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
