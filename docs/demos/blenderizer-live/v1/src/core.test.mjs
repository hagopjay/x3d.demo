import { test } from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const C = createRequire(import.meta.url)('./core.js');
const near = (a, b, e = 1e-6) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < e), `${a} vs ${b}`);
// a peer that stores what it is given, optionally in Blender's conventions
const peer = (blender) => { const S = new Map(), p = { S, got: 0, apply(b) { for (const c of b) { const o = S.get(c.def) || {}; for (const [f, v] of Object.entries(c.fields)) { o[f] = blender ? C.toBlender(f, v) : v; p.got++; } S.set(c.def, o); } }, read(d) { const o = S.get(d); return o && Object.fromEntries(Object.entries(o).map(([f, v]) => [f, blender ? C.fromBlender(f, v) : v])); } }; return p; };
function rig(policy = 'last') { let t = 0; const doc = new C.Doc(), L = new C.Link(doc, () => t), P = { blender: peer(true), xite: peer(), babylon: peer(), wgpu: peer() };
  for (let i = 0; i < 12; i++) doc.add(Object.assign({ def: 'O' + i, geo: 'Petal' }, C.petal(C.BLOOM, i * 9, 0.4))); for (const [n, p] of Object.entries(P)) L.peer(n, p), L.resend(n); L.policy = policy; L.flush(); return { doc, L, P, tick: (d) => (t += d) }; }
const all = (r) => Object.fromEntries(Object.entries(r.P).map(([n, p]) => [n, C.referee(r.doc, p)]));

test('Blender conversion is its own inverse, and follows the axes', () => {
  for (let i = 0; i < 50; i++) { const o = C.petal(C.BLOOM, i, i); for (const f of C.FIELDS) near(C.fromBlender(f, C.toBlender(f, o[f])), o[f], 1e-9); }
  near(C.toBlender('t', [0, 1, 0]), [0, 0, 1]);                                  // X3D up is Blender up
  const q = C.qaxis(0.3, 0.9, -0.2, 1.1), v = [0.4, -1.2, 2.0];                  // rotate then convert = convert then rotate
  near(C.toBlender('t', C.qrot(q, v)), C.qrot(C.toBlender('q', q), C.toBlender('t', v)), 1e-9);
});
test('an edit in any peer reaches the other three, and every peer then agrees', () => {
  for (const from of ['blender', 'xite', 'babylon', 'wgpu']) { const r = rig(); const v = [1, 2, 3];
    r.P[from].apply([{ def: 'O3', fields: { t: v } }]); assert.equal(r.L.edit(from, 'O3', 't', v), 'ok'); r.L.flush();
    for (const [n, g] of Object.entries(all(r))) assert.deepEqual([n, g.NEAR, g.FAR, g.unread], [n, 0, 0, 0]);
    assert.equal(all(r).xite.AGREE, 12 * C.FIELDS.length); }
});
test('echoes stop: a peer repeating what it was told changes nothing', () => { const r = rig(); r.L.edit('blender', 'O1', 't', [5, 5, 5]); r.L.flush(); const e = r.L.stats.edits;
  for (const n of ['xite', 'babylon', 'wgpu', 'blender']) assert.equal(r.L.edit(n, 'O1', 't', [5.00001, 5, 5]), 'echo'); assert.equal(r.L.stats.edits, e);
  const q = r.doc.get('O1').q; assert.equal(r.L.edit('xite', 'O1', 'q', q.map((v) => -v)), 'echo'); });   // -q is the same rotation
