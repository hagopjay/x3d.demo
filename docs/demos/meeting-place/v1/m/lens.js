// What a source file gives to an X3D scene, and how it comes back.
// A file becomes text with holes. A hole is a place whose value is held by a field of an X3D node. On the way back the field is
// asked. If it still says what the source said, up to the 32 bits of an X3D number, the source gets its own characters back. If it
// says something else, someone changed the scene, and the new value is written in the manner of the old one.
export const f32 = Math.fround, same = (a, b) => a === b || Math.abs(a - b) <= 2.5e-7 * Math.max(Math.abs(a), Math.abs(b)) + 1e-44;
export const short = v => { if (Object.is(v, -0)) return '-0'; const w = f32(v); for (const p of [6, 7, 8]) { const s = w.toPrecision(p); if (f32(+s) === w) return String(+s); } return String(+w.toPrecision(9)); };   // the shortest text that an X3D number keeps
const esc = s => encodeURIComponent(s).replace(/%20/g, '+'), un = s => decodeURIComponent(s.replace(/\+/g, ' '));
// how numbers are written: plain 1, point 1., one 1.0, ex for an exponent, d6 for a fixed count of places
const put = { plain: s => s, point: s => { s = s.replace('e', 'E'); return /[.]/.test(s) ? s : /E/.test(s) ? s.replace('E', '.E') : s + '.'; }, one: s => /[.e]/.test(s) ? s : s + '.0' };
const writer = m => m[0] === 'd' ? s => (+s).toFixed(+m.slice(1)) : put[m];
const manner = L => { let best = 'plain', n = -1; const d = Math.max(0, ...L.slice(0, 50).map(l => (l.split('.')[1] || '').length)); for (const m of ['plain', 'point', 'one', ...(d && d < 16 ? ['d' + d] : [])]) { const w = writer(m), k = L.slice(0, 400).filter(l => w(short(+l)) === l).length; if (k > n) { n = k; best = m; } } return best; };
// ---- turns
const cl = x => Math.max(-1, Math.min(1, x)), norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const q2a = ([x, y, z, w]) => { const s = Math.hypot(x, y, z); return s < 1e-12 ? [0, 0, 1, 0] : [x / s, y / s, z / s, 2 * Math.atan2(s, w)]; }, a2q = ([x, y, z, a]) => { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; return [x * s, y * s, z * s, Math.cos(a / 2)]; };
export const m2q = m => { const [a, b, c, d, e, f, g, h, i] = m, t = a + e + i; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; } else if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; } else if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; } else { const s = Math.sqrt(1 + i - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; } return norm(q); };   // rows
export const q2m = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
const rpy2q = ([r, p, y]) => { const [a, b, c] = [r, p, y].map(t => t / 2), S = Math.sin, C = Math.cos; return [S(a) * C(b) * C(c) - C(a) * S(b) * S(c), C(a) * S(b) * C(c) + S(a) * C(b) * S(c), C(a) * C(b) * S(c) - S(a) * S(b) * C(c), C(a) * C(b) * C(c) + S(a) * S(b) * S(c)]; }, q2rpy = q => { const m = q2m(q); return [Math.atan2(m[7], m[8]), -Math.asin(cl(m[6])), Math.atan2(m[3], m[0])]; };
export const axes = (z, x) => { const c = norm(z), k = x.reduce((s, v, i) => s + v * c[i], 0), a = norm(x.map((v, i) => v - k * c[i])), b = cross(c, a); return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]]; };
export const trs = m => { const s = [0, 1, 2].map(i => Math.hypot(m[4 * i], m[4 * i + 1], m[4 * i + 2])), R = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) R.push(m[4 * c + r] / (s[c] || 1)); const d = R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]); if (d < 0) { s[0] = -s[0]; R[0] = -R[0]; R[3] = -R[3]; R[6] = -R[6]; } return [[m[12], m[13], m[14]], q2a(m2q(R)), s]; };
export const untrs = (t, a, s) => { const R = q2m(a2q(a)), m = new Array(16).fill(0); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[4 * c + r] = R[3 * r + c] * s[c]; m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1; return m; };
export const sheared = m => { const [t, a, s] = trs(m), k = untrs(t, a, s), M = Math.max(...m.slice(0, 12).map(Math.abs), 1e-9); return m[15] !== 1 || m[3] || m[7] || m[11] || k.some((v, i) => Math.abs(v - m[i]) > 1e-5 * M); };
// one number for one number
const one = { n: [v => v, v => v], neg: [v => v === 0 ? 0 : -v, v => v === 0 ? 0 : -v], rest: [v => 1 - v, v => 1 - v], dec: [v => v - 1, v => v + 1], rad: [v => v * Math.PI / 180, v => { const d = v * 180 / Math.PI, r = Math.round(d * 1e4) / 1e4; return Math.abs(r - d) < 1e-5 * Math.max(1, Math.abs(d)) ? r : d; }] };
// some numbers for some numbers: [how many in the source, into the field, back]
const block = { quat: [4, q2a, a2q], rpy: [3, v => q2a(rpy2q(v)), v => q2rpy(a2q(v))], turn: [16, m => trs(m)[1], null], zdir: [3, null, null] };
const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1e-6 * Math.max(1, Math.abs(v), Math.abs(b[i])));
const runs = L => { const o = []; for (let i = 0; i < L.length;) { let j = i; while (j + 1 < L.length && L[j + 1] === L[j] + 1) j++; o.push(j > i ? `${L[i]}-${L[j]}` : `${L[i]}`); i = j + 1; } return o.join(',') || '-'; }, unruns = s => s === '-' ? [] : s.split(',').flatMap(t => { const [a, b] = t.split('-').map(Number); return b === undefined ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i); });
export { runs, unruns };
// ---- a text file
export class Text {
  constructor(path, text) { this.S = []; this.path = path; this.text = text; this.H = []; this.at = new Map(); }
  // two nodes that say the same place of the source
  also(a, b, fields) { this.S.push(`also ${a} ${b} ${fields.join(',')}`); }
  // numbers at places P = [[from, to], ...], held by node.field from place k on
  num(P, node, field, k = 0, rule = 'n') { const L = P.map(([a, b]) => this.text.slice(a, b)); if (!L.length || !L.every(l => l !== '' && isFinite(+l))) return false; return this.add(P, L, { rule, node, field, k }); }
  // a few numbers that make a few others together. P = the source places, val = what the field gets
  blk(P, rule, node, args = '') { const L = P.map(([a, b]) => this.text.slice(a, b)); return this.add(P, L, { rule, node, field: '', k: 0, args }); }
  str(P, node, field, rule = 'str', args = '') { return this.add([P], [this.text.slice(...P)], { rule, node, field, k: 0, args }); }
  list(P, rule, node, args) { const L = P.map(([a, b]) => this.text.slice(a, b)); return this.add(P, L, { rule, node, field: '', k: 0, args }); }
  add(P, L, h) { const a = P[0][0], b = P.at(-1)[1]; if (this.at.has(a)) { const w = this.at.get(a); if (w.node !== h.node) this.also(w.node, h.node, h.field ? [h.field] : ['rotation']); return false; } this.at.set(a, h); this.H.push({ ...h, P, L, a, b }); return true; }
}
// separators: a pattern when they repeat, or all of them
function seps(text, P) { const S = []; for (let i = 1; i < P.length; i++) S.push(text.slice(P[i - 1][1], P[i][0])); if (!S.length) return '1 + +'; const x = S[0]; let t = S.findIndex(s => s !== x) + 1; if (!t) return `1 + ${esc(x)}`; const y = S[t - 1]; if (S.every((s, i) => s === ((i + 1) % t ? x : y))) return `${t} ${esc(x)} ${esc(y)}`; const D = [...new Set(S)]; return `0 ${D.map(esc).join('|')} ${packed(S.map(s => D.indexOf(s)))}`; }
const packed = A => { const o = []; for (let i = 0; i < A.length;) { let j = i; while (A[j] === A[i]) j++; o.push(j - i > 1 ? `${A[i]}*${j - i}` : `${A[i]}`); i = j; } return o.join(','); }, unpacked = s => s.split(',').flatMap(t => { const [a, n] = t.split('*').map(Number); return new Array(n || 1).fill(a); });
const joined = (L, sp) => { const [t, x, y] = sp.split(' '); if (t === '0') { const D = x.split('|').map(un), S = unpacked(y); let o = L[0] ?? ''; for (let i = 1; i < L.length; i++) o += D[S[i - 1]] + L[i]; return o; } if (t === '1') return L.join(un(y)); const o = [], u = un(x), v = un(y), n = +t; for (let i = 0; i < L.length; i++) { if (i) o.push(i % n ? u : v); o.push(L[i]); } return o.join(''); };
// scene access on the way out: get(name, field) gives the field as a list of texts
export function holds(h) {                                                      // what the source says for the fields, as numbers
  const v = h.L.map(Number); return h.rule in one ? v.map(one[h.rule][0]) : v; }
