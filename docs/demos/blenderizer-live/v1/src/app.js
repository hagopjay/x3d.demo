// Blenderizer Live: the scene, the loop, the referee's table and the controls. Text goes in through textContent only.
(() => {
  const C = window.Core, WB = window.Workbench, $ = (id) => document.getElementById(id);
  const el = (t, a, ...k) => { const e = document.createElement(t); for (const [n, v] of Object.entries(a || {})) n.startsWith('on') ? e.addEventListener(n.slice(2), v) : n === 'class' ? (e.className = v) : e.setAttribute(n, v); for (const x of k.flat(9)) if (x !== null && x !== undefined && x !== false) e.append(x instanceof Node ? x : String(x)); return e; };
  const put = (e, ...k) => e.replaceChildren(...k.flat(9).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : document.createTextNode(String(x)))));
  const now = () => performance.now(), say = (s) => { $('status').textContent = s; };
  const doc = new C.Doc(), link = new C.Link(doc, now), P = Object.assign({}, C.BLOOM);
  const wb = new WB(), xite = new Peers.Xite(), bab = new Peers.Bab(), wg = new Peers.Wg(), PEERS = { blender: wb, xite, babylon: bab, wgpu: wg };
  const S = (window.Live = { doc, link, P, PEERS, sel: null, time: 0, tweens: [], keys: new Map(), CAM, el, put, $, say, frames: 0 });

  // ---------- the scene ----------
  const petalName = (i) => 'Petal' + String(i + 1).padStart(3, '0');
  S.bloom = true; S.tracks = null;
  function petals() { if (!S.bloom) return; for (const o of doc.list()) if (o.gen && Number(o.def.slice(5)) > P.count) doc.objects.delete(o.def); for (let i = 0; i < P.count; i++) if (!doc.get(petalName(i))) doc.add(Object.assign({ def: petalName(i), geo: 'Petal', gen: true, i }, C.petal(P, i, S.time))); }
  function grow() { for (const o of doc.list()) if (o.gen) { const v = C.petal(P, o.i, S.time); for (const f of C.FIELDS) if (!o.pinned[f]) link.edit('nodes', o.def, f, v[f], { quiet: true }); } }
  doc.add({ def: 'Plinth', geo: 'Cylinder', t: [0, -1.55, 0], s: [15, 0.35, 15], base: [0.2, 0.22, 0.27], mr: [0, 0.5] });
  doc.add({ def: 'Lantern', geo: 'Sphere', t: [0, 5.4, 0], s: [1.1, 1.1, 1.1], base: [1, 0.82, 0.45], emit: [1, 0.62, 0.2], mr: [0, 0.3] });
  doc.add({ def: 'Cube', geo: 'Box', t: [-6.4, -0.6, 3.6], q: C.qaxis(0, 1, 0, 0.6), s: [1.5, 1.5, 1.5], base: [0.2, 0.55, 0.95], mr: [0.1, 0.35] });
  doc.add({ def: 'Cone', geo: 'Cone', t: [6.2, -0.4, 3.9], s: [1.7, 1.9, 1.7], base: [0.95, 0.35, 0.3], mr: [0.1, 0.3] });
  petals();
  const HOME = doc.list().filter((o) => !o.gen).map((o) => JSON.parse(JSON.stringify({ def: o.def, geo: o.geo, t: o.t, q: o.q, s: o.s, base: o.base, emit: o.emit, mr: o.mr })));
  const OPEN = { lift: 0.5, spread: 0.52, size: 0.66, twist: 40, hue: 0.04 }, BUD = { lift: 2.2, spread: 0.24, size: 0.5, twist: -120, hue: 0.86 };
  const NODEKEYS = () => [{ f: 0, v: { ...BUD } }, { f: 64, v: { ...OPEN } }, { f: 120, v: { ...BUD } }]; S.keys.set('nodes', NODEKEYS());

  const told = new Set(), tell = (n, e) => { console.error(n, e); if (told.has(n)) return; told.add(n); const b = $(n + 'warn'); if (b) { b.textContent = PEERS[n].label + ': ' + (e.message || e); b.hidden = false; } }; link.onbreak = tell;
  // ---------- structure changes: every engine rebuilds from the same document ----------
  let building = null, again = false;
  S.rebuild = () => { if (building) { again = true; return building; } building = (async () => { do { again = false; for (const n of ['blender', 'babylon', 'wgpu']) try { PEERS[n].load(doc); link.resend(n); } catch (e) { tell(n, e); } S.select(S.sel, true); try { await xite.load(doc); } catch (e) { tell('xite', e); } link.resend('xite'); if (S.sel && !doc.get(S.sel)) S.select(null); else S.select(S.sel, true); } while (again); building = null; })(); return building; };
  let soon = 0; S.rebuildSoon = () => { wb.load(doc); bab.load(doc); clearTimeout(soon); soon = setTimeout(S.rebuild, 160); };
  S.setParam = (k, v) => { if (!(k in C.RANGE) || !Number.isFinite(v)) return; const [lo, hi] = C.RANGE[k]; P[k] = C.clamp(v, lo, hi); if (k === 'count') { P.count = Math.round(P.count); petals(); grow(); S.rebuildSoon(); } else grow(); };
  S.select = (def, force) => { if (def === S.sel && !force) return; S.sel = def && doc.get(def) ? def : null; wb.select(S.sel); bab.select(S.sel, wb.tool); };
  S.edit = (peer, def, f, v) => { PEERS[peer] && peer !== 'blender' && PEERS[peer].apply([{ def, fields: { [f]: v } }]); if (peer === 'blender') wb.own(def, f, C.toBlender(f, v)); else return link.edit(peer, def, f, v); };
  S.add = (o) => { if (doc.list().filter((x) => !x.gen).length >= 60) return false; doc.add(o); S.rebuild(); return true; };
  S.release = (def) => { const o = doc.get(def); if (!o) return; if (o.gen) { o.pinned = {}; grow(); } else { doc.objects.delete(def); S.keys.delete(def); S.rebuild(); } };

  // ---------- keys and the timeline ----------
  const KEYED = ['lift', 'spread', 'size', 'twist', 'hue', 'angle', 'wave'];
  S.key = (what) => { const f = Math.round(wb.frameNo), id = what === 'nodes' ? 'nodes' : S.sel; if (!id) return; const v = id === 'nodes' ? Object.fromEntries(KEYED.map((k) => [k, P[k]])) : Object.fromEntries(['t', 'q', 's', 'base'].map((k) => [k, doc.get(id)[k].slice()])); const ks = (S.keys.get(id) || []).filter((k) => k.f !== f); ks.push({ f, v }); ks.sort((a, b) => a.f - b.f); S.keys.set(id, ks); wb.build(); say('Keyed ' + (id === 'nodes' ? 'the node values' : id) + ' at frame ' + f + '.'); };
  const ease = (u) => u * u * (3 - 2 * u), mix = (a, b, u) => (Array.isArray(a) ? (a.length === 4 ? C.qn(a.map((v, i) => v + ((a.reduce((s, x, j) => s + x * b[j], 0) < 0 ? -b[i] : b[i]) - v) * u)) : a.map((v, i) => v + (b[i] - v) * u)) : a + (b - a) * u);
  function at(ks, f) { if (!ks.length) return null; let a = ks[0], b = ks[ks.length - 1]; for (const k of ks) { if (k.f <= f) a = k; if (k.f >= f) { b = k; break; } } const u = b.f > a.f ? ease(C.clamp((f - a.f) / (b.f - a.f), 0, 1)) : 0, o = {}; for (const k in a.v) o[k] = k in b.v ? mix(a.v[k], b.v[k], u) : a.v[k]; return o; }
  S.at = at;
  S.seek = (f) => { wb.frameNo = C.clamp(f, 0, WB.FRAMES); for (const [id, ks] of S.keys) { const v = at(ks, wb.frameNo); if (!v) continue; if (id === 'nodes') Object.assign(P, Object.fromEntries(Object.entries(v).filter(([k]) => k in C.RANGE))); else if (doc.get(id)) for (const k of ['t', 'q', 's', 'base']) if (v[k]) link.edit('nodes', id, k, v[k], { quiet: true, pin: false }); } if (S.tracks) for (const [d, f, v] of S.tracks.at(S.time)) link.edit('nodes', d, f, v, { quiet: true, pin: false }); grow(); };
  S.play = (on) => { wb.playing = !!on; wb.build(); };
  wb.hook = { select: (d) => S.select(d), edit: (d, f, v) => { if (link.edit('blender', d, f, v) === 'refused') say('Refused: ' + d + ' was edited elsewhere a moment ago.'); }, param: (k) => P[k], setParam: S.setParam, tool: () => bab.select(S.sel, wb.tool), key: S.key, keys: (id) => (S.keys.get(id) || []).map((k) => k.f), release: S.release, play: S.play, seek: (f) => { S.play(false); if (S.tracks) S.time = (f / WB.FRAMES) * Math.max(0.05, S.tracks.cycle || WB.FRAMES / WB.FPS); S.seek(f); } };
  for (const [n, p] of [['xite', xite], ['babylon', bab], ['wgpu', wg]]) { p.onselect = (d) => S.select(d); p.onedit = (d, f, v) => { link.edit(n, d, f, v); S.lastFrom = p.label; }; }
  addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(), t = { g: 't', r: 'q', s: 's' }[k]; if (!$('bench').matches(':hover') && document.activeElement !== $('bench')) return; if (t) { wb.tool = t; wb.gizmo(); bab.select(S.sel, t); wb.build(); } else if (k === 'i') S.key(S.sel ? 'object' : 'nodes'); else if (k === ' ') S.play(!wb.playing); else return; e.preventDefault(); });

  // ---------- delay: edit -> the value is in that engine's state ----------
  const METER = {}; for (const [n, p] of Object.entries(PEERS)) { METER[n] = { d: [], sent: 0, rate: 0, fps: 0, f: 0 }; const raw = p.apply.bind(p); p.apply = (b) => { raw(b); const t = now(), m = METER[n]; for (const c of b) for (const f of Object.keys(c.fields)) { m.sent++; if (c.at && c.at[f]) { m.d.push(t - c.at[f]); if (m.d.length > 400) m.d.splice(0, 200); } } }; }
  const p95 = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(0.95 * (s.length - 1))]; };

  // ---------- import, faults, races ----------
  S.cut = (name) => { link.linked = false; const p = PEERS[name]; let k = 0; const r = (a) => (Math.random() - 0.5) * a; const batch = doc.list().filter((o) => o.def !== 'Plinth').map((o) => { k++; const a = r(1.2), c = Math.cos(a), s = Math.sin(a); return { def: o.def, fields: { t: [o.t[0] * c + o.t[2] * s + r(0.6), o.t[1] + r(1.6), o.t[2] * c - o.t[0] * s + r(0.6)], q: C.qn(C.qmul(C.qaxis(Math.random(), Math.random(), Math.random(), r(1.6)), o.q)), base: C.hsv((Math.random() * 0.25 + 0.5) % 1, 0.7, 0.95) } }; }); p.apply(batch); METER[name].d.length = 0; if (name === 'wgpu') wg.fresh(); wb.playing && S.play(false); $('linkState').textContent = 'Link cut'; $('linkState').className = 'pill far'; say('Link cut. ' + p.label + ' changed ' + k + ' objects on its own; nobody else knows. Now import it.'); S.cutIn = name; };
  S.import = (name) => { const p = PEERS[name], { map, how } = p.export(doc); link.linked = true; let n = 0, ob = new Set(); for (const [def, v] of map) for (const f of C.FIELDS) if (v[f] && doc.get(def) && link.edit(name, def, f, v[f], { quiet: true }) === 'ok') { n++; ob.add(def); } link.resend(name); link.flush(); $('linkState').textContent = 'Live'; $('linkState').className = 'pill ok'; S.cutIn = null; say('Imported ' + ob.size + ' objects (' + n + ' fields) from ' + p.label + ', read from ' + how + '. Blender and the other engines now follow.'); return { n, objects: ob.size, how }; };
  S.heal = () => { link.heal(); for (const n in METER) METER[n].d.length = 0; $('faultState').textContent = ''; say('Healed: every peer was sent the whole scene again.'); };
  S.fault = (kind, peer) => { if (!['drop', 'stale', 'axes', 'scale', 'gamma'].includes(kind) || !PEERS[peer]) return false; link.fault = { kind, peer }; $('faultState').textContent = 'Planted in ' + PEERS[peer].label; grow(); link.resend(peer); say('Fault planted in ' + PEERS[peer].label + ': ' + FAULTS[kind] + '. The referee was not told.'); return true; };
  const FAULTS = { drop: 'every third message lost', stale: 'messages arrive 0.9 s late', axes: 'Y and Z swapped', scale: 'positions 15 % too big', gamma: 'colours encoded twice' };
  S.race = () => { const free = doc.list().filter((k) => !k.gen), d = S.sel && !doc.get(S.sel).gen ? S.sel : (doc.get('Cube') || free[0] || {}).def, o = doc.get(d); if (!o) return; S.edit('blender', d, 't', [o.t[0], o.t[1] + 1.2, o.t[2]]); S.edit('babylon', d, 't', [o.t[0], Math.max(-0.6, o.t[1] - 2.2), o.t[2]]); const l = link.log[link.log.length - 1]; say('Blender and Babylon moved ' + d + ' in the same moment. ' + (l ? PEERS[l.wins].label + ' won; the others follow.' : '')); };
  S.resetAll = () => { for (const o of doc.list()) o.pinned = {}; link.linked = true; $('linkState').textContent = 'Live'; $('linkState').className = 'pill ok'; S.heal(); grow(); say('Every petal is back under the node tree.'); };

  // ---------- what leaves the page: plain X3D with its own clocks ----------
  S.bake = () => {
    const N = 25, save = { p: { ...P }, f: wb.frameNo }, ns = (a) => a.map((v) => String(Math.round(v * 1e4) / 1e4)).join(' '), keys = [...Array(N)].map((_, i) => i / (N - 1)), tr = new Map();
    for (const u of keys) { const v = at(S.keys.get('nodes') || [], u * WB.FRAMES), Q = Object.assign({}, save.p, v || {}); for (const o of doc.list()) { const x = o.gen ? C.petal(Q, o.i, u * Math.PI * 2 / 1.7) : at(S.keys.get(o.def) || [], u * WB.FRAMES); if (!x) continue; const r = tr.get(o.def) || { t: [], q: [], s: [] }; for (const f of ['t', 'q', 's']) if (x[f] && !o.pinned[f]) r[f].push(x[f]); tr.set(o.def, r); } }
    let x = C.toX3D(doc, {}).replace('</Scene></X3D>', ''), routes = 0; x += `<TimeSensor DEF='Clock' cycleInterval='${S.tracks && S.tracks.cycle ? S.tracks.cycle : WB.FRAMES / WB.FPS}' loop='true'/>`;
    if (S.tracks) { tr.clear(); for (const u of keys) for (const [d, f, v] of S.tracks.at(Math.min(u, 0.99999) * S.tracks.cycle)) if ('tqs'.includes(f)) { const r = tr.get(d) || { t: [], q: [], s: [] }; r[f].push(v); tr.set(d, r); } }
    for (const [d, r] of tr) for (const [f, type, field] of [['t', 'PositionInterpolator', 'translation'], ['q', 'OrientationInterpolator', 'rotation'], ['s', 'PositionInterpolator', 'scale']]) if (r[f].length === N) { x += `\n<${type} DEF='${d}_${f}' key='${ns(keys)}' keyValue='${r[f].map((v) => ns(f === 'q' ? C.toAxis(v) : v)).join(', ')}'/><ROUTE fromNode='Clock' fromField='fraction_changed' toNode='${d}_${f}' toField='set_fraction'/><ROUTE fromNode='${d}_${f}' fromField='value_changed' toNode='${d}' toField='${field}'/>`; routes += 2; }
    return { xml: x + '\n</Scene></X3D>', routes };
  };
  const hand = async (text, name, what) => { $('xmlOut').value = text; $('xmlOut').hidden = false; try { await navigator.clipboard.writeText(text); say(what + ' copied (' + Math.round(text.length / 1024) + ' KB).'); } catch (e) { $('xmlOut').select(); say(what + ' is selected in the box below: copy it.'); } };

  // ---------- the referee's table ----------
  const pill = (g, n) => el('span', { class: 'pill ' + { AGREE: 'ok', NEAR: 'near', FAR: 'far' }[g] + (n ? '' : ' zero') }, g + ' ' + n), unitOf = (f, e) => (f === 'q' ? e.toFixed(2) + '°' : f === 't' || f === 's' ? (e * 100).toFixed(2) + ' %' : e.toFixed(3));
  let last = now(), lastEdits = 0;
  S.grades = () => { if (wg.v) wg.fresh(); return Object.fromEntries(Object.entries(PEERS).map(([n, p]) => [n, C.referee(doc, p)])); };
  function table() {
    const t = now(), dt = (t - last) / 1000; last = t; const G = (S.lastGrades = S.grades()); let all = 0, good = 0;
    put($('rows'), Object.entries(PEERS).map(([n, p]) => { const g = G[n], m = METER[n]; m.rate = (m.sent - (m.prev || 0)) / dt; m.prev = m.sent; m.fps = m.f / dt; m.f = 0; all += g.AGREE + g.NEAR + g.FAR; good += g.AGREE; const w = g.bad[0], d = p95(m.d);
      return el('tr', { class: n }, el('th', { scope: 'row' }, p.label), el('td', null, pill('AGREE', g.AGREE), pill('NEAR', g.NEAR), pill('FAR', g.FAR)), el('td', null, w ? [w.def + ' ', el('b', null, C.X3D_NAME[w.f]), ' ' + unitOf(w.f, w.e)] : g.AGREE ? 'nothing off' : 'not ready', g.unread ? el('span', { class: 'dim' }, ' · ' + g.unread + ' not readable') : null), el('td', { class: 'num' }, d === null ? '–' : d.toFixed(1) + ' ms'), el('td', { class: 'num' }, Math.round(m.rate).toLocaleString('en')), el('td', { class: 'num' }, n === 'xite' ? (xite.b ? Math.round(xite.b.currentFrameRate || 0) || 'on demand' : '–') : Math.round(m.fps))); }));
    const e = link.stats; $('edits').textContent = Math.round((e.edits - lastEdits) / dt).toLocaleString('en'); lastEdits = e.edits; $('objects').textContent = doc.objects.size; $('agree').textContent = all ? good.toLocaleString('en') + ' / ' + all.toLocaleString('en') : '…'; const off = Object.entries(G).filter(([, g]) => !(g.AGREE + g.NEAR + g.FAR)).length; $('agreeLabel').textContent = off ? 'fields agree, ' + off + (off > 1 ? ' peers' : ' peer') + ' not read' : 'fields that agree'; $('echo').textContent = e.echoes.toLocaleString('en'); $('conf').textContent = e.conflicts;
    put($('log'), link.log.slice(-4).reverse().map((l) => el('div', null, l.def + ' ' + C.X3D_NAME[l.f] + ': ' + PEERS[l.a].label + ' and ' + PEERS[l.b].label + ' within ' + C.CONFLICT_MS + ' ms; ' + PEERS[l.wins].label + ' won')));
    if (wg.v) { const s = wg.v.stats(); $('wstats').textContent = s[0] + ' draw calls' + (s[1] ? ' (+' + s[1] + ' instanced)' : '') + ' · ' + wg.ms.toFixed(2) + ' ms CPU' + (s[6] >= 0 ? ' · ' + s[6].toFixed(2) + ' ms GPU' : ''); } $('bstats').textContent = Math.round(bab.engine.getFps()) + ' fps'; $('wbstats').textContent = (wb.nodes || 0) + ' X3D nodes drawn as the interface';
  }

  // ---------- the loop ----------
  S.tween = (ms, fn) => { const t0 = now(); return new Promise((ok) => S.tweens.push({ fn: () => { const u = ms <= 0 ? 1 : Math.min(1, (now() - t0) / ms); fn(ease(u)); if (u >= 1) { ok(); return false; } return true; } })); };
  let lt = now(), tt = 0; const fail = {};
  const guard = (n, f) => { if (fail[n] > 3) return; try { f(); METER[n].f++; } catch (e) { fail[n] = (fail[n] || 0) + 1; console.error(n, e); if (fail[n] > 3) { const b = $(n + 'warn'); if (b) { b.textContent = 'Stopped: ' + (e.message || e); b.hidden = false; } } } };
  function loop() {
    requestAnimationFrame(loop); const t = now(), dt = Math.min(0.1, (t - lt) / 1000); lt = t;
    S.tweens = S.tweens.filter((w) => { try { return w.fn(); } catch (e) { console.error(e); return false; } });
    if (wb.playing && link.linked) { S.time += dt; S.seek(S.tracks && S.tracks.cycle ? ((S.time / S.tracks.cycle) % 1) * WB.FRAMES : (wb.frameNo + dt * WB.FPS) % WB.FRAMES); }
    wb.poll(); bab.poll(doc); link.flush();
    guard('blender', () => wb.frame()); guard('xite', () => xite.frame()); guard('babylon', () => bab.frame()); if (wg.v) guard('wgpu', () => wg.frame(t / 1000));
    if (t - tt > 350) { tt = t; table(); } S.frames++;
  }

  setInterval(() => { if (S.ready && now() - lt > 150) link.flush(); }, 100);   // a throttled tab still delivers

  // ---------- controls ----------
  const opts = (host, o, peer, list) => put($(host), list.map(([k, l, tip]) => { const id = host + '_' + k, i = el('input', { type: 'checkbox', id }); i.checked = o[k]; i.addEventListener('change', () => { o[k] = i.checked; peer.options(); }); return el('label', { for: id, title: tip }, i, l); }));
  opts('wopts', wg.opt, wg, [['shadows', 'Better shadows', 'cascaded sun shadows'], ['bloom', 'Better bloom', 'HDR bloom'], ['filmic', 'Filmic tone (AgX)', 'AgX tone mapping']]);
  opts('bopts', bab.opt, bab, [['shadows', 'Soft shadows', 'PCF'], ['bloom', 'Bloom', 'default pipeline'], ['filmic', 'Filmic tone (ACES)', 'ACES'], ['glow', 'Glow layer', '']]);
  for (const n of ['xite', 'babylon', 'wgpu']) { $('cut_' + n).addEventListener('click', () => S.cut(n)); $('imp_' + n).addEventListener('click', () => S.import(n)); }
  $('policy').addEventListener('change', (e) => { link.policy = e.target.value; }); $('race').addEventListener('click', S.race); $('plant').addEventListener('click', () => S.fault($('faultKind').value, $('faultPeer').value)); $('heal').addEventListener('click', S.heal); $('reset').addEventListener('click', S.resetAll);
  $('addBtn').addEventListener('click', () => { const g = $('addGeo').value; let i = 1; while (doc.get(g + i)) i++; S.add({ def: g + i, geo: g, t: [(Math.random() - 0.5) * 12, 2 + Math.random() * 3, 3 + Math.random() * 3], s: [1.2, 1.2, 1.2], base: C.hsv(Math.random(), 0.7, 0.95), mr: [0.1, 0.35] }); say(g + i + ' added to the scene; every engine rebuilt from the same X3D.'); });
  $('copyX3D').addEventListener('click', () => { const b = S.bake(); hand(b.xml, 'blenderizer-live.x3d', 'X3D 4.0 with ' + b.routes + ' ROUTEs'); }); $('copyUI').addEventListener('click', () => hand(wb.xml, 'blenderizer-workbench.x3d', 'The interface itself, as X3D,'));
  // ---------- pasted X3D replaces the scene, in every peer ----------
  const fit = () => { let r = 1; for (const o of doc.list()) r = Math.max(r, Math.hypot(...o.t) + Math.max(...o.s) * (o.mesh ? Math.max(...o.mesh.points.map((p) => Math.hypot(...p)), 0.5) : 0.6)); CAM.target = [0, 0, 0]; CAM.dist = C.clamp(r * 2.6, 4, 90); };
  S.paste = async (xml) => {
    const r = Paste.paste(xml, (x) => new DOMParser().parseFromString(x, 'application/xml')); S.play(false); link.heal(); link.linked = true; S.bloom = false; S.sel = null; doc.objects.clear(); S.keys.clear(); S.time = 0; wb.frameNo = 0; for (const o of r.objects) doc.add(o); S.tracks = r.tracks.count ? r.tracks : null; fit(); await S.rebuild(); S.seek(0); if (S.tracks) S.play(true);
    const sk = Object.entries(r.skipped).map(([k, v]) => v + ' × ' + k); put($('pasteOut'), el('b', null, r.objects.length + ' shapes loaded in all four peers' + (S.tracks ? ', ' + r.animated + ' animated by ' + r.tracks.count + ' interpolators' : '') + '.'), sk.length ? el('div', null, 'Not carried: ' + sk.join(', ') + '.') : null, r.notes.map((n) => el('div', { class: 'dim' }, n + '.'))); say('Your X3D is live: drag its shapes in any view.'); return r;
  };
  S.home = async () => { S.play(false); link.heal(); S.tracks = null; S.bloom = true; S.sel = null; doc.objects.clear(); S.keys.clear(); for (const o of HOME) doc.add(JSON.parse(JSON.stringify(o))); Object.assign(P, C.BLOOM); S.keys.set('nodes', NODEKEYS()); petals(); CAM.target = [0, 1, 0]; CAM.dist = 21; S.seek(64); await S.rebuild(); put($('pasteOut')); say('The bloom is back.'); };
  $('pasteGo').addEventListener('click', async () => { const t = $('paste').value.trim(); if (!t) { put($('pasteOut'), 'Paste an X3D file (XML) first, or take an example.'); return; } $('pasteGo').disabled = true; try { await S.paste(t); } catch (e) { put($('pasteOut'), el('span', { class: 'farText' }, 'Not loaded: ' + (e.message || e) + '. The scene is unchanged.')); } $('pasteGo').disabled = false; });
  $('homeBtn').addEventListener('click', S.home); for (const b of document.querySelectorAll('[data-eg]')) b.addEventListener('click', () => { $('paste').value = $('eg-' + b.dataset.eg).textContent.trim(); $('pasteGo').click(); });

  addEventListener('resize', () => bab.engine && bab.engine.resize());

  (async () => {
    say('Starting the engines…'); const T = (S.boot = {}), mark = (k) => (T[k] = Math.round(now())); mark('script');
    try { bab.start(); } catch (e) { tell('babylon', e); } wb.start($('bench')); orbitOn($('bench'), () => wb.busy()); orbitOn($('bab'), () => bab.busy());
    try { await xite.start(); orbitOn($('xite'), () => xite.over.size > 0); } catch (e) { tell('xite', e); }
    try { await wg.start(); wg.input(bab, doc); orbitOn(wg.c, (e) => wg.claim(e)); } catch (e) { tell('wgpu', e); }
    mark('engines'); for (const [n, p] of Object.entries(PEERS)) link.peer(n, p);
    S.seek(0); for (const o of doc.list()) if (o.gen) Object.assign(o, C.petal(P, o.i, 0));
    const loading = S.rebuild(); S.ready = true; requestAnimationFrame(loop); mark('first'); loading.then(() => mark('xite'));
    mark('loaded'); $('xeng').textContent = 'X_ITE ' + (xite.version || ''); $('beng').textContent = 'Babylon.js ' + BABYLON.Engine.Version; $('weng').textContent = wg.v ? 'x3d.wgpu · ' + wg.backend : 'x3d.wgpu'; if (wg.v && wg.backend !== 'WebGPU') { $('wgpuwarn').textContent = 'This browser has no WebGPU (' + (wg.why || '').slice(0, 80) + '): drawing on WebGL2.'; $('wgpuwarn').hidden = false; }
    say('Drag anything, in any view. Press Play in the workbench to see the bloom open everywhere at once.'); S.ready = true; dispatchEvent(new Event('live-ready'));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { await new Promise((r) => setTimeout(r, 700)); S.seek(64); S.play(false); }
  })();
})();