test('a conflict is counted; last edit wins, or Blender does and the loser is put back', () => {
  let r = rig(); r.L.edit('blender', 'O2', 't', [1, 0, 0]); r.tick(100); assert.equal(r.L.edit('babylon', 'O2', 't', [2, 0, 0]), 'ok'); assert.equal(r.L.stats.conflicts, 1); near(r.doc.get('O2').t, [2, 0, 0]);
  r = rig('blender'); r.L.edit('blender', 'O2', 't', [1, 0, 0]); r.tick(100); r.P.babylon.apply([{ def: 'O2', fields: { t: [2, 0, 0] } }]); assert.equal(r.L.edit('babylon', 'O2', 't', [2, 0, 0]), 'refused'); r.L.flush(); near(r.P.babylon.read('O2').t, [1, 0, 0]);
  r.tick(400); assert.equal(r.L.edit('babylon', 'O2', 't', [3, 0, 0]), 'ok'); assert.equal(r.L.stats.conflicts, 1); });
test('every planted fault is caught by the referee, only in the peer it was planted in', () => {
  for (const kind of ['drop', 'stale', 'axes', 'scale', 'gamma']) { const r = rig(); r.L.fault = { kind, peer: 'babylon' };
    for (let i = 0; i < 12; i++) { const e = { t: [i - 6, 2 + i * 0.3, 4], base: [0.2, 0.3, 0.1 + i * 0.02] }; r.P.blender.apply([{ def: 'O' + i, fields: e }]); for (const f in e) r.L.edit('blender', 'O' + i, f, e[f]); } r.L.flush(); const g = all(r);
    assert.ok(g.babylon.FAR + g.babylon.NEAR > 0, kind); for (const n of ['blender', 'xite', 'wgpu']) assert.equal(g[n].FAR + g[n].NEAR, 0, kind + ' ' + n);
    if (kind === 'stale') { r.tick(1000); r.L.flush(); assert.equal(all(r).babylon.FAR, 0); } r.L.fault = null; r.L.resend('babylon'); r.L.flush(); assert.equal(all(r).babylon.FAR + all(r).babylon.NEAR, 0); } });
test('healing a late link leaves nothing in flight', () => { const r = rig(); r.L.fault = { kind: 'stale', peer: 'xite' }; r.L.edit('wgpu', 'O1', 't', [9, 9, 9]); r.L.flush(); r.P.wgpu.apply([{ def: 'O1', fields: { t: [9, 9, 9] } }]); r.L.heal(); r.L.edit('blender', 'O1', 't', [1, 1, 1]); r.P.blender.apply([{ def: 'O1', fields: { t: [1, 1, 1] } }]); r.L.flush(); r.tick(2000); r.L.flush(); near(r.P.xite.read('O1').t, [1, 1, 1]); });
test('bad edits are refused, colours are clamped, unlinked edits wait', () => { const r = rig(); assert.equal(r.L.edit('wgpu', 'O1', 't', [NaN, 0, 0]), 'unknown'); assert.equal(r.L.edit('wgpu', 'nope', 't', [0, 0, 0]), 'unknown'); assert.equal(r.L.edit('wgpu', 'O1', 'mr', [1]), 'unknown');
  r.L.edit('wgpu', 'O1', 'base', [2, -1, 0.5]); near(r.doc.get('O1').base, [1, 0, 0.5]); r.L.linked = false; assert.equal(r.L.edit('wgpu', 'O1', 't', [9, 9, 9]), 'unlinked'); });
test('a hand edit on a generated petal is pinned; the node tree is not', () => { const r = rig(); const o = r.doc.get('O4'); o.gen = true; r.L.edit('nodes', 'O4', 's', [2, 2, 2]); assert.deepEqual(o.pinned, {}); r.L.edit('babylon', 'O4', 't', [0, 9, 0]); assert.deepEqual(o.pinned, { t: true }); });
test('the X3D has every object, its sensor and its idle ROUTEs', () => { const r = rig(), x = C.toX3D(r.doc, { sensors: true, graph: true }); assert.equal((x.match(/<PlaneSensor /g) || []).length, 12); assert.equal((x.match(/<ROUTE /g) || []).length, 36); assert.equal((x.match(/<PhysicalMaterial /g) || []).length, 12); assert.ok(!/NaN|undefined/.test(x)); });