// a file as metadata: { path, text, held, kept }
export function pack(T, get) {
  let end = -1; const H = [...T.H].sort((a, b) => a.a - b.a).filter(h => h.a >= end && (end = h.b, true)); let mark = '◆'; for (const c of '◆◈⬥❖⟐') if (!T.text.includes(c)) { mark = c; break; }
  const o = [], held = [], kept = []; let at = 0;
  for (const h of H) { const sp = seps(T.text, h.P), m = h.rule in one || block[h.rule] || ['axes', 'mat', 'counts'].includes(h.rule) ? manner(h.L) : 'plain', line = `${h.rule} ${h.node}${h.field ? '.' + h.field : ''} ${h.k} ${h.L.length} ${m} ${sp}${h.args ? ' ' + h.args : ''}`, g = guess(line, get);
    const K = []; if (g && g.length === h.L.length) { let last = -2; for (let i = 0; i < h.L.length; i++) if (g[i] !== h.L[i] || g[i][0] === '-' && +g[i] === 0) K.push(i === last + 1 ? '=' + h.L[i] : `${i}=${h.L[i]}`), last = i; } else h.L.forEach((l, i) => K.push(i ? '=' + l : '0=' + l)); const k = K.join('\u241f'); let ok = false; try { ok = fill(line, k, get) === T.text.slice(h.a, h.b); } catch { } if (!ok) continue;   // a hole that would not come back stays text
    o.push(T.text.slice(at, h.a), mark); at = h.b; held.push(line); kept.push(k); }
  o.push(T.text.slice(at)); return { path: T.path, mark, text: o.join(''), held: [...held, ...T.S], kept };
}
const parse = line => { const t = line.split(' '), [r, w, k, n, m] = t, d = w.lastIndexOf('.'); const HASF = r in one || ['str', 'istr', 'pick', 'name'].includes(r); return { rule: r, node: HASF ? w.slice(0, d) : w, field: HASF ? w.slice(d + 1) : '', k: +k, n: +n, m, sp: t.slice(5, 8).join(' '), args: t.slice(8) }; };
// the field's own text for the source, without the kept characters. null when the rule can't say
function guess(line, get) {
  const h = parse(line), w = writer(h.m) || (s => s); if (h.rule in one) { const F = get(h.node, h.field); return F && F.slice(h.k, h.k + h.n).map(s => { const v = one[h.rule][1](+s); return w(short(v)); }); }
  return back(h, get, w); }
