// Pasted X3D -> objects and tracks of the shared document. Pure (a parse function comes in), so node tests it.
// Carried: nested Transform / Group / visible Switch child, DEF / USE, Box, Sphere, Cone, Cylinder, IndexedFaceSet, IndexedTriangleSet,
// TriangleSet, Material, PhysicalMaterial, UnlitMaterial, and TimeSensor -> Position / Orientation / Color interpolator -> field.
// Everything else is counted and reported; nothing is fetched and no script runs.
(function (G) {
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : G.Core;
  const MAX = { objects: 400, tris: 60000, chars: 3000000 };
  const RESERVED = new Set(['View', 'Key', 'Rim', 'Nul', 'NulC', 'Clock']);
  const nums = (s, d) => { if (s === null || s === undefined || !s.trim()) return d; const a = s.trim().split(/[\s,]+/).map(Number); if (a.some((v) => !Number.isFinite(v))) throw new Error('a number in this X3D does not read: ' + s.slice(0, 40)); return a; };
  const trip = (a, w) => Array.from({ length: Math.floor(a.length / w) }, (_, i) => a.slice(i * w, i * w + w));
  const SILENT = new Set(['X3D', 'head', 'meta', 'component', 'unit', 'Scene', 'ROUTE', 'WorldInfo', 'Coordinate', 'Normal', 'Appearance', 'field', 'fieldValue']);
  function paste(xml, parse) {
    if (xml.length > MAX.chars) throw new Error('longer than 3 million characters');
    const dom = parse(xml), root = dom.querySelector('Scene'); if (dom.querySelector('parsererror')) throw new Error('not well-formed XML'); if (!root) throw new Error('no <Scene> in this X3D (XML encoding)');
    const defs = new Map(); for (const e of root.querySelectorAll('[DEF]')) if (!defs.has(e.getAttribute('DEF'))) defs.set(e.getAttribute('DEF'), e);
    const real = (e) => { const u = e.getAttribute('USE'); return u ? defs.get(u) || null : e; }, kids = (e) => [...e.children], kid = (e, re) => { const k = kids(e).find((c) => re.test(c.tagName)); return k ? real(k) : null; };
    const skipped = {}, notes = new Set(), skip = (n) => (skipped[n] = (skipped[n] || 0) + 1), objects = [], used = new Set(), owner = new Map(), matOwner = new Map(); let tris = 0, depth = 0;
    const name = (s, fallback) => { let b = (s || fallback).replace(/\W/g, '_').replace(/^(?=\d)/, '_').slice(0, 40); if (RESERVED.has(b) || /^[MP]_/.test(b)) b = 'x' + b; let n = b, i = 2; while (used.has(n)) n = b + '_' + i++; used.add(n); return n; };
    const ID = { t: [0, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1] };
    const join = (p, l) => { if (Math.max(...p.s) - Math.min(...p.s) > 1e-6 && Math.abs(Math.abs(l.q[3]) - 1) > 1e-6) notes.add('a turned node under an unevenly scaled parent is approximate (its shear is dropped)'); const r = C.qrot(p.q, l.t.map((v, i) => v * p.s[i])); return { t: r.map((v, i) => v + p.t[i]), q: C.qn(C.qmul(p.q, l.q)), s: p.s.map((v, i) => v * l.s[i]) }; };
    function local(e) { const t = nums(e.getAttribute('translation'), [0, 0, 0]), r = nums(e.getAttribute('rotation'), [0, 0, 1, 0]), s = nums(e.getAttribute('scale'), [1, 1, 1]), c = nums(e.getAttribute('center'), [0, 0, 0]), q = C.qaxis(...r); if (e.getAttribute('scaleOrientation')) notes.add('scaleOrientation is ignored'); const back = C.qrot(q, c.map((v, i) => v * s[i])); return { t: t.map((v, i) => v + c[i] - back[i]), q, s }; }
    function geometry(e) {
      const n = e.tagName, num = (k, d) => nums(e.getAttribute(k), [d])[0];
      if (n === 'Box') return { geo: 'Box', s: nums(e.getAttribute('size'), [2, 2, 2]) };
      if (n === 'Sphere') { const r = num('radius', 1) * 2; return { geo: 'Sphere', s: [r, r, r] }; }
      if (n === 'Cone') { const r = num('bottomRadius', 1) * 2; return { geo: 'Cone', s: [r, num('height', 2), r] }; }
      if (n === 'Cylinder') { const r = num('radius', 1) * 2; return { geo: 'Cylinder', s: [r, num('height', 2), r] }; }
      if (n === 'IndexedFaceSet' || n === 'IndexedTriangleSet' || n === 'TriangleSet') {
        const co = kid(e, /^Coordinate(Double)?$/), points = co ? trip(nums(co.getAttribute('point'), []), 3) : []; let faces = [];
        if (n === 'IndexedFaceSet') { let f = []; for (const i of nums(e.getAttribute('coordIndex'), []).concat(-1)) if (i < 0) { for (let k = 1; k + 1 < f.length; k++) faces.push([f[0], f[k], f[k + 1]]); if (f.length > 4) notes.add('faces are cut as fans, so a concave polygon may draw wrong'); f = []; } else f.push(i); }
        else faces = trip(n === 'TriangleSet' ? points.map((_, i) => i) : nums(e.getAttribute('index'), []), 3);
        if (e.getAttribute('ccw') === 'false') faces = faces.map((f) => [f[0], f[2], f[1]]);
        faces = faces.filter((f) => f.every((i) => points[i])); tris += faces.length; if (tris > MAX.tris) throw new Error('more than 60,000 triangles'); return faces.length ? { geo: 'Mesh', s: [1, 1, 1], mesh: { points, faces, solid: e.getAttribute('solid') !== 'false' } } : null;
      }
      return null;
    }
    function material(m) {
      if (!m) return { base: [0.8, 0.8, 0.8], emit: [0, 0, 0], mr: [0, 0.6] }; const v = (k, d) => nums(m.getAttribute(k), d); if (Number(m.getAttribute('transparency')) > 0) notes.add('transparency is drawn opaque');
      if (m.tagName === 'UnlitMaterial') { const e = v('emissiveColor', [1, 1, 1]); notes.add('UnlitMaterial becomes a glowing lit one'); return { base: e, emit: e, mr: [0, 1] }; }
      if (m.tagName === 'PhysicalMaterial') return { base: v('baseColor', [1, 1, 1]), emit: v('emissiveColor', [0, 0, 0]), mr: [v('metallic', [1])[0], v('roughness', [1])[0]] };
      return { base: v('diffuseColor', [0.8, 0.8, 0.8]), emit: v('emissiveColor', [0, 0, 0]), mr: [0, C.clamp(1 - v('shininess', [0.2])[0], 0.05, 1)] };
    }
    function walk(e0, at, chain, label) {
      const e = real(e0); if (!e) return skip('USE of an unknown DEF'); if (++depth > 60) { depth--; throw new Error('nested deeper than 60'); } const n = e.tagName;
      if (n === 'Transform' || n === 'Group' || n === 'StaticGroup' || n === 'Anchor' || n === 'Scene') { if (e.getAttribute('visible') === 'false') { depth--; return skip('hidden ' + n); } const l = n === 'Transform' ? local(e) : ID, w = join(at, l), ch = n === 'Transform' ? chain.concat({ e, l }) : chain; for (const c of kids(e)) walk(c, w, ch, e.getAttribute('DEF') || label); }
      else if (n === 'Switch') { const i = Number(e.getAttribute('whichChoice') ?? -1), c = kids(e).filter((k) => !/^Metadata/.test(k.tagName))[i]; notes.add('a Switch keeps the child it shows now'); if (c) walk(c, at, chain, label); }
      else if (n === 'Shape') {
        const g0 = kids(e).map(real).find((c) => c && c.tagName !== 'Appearance' && !/^Metadata/.test(c.tagName)), g = g0 && geometry(g0); if (!g) { skip(g0 ? g0.tagName : 'empty Shape'); depth--; return; }
        const ap = kid(e, /^Appearance$/), m = ap && kid(ap, /Material$/); if (ap && ap.querySelector('ImageTexture, PixelTexture, MovieTexture')) skip('texture'); if (objects.length >= MAX.objects) throw new Error('more than 400 shapes');
        const w = join(at, { t: [0, 0, 0], q: [0, 0, 0, 1], s: g.s }), o = Object.assign({ def: name(e0.getAttribute('DEF') || label, g.geo), geo: g.geo, t: w.t, q: w.q, s: w.s.map((v) => v || 1e-3) }, material(m), g.mesh ? { mesh: g.mesh } : {}); objects.push(o);
        const tip = { o, chain, g: g.s }; for (const k of chain) (owner.get(k.e) || owner.set(k.e, []).get(k.e)).push(tip); if (m) (matOwner.get(m) || matOwner.set(m, []).get(m)).push(o);
      } else if (!SILENT.has(n) && !/^Metadata|Interpolator$|^TimeSensor$/.test(n)) skip(n);
      depth--;
    }
    walk(root, ID, [], ''); if (!objects.length) throw new Error('no shape this page can draw' + (Object.keys(skipped).length ? ' (found ' + Object.keys(skipped).slice(0, 6).join(', ') + ')' : ''));
    // ROUTEs: clock -> interpolator -> field. A track moves every shape under the Transform it drives.
    const R = [...root.querySelectorAll('ROUTE')].map((r) => ({ a: r.getAttribute('fromNode'), af: r.getAttribute('fromField'), b: r.getAttribute('toNode'), bf: (r.getAttribute('toField') || '').replace(/^set_/, '') })), drives = []; let carried = 0;
    const rt = (r) => defs.get(r.b), from = (r) => defs.get(r.a);
    for (const r of R) { const ip = from(r); if (!ip || !/^(Position|Orientation|Color)Interpolator$/.test(ip.tagName) || !/^value(_changed)?$/.test(r.af)) continue; const c = R.find((x) => x.b === r.a && x.bf === 'fraction' && from(x) && from(x).tagName === 'TimeSensor'), tgt = rt(r); if (!c || !tgt) continue;
      const w = ip.tagName[0] === 'O' ? 4 : 3, key = nums(ip.getAttribute('key'), []), val = trip(nums(ip.getAttribute('keyValue'), []), w); if (key.length < 2 || val.length !== key.length) continue; const ts = from(c); if (R.some((x) => x.b === c.a && /^(startTime)$/.test(x.bf))) notes.add('a clock started by a click runs on Play instead');
      const f = { translation: 't', rotation: 'q', scale: 's', diffuseColor: 'base', baseColor: 'base', emissiveColor: 'emit' }[r.bf]; if (!f || (f === 'q') !== (w === 4) || (/^(base|emit)$/.test(f) ? !matOwner.has(tgt) : !owner.has(tgt))) continue; if (f === 'base' || f === 'emit') notes.add('colours are interpolated in RGB here, HSV in X3D');
      drives.push({ e: tgt, f, key, val: w === 4 ? val.map((v) => C.qaxis(...v)) : val, cycle: Math.max(0.05, nums(ts.getAttribute('cycleInterval'), [1])[0]) }); carried += 1; }
    const tracks = { drives, owner, matOwner, join, count: carried };
    const touched = new Set(); for (const d of drives) for (const x of d.f === 'base' || d.f === 'emit' ? matOwner.get(d.e) : owner.get(d.e).map((y) => y.o)) touched.add(x.def);
    const routed = new Set(); for (const r of R) { const ok = drives.some((d) => [...defs].some(([k, v]) => v === d.e && k === r.b)) || (from(r) && from(r).tagName === 'TimeSensor' && rt(r) && /Interpolator$/.test(rt(r).tagName)); if (ok) routed.add(r); }
    if (R.length - routed.size > 0) notes.add((R.length - routed.size) + ' of ' + R.length + ' ROUTEs are not carried');
    /** Every animated field at a time in seconds: [[def, field, value], ...]. */
    tracks.at = (time) => {
      const now = new Map(), out = []; for (const d of drives) { const u = ((time / d.cycle) % 1 + 1) % 1; let i = 0; while (i < d.key.length - 2 && d.key[i + 1] <= u) i++; const a = d.key[i], b = d.key[i + 1], k = u <= a ? 0 : u >= b || b === a ? 1 : (u - a) / (b - a), A = d.val[i], B = d.val[i + 1]; let v; if (d.f === 'q') { const dot = A.reduce((s, x, j) => s + x * B[j], 0), Q = dot < 0 ? B.map((x) => -x) : B, c = Math.min(1, Math.abs(dot)), th = Math.acos(c), sn = Math.sin(th); v = C.qn(sn < 1e-5 ? A.map((x, j) => x + (Q[j] - x) * k) : A.map((x, j) => (x * Math.sin((1 - k) * th) + Q[j] * Math.sin(k * th)) / sn)); } else v = A.map((x, j) => x + (B[j] - x) * k); const m = now.get(d.e) || {}; m[d.f] = v; now.set(d.e, m); }
      const done = new Set(); for (const [e, m] of now) { for (const o of matOwner.get(e) || []) for (const f of ['base', 'emit']) if (m[f]) out.push([o.def, f, m[f]]); for (const tip of owner.get(e) || []) { if (done.has(tip.o.def)) continue; done.add(tip.o.def); let w = ID; for (const k of tip.chain) { const n = now.get(k.e) || {}; w = join(w, { t: n.t || k.l.t, q: n.q || k.l.q, s: n.s || k.l.s }); } w = join(w, { t: [0, 0, 0], q: [0, 0, 0, 1], s: tip.g }); out.push([tip.o.def, 't', w.t], [tip.o.def, 'q', w.q], [tip.o.def, 's', w.s.map((v) => v || 1e-3)]); } }
      return out;
    };
    tracks.cycle = drives.length ? Math.max(...drives.map((d) => d.cycle)) : 0;
    return { objects, tracks, skipped, notes: [...notes], animated: touched.size, triangles: tris };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { paste }; else G.Paste = { paste };
})(typeof window === 'undefined' ? globalThis : window);
