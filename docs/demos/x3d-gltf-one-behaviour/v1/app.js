'use strict';
// One behaviour, two standards: X_ITE plays an X3D 4.0 file with ROUTEs, Babylon.js plays the glTF 2.0 + KHR_interactivity that
// x3d.export (x3d.loom) wrote from it, and a live referee grades each moving channel under the behaviour judge's pre-registered
// rules. Every DOM update goes through el()/text: no HTML strings.

const SCENES = [
  { id: 'two-buttons', title: 'Two buttons', note: 'two clicks, two clocks', what: { 'TA:A.translation': 'box A rises', 'TB:Bx.rotation': 'box B turns' } },
  { id: 'glow-click', title: 'Glow on click', note: 'emissive colour', what: { 'T:Glow.emissiveFactor': 'the box glows green, then fades' } },
  { id: 'colour-wrap', title: 'Colour across hue 0', note: 'HSV in X3D, RGB in glTF', what: { 'T:Paint.baseColorFactor': 'red to violet the short way round, then yellow' } },
  { id: 'switch-cycle', title: 'Switch cycle', note: 'KHR_node_visibility', what: {} },
  { id: 'one-clock-two-targets', title: 'One clock, two targets', note: 'position + orientation', what: { 'T:Mv.translation': 'one box slides', 'T:Rt.rotation': 'the other turns' } },
  { id: 'axes-tumble', title: 'Tumble', note: 'slerp on changing axes', what: { 'T:Tumble.rotation': 'turns about changing axes' } },
  { id: 'fade-and-tint', title: 'Fade and tint', note: 'colour + transparency', what: { 'T:M.baseColorFactor': 'tinted, then faded out' } },
];
// the judge's recorded grades (x3d.export receipts/behaviour/behaviour-judge.txt: main run; switch-cycle also COMPAT=vis-meshes)
const RECORDED = {
  'TA:A.translation': ['AGREE', 'p95 0.0049 of R'], 'TB:Bx.rotation': ['AGREE', 'p95 0.35°'], 'T:Glow.emissiveFactor': ['AGREE', 'p95 0.0074'],
  'T:Paint.baseColorFactor': ['AGREE', 'p95 0.0145'], 'T:Mv.translation': ['AGREE', 'p95 0.0013 of R'], 'T:Rt.rotation': ['AGREE', 'p95 0.22°'],
  'T:Tumble.rotation': ['AGREE', 'p95 0.15°'], 'T:M.baseColorFactor': ['AGREE', 'p95 0.0022'],
  'vis#0': [['FAR', '0.73 of samples'], ['AGREE', '0']], 'vis#1': [['FAR', '0.45 of samples'], ['AGREE', '0']], 'vis#2': [['FAR', '0.26 of samples'], ['AGREE', '0']],
};
const AG = 0.02, NE = 0.08, AGD = 2, NED = 8, WINDOW = 3.0, SETTLE = 0.5, BINS = 480;

const $ = (id) => document.getElementById(id);
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v); }
  for (const k of kids.flat(Infinity)) if (k !== null && k !== undefined) e.append(k instanceof Node ? k : String(k));
  return e;
}
const put = (target, ...kids) => { target.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined)); };
const gradeTag = (g, label) => el('span', { class: 'grade ' + g }, label || g);

let BEH = null, cur = null, scene = null, chans = [], loadedAt = 0;
const lastForward = { x: -9, g: -9 };
const now = () => performance.now() / 1000;

// ---------- engines ---------------------------------------------------------------------------------------------------
const XB = X3D.getBrowser('#xite');
try { XB.setBrowserOption('Notifications', false); XB.setBrowserOption('Timings', false); } catch (e) { /* older X_ITE */ }
const engine = new BABYLON.Engine($('bab'), true, { preserveDrawingBuffer: true, stencil: true });
BABYLON.SceneLoader.OnPluginActivatedObservable.add((p) => { if (p.name === 'gltf') p.animationStartMode = BABYLON.GLTFLoaderAnimationStartMode.NONE; });
addEventListener('resize', () => engine.resize());
// one render loop for the page; a scene being loaded has no camera yet, and rendering it would throw and stop the loop
engine.runRenderLoop(() => { if (scene && scene.activeCamera && !scene.isDisposed) scene.render(); });
$('xeng').textContent = 'X_ITE ' + XB.version;
$('geng').textContent = 'Babylon.js ' + BABYLON.Engine.Version;

const byName = (n) => scene && (scene.getTransformNodeByName(n) || scene.getMeshByName(n));
function warn(id, text) { const e = $(id); e.textContent = text || ''; e.classList.toggle('on', !!text); if (text) console.warn('[camera] ' + text); }
const flash = (id, text) => { const e = $(id); e.textContent = text; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 1800); };

