// The three engines as peers of the live link. Each one holds its own state; apply() writes into the engine and read() reads
// the engine's state back (never a copy kept here), so the referee grades what the engine really has.
(() => {
  const C = window.Core, B = window.BABYLON, $ = (id) => document.getElementById(id);
  const CAM = (window.CAM = { yaw: 0.55, pitch: 0.42, dist: 21, target: [0, 1, 0], eye() { const cp = Math.cos(this.pitch); return [this.target[0] + this.dist * cp * Math.sin(this.yaw), this.target[1] + this.dist * Math.sin(this.pitch), this.target[2] + this.dist * cp * Math.cos(this.yaw)]; } });
  const FOV = 0.7854;
  /** Orbit, pan and zoom from any canvas; `claims(e)` says the pointer is on something that wants the drag. */
  window.orbitOn = (canvas, claims) => {
    const pts = new Map(); let d = null, pinch = 0;
    canvas.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (claims(e)) { d = null; return; } d = { x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button === 1 || e.button === 2 }; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } });
    canvas.addEventListener('pointermove', (e) => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { const [a, b] = [...pts.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) CAM.dist = C.clamp(CAM.dist * pinch / l, 3, 90); pinch = l; return; }
      if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
      if (d.pan) { const k = CAM.dist / 900, c = Math.cos(CAM.yaw), s = Math.sin(CAM.yaw); CAM.target[0] -= dx * k * c; CAM.target[2] += dx * k * s; CAM.target[1] += dy * k; }
      else { CAM.yaw -= dx * 0.007; CAM.pitch = C.clamp(CAM.pitch + dy * 0.007, -1.5, 1.5); }
    });
    const up = (e) => { pts.delete(e.pointerId); d = null; pinch = 0; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); CAM.dist = C.clamp(CAM.dist * Math.exp(Math.sign(e.deltaY) * 0.08), 3, 90); }, { passive: false });
  };
  window.babCamera = (scene, name) => { const c = new B.ArcRotateCamera(name, 1, 1, 20, B.Vector3.Zero(), scene); c.inputs.clear(); c.fov = FOV; c.minZ = 0.1; c.maxZ = 400; c.lowerRadiusLimit = null; scene.activeCamera = c; c.sync = () => { c.alpha = Math.PI / 2 - CAM.yaw; c.beta = Math.PI / 2 - CAM.pitch; c.radius = CAM.dist; c.target.set(...CAM.target); }; return c; };
  /** One mesh of the document, in X3D axes (zUp false) or Blender's (zUp true: the geometry is turned with its frame). */
  window.babMesh = (scene, geo, name, zUp, mesh) => {
    let m; const o = { updatable: false };
    if (geo === 'Sphere') m = B.MeshBuilder.CreateSphere(name, { diameter: 1, segments: 20, ...o }, scene);
    else if (geo === 'Cone') m = B.MeshBuilder.CreateCylinder(name, { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: 28, ...o }, scene);
    else if (geo === 'Cylinder') m = B.MeshBuilder.CreateCylinder(name, { diameter: 1, height: 1, tessellation: 32, ...o }, scene);
    else if (geo === 'Mesh') { m = new B.Mesh(name, scene); const P = [], N = [], I = []; for (const f of mesh.faces) { const [a, b, c] = f.map((i) => mesh.points[i]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { I.push(P.length / 3); P.push(...p); N.push(...n.map((v) => v / l)); } } const d = new B.VertexData(); d.positions = P; d.normals = N; d.indices = I; d.applyToMesh(m); }
    else if (geo === 'Petal') { m = new B.Mesh(name, scene); const P = [], N = [], I = []; for (const f of C.PETAL.faces) { const [a, b, c] = f.map((i) => C.PETAL.points[i]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), mid = a.map((v, i) => (v + b[i] + c[i]) / 3), out = n.reduce((t, v, i) => t + v * mid[i], 0) >= 0 ? 1 : -1; for (const p of out > 0 ? [a, b, c] : [a, c, b]) { I.push(P.length / 3); P.push(...p); N.push(...n.map((v) => v * out / l)); } } const d = new B.VertexData(); d.positions = P; d.normals = N; d.indices = I; d.applyToMesh(m); }
    else m = B.MeshBuilder.CreateBox(name, { size: 1, ...o }, scene);
    if (zUp) m.bakeTransformIntoVertices(B.Matrix.RotationX(Math.PI / 2));
    m.rotationQuaternion = B.Quaternion.Identity(); return m;
  };

  // ---------- X_ITE: the X3D itself, edited through the SAI; its PlaneSensors are its own way of editing ----------------------
  class Xite {
    constructor() { this.label = 'X_ITE'; this.n = new Map(); this.active = null; this.over = new Set(); }
    async start() { this.b = X3D.getBrowser('#xite'); try { this.b.setBrowserOption('Notifications', false); this.b.setBrowserOption('Timings', false); this.b.setBrowserOption('Antialiased', true); } catch (e) { /* older X_ITE */ } adopt($('xite')); this.version = this.b.version; }
    async load(doc) {
      const mine = (this.token = (this.token || 0) + 1), sc = await this.b.createX3DFromString(C.toX3D(doc, { sensors: true })); if (mine !== this.token) return;
      await this.b.replaceWorld(sc); if (mine !== this.token) return; const n = new Map();
      for (const o of doc.list()) { const e = { t: sc.getNamedNode(o.def), m: sc.getNamedNode('M_' + o.def), p: sc.getNamedNode('P_' + o.def) }; n.set(o.def, e);
        e.p.addFieldCallback('live', 'isOver', (v) => (v ? this.over.add(o.def) : this.over.delete(o.def)));
        e.p.addFieldCallback('live', 'isActive', (v) => { this.active = v ? o.def : null; if (v) this.onselect && this.onselect(o.def); });
        e.t.addFieldCallback('live', 'translation', (v) => { if (e.p.isActive && this.onedit) this.onedit(o.def, 't', [v.x, v.y, v.z]); else this.heard = (this.heard || 0) + 1; }); }   // anything else is our own write coming back
      this.n = n; this.view = sc.getNamedNode('View'); this.scene = sc; this.vk = '';
    }
    apply(batch) { for (const c of batch) { const e = this.n.get(c.def); if (!e) continue; const f = c.fields;
      if (f.t) { e.t.translation = new X3D.SFVec3f(...f.t); e.p.offset = new X3D.SFVec3f(...f.t); } if (f.q) e.t.rotation = new X3D.SFRotation(...C.toAxis(f.q)); if (f.s) e.t.scale = new X3D.SFVec3f(...f.s);
      if (f.base) e.m.baseColor = new X3D.SFColor(...f.base); if (f.emit) e.m.emissiveColor = new X3D.SFColor(...f.emit); if (f.mr) { e.m.metallic = f.mr[0]; e.m.roughness = f.mr[1]; } } }
    read(def) { const e = this.n.get(def); if (!e) return null; const t = e.t.translation, r = e.t.rotation, s = e.t.scale, b = e.m.baseColor, g = e.m.emissiveColor; return { t: [t.x, t.y, t.z], q: C.qaxis(r.x, r.y, r.z, r.angle), s: [s.x, s.y, s.z], base: [b.r, b.g, b.b], emit: [g.r, g.g, g.b], mr: [e.m.metallic, e.m.roughness] }; }
    /** Import: the scene as X_ITE itself writes it, parsed. */
    export() { const x = this.scene.toXMLString(); return { map: C.fromX3D(x, (s) => new DOMParser().parseFromString(s, 'application/xml')), how: 'its own X3D export (toXMLString, ' + Math.round(x.length / 1024) + ' KB)' }; }
    frame() { if (!this.view) return; const e = CAM.eye(), q = C.qmul(C.qaxis(0, 1, 0, CAM.yaw), C.qaxis(1, 0, 0, -CAM.pitch)), k = e.join() + q.join(); if (k === this.vk) return; this.vk = k; this.view.position = new X3D.SFVec3f(...e); this.view.orientation = new X3D.SFRotation(...C.toAxis(q)); }
  }
  // X_ITE links its stylesheet from its CDN folder, which an artifact blocks: put the inlined copy in its shadow root and undo its hide
  function adopt(host) { const sr = host.shadowRoot; if (!sr || sr.querySelector('style[data-inline]')) return; const s = document.createElement('style'); s.dataset.inline = '1'; s.textContent = $('xite-css').textContent; sr.prepend(s); const show = () => { const b = sr.querySelector('.x_ite-private-browser'); if (b && b.style.display === 'none') b.style.display = ''; }; const mo = new MutationObserver(show); mo.observe(sr, { subtree: true, attributes: true, attributeFilter: ['style'], childList: true }); show(); setTimeout(() => mo.disconnect(), 15000); }

  // ---------- Babylon.js: meshes and PBR materials; its gizmos are its way of editing ---------------------------------------------
  class Bab {
    constructor() { this.label = 'Babylon.js'; this.m = new Map(); this.opt = { shadows: true, bloom: true, filmic: true, glow: false }; }
    start() {
      const e = (this.engine = new B.Engine($('bab'), true, { stencil: true, preserveDrawingBuffer: false, adaptToDeviceRatio: true })), s = (this.scene = new B.Scene(e)); s.useRightHandedSystem = true; s.clearColor = new B.Color4(0.035, 0.045, 0.065, 1); s.ambientColor = new B.Color3(0.02, 0.02, 0.02);
      this.cam = babCamera(s, 'cam'); const k = (this.key = new B.DirectionalLight('key', new B.Vector3(-0.45, -0.8, -0.4), s)); k.intensity = 2.6; k.diffuse = new B.Color3(1, 0.96, 0.9); k.position = new B.Vector3(14, 24, 12); const r = new B.DirectionalLight('rim', new B.Vector3(0.7, 0.15, 0.6), s); r.intensity = 1.1; r.diffuse = new B.Color3(0.55, 0.7, 1);
      this.sg = new B.ShadowGenerator(1024, k); this.sg.usePercentageCloserFiltering = true; this.sg.bias = 0.002; this.sg.normalBias = 0.02;
      this.pipe = new B.DefaultRenderingPipeline('pipe', true, s, [this.cam]); this.pipe.samples = 4; this.pipe.fxaaEnabled = true; this.pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES; this.pipe.bloomThreshold = 0.75; this.pipe.bloomWeight = 0.35; this.pipe.bloomScale = 0.5;
      this.gm = new B.GizmoManager(s); this.gm.usePointerToAttachGizmos = false; this.gm.positionGizmoEnabled = true; this.gm.clearGizmoOnEmptyPointerEvent = false;
      const c = $('bab'); let at = null; c.addEventListener('pointerdown', (ev) => { at = [ev.clientX, ev.clientY]; }); c.addEventListener('pointerup', (ev) => { if (!at || Math.hypot(ev.clientX - at[0], ev.clientY - at[1]) > 4 || this.busy()) return; const h = s.pick(s.pointerX, s.pointerY, (x) => this.m.has(x.name)); this.onselect && this.onselect(h && h.hit ? h.pickedMesh.name : null); });
      this.options(); this.version = B.Engine.Version;
    }
    busy() { return !!(this.gm && (this.gm.isDragging || this.gm.isHovered)); }
    options() { const o = this.opt; this.pipe.bloomEnabled = o.bloom; this.pipe.imageProcessing.toneMappingEnabled = o.filmic; this.key.shadowEnabled = o.shadows; this.pipe.glowLayerEnabled = o.glow; }
    load(doc) {
      for (const [def, m] of this.m) if (!doc.get(def) || doc.get(def) !== m.doc) { this.sg.removeShadowCaster(m); m.material.dispose(); m.dispose(); this.m.delete(def); }
      for (const o of doc.list()) if (!this.m.has(o.def)) { const m = babMesh(this.scene, o.geo, o.def, false, o.mesh), p = (m.material = new B.PBRMaterial('M_' + o.def, this.scene)); p.backFaceCulling = o.geo !== 'Petal' && o.geo !== 'Mesh'; p.specularIntensity = 1; m.metadata = o.geo; m.doc = o; m.receiveShadows = true; this.sg.addShadowCaster(m); this.m.set(o.def, m); this.apply([{ def: o.def, fields: o }]); }
    }
    apply(batch) { for (const c of batch) { const m = this.m.get(c.def), f = c.fields; if (!m) continue; if (f.t) m.position.set(...f.t); if (f.q) m.rotationQuaternion.set(...f.q); if (f.s) m.scaling.set(...f.s); const p = m.material; if (f.base) p.albedoColor.set(...f.base.map(C.s2l)); if (f.emit) p.emissiveColor.set(...f.emit.map(C.s2l)); if (f.mr) { p.metallic = f.mr[0]; p.roughness = f.mr[1]; } } }
    read(def) { const m = this.m.get(def); if (!m) return null; const p = m.material, q = m.rotationQuaternion; return { t: [m.position.x, m.position.y, m.position.z], q: [q.x, q.y, q.z, q.w], s: [m.scaling.x, m.scaling.y, m.scaling.z], base: [p.albedoColor.r, p.albedoColor.g, p.albedoColor.b].map(C.l2s), emit: [p.emissiveColor.r, p.emissiveColor.g, p.emissiveColor.b].map(C.l2s), mr: [p.metallic, p.roughness] }; }
    export(doc) { const map = new Map(); for (const o of doc.list()) { const r = this.read(o.def); if (r) map.set(o.def, r); } return { map, how: 'its meshes and PBR materials' }; }
    select(def, mode) { this.gm.positionGizmoEnabled = mode === 't'; this.gm.rotationGizmoEnabled = mode === 'q'; this.gm.scaleGizmoEnabled = mode === 's'; this.gm.attachToMesh(def ? this.m.get(def) || null : null); this.sel = def; }
    poll(doc) { if (!this.sel || !this.gm.isDragging || !this.onedit) return; const r = this.read(this.sel); for (const f of ['t', 'q', 's']) if (r && !C.same(f, r[f], doc.get(this.sel)[f])) this.onedit(this.sel, f, r[f]); }
    frame() { this.cam.sync(); this.scene.render(); }
  }

  // ---------- x3d.wgpu: the same X3D in Rust on WebGPU; a pointer drag on its canvas is its way of editing -------------------------
  class Wg {
    constructor() { this.label = 'x3d.wgpu'; this.h = new Map(); this.ms = 0; this.opt = { shadows: true, bloom: true, filmic: true }; }
    async start() {
      const un = async (id) => { const s = $(id).textContent.trim(); $(id).remove(); const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); };
      const wasm = await un('wgpu-wasm'), url = URL.createObjectURL(new Blob([$('wgpu-js').textContent], { type: 'text/javascript' })), m = await import(url); URL.revokeObjectURL(url); await m.default({ module_or_path: wasm });
      let c = $('wg'); try { this.v = await m.Viewer.create(c, 'webgpu'); this.backend = 'WebGPU'; } catch (e) { this.why = String(e.message || e); const d = c.cloneNode(); c.replaceWith(d); c = d; this.v = await m.Viewer.create(c, 'gl'); this.backend = 'WebGL2'; }
      this.c = c; this.options(); this.size(); try { this.adapter = this.v.adapter(); } catch (e) { this.adapter = ''; }
    }
    options() { if (!this.v) return; const o = this.opt; this.v.set_option('shadows', +o.shadows); this.v.set_option('bloom', o.bloom ? 0.2 : 0); this.v.set_option('tone_map', o.filmic ? 2 : 0); this.v.set_option('headlight', 0); this.v.set_option('exposure', o.filmic ? 1.4 : 1); }
    size() { const c = this.c, k = Math.min(2, devicePixelRatio || 1), w = Math.max(1, Math.round(c.clientWidth * k)), h = Math.max(1, Math.round(c.clientHeight * k)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.v.resize(w, h); } }
    load(doc) { if (!this.v) return; this.summary = this.v.load_scene(C.toX3D(doc, { graph: true })); this.h.clear(); const lines = []; let i = 0; for (const o of doc.list()) { this.h.set(o.def, { t: this.v.handle(o.def), m: this.v.handle('M_' + o.def), i: i++ }); for (const l of [['trs', o.def, 'translation'], ['mat', 'M_' + o.def, 'base', 'lit'], ['mat', 'M_' + o.def, 'emissive', 'lit']]) lines.push(['Nul', ...l].join('\t')); } this.v.watch(lines.join('\n')); this.cache = new Map(); this.doc = doc; this.options(); this.fresh(); }
    apply(batch) {
      if (!this.v) return; const th = [], tv = [], mh = [], mv = [];
      for (const c of batch) { const h = this.h.get(c.def), o = this.doc.get(c.def); if (!h || !o) continue; const f = c.fields, held = this.read(c.def) || o, pick = (k) => f[k] || held[k];
        if (f.t || f.q || f.s) { th.push(h.t); tv.push(...pick('t'), ...pick('q'), ...pick('s')); } if (f.base || f.emit || f.mr) { const mr = f.mr || this.cache.get(c.def) || o.mr; this.cache.set(c.def, mr); mh.push(h.m); mv.push(...pick('base'), ...pick('emit'), ...mr); } }
      if (th.length) this.v.set_trs(Int32Array.from(th), Float32Array.from(tv)); if (mh.length) this.v.set_materials(Int32Array.from(mh), Float32Array.from(mv)); this.fresh();
    }
    fresh() { this.r = this.v.readings(); }
    // the engine's own readings; it reports no metallic or roughness, so those stay unread rather than assumed
    read(def) { const h = this.h.get(def), r = this.r; if (!h || !r) return null; const a = h.i * 36, s = (o, n) => Array.from(r.subarray(a + o, a + o + n)); if (r[a + 1] !== 1) return null; const out = { t: s(2, 3), q: s(5, 4), s: s(9, 3) }; if (r[a + 13] === 1) out.base = s(14, 3); if (r[a + 25] === 1) out.emit = s(26, 3); return out; }
    export(doc) { const map = new Map(); this.fresh(); for (const o of doc.list()) { const x = this.read(o.def); if (x) map.set(o.def, x); } return { map, how: 'its engine state, read from WebAssembly' }; }
    frame(time) { if (!this.v) return; const t0 = performance.now(); this.size(); this.v.set_camera(...CAM.target, CAM.dist, CAM.yaw, CAM.pitch); this.v.frame(time); this.ms += (performance.now() - t0 - this.ms) * 0.1; }
    /** A pick and a drag in this canvas: the ray is the shared camera's, the triangles are Babylon's copy of the same scene. */
    input(bab, doc) {
      const c = this.c, ray = (e) => { const r = c.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2, asp = r.width / r.height, k = Math.tan(FOV / 2), kx = asp >= 1 ? k * asp : k, ky = asp >= 1 ? k : k / asp, q = C.qmul(C.qaxis(0, 1, 0, CAM.yaw), C.qaxis(1, 0, 0, -CAM.pitch)), d = C.qrot(q, [x * kx, y * ky, -1]), l = Math.hypot(...d); return { o: CAM.eye(), d: d.map((v) => v / l), f: C.qrot(q, [0, 0, -1]) }; };
      let g = null; this.claim = (e) => { const r = ray(e), h = bab.scene.pickWithRay(new B.Ray(new B.Vector3(...r.o), new B.Vector3(...r.d), 500), (m) => bab.m.has(m.name)); if (!h || !h.hit) return false; const def = h.pickedMesh.name, o = doc.get(def), depth = o.t.reduce((s, v, i) => s + (v - r.o[i]) * r.f[i], 0), at = (x) => { const k = depth / x.d.reduce((s, v, i) => s + v * x.f[i], 0); return x.o.map((v, i) => v + x.d[i] * k); }; g = { def, at, p0: at(r), t0: o.t.slice(), moved: false }; c.setPointerCapture(e.pointerId); return true; };
      c.addEventListener('pointermove', (e) => { if (!g) return; const p = g.at(ray(e)), t = g.t0.map((v, i) => v + p[i] - g.p0[i]); if (!g.moved && Math.hypot(...p.map((v, i) => v - g.p0[i])) < 0.05) return; g.moved = true; this.apply([{ def: g.def, fields: { t } }]); this.onedit && this.onedit(g.def, 't', t); });
      const up = () => { if (g && this.onselect) this.onselect(g.def); g = null; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    }
  }
  window.Peers = { Xite, Bab, Wg };
})();
