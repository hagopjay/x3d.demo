// Reads the text of an IFC file, finds the ways of writing on which engines part, and writes them another way that means
// the same. Every rewriting here is one of the 63 laws. Nothing leaves the page.
const split = s => { const o = []; let d = 0, q = false, a = 0; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === "'") q = !q; else if (q) continue; else if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && !d) { o.push(s.slice(a, i).trim()); a = i + 1; } } o.push(s.slice(a).trim()); return o; };
const ref = s => /^#\d+$/.test(s) ? +s.slice(1) : 0, list = s => s && s[0] === '(' ? (s = s.slice(1, -1).trim()) ? split(s) : [] : [], num = x => { let s = String(+x.toPrecision(15)); return (/[.eE]/.test(s) ? s.replace('e', 'E').replace(/^(-?\d+)E/, '$1.E') : s + '.'); };
export function read(text) {
  const E = new Map(); let i = 0, n = text.length, a = 0;                                                             // statements end with ; outside quotes and notes
  if (!/^\s*ISO-10303-21/.test(text.slice(0, 200))) throw Error('An IFC file starts with ISO-10303-21. Files that end in .ifcxml or .ifczip are not read here.');
  while (i < n) { const c = text.charCodeAt(i); if (c === 39) { i = text.indexOf("'", i + 1); if (i < 0) break; i++; } else if (c === 47 && text[i + 1] === '*') { i = text.indexOf('*/', i); if (i < 0) break; i += 2; }
    else if (c === 59) { let b = a; for (;;) { while (b < i && text.charCodeAt(b) <= 32) b++; if (text.startsWith('/*', b)) b = text.indexOf('*/', b) + 2; else break; } if (text[b] === '#') { const m = /^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(/.exec(text.slice(b, b + 120)); if (m) E.set(+m[1], { t: m[2].toUpperCase(), a: b, z: i + 1, s: text.slice(b + m[0].length, i).replace(/\)\s*$/, '') }); } i++; a = i; } else i++; }
  const schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(text) || [])[1] || 'unknown'; return { text, E, schema, args: id => { const e = E.get(id); return e ? e.p ||= split(e.s.replace(/\/\*[^]*?\*\//g, '')) : []; } };
}
const HALF = new Set(['IFCHALFSPACESOLID', 'IFCBOXEDHALFSPACE']);
export function look(text) {
  const F = read(text), { E, args } = F, type = id => E.get(id)?.t, R = { schema: F.schema, lines: E.size, count: {}, index: [], indexN: [], kept: [], keptB: [], long: [], derived: [], union: [], common: [], lshape: 0 }, C = R.count, seen = new Set();
  for (const [id, e] of E) { C[e.t] = (C[e.t] || 0) + 1; const a = () => args(id);
    if (e.t === 'IFCTRIANGULATEDFACESET' && a()[4] && a()[4] !== '$') (a()[1] === '$' ? R.index : R.indexN).push(id); else if (e.t === 'IFCPOLYGONALFACESET' && a()[3] && a()[3] !== '$') R.index.push(id);
    else if (e.t === 'IFCEXTRUDEDAREASOLID') { const d = ref(a()[2]), v = list(args(d)[0]).map(Number), l = Math.hypot(...v); if (l && Math.abs(l - 1) > 1e-6 && !seen.has(d)) { seen.add(d); R.long.push([d, v, l]); } }
    else if (e.t === 'IFCBOOLEANRESULT' || e.t === 'IFCBOOLEANCLIPPINGRESULT') { const o = a()[0].toUpperCase(), b = type(ref(a()[2])); if (o === '.INTERSECTION.') (HALF.has(b) ? R.kept : b === 'IFCPOLYGONALBOUNDEDHALFSPACE' ? R.keptB : R.common).push(id); else if (o === '.UNION.') R.union.push(id); }
    else if (e.t === 'IFCDERIVEDPROFILEDEF' || e.t === 'IFCMIRROREDPROFILEDEF') R.derived.push(id); else if (e.t === 'IFCLSHAPEPROFILEDEF') R.lshape++; }
  return Object.assign(R, { F });
}
export function mend(text) {
  const R = look(text), { E, args } = R.F, put = new Map(), add = []; let top = 0; for (const k of E.keys()) if (k > top) top = k; const fresh = s => (add.push(`#${++top}=${s};`), '#' + top), set = (id, s) => put.set(id, `#${id}=${s};`), left = { ...R, F: null }, done = { long: 0, index: 0, kept: 0, derived: 0 };
  for (const [d, v, l] of R.long) { set(d, `IFCDIRECTION((${v.map(x => num(x / l)).join(',')}))`); done.long++; }
  for (const id of R.kept) { const a = args(id), h = args(ref(a[2])); set(id, `IFCBOOLEANRESULT(.DIFFERENCE.,${a[1]},${fresh(`IFCHALFSPACESOLID(${h[0]},${/T/i.test(h[1]) ? '.F.' : '.T.'})`)})`); done.kept++; }
  for (const id of R.index) { const a = [...args(id)], poly = E.get(id).t === 'IFCPOLYGONALFACESET', P = list(a[poly ? 3 : 4]), m = s => `(${list(s).map(i => P[i - 1]).join(',')})`;
    if (poly) { a[2] = `(${list(a[2]).map(r => { const f = ref(r), b = args(f); return fresh(`${E.get(f).t}(${m(b[0])}${b[1] ? `,(${list(b[1]).map(m).join(',')})` : ''})`); }).join(',')})`; a[3] = '$'; } else { a[3] = `(${list(a[3]).map(m).join(',')})`; a[4] = '$'; } set(id, `${E.get(id).t}(${a.join(',')})`); done.index++; }
  const xy = r => list(args(ref(r))[0]).map(Number), unit = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
  const line = r => { const c = E.get(ref(r)); if (c?.t !== 'IFCPOLYLINE') return null; const p = list(args(ref(r))[0]).map(xy); return p.length > 2 && p.every(q => q.length === 2) ? p : null; };
  const rings = (id, k = 0) => { const e = E.get(id), a = args(id); if (!e || k > 20) return null;                    // an outline as corners, with every mirror and turn worked in
    if (e.t === 'IFCARBITRARYCLOSEDPROFILEDEF' || e.t === 'IFCARBITRARYPROFILEDEFWITHVOIDS') { const r = [line(a[2]), ...list(a[3] || '()').map(line)]; return r.every(Boolean) ? r : null; }
    if (e.t === 'IFCRECTANGLEPROFILEDEF') { const w = a[3] / 2, h = a[4] / 2, p = ref(a[2]) ? args(ref(a[2])) : null, o = p ? xy(p[0]) : [0, 0], x = p && ref(p[1]) ? unit(xy(p[1])) : [1, 0]; return [[[-w, -h], [w, -h], [w, h], [-w, h], [-w, -h]].map(([u, v]) => [o[0] + u * x[0] - v * x[1], o[1] + u * x[1] + v * x[0]])]; }
    if (e.t === 'IFCDERIVEDPROFILEDEF' || e.t === 'IFCMIRROREDPROFILEDEF') { const r = rings(ref(a[2]), k + 1); if (!r) return null; let f; if (e.t === 'IFCMIRROREDPROFILEDEF') f = ([u, v]) => [-u, v]; else { const o = E.get(ref(a[3])), b = args(ref(a[3])); if (o?.t !== 'IFCCARTESIANTRANSFORMATIONOPERATOR2D') return null; const x = ref(b[0]) ? unit(xy(b[0])) : [1, 0], y2 = ref(b[1]) ? xy(b[1]) : null, side = y2 && x[0] * y2[1] - x[1] * y2[0] < 0 ? -1 : 1, y = [-x[1] * side, x[0] * side], c = xy(b[2]), s = b[3] && b[3] !== '$' ? +b[3] : 1; if (!ref(b[0]) && y2) return null; f = ([u, v]) => [c[0] + s * (u * x[0] + v * y[0]), c[1] + s * (u * x[1] + v * y[1])]; } return r.map(p => p.map(f)); } return null; };
  left.derived = []; for (const id of R.derived) { const r = rings(id); if (!r) { left.derived.push(id); continue; } const pl = p => fresh(`IFCPOLYLINE((${p.map((q, i) => fresh(`IFCCARTESIANPOINT((${(i === p.length - 1 && Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) < 1e-9 ? p[0] : q).map(num).join(',')}))`)).join(',')}))`), a = args(id); set(id, r.length > 1 ? `IFCARBITRARYPROFILEDEFWITHVOIDS(${a[0]},${a[1]},${pl(r[0])},(${r.slice(1).map(pl).join(',')}))` : `IFCARBITRARYCLOSEDPROFILEDEF(${a[0]},${a[1]},${pl(r[0])})`); done.derived++; }
  let out = [], at = 0; for (const [id, s] of [...put].sort((p, q) => E.get(p[0]).a - E.get(q[0]).a)) { const e = E.get(id); out.push(text.slice(at, e.a), s); at = e.z; } out.push(text.slice(at)); let t = out.join('');
  if (add.length) { let z = 0; for (const e of E.values()) if (e.z > z) z = e.z; const k = t.indexOf('ENDSEC', z + t.length - text.length - 0 > 0 ? Math.max(0, z + t.length - text.length) : 0); if (k < 0) throw Error('The file has no end.'); t = t.slice(0, k) + add.join('\n') + '\n' + t.slice(k); }
  return { text: t, done, left };
}
