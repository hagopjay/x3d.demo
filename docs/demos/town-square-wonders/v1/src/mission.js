// Mission control: the busy view. Everything on it is live state from the scene, nothing is decorative data.
import * as THREE from 'three';
import { LANDMARKS, byId } from './landmarks.js';
import { DIRS, bearingOf } from './layout.js';
import { sunPosition } from './sun.js';
const INK = '#efefef', MUT = '#9ca3b5', GRID = 'rgba(255,255,255,.10)', FONT = '11px system-ui,-apple-system,"Segoe UI",sans-serif';
const REF = [{ name: 'Statue of Liberty', s: 'Liberty', h: 93 }, { name: 'Empire State Building', s: 'Empire', h: 443 }, { name: 'Burj Khalifa', s: 'Burj', h: 828 }, { name: 'Mont Blanc', s: 'M. Blanc', h: 4806 }];
const ORDER = ['eiffel', 'bridge', 'geosphere', 'giza', 'pantheon', 'ferris'];
const SHORT = { eiffel: 'Eiffel', bridge: 'Bridge', geosphere: 'Sphere', giza: 'Giza', pantheon: 'Panth.', ferris: 'Wheel' };
const nice = (v) => { const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
export const metres = (v) => (v >= 10000 ? (v / 1000).toFixed(1) + ' km' : v >= 1000 ? (v / 1000).toFixed(2) + ' km' : v >= 100 ? Math.round(v) + ' m' : v.toFixed(1) + ' m');
export function createMission(X) {                // X: live getters from main.js
  const $ = (s) => document.querySelector(s), ctx = {};
  const canvas = (sel) => { const c = $(sel); if (!c || !c.clientWidth) return null; const d = Math.min(2, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = w * d; c.height = h * d; } const g = ctx[sel] || (ctx[sel] = c.getContext('2d')); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.font = FONT; return { g, w, h }; };
  const hit = []; const tip = $('#mtip');
  const showTip = (e, html) => { tip.innerHTML = html; tip.style.display = 'block'; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(innerWidth - r.width - 8, e.clientX + 12) + 'px'; tip.style.top = Math.min(innerHeight - r.height - 8, e.clientY + 12) + 'px'; };
  const hc = $('#mheights'); hc.addEventListener('pointermove', (e) => { const b = hc.getBoundingClientRect(), x = e.clientX - b.left, t = hit.find((q) => x >= q.x0 && x < q.x1); if (t) showTip(e, t.html); else tip.style.display = 'none'; });
  hc.addEventListener('pointerleave', () => { tip.style.display = 'none'; }); hc.addEventListener('click', (e) => { const b = hc.getBoundingClientRect(), t = hit.find((q) => e.clientX - b.left >= q.x0 && e.clientX - b.left < q.x1); if (t && t.id) X.select(t.id); });
  function compass() {
    const c = canvas('#mcompass'); if (!c) return; const { g, w, h } = c, head = X.heading(), span = 150, k = w / span; g.textAlign = 'center';
    for (let a = Math.floor((head - span / 2) / 5) * 5; a <= head + span / 2; a += 5) { const x = w / 2 + (a - head) * k, d = ((a % 360) + 360) % 360, big = d % 45 === 0, mid = d % 15 === 0;
      g.fillStyle = big ? INK : 'rgba(255,255,255,.35)'; g.fillRect(x - 0.5, 0, 1, big ? 11 : mid ? 7 : 4);
      if (big) { g.font = '600 13px system-ui'; g.fillStyle = INK; g.fillText(DIRS[d / 45], x, 25); g.font = FONT; } else if (mid) { g.fillStyle = MUT; g.fillText(d + '°', x, 21); } }
    const mark = (b, col, y, txt) => { const o = ((b - head + 540) % 360) - 180; if (Math.abs(o) > span / 2) return; const x = w / 2 + o * k; g.fillStyle = col; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 5, y + 8); g.lineTo(x + 5, y + 8); g.fill(); if (txt) { g.fillStyle = MUT; g.fillText(txt, x, y + 20); } };
    X.rows().forEach((r) => { if (r.shown) mark(r.bearing, byId[r.id].color, 31); }); mark(X.sun().az, '#ffe08a', 31, 'sun');
    g.fillStyle = '#e7bd73'; g.fillRect(w / 2 - 1, 0, 2, 15);
  }
  function heights() {
    const c = canvas('#mheights'); if (!c) return; const { g, w, h } = c, rows = Object.fromEntries(X.rows().map((r) => [r.id, r])), top = Math.max(...Object.values(rows).map((r) => r.h));
    const refs = REF.filter((r) => r.h <= top * 1.25).slice(-1), all = [...ORDER.map((id) => ({ id, name: byId[id].name, h: rows[id].h, w: byId[id].w * rows[id].k, col: byId[id].color, k: rows[id].k })), ...refs.map((r) => ({ ...r, ref: true }))];
    const max = Math.max(...all.map((a) => a.h)) * 1.08, L = 40, B = 18, T = 14, y = (v) => h - B - v / max * (h - B - T), st = nice(max / 4); g.textAlign = 'right';
    for (let v = 0; v <= max; v += st) { g.fillStyle = v ? GRID : 'rgba(255,255,255,.3)'; g.fillRect(L, Math.round(y(v)), w - L, 1); g.fillStyle = MUT; g.fillText(v >= 1000 ? v / 1000 + ' km' : v + ' m', L - 6, y(v) + 4); }
    const cw = (w - L) / all.length, bw = Math.min(24, cw - 8); hit.length = 0; g.textAlign = 'center';
    all.forEach((a, i) => { const x = L + cw * (i + 0.5), yy = y(a.h), hh = Math.max(2, h - B - yy), r = Math.min(4, hh); g.fillStyle = a.ref ? '#5b6377' : a.col; g.globalAlpha = a.id && X.focus() !== 'all' && X.focus() !== a.id ? 0.55 : 1;
      g.beginPath(); g.moveTo(x - bw / 2, h - B); g.lineTo(x - bw / 2, yy + r); g.arcTo(x - bw / 2, yy, x, yy, r); g.arcTo(x + bw / 2, yy, x + bw / 2, h - B, r); g.lineTo(x + bw / 2, h - B); g.fill(); g.globalAlpha = 1;
      g.fillStyle = INK; g.fillText(a.h >= 1000 ? (a.h / 1000).toFixed(1) + 'k' : Math.round(a.h), x, yy - 4); g.fillStyle = MUT; g.fillText(a.ref ? a.s : SHORT[a.id], x, h - 4);
      hit.push({ x0: L + cw * i, x1: L + cw * (i + 1), id: a.id, html: `<b>${a.name}</b><br>${metres(a.h)} tall${a.k && a.k !== 1 ? ` (×${a.k.toFixed(1)})` : ''}<br>${Math.round(a.h / 1.75)} people high` }); });
  }
  function sun() {
    const c = canvas('#msun'); if (!c) return; const { g, w, h } = c, s = X.sun(), p = X.place(), base = h - 22, k = (base - 10) / 90, L = 8, W = w - 16; g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(L, base, W, 1);
    g.strokeStyle = '#ffe08a'; g.lineWidth = 2; g.beginPath(); let up = false, rise = null, set = null;
    for (let q = 0; q <= 96; q++) { const hr = q / 4, a = sunPosition(p.at(hr), p.lat, p.lon).alt, x = L + W * hr / 24; if (a >= 0) { if (!up) { g.moveTo(x, base - a * k); if (rise == null) rise = hr; } else g.lineTo(x, base - a * k); set = hr; } up = a >= 0; } g.stroke();
    const x = L + W * X.hour() / 24, y = base - Math.max(-8, s.alt) * k; g.fillStyle = '#0b1020'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.fillStyle = s.alt > 0 ? '#ffe08a' : '#6d7690'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    g.fillStyle = MUT; g.textAlign = 'left'; const f = (v) => v == null ? '' : `${Math.floor(v)}:${String(Math.round(v % 1 * 60)).padStart(2, '0')}`; g.fillText(rise != null ? `rise ${f(rise)}` : 'no sunrise', L, h - 6); g.textAlign = 'right'; g.fillText(set != null ? `set ${f(set)}` : '', w - 8, h - 6); g.textAlign = 'center'; g.fillStyle = INK; g.fillText(`alt ${s.alt.toFixed(0)}°  az ${s.az.toFixed(0)}° ${DIRS[Math.round(s.az / 45) % 8]}`, w / 2, h - 6);
  }
  const fps = []; function perf(info) {
    const c = canvas('#mfps'); if (!c) return; const { g, w, h } = c, max = Math.max(60, ...fps); g.strokeStyle = GRID; g.beginPath(); g.moveTo(0, h - 60 / max * (h - 6)); g.lineTo(w, h - 60 / max * (h - 6)); g.stroke(); g.strokeStyle = '#338ced'; g.lineWidth = 2; g.beginPath(); fps.forEach((v, i) => g.lineTo(i / 59 * w, h - v / max * (h - 6))); g.stroke();
    const n = (v) => v > 1e6 ? (v / 1e6).toFixed(2) + ' M' : v > 1e3 ? (v / 1e3).toFixed(0) + ' k' : v; $('#mstats').innerHTML = `<b>${Math.round(fps[fps.length - 1] || 0)}</b> fps · <b>${n(info.tris)}</b> triangles · <b>${info.calls}</b> draws · <b>${info.tex}</b> textures`;
  }
  function table() {
    $('#mrows').innerHTML = X.rows().map((r) => `<tr data-id="${r.id}" class="${X.focus() === r.id ? 'on' : ''}${r.shown ? '' : ' off'}"><td><i style="background:${byId[r.id].color}"></i>${SHORT[r.id].replace('Panth.', 'Pantheon')}</td><td>×${r.k.toFixed(1)}</td><td>${metres(r.h)}</td><td>${metres(r.dist)}</td><td>${DIRS[Math.round(r.bearing / 45) % 8]} ${Math.round(r.bearing)}°</td><td>${r.ang.toFixed(0)}°</td><td>${DIRS[Math.round(r.face / 45) % 8]}</td><td>${r.lift > 0 ? '+' : ''}${r.lift.toFixed(1)}</td><td>${Math.round(r.a * 100)}%</td></tr>`).join('');
  }
  $('#mrows').addEventListener('click', (e) => { const t = e.target.closest('tr'); if (t) X.select(t.dataset.id); });
  function x3d() {
    const f = X.focus(), rows = X.rows().filter((r) => f === 'all' ? r.shown : r.id === f), n = (v) => +v.toFixed(2);
    const v = X.view(); ctx.x3d = `<Viewpoint DEF='You' position='${v.p.map(n).join(' ')}' orientation='${v.o.map((q) => +q.toFixed(3)).join(' ')}' fieldOfView='${v.fov.toFixed(3)}'/>\n` +
      rows.map((r) => `<Transform DEF='${r.id}' translation='${n(r.x)} ${n(r.lift)} ${n(r.z)}' rotation='0 1 0 ${r.yaw.toFixed(3)}' scale='${n(r.k)} ${n(r.k)} ${n(r.k)}'>\n  <Inline url='"assets/${r.id}.glb"'/>\n</Transform>`).join('\n');
    const el = $('#mx3d'); if (!getSelection().toString()) el.textContent = ctx.x3d;
  }
  $('#mcopy').onclick = async () => { try { await navigator.clipboard.writeText(ctx.x3d); X.toast('X3D copied: the scene exactly as you have set it.'); } catch (e) { X.toast('Copy was blocked by the browser.'); } };
  // 3D dimension lines + ground rose
  const dims = new THREE.Group(); dims.visible = false; const lm = new THREE.LineBasicMaterial({ color: 0xffd28a, toneMapped: false, depthTest: true, transparent: true, opacity: 0.95 }); let key = '';
  const rose = new THREE.Group(); rose.visible = false; { const P = []; for (const r of [100, 250, 500, 1000, 2000]) for (let i = 0; i < 96; i++) { const a = i / 48 * Math.PI, b = (i + 1) / 48 * Math.PI; P.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r); } for (let i = 0; i < 8; i++) { const a = i / 4 * Math.PI; P.push(Math.sin(a) * 40, 0, -Math.cos(a) * 40, Math.sin(a) * 2000, 0, -Math.cos(a) * 2000); }
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rose.add(new THREE.LineSegments(b, new THREE.LineBasicMaterial({ color: 0x2b4a7a, transparent: true, opacity: 0.55 })));
    DIRS.forEach((d, i) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.font = '700 74px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = i ? '#1b2f52' : '#a32020'; g.fillText(d, 64, 68); const m = new THREE.Mesh(new THREE.PlaneGeometry(36, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.position.set(Math.sin(i * Math.PI / 4) * 118, 0.02, -Math.cos(i * Math.PI / 4) * 118); m.rotation.y = -i * Math.PI / 4; rose.add(m); }); }
  function dimension(w, c) {
    dims.visible = !!w && !!w.bbox0; if (!dims.visible) return; const b = w.bbox0, L = w.def, k = c.k, k2 = [L.id, k].join(); w.holder.add(dims); if (k2 === key) return; key = k2;
    dims.clear(); const x = L.id === 'giza' ? -128 : L.id === 'bridge' ? -676 : b.min.x - 6 / k, H = L.h, z = L.id === 'giza' ? 8 : 0, P = [x, 0, z, x, H, z], st = nice(H * k / 8) / k, t = H * 0.02, zf = (L.id === 'giza' ? 8 : b.max.z) + 5 / k, xa = L.id === 'giza' ? -115.2 : b.min.x, xb = L.id === 'giza' ? 115.2 : b.max.x;
    for (let y = 0; y <= H; y += st) P.push(x - t, y, z, x + t, y, z); P.push(x - t * 3, H, z, L.id === 'bridge' ? -640 : 0, H, z, xa, 0.3, zf, xb, 0.3, zf, xa, 0.3, zf - t, xa, 0.3, zf + t, xb, 0.3, zf - t, xb, 0.3, zf + t);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); dims.add(new THREE.LineSegments(g, lm)); dims.userData = { h: [x, H / 2, z], w: [(xa + xb) / 2, 0.3, zf], ht: metres(H * k), wt: metres((xb - xa) * k) };
  }
  let t1 = 0, t2 = 0, n = 0, tf = performance.now();
  return { dims, rose, x3dText: () => ctx.x3d,
    tick(now, on, w, cfg, info) {
      n++; if (now - tf > 500) { fps.push(n * 1000 / (now - tf)); if (fps.length > 60) fps.shift(); n = 0; tf = now; if (on) perf(info); }
      rose.visible = on && X.mode() === 'fair'; dimension(on ? w : null, cfg || { k: 1 });
      const tags = [['#dimH', 'h'], ['#dimW', 'w']]; tags.forEach(([s, q]) => { const el = $(s); if (!dims.visible) { el.style.display = 'none'; return; } const p = X.project(dims.localToWorld(new THREE.Vector3(...dims.userData[q]))); if (!p) { el.style.display = 'none'; return; } el.style.display = 'block'; el.textContent = dims.userData[q + 't']; el.style.transform = `translate(${p[0].toFixed(0)}px,${p[1].toFixed(0)}px) translate(-50%,-50%)`; });
      if (!on) return; if (now - t1 > 80) { t1 = now; compass(); } if (now - t2 > 400) { t2 = now; heights(); sun(); table(); x3d(); }
    } };
}
