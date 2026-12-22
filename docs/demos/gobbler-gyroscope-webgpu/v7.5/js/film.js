/* The film: one directed pass over the record, about 90 seconds. Every figure in a caption is read from the record when the line is shown. */
import { fmt, when } from './record.js';
// seconds, mode, record position from and to (0..1), camera from and to [azimuth, height, distance], look-at height, line
export const SHOTS = [
  [9, 3, 0.0, 0.17, [0.5, 0.1, 6.4], [0.95, 0.16, 9], 0, (r) => `${when(r.t0)} 2026. The record begins with ${fmt(r.at(r.t0 + 86400).commits)} commits.`],
  [13, 3, 0.17, 0.55, [0.95, 0.16, 9], [2.0, 0.42, 17], 0, (r, t) => `Every spark is a file changed by a real commit. ${fmt(r.at(t).files)} so far.`],
  [11, 3, 0.55, 0.72, [2.0, -0.12, 12.5], [2.75, -0.2, 14.5], 0, () => 'A merge strikes its wheel. The axle answers as a gyroscope does.'],
  [12, 4, 0.72, 0.82, [2.75, 0.5, 18], [3.7, 0.9, 11.5], 0, () => 'The same wheels in four dimensions. Any two are linked exactly once.'],
  [11, 8, 0.82, 0.9, [6.28, 0.02, 20], [6.33, 0.1, 13.5], 0, () => 'Eight dimensions: the 240 roots of E8.'],
  [13, 24, 0.9, 0.975, [6.33, 0.1, 13.5], [6.78, 0.52, 11], 0, (r, t, sc) => `Twenty-four dimensions: 196,560 points, one for every ${Math.round((r.t1 - r.t0) / 196560)} seconds. ${fmt(sc.st.leechLit)} hold a commit or a merge.`],
  [11, 25, 0.975, 1, [6.5, 0.06, 14], [7.3, 0.1, 20.5], -0.4, (r, t) => `${r.at(t).laws} laws hang as glass. ${r.meta.lean.theorems} proofs burn as candles. ${r.at(t).modes} failure modes fall as snow.`],
  [13, 25, 1, 1, [7.3, 0.1, 20.5], [8.4, 0.17, 19.5], -0.4, () => 'Merry Christmas from the Gobbler.']];
export const LENGTH = SHOTS.reduce((s, x) => s + x[0], 0);
const ease = (x) => x * x * (3 - 2 * x);
export function shotAt(s) { let i = 0; while (i < SHOTS.length - 1 && s >= SHOTS[i][0]) s -= SHOTS[i++][0]; const S = SHOTS[i], x = Math.min(1, s / S[0]); return { i, x, S, u: S[2] + (S[3] - S[2]) * x }; }
export function aim(camera, target, x, S) { const e = ease(x), m = (k) => S[4][k] + (S[5][k] - S[4][k]) * e, a = m(0), h = m(1), d = m(2) * Math.max(1, 1.15 / camera.aspect); target.set(0, S[6], 0); camera.position.set(Math.sin(a) * Math.cos(h) * d, Math.max(-5.1, Math.sin(h) * d + S[6]), Math.cos(a) * Math.cos(h) * d); camera.lookAt(target); }