const nums = (get, n, f, d) => (get(n, f) || d || []).map(Number);
function back(h, get, w) {
  const out = v => v.map(x => w(short(Math.abs(x) < 1e-9 ? 0 : x)));
  switch (h.rule) {
    case 'quat': { const q = a2q(nums(get, h.node, 'rotation', [0, 0, 1, 0])); return out(h.args[0] === 'w' ? [q[3], q[0], q[1], q[2]] : q); }
    case 'rpy': return out(q2rpy(a2q(nums(get, h.node, 'rotation', [0, 0, 1, 0]))));
    case 'mat': return out(untrs(nums(get, h.node, 'translation', [0, 0, 0]), nums(get, h.node, 'rotation', [0, 0, 1, 0]), nums(get, h.node, 'scale', [1, 1, 1])));
    case 'axes': { const m = q2m(a2q(nums(get, h.node, 'rotation', [0, 0, 1, 0]))); return out(h.args[0] === 'z' ? [m[2], m[5], m[8]] : h.args[0] === 'x' ? [m[0], m[3], m[6]] : [m[2], m[5], m[8], m[0], m[3], m[6]]); }
    case 'counts': case 'index': { const c = [], x = []; const G = h.node.split('|').map(d => { const P = [[]]; for (const s of get(d, 'coordIndex') || []) if (+s < 0) P.push([]); else P.at(-1).push(s); if (!P.at(-1).length) P.pop(); return P; }), A = h.args; let faces; if (G.length === 1 && !A[0]) faces = G[0]; else { faces = []; G.forEach((P, i) => unruns(A[i]).forEach((f, j) => { faces[f] = P[j]; })); } for (const f of faces) { if (!f) return null; c.push(String(f.length)); for (const s of f) x.push(s); } return h.rule === 'counts' ? c : x; }
    case 'tidx': { const o = []; const G = h.node.split('|').map(d => (get(d, h.args[0]) || []).filter(s => +s >= 0)); if (G.length === 1) return G[0]; G.forEach((v, i) => unruns(h.args[i + 1]).forEach((f, j) => { o[f] = v[j]; })); return o; }
    case 'range': return unruns(h.args[0]).map(String);
    case 'str': { const v = get(h.node, h.field); return v && [v[0]]; }
    case 'istr': { const v = get(h.node, h.field); return v && [`'${v[0].replace(/'/g, "''")}'`]; }
    case 'pick': { const v = get(h.node, h.field); return v && [h.args[+v[0]] !== undefined ? un(h.args[+v[0]]) : '']; }
  } return null; }