// a point Babylon's own picker puts on the node (the judge's where()), in client pixels
function whereOnBabylon(name) {
  const n = byName(name); if (!n) return null;
  const { min, max } = n.getHierarchyBoundingVectors(true), rw = engine.getRenderWidth(), rh = engine.getRenderHeight();
  const vp = scene.activeCamera.viewport.toGlobal(rw, rh), M = scene.getTransformMatrix(), pts = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) pts.push(BABYLON.Vector3.Project(new BABYLON.Vector3(x, y, z), BABYLON.Matrix.Identity(), M, vp));
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let best = null;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const x = x0 + (x1 - x0) * (0.1 + 0.08 * i), y = y0 + (y1 - y0) * (0.1 + 0.08 * j), h = scene.pick(x, y);
    if (h && h.hit && (h.pickedMesh === n || h.pickedMesh.isDescendantOf(n))) { const d = Math.hypot(x - cx, y - cy); if (!best || d < best[2]) best = [x, y, d]; }
  }
  if (!best) return null;
  const r = $('bab').getBoundingClientRect();
  return [r.left + best[0] * r.width / rw, r.top + best[1] * r.height / rh];
}
function clickBabylon(name) {
  const p = whereOnBabylon(name); if (!p) return false;
  const c = $('bab'), opt = { bubbles: true, cancelable: true, clientX: p[0], clientY: p[1], pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true };
  c.dispatchEvent(new PointerEvent('pointerdown', opt));
  c.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, opt, { buttons: 0 })));
  return true;
}

// ---------- values, read as each engine's own state (the judge's readers) -------------------------------------------
const quatAA = (x, y, z, a) => { const n = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2); return [x / n * s, y / n * s, z / n * s, Math.cos(a / 2)]; };
function readX(ch) {
  const n = XB.currentScene.getNamedNode(ch.def);
  if (ch.kind === 'vis') return [+(n.whichChoice === ch.eq && ch.childVisible)];
  if (ch.kind === 'mat') {
    if (ch.field === 'emissiveFactor') { const c = n.emissiveColor; return [c.r, c.g, c.b]; }
    const c = n[{ Material: 'diffuseColor', PhysicalMaterial: 'baseColor', UnlitMaterial: 'emissiveColor' }[ch.matType]]; return [c.r, c.g, c.b, 1 - n.transparency];
  }
  if (ch.field === 'rotation') { const r = n.rotation; return quatAA(r.x, r.y, r.z, r.angle); }
  const v = n[ch.field]; return [v.x, v.y, v.z];
}
function readG(ch) {
  if (ch.kind === 'vis') { const x = byName(ch.target); if (!x) return null; const ms = (x.getTotalVertices ? [x] : []).concat(x.getChildMeshes()); return [+ms.some((m) => m.isVisible && m.isEnabled())]; }
  if (ch.kind === 'mat') {
    const s = byName(ch.shape), m = s && [s, ...s.getChildMeshes()].find((x) => x.material), mat = m && m.material; if (!mat) return null;
    if (ch.field === 'emissiveFactor') { const c = mat.emissiveColor; return [c.r, c.g, c.b]; }
    const c = mat.albedoColor || mat.diffuseColor; return [c.r, c.g, c.b, mat.alpha];
  }
  const x = byName(ch.def); if (!x) return null;
  if (ch.field === 'rotation') { const q = x.rotationQuaternion || BABYLON.Quaternion.FromEulerVector(x.rotation); return [q.x, q.y, q.z, q.w]; }
  if (ch.field === 'scale') return [x.scaling.x, x.scaling.y, x.scaling.z];
  return [x.position.x, x.position.y, x.position.z];
}
function err(ch, a, b) {
  if (ch.kind === 'vis') return a[0] === b[0] ? 0 : 1;
  if (ch.kind === 'mat') return Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  if (ch.field === 'rotation') { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI; }
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / ch.R;
}
const isAngle = (ch) => ch.field === 'rotation' && ch.kind !== 'mat' && ch.kind !== 'vis';
const unit = (ch) => ch.kind === 'vis' ? 'of samples' : ch.kind === 'mat' ? 'colour units' : isAngle(ch) ? '°' : 'of R';
const limits = (ch) => isAngle(ch) ? [AGD, NED] : [AG, NE];

