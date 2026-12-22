/* The 196,560 shortest vectors of the Leech lattice, in 24 dimensions, projected so that an exact 12-fold symmetry shows.
   Built from the extended binary Golay code, itself built from the squares modulo 23. No table is loaded: this file is the whole construction. */
export function golay() {
  const sq = new Set(); for (let i = 1; i < 23; i++) sq.add(i * i % 23);
  const basis = []; for (let s = 0; s < 23; s++) { let w = 0; for (const q of sq) w |= 1 << (q + s) % 23; w |= 1 << 23; for (const b of basis) w = Math.min(w, w ^ b); if (w) basis.push(w); }   // 11 squares, so the parity bit is 1
  let words = [0]; for (const b of basis) words = words.concat(words.map((w) => w ^ b)); return words;            // 4,096 words of weight 0, 8, 12, 16, 24
}
const bits = (w) => { let n = 0; while (w) { w &= w - 1; n++; } return n; };
export function eachShort(fn) {              // calls fn(v) with a reused Int8Array(24); every v has v.v = 32
  const v = new Int8Array(24), W = golay();
  for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) for (const a of [4, -4]) for (const b of [4, -4]) { v.fill(0); v[i] = a; v[j] = b; fn(v); }     // 1,104
  for (const w of W) if (bits(w) === 8) { const at = []; for (let k = 0; k < 24; k++) if (w >> k & 1) at.push(k);                                                       // 759 x 128 = 97,152
    for (let m = 0; m < 256; m++) if (bits(m) % 2 === 0) { v.fill(0); for (let k = 0; k < 8; k++) v[at[k]] = m >> k & 1 ? -2 : 2; fn(v); } }
  for (const w of W) for (let i = 0; i < 24; i++) { for (let k = 0; k < 24; k++) v[k] = (k === i ? -3 : 1) * (w >> k & 1 ? -1 : 1); fn(v); }                                 // 4,096 x 24 = 98,304
}
/* times: seconds since the record began, for everything that should light a point; span: the record's length in seconds.
   Points are put in order ring by ring from the centre, clockwise from the top; point k stands for slice k of the record. Lit points come first in the arrays. */
export function buildLeech(times, span) {
  // The turn x -> 1 / (3 - x) of the 24 labels (0..22 and infinity, modulo 23) keeps the Golay code, so it keeps the lattice. It moves the labels in two rounds of 12.
  // Each plane below is carried to itself by it, turned by 5/12 or 1/12 of a circle; that is where the 12-fold symmetry of the picture comes from.
  const inv = (x) => { let r = 1; for (let k = 0; k < 21; k++) r = r * x % 23; return r; }, go = (x) => (x === 23 ? 0 : (26 - x) % 23 === 0 ? 23 : inv((26 - x) % 23)), at = new Int8Array(24).fill(-1), side = new Int8Array(24);
  for (let i = 0, c = 0; i < 24; i++) if (at[i] < 0) { for (let x = i, k = 0; at[x] < 0; x = go(x), k++) { at[x] = k; side[x] = c; } c++; }
  const wave = (m) => [Math.cos, Math.sin].map((f) => Array.from(at, (k, i) => f(2 * Math.PI * m * k / 12 + side[i] * Math.PI / 12))), [C, S] = wave(5), [C5, S5] = wave(1);
  const N = 196560, a = new Float64Array(N * 4), z = new Float32Array(N); let n = 0;
  eachShort((v) => { let p = 0, q = 0, r = 0, s = 0, d = 0; for (let k = 0; k < 24; k++) { const x = v[k]; if (x) { p += x * C[k]; q += x * S[k]; r += x * C5[k]; s += x * S5[k]; d += side[k] ? -x : x; } } a[n * 4] = p; a[n * 4 + 1] = q; a[n * 4 + 2] = r; a[n * 4 + 3] = s; z[n++] = d; });
  let mz = 0; for (const x of z) mz = Math.max(mz, Math.abs(x));
  let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.hypot(a[i * 4], a[i * 4 + 1]));
  const key = new Float64Array(N), idx = new Uint32Array(N);
  for (let i = 0; i < N; i++) { idx[i] = i; key[i] = Math.round(Math.hypot(a[i * 4], a[i * 4 + 1]) / mx * 1e4) * 10 + (Math.atan2(a[i * 4], a[i * 4 + 1]) + 2 * Math.PI) % (2 * Math.PI); }
  idx.sort((i, j) => key[i] - key[j]);
  const hit = new Uint8Array(N); for (const t of times) hit[Math.min(N - 1, Math.floor(t / span * N))] = 1;
  const pos = new Float32Array(N * 4), info = new Float32Array(N * 4), lit = [], dark = []; for (let k = 0; k < N; k++) (hit[k] ? lit : dark).push(k);
  let seed = 11; for (let i = dark.length - 1; i > 0; i--) { seed = (seed * 16807) % 2147483647; const j = seed % (i + 1); [dark[i], dark[j]] = [dark[j], dark[i]]; }     // so that drawing fewer thins evenly
  lit.concat(dark).forEach((k, o) => { const i = idx[k]; for (let c = 0; c < 4; c++) pos[o * 4 + c] = a[i * 4 + c] / mx; info.set([z[i] / mz, k / N, hit[k], (k * 0.61803) % 1], o * 4); });
  return { N, turn: go, lit: lit.length, pos, info };
}
