/* The film: one directed pass over the record, about two and a half minutes. Every figure in a caption is read from the record when the line is shown. */
import { fmt, when } from './record.js';
// seconds, mode, record position from and to (0..1), camera from and to [azimuth, height, distance], look-at height, line, then the work to show or the repository to open
const name = (k) => (r) => { const w = r.week.works.find((x) => x.k === k); return `${w.name}. ${w.line}`; }, work = (k, a, b, d = 15) => [6.6, 6, 1, 1, [a, 0.14, d], [b, 0.24, d - 1.6], -0.6, name(k), k];
export const SHOTS = [
  [9, 3, 0.0, 0.17, [0.5, 0.1, 6.4], [0.95, 0.16, 9], 0, (r) => `${when(r.t0)} 2026. The record begins with ${fmt(r.at(r.t0 + 86400).commits)} commits.`],
  [13, 5, 0.17, 0.62, [0.95, 0.3, 12], [1.9, 0.46, 13.5], -2.7, () => 'Where the work went. A block is a folder, as wide as its commits and as hot as it is fresh.'],
  [10, 3, 0.62, 0.74, [2.0, -0.12, 12.5], [2.75, -0.2, 14.5], 0, () => 'A merge strikes its wheel. The axle answers as a gyroscope does.'],
  [10, 4, 0.74, 0.83, [2.75, 0.5, 18], [3.7, 0.9, 11.5], 0, () => 'The same wheels in four dimensions. Any two are linked exactly once.'],
  [9, 8, 0.83, 0.9, [6.28, 0.02, 20], [6.33, 0.1, 13.5], 0, () => 'Eight dimensions: the 240 roots of E8.'],
  [12, 24, 0.9, 0.97, [6.33, 0.1, 13.5], [6.78, 0.52, 11], 0, (r, t, sc) => `Twenty-four dimensions: 196,560 points, one for every ${Math.round((r.t1 - r.t0) / 196560)} seconds. ${fmt(sc.st.leechLit)} hold a commit or a merge.`],
  [9, 5, 0.97, 1, [6.6, 0.36, 13.5], [7.2, 0.44, 12], -2.7, (r, t, sc) => { const f = sc.flame, i = f.roots.find((k) => f.nodes[k][1] === 'x3d.loom'); return `x3d.loom, the shared memory: ${fmt(f.info(i).commits)} commits.`; }, null, 'x3d.loom'],
  work('gearbox', 0.5, 0.95), work('loomhall', 0.1, 0.6, 14.5), work('panda', 0.6, 1.1), work('climber', 1.0, 1.5), work('humanoids', 0.3, 0.8), work('car', 0.9, 1.5), work('town', 0.4, 0.9, 14.5),
  [13, 7, 1, 1, [0.35, 0.26, 16], [1.2, 0.3, 13], -0.1, (r) => `What comes next: ${r.next.cameras.length} cameras on one splat world, each a question nobody has answered.`],
  [9, 25, 1, 1, [6.5, 0.06, 14], [7.0, 0.1, 19.5], -0.4, (r, t) => `${r.at(t).laws} laws hang as glass. ${r.meta.lean.theorems} proofs burn as candles. ${r.at(t).modes} failure modes fall as snow.`],
  [11, 25, 1, 1, [7.0, 0.1, 19.5], [7.9, 0.17, 19.5], -0.4, () => 'Merry Christmas from the Gobbler.']];
export const LENGTH = SHOTS.reduce((s, x) => s + x[0], 0);
const ease = (x) => x * x * (3 - 2 * x);
export function shotAt(s) { let i = 0; while (i < SHOTS.length - 1 && s >= SHOTS[i][0]) s -= SHOTS[i++][0]; const S = SHOTS[i], x = Math.min(1, s / S[0]); return { i, x, S, u: S[2] + (S[3] - S[2]) * x }; }
export function aim(camera, target, x, S) { const e = ease(x), m = (k) => S[4][k] + (S[5][k] - S[4][k]) * e, a = m(0), h = m(1), d = m(2) * Math.max(1, 1.15 / camera.aspect); target.set(0, S[6], 0); camera.position.set(Math.sin(a) * Math.cos(h) * d, Math.max(-5.1, Math.sin(h) * d + S[6]), Math.cos(a) * Math.cos(h) * d); camera.lookAt(target); }
