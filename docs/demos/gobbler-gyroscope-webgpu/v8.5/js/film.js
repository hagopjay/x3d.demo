/* The film: one directed pass over the record, a little over three minutes. Every figure in a caption is read from the record when the line is shown. */
import { fmt, when } from './record.js';
// seconds, mode, record position from and to (0..1), camera from and to [azimuth, height, distance], look-at height, line, then the work to show or the repository to open, what the tools do during the shot, and what happens once at its start
const name = (k) => (r) => { const w = r.week.works.find((x) => x.k === k); return `${w.name}. ${w.line}`; }, work = (k, a, b, d = 15, fx = null, s = 6.6, line = name(k)) => [s, 6, 1, 1, [a, 0.14, d], [b, 0.24, d - 1.6], -0.6, line, k, null, fx];
const open_ = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a))), cut = (axis, flip = false) => (w, x) => { w.cut = x < 0.5 ? null : { axis, at: 1 - 0.55 * open_(x, 0.5, 0.85), flip }; };
export const SHOTS = [
  [8, 3, 0.0, 0.17, [0.5, 0.1, 6.4], [0.95, 0.16, 9], 0, (r) => `${when(r.t0)} 2026. The record begins with ${fmt(r.at(r.t0 + 86400).commits)} commits.`],
  [11, 5, 0.17, 0.62, [0.95, 0.3, 12], [1.9, 0.46, 13.5], -2.7, () => 'Where the work went. A block is a folder, as wide as its commits and as hot as it is fresh.'],
  [9, 3, 0.62, 0.74, [2.0, -0.12, 12.5], [2.75, -0.2, 14.5], 0, () => 'A merge strikes its wheel. The axle answers as a gyroscope does.'],
  [9, 4, 0.74, 0.83, [2.75, 0.5, 18], [3.7, 0.9, 11.5], 0, () => 'The same wheels in four dimensions. Any two are linked exactly once.'],
  [8, 8, 0.83, 0.88, [6.28, 0.02, 20], [6.33, 0.1, 13.5], 0, () => 'Eight dimensions: the 240 roots of E8.'],
  [10, 24, 0.88, 0.93, [6.33, 0.1, 13.5], [6.78, 0.52, 11], 0, (r, t, sc) => `Twenty-four dimensions: 196,560 points, one for every ${Math.round((r.t1 - r.t0) / 196560)} seconds. ${fmt(sc.st.leechLit)} hold a commit or a merge.`],
  [13, 9, 0.93, 1, [6.13, 0.06, 15.5], [6.5, 0.1, 14], -0.1, (r, t) => { const C = r.turns.chains, n = C.filter((c) => c.closed && c.steps.every((s) => !s.t || s.t <= t)).length; return `A flywheel turns only when work is used again. ${C.length} lessons followed from commit to commit: ${n} closed by ${when(Math.min(t, r.meta.to))}.`; }],
  work('glasshead', 1.2, 1.7, 14.5, cut('x'), 8.5), work('topple', 0.3, 0.8, 15, null, 8), work('car', 0.25, 0.85, 15, (w, x) => { w.tools.boom = x > 0.5 ? 1 : 0; }, 8.5), work('dancers', 0.9, 1.6, 16), work('brain', 0.6, 1.2, 14.5, (w, x) => { w.tools.ray = x > 0.5 ? 0.9 : 0; }, 8), work('market', 0.3, 0.8, 14), work('onerobot', 0.4, 0.9, 14), work('lab', 0.5, 1.0, 15, cut('x'), 8), work('eiffel', 0.2, 0.7, 15.5),
  [13, 10, 1, 1, [0.7, 0.02, 6.4], [3.1, 0.05, 7.4], 0.35, (r) => `Demo World 3000: ${r.world.demos.length} public demos, hung in the order they were made.`],
  [11, 7, 1, 1, [0.35, 0.26, 16], [1.2, 0.3, 13], -0.1, (r) => `What comes next: ${r.next.cameras.length} cameras on one splat world, each a question nobody has answered.`],
  [8, 25, 1, 1, [6.5, 0.06, 14], [7.0, 0.1, 19.5], -0.4, (r, t) => `${r.at(t).laws} laws hang as glass. ${r.meta.lean.theorems} proofs burn as candles. ${r.at(t).modes} failure modes fall as snow.`],
  [14, 25, 1, 1, [7.0, 0.1, 19.5], [7.9, 0.03, 24], 1.2, (r) => `Happy New Year from the Gobbler. A shell for each wheel, a streak for each of ${fmt(r.commits.length)} commits.`, null, null, null, (sc) => { sc.sky.fire(0); }]];
export const LENGTH = SHOTS.reduce((s, x) => s + x[0], 0);
const ease = (x) => x * x * (3 - 2 * x);
export function shotAt(s) { let i = 0; while (i < SHOTS.length - 1 && s >= SHOTS[i][0]) s -= SHOTS[i++][0]; const S = SHOTS[i], x = Math.min(1, s / S[0]); return { i, x, S, u: S[2] + (S[3] - S[2]) * x }; }
export function aim(camera, target, x, S) { const e = ease(x), m = (k) => S[4][k] + (S[5][k] - S[4][k]) * e, a = m(0), h = m(1), d = m(2) * Math.max(1, 1.15 / camera.aspect); target.set(0, S[6], 0); camera.position.set(Math.sin(a) * Math.cos(h) * d, Math.max(-5.1, Math.sin(h) * d + S[6]), Math.cos(a) * Math.cos(h) * d); camera.lookAt(target); }