const unkept = s => { const K = new Map(); let i = -1; if (s) for (const t of s.split('\u241f')) { const e = t.indexOf('='); i = e ? +t.slice(0, e) : i + 1; K.set(i, t.slice(e + 1)); } return K; };
// one hole, filled from the scene
function fill(line, kept, get, log, path) { const h = parse(line), w = writer(h.m) || (s => s), K = unkept(kept); let L;
  if (h.rule in one) { const F = get(h.node, h.field), [to, from] = one[h.rule]; if (F) L = Array.from({ length: h.n }, (_, j) => { const s = F[h.k + j], v = +s, k = K.get(j); if (k !== undefined && same(v, f32(to(+k)))) return k; const r = w(short(from(v))); if (k !== undefined) log?.(path, h, j, k, r); return r; }); }
  else { L = back(h, get, w); if (K.size) { const old = Array.from({ length: Math.max(h.n, L ? L.length : 0) }, (_, j) => K.get(j) ?? L?.[j]), still = !L || whole(h, old, L, get); if (still) L = old; else log?.(path, h, 0, old.join(' ').slice(0, 80), L.join(' ').slice(0, 80)); } }
  if (!L) throw Error(`${path}: ${h.node} is not in the scene`); return joined(L, h.sp); }
// the way back. log gets every hole that the scene has changed
export function unpack(p, get, log) {
  const Q = p.text.split(p.mark), o = [Q[0]];
  p.held.forEach((line, i) => { if (line.startsWith('also ')) { const [, a, b, f] = line.split(' '); for (const x of f.split(',')) { const u = get(a, x), v = get(b, x); if (String(u) !== String(v) && !(u && v && u.every((s, j) => same(+s, +v[j])))) log?.(p.path, { rule: 'also', node: b, field: x }, 0, (u || []).join(' '), (v || []).join(' ')); } return; }
    o.push(fill(line, p.kept[i], get, log, p.path), Q[i + 1]); });
  return o.join('');
}
// where every hole is in the file that comes back: { line, a, b }
export function places(p, get) { const Q = p.text.split(p.mark), o = []; let at = 0, i = 0; for (const [j, line] of p.held.entries()) { if (line.startsWith('also ')) continue; at += Q[i].length; const s = fill(line, p.kept[j], get); o.push({ line, a: at, b: at + s.length }); at += s.length; i++; } return o; }
// does the scene still say what the old characters said?
function whole(h, old, L, get) {
  if (['str', 'istr', 'pick', 'counts', 'index', 'tidx', 'range'].includes(h.rule)) return h.rule === 'istr' ? plainIfc(old[0]) === (get(h.node, h.field) || [])[0] : old.length === L.length && old.every((v, i) => v === L[i] || (h.rule !== 'pick' && h.rule !== 'str' && +v === +L[i]));
  const v = old.map(Number), r = nums(get, h.node, 'rotation', [0, 0, 1, 0]), q = a2q(r), eq = a => { const b = norm(a), k = Math.sign(b.reduce((s, x, i) => s + x * q[i], 0)) || 1; return near(b, q.map(x => k * x)); };
  if (h.rule === 'quat') return eq(h.args[0] === 'w' ? [v[1], v[2], v[3], v[0]] : v); if (h.rule === 'rpy') return eq(rpy2q(v)); if (h.rule === 'axes') { const m = q2m(q), z = [m[2], m[5], m[8]], x = [m[0], m[3], m[6]], a = h.args[0]; return a === 'z' ? near(norm(v), z) : a === 'x' ? near(norm(v), x) || near(axes(z, v), m) : near(axes(v.slice(0, 3), v.slice(3)), m); }
  if (h.rule === 'mat') { const [t, a, s] = trs(v); return near(t, nums(get, h.node, 'translation', [0, 0, 0])) && near(s, nums(get, h.node, 'scale', [1, 1, 1])) && eq(a2q(a)); } return false; }
export const plainIfc = l => l.slice(1, -1).replace(/''/g, "'").replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, h) => h.match(/.{4}/g).map(c => String.fromCharCode(parseInt(c, 16))).join(''));