// clock fraction in each engine: X_ITE's TimeSensor reports it; Babylon's from the group's own runtime frame
function fracX(ch) { const t = XB.currentScene.getNamedNode(ch.ts); return t.isActive ? t.fraction_changed : null; }
function fracG(ch) {
  const g = scene && scene.animationGroups.find((x) => x.name === ch.ts); if (!g || !g.isPlaying) return null;
  const ta = g.targetedAnimations[0], ra = ta && ta.animation.runtimeAnimations && ta.animation.runtimeAnimations[0]; if (!ra) return null;
  const t = ra.currentFrame / ta.animation.framePerSecond;
  return ch.loop ? ((t / ch.cycle) % 1 + 1) % 1 : Math.min(1, t / ch.cycle);
}

// ---------- loading ----------------------------------------------------------------------------------------------------
async function load(id) {
  cur = SCENES.find((s) => s.id === id);
  document.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
  const compat = id === 'switch-cycle' && $('compat').checked;
  $('compatToggle').classList.toggle('on', id === 'switch-cycle');
  $('xfile').textContent = id + '.x3d';
  $('gfile').textContent = id + (compat ? '-compat' : '') + '.gltf';
  const beh = BEH.scenes[id];
  chans = [];
  for (const c of beh.clocks) for (const ch of c.chans) {
    const kv = ch.keyValue || [];
    let R = 1e-3;
    if (ch.kind !== 'mat' && ch.kind !== 'vis' && ch.field !== 'rotation') {
      const lo = [0, 1, 2].map((k) => Math.min(...kv.map((v) => v[k]))), hi = [0, 1, 2].map((k) => Math.max(...kv.map((v) => v[k])));
      R = Math.max(1e-3, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
    }
    const key = ch.kind === 'vis' ? 'vis#' + ch.eq : c.ts + ':' + ch.def + '.' + ch.field;
    chans.push(Object.assign({}, ch, { ts: c.ts, loop: c.loop, cycle: c.cycleInterval, trigger: c.trigger, R, key, bins: new Array(BINS).fill(null), binsG: new Array(BINS).fill(null), errs: [] }));
  }
  await XB.loadURL(new X3D.MFString('scenes/' + id + '.x3d'));
  const vpCount = XB.currentScene.rootNodes.length ? (await (await fetch('scenes/' + id + '.x3d')).text()).match(/<(Viewpoint|OrthoViewpoint|GeoViewpoint)\b/g) : null;
  warn('xwarn', vpCount ? null : 'No Viewpoint in this X3D: X_ITE shows its default view (0 0 10)');
  if (scene) scene.dispose();
  scene = new BABYLON.Scene(engine);
  new BABYLON.HemisphericLight('h', new BABYLON.Vector3(0, 1, 0), scene);
  const x3dText = await (await fetch('scenes/' + id + '.x3d')).text();
  const sky = x3dText.match(/skyColor="([\d.\s]+)"/);
  // X3D's default background is black; match it when the file has none
  const v = sky ? sky[1].trim().split(/\s+/).map(Number) : [0, 0, 0];
  scene.clearColor = new BABYLON.Color4(v[0], v[1], v[2], 1);
  await BABYLON.SceneLoader.AppendAsync('scenes/', id + (compat ? '-compat' : '') + '.gltf', scene);
  let cam = scene.cameras.find((c) => c.name === 'x3d-camera') || scene.cameras[0];
  if (cam) { scene.activeCamera = cam; warn('gwarn', null); }
  else {
    // no camera in the glTF: frame the scene with an orbit camera so there is always output, and say so
    const { min, max } = scene.getWorldExtends(), mid = min.add(max).scale(0.5), r = Math.max(1, max.subtract(min).length());
    cam = new BABYLON.ArcRotateCamera('fallback-camera', -Math.PI / 2, Math.PI / 2.4, r * 2.2, mid, scene);
    cam.attachControl($('bab'), true); cam.wheelPrecision = 50 / r;
    scene.activeCamera = cam;
    warn('gwarn', 'No camera in this glTF: showing a fallback orbit camera (drag to orbit)');
  }
  // click forwarding. Babylon -> X3D: the touchTime the TouchSensor's ROUTE carries into the clock's startTime.
  // X3D -> Babylon: a pointer pick on the target, so Babylon's own KHR_node_selectability fires event/onSelect.
  for (const g of scene.animationGroups) g.onAnimationGroupPlayObservable.add(() => {
    const c = beh.clocks.find((x) => x.ts === g.name); if (!c || !c.trigger.startsWith('select')) return;
    const ts = XB.currentScene.getNamedNode(c.ts); if (ts.isActive || now() - lastForward.g < 0.5) return;
    // X3D time is wall-clock seconds since the epoch (this X_ITE build has no browser.currentTime property)
    lastForward.x = now(); ts.startTime = Date.now() / 1000;
    flash('xflash', 'click from Babylon → touchTime → ' + c.ts + '.startTime');
  });
  for (const c of beh.clocks) if (c.trigger.startsWith('select')) {
    const target = c.trigger.split(':')[1];
    XB.currentScene.getNamedNode(c.ts).addFieldCallback('demo', 'isActive', (v) => {
      if (!v || now() - lastForward.x < 0.5) return;
      const g = scene.animationGroups.find((x) => x.name === c.ts); if (g && g.isPlaying) return;
      lastForward.g = now();
      if (clickBabylon(target)) flash('gflash', 'click from X_ITE → pick on ' + target + ' → event/onSelect');
    });
  }
  loadedAt = now();
  renderHood(id, compat, x3dText);
  renderRows();
  const clicks = beh.clocks.filter((c) => c.trigger.startsWith('select')).map((c) => c.trigger.split(':')[1]);
  if (clicks.length) put($('hint'), el('b', null, 'Click '), clicks.map((n, i) => [i ? ' or ' : '', el('code', null, n)]), ' in either view: the click goes to both engines.');
  else if (id === 'switch-cycle') put($('hint'), 'Runs by itself from load. ', el('b', null, 'Watch the right view: '), 'Babylon 9.32 animates a node\'s visibility only on that node\'s own meshes (the judge\'s FM 626), so the Switch\'s children do not change. Tick the workaround and they do.');
  else put($('hint'), 'Runs by itself from load.');
}

// ---------- the referee --------------------------------------------------------------------------------------------------
function renderRows() {
  const rows = chans.map((ch, i) => {
    const rec = ch.kind === 'vis' ? RECORDED[ch.key][$('compat').checked ? 1 : 0] : RECORDED[ch.key];
    const what = ch.kind === 'vis' ? 'child ' + ch.eq + ' of the Switch shown' : (cur.what[ch.key] || '');
    const [ag, ne] = limits(ch), full = ne * 1.5;
    const meter = el('div', { class: 'meter' }, el('i', { id: 'm' + i, style: 'width:0' }),
      el('span', { class: 't2', style: 'left:' + (100 * ag / full) + '%' }), el('span', { class: 't8', style: 'left:' + (100 * ne / full) + '%' }));
    return el('tr', null,
      el('td', null, el('code', null, ch.kind === 'vis' ? ch.ts + ':' + ch.def + '.whichChoice#' + ch.eq : ch.key)),
      el('td', null, what),
      el('td', null, el('div', { style: 'display:flex;align-items:center;gap:10px' }, meter, el('span', { id: 'v' + i, class: 'rec' }, '…'))),
      el('td', null, el('span', { class: 'grade WAIT', id: 'g' + i }, 'WAIT')),
      el('td', { class: 'rec' }, rec ? [gradeTag(rec[0]), ' ', rec[1]] : ''));
  });
  put($('rows'), rows);
}
function tick() {
  requestAnimationFrame(tick);
  if (!scene || !chans.length || !XB.currentScene) return;
  const t = now(), settled = t - loadedAt > SETTLE;
  chans.forEach((ch, i) => { try { step(ch, i, t, settled); } catch (e) { if (!ch.reported) { ch.reported = true; console.error('referee', ch.key, e); } } });
}
function step(ch, i, t, settled) {
  {
    let a, b;
    try { a = readX(ch); b = readG(ch); } catch (e) { return; }
    if (!a || !b) return;
    const fx = fracX(ch), fg = fracG(ch);
    if (fx !== null || fg !== null) ch.started = true;
    const click = ch.trigger.startsWith('select');
    // each engine records its value at its own clock fraction; a pair is compared as soon as both engines have drawn that
    // fraction, whichever comes second (a forwarded click starts the other engine a few ms later: neither leads by rule)
    let e = null;
    const kx = fx !== null ? Math.min(BINS - 1, Math.floor(fx * BINS)) : -1, kg = fg !== null ? Math.min(BINS - 1, Math.floor(fg * BINS)) : -1;
    if (kx >= 0) ch.bins[kx] = a;
    if (kg >= 0 && settled) ch.binsG[kg] = b;
    const pairs = [];
    if (kx >= 0 && ch.binsG[kx]) pairs.push(err(ch, a, ch.binsG[kx]));
    if (kg >= 0 && settled && ch.bins[kg]) pairs.push(err(ch, ch.bins[kg], b));
    if (pairs.length) e = Math.max(...pairs);
    else if (fx === null && fg === null && (click || settled)) e = err(ch, a, b);   // HOLD before a click; both at rest after one
    else if (fx !== null && fg === null && settled && !click) e = err(ch, a, b);   // X_ITE's clock runs and Babylon shows none: compare what each draws
    if (e === null) return;
    ch.errs.push([t, e]);
    while (ch.errs.length && ch.errs[0][0] < t - WINDOW) ch.errs.shift();
    const s = ch.errs.map((x) => x[1]).sort((p, q) => p - q), p95 = s[Math.min(s.length - 1, Math.floor(0.95 * (s.length - 1)))];
    const [ag, ne] = limits(ch), full = ne * 1.5;
    const value = ch.kind === 'vis' ? ch.errs.reduce((m, x) => m + x[1], 0) / ch.errs.length : p95;
    const g = value <= ag ? 'AGREE' : value <= ne ? 'NEAR' : 'FAR';
    const holding = fx === null && fg === null && click && !ch.started;
    const m = $('m' + i);
    m.style.width = Math.min(100, 100 * value / full) + '%';
    m.style.background = 'var(--' + (g === 'AGREE' ? 'ok' : g === 'NEAR' ? 'near' : 'far') + ')';
    $('v' + i).textContent = (isAngle(ch) ? value.toFixed(2) : value < 0.01 ? value.toFixed(4) : value.toFixed(3)) + ' ' + unit(ch);
    const ge = $('g' + i);
    ge.className = 'grade ' + (holding && g === 'AGREE' ? 'HOLD' : g);
    ge.textContent = holding && g === 'AGREE' ? 'HOLD ✓' : g;
  }
}

// ---------- under the hood ---------------------------------------------------------------------------------------------
async function renderHood(id, compat, x3dText) {
  const keep = /<(TimeSensor|TouchSensor|PositionInterpolator|OrientationInterpolator|ColorInterpolator|ScalarInterpolator|IntegerSequencer|BooleanSequencer|ROUTE)\b/;
  const lines = x3dText.split('\n').map((l) => l.trim()).filter((l) => keep.test(l)).map((l) => l.length > 150 ? l.slice(0, 147) + '…' : l);
  put($('x3dsrc'), lines.length ? lines.map((l, i) => [i ? '\n' : '', l.startsWith('<ROUTE') ? el('span', { class: 'k' }, l) : l]) : el('span', { class: 'm' }, '(no ROUTEs)'));
  const g = await (await fetch('scenes/' + id + (compat ? '-compat' : '') + '.gltf')).json();
  const gr = g.extensions.KHR_interactivity.graphs[0], nodeName = (i) => (g.nodes[i] && g.nodes[i].name) || '#' + i;
  const out = [el('span', { class: 'm' }, '// extensionsUsed: ' + (g.extensionsUsed || []).join(', '))];
  gr.nodes.forEach((n, i) => {
    const op = gr.declarations[n.declaration].op; let d = '';
    if (op === 'event/onSelect') { const k = n.configuration.nodeIndex.value[0]; d = 'nodeIndex ' + k + ' ("' + nodeName(k) + '")'; }
    if (op === 'animation/start') {
      const a = n.values.animation.value[0], ai = +String(a).split('/').pop(), end = n.values.endTime && n.values.endTime.value ? n.values.endTime.value[0] : 'Inf (math/Inf)';
      d = a + ' ("' + (g.animations[ai] || {}).name + '"), ' + n.values.startTime.value[0] + ' → ' + end + ' s';
    }
    const flow = n.flows && n.flows.out ? '  → node ' + n.flows.out.node : '';
    out.push('\n', el('span', { class: 'g' }, i + '  ' + op), '  ' + d + flow);
  });
  for (const a of g.animations) out.push('\n', el('span', { class: 'm' }, 'animation "' + a.name + '": ' + a.channels.map((c) => c.target.path === 'pointer'
    ? c.target.extensions.KHR_animation_pointer.pointer : nodeName(c.target.node) + '.' + c.target.path).join(', ')));
  const led = BEH.scenes[id].ledger;
  out.push('\n', el('span', { class: 'm' }, '// ROUTEs mapped: ' + led.filter((l) => l.mapped).length + ' of ' + led.length));
  put($('gltfsrc'), out);
}

// ---------- start ----------------------------------------------------------------------------------------------------------
(async () => {
  BEH = await (await fetch('scenes/behaviour.json')).json();
  put($('chips'), SCENES.map((s) => { const b = el('button', { class: 'chip', 'data-id': s.id }, s.title, el('small', null, s.note)); b.addEventListener('click', () => load(s.id)); return b; }));
  $('compat').addEventListener('change', () => load('switch-cycle'));
  $('reload').addEventListener('click', () => load(cur.id));
  await load('two-buttons');
  requestAnimationFrame(tick);
})();
