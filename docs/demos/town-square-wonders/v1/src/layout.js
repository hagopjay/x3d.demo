// Pure layout maths (no three.js), so it can be unit-tested. Frame: x east, z south, origin = where you stand (the Belvedere).
import { LANDMARKS, BELVEDERE } from './landmarks.js';
export const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const D2R = Math.PI / 180;
// yaw (about +y) that points a model's front (+Z) along a compass bearing
export const yawForBearing = (deg) => Math.PI - deg * D2R;
export const bearingOf = (x, z) => (Math.atan2(x, -z) / D2R + 360) % 360;
// Where do the wonders go when some of them are over-scale? Small footprints keep their place; bigger ones slide straight
// back along their own sight line until nothing touches and you are not inside anything.
export function solveLayout(k = {}, face = {}, bear = 0) {
  const it = LANDMARKS.map((L) => {
    const e = L.e - BELVEDERE.e, n = L.n - BELVEDERE.n, d = Math.hypot(e, n), b = Math.atan2(e, n) + bear * D2R, s = k[L.id] || 1;
    const yaw = face[L.id] == null ? Math.atan2(-Math.sin(b), Math.cos(b)) : yawForBearing(face[L.id]);
    const c = Math.cos(yaw), q = Math.sin(yaw), foot = L.foot.map(([x, z, r]) => [(x * c + z * q) * s, (-x * q + z * c) * s, r * s]);
    return { id: L.id, b, d, s, yaw, foot, size: L.r * s };
  }).sort((a, z) => a.size - z.size);
  const done = [], base = it.every((w) => w.s === 1);
  for (const w of it) {
    let d = w.d;
    for (let i = 0; i < 400; i++) {
      const x = Math.sin(w.b) * d, z = -Math.cos(w.b) * d;
      const hit = w.foot.some(([fx, fz, r]) => Math.hypot(x + fx, z + fz) < r + 60 * Math.sqrt(w.s)) ||
        done.some((o) => (o.s > 1 || w.s > 1) && o.foot.some(([ox, oz, or]) => w.foot.some(([fx, fz, r]) => Math.hypot(x + fx - o.x - ox, z + fz - o.z - oz) < r + or)));
      if (!hit || (base && w.s === 1)) break;
      d += Math.max(12, d * 0.025);
    }
    w.x = Math.sin(w.b) * d; w.z = -Math.cos(w.b) * d; w.dist = d; done.push(w);
  }
  return Object.fromEntries(done.map((w) => [w.id, { x: w.x, z: w.z, yaw: w.yaw, dist: w.dist, k: w.s, bearing: bearingOf(w.x, w.z) }]));
}
// nearest you may stand to a wonder's origin before you are inside it, looking at a given relative angle
export const clearance = (L, k) => Math.max(...(L.id === 'bridge' ? [[0, 0, 50]] : L.foot.slice(0, 1)).map(([x, z, r]) => Math.hypot(x, z) + r)) * k * 1.15 + 40;
// settings <-> URL
export const packCfg = (cfg) => Object.entries(cfg).filter(([, c]) => c.k !== 1 || c.lift || c.face != null || c.a !== c.a0)
  .map(([id, c]) => [id, +c.k.toFixed(2), +c.lift.toFixed(1), c.face == null ? 'a' : c.face, +c.a.toFixed(2)].join('~')).join('_');
export function unpackCfg(str, cfg) {
  const cl = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);
  (str || '').split('_').forEach((p) => { const [id, k, l, f, a] = p.split('~'), c = Object.prototype.hasOwnProperty.call(cfg, id) && cfg[id]; if (!c) return;
    c.k = cl(k, 1, 10, 1); c.lift = cl(l, -10, 10, 0); c.face = f === 'a' || f == null || !Number.isFinite(+f) ? null : ((Math.round(+f / 45) * 45) % 360 + 360) % 360; c.a = cl(a, 0, 1, c.a0); });
  return cfg;
}
