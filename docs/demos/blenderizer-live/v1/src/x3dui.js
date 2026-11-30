// A small X3D player on Babylon.js for flat interfaces: the workbench's panels are an X3D document, drawn and sensed here.
// Nodes: Transform (translation, scale), Group, Switch, Shape, UnlitMaterial, Rectangle2D, Text + FontStyle, TouchSensor,
// PlaneSensor. One X3D unit is one CSS pixel; x grows right and y grows up from the canvas's top left corner.
(() => {
  const B = window.BABYLON, num = (s, d) => (s ? s.trim().split(/[\s,]+/).map(Number) : d);
  class X3DUI {
    constructor(engine, canvas) {
      this.engine = engine; this.canvas = canvas; this.defs = new Map(); this.sensors = []; this.on = {}; this.mats = new Map(); this.over = null; this.grab = null;
      const s = (this.scene = new B.Scene(engine)); s.useRightHandedSystem = true; s.autoClear = false; s.detachControl();
      const c = (this.cam = new B.FreeCamera('ui', new B.Vector3(0, 0, 100), s)); c.mode = B.Camera.ORTHOGRAPHIC_CAMERA; c.minZ = 1; c.maxZ = 200;
      const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const stop = (e) => { e.stopImmediatePropagation(); e.preventDefault(); };
      canvas.addEventListener('pointerdown', (e) => { const [x, y] = at(e), h = this.hit(x, y); if (!h) return; stop(e); canvas.setPointerCapture(e.pointerId); if (h.sensor) { this.grab = { s: h.sensor, x, y, from: (h.sensor.offset || [0, 0]).slice() }; this.emit(h.sensor, 'isActive', true); } }, true);
      canvas.addEventListener('pointermove', (e) => {
        const [x, y] = at(e), g = this.grab;
        if (g) { stop(e); if (g.s.type === 'PlaneSensor') { const [lo, hi] = [g.s.min, g.s.max], k = [g.from[0] + x - g.x, g.from[1] - (y - g.y)].map((v, i) => (hi[i] < lo[i] ? v : Math.min(hi[i], Math.max(lo[i], v)))); g.last = k; this.emit(g.s, 'translation_changed', k); } return; }
        const h = this.hit(x, y), s = h && h.sensor; if (s !== this.over) { if (this.over) this.emit(this.over, 'isOver', false); this.over = s || null; if (s) this.emit(s, 'isOver', true); }
        canvas.style.cursor = s ? (s.type === 'PlaneSensor' ? 'ew-resize' : 'pointer') : h ? 'default' : 'grab';
      }, true);
      const up = (e) => { const g = this.grab; if (!g) return; stop(e); this.grab = null; const [x, y] = at(e), h = this.hit(x, y); if (g.last) g.s.offset = g.last; this.emit(g.s, 'isActive', false); if (g.s.type === 'TouchSensor' && h && h.sensor === g.s) this.emit(g.s, 'touchTime', performance.now() / 1000); };
      canvas.addEventListener('pointerup', up, true); canvas.addEventListener('pointercancel', up, true);
    }
    emit(s, f, v) { const h = this.on[s.def + '.' + f]; if (h) h(v); }
    /** The topmost geometry under a point, and the sensor of its nearest group that has one. */
    hit(x, y) { for (let i = this.rects.length - 1; i >= 0; i--) { const r = this.rects[i], p = r.node.getAbsolutePosition(), sx = r.sx * r.node.absoluteScaling.x, sy = r.sy; if (r.node.isEnabled() && Math.abs(x - p.x) <= sx / 2 && Math.abs(-y - p.y) <= sy / 2) return r; } return null; }
    mat(rgb, a) { const k = rgb.join() + '/' + a; let m = this.mats.get(k); if (!m) { m = new B.StandardMaterial('u' + k, this.scene); m.disableLighting = true; m.emissiveColor = new B.Color3(...rgb); m.alpha = a; m.backFaceCulling = false; if (a < 1) m.disableDepthWrite = true; this.mats.set(k, m); } return m; }
    load(xml) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml'); if (doc.querySelector('parsererror')) throw new Error('workbench X3D: ' + doc.querySelector('parsererror').textContent.slice(0, 160));
      if (this.root) this.root.dispose(false, false); for (const t of this.texts || []) { t.tex.dispose(); t.mat.dispose(); }
      this.grab = this.grab || null; this.defs.clear(); this.rects = []; this.texts = []; this.z = 0; this.root = new B.TransformNode('root', this.scene);
      const uses = new Map();
      const walk = (e, parent, sensor) => {
        const own = [...e.children].find((c) => c.tagName === 'TouchSensor' || c.tagName === 'PlaneSensor'); let s = sensor;
        if (own) s = { def: own.getAttribute('DEF'), type: own.tagName, offset: num(own.getAttribute('offset'), [0, 0, 0]).slice(0, 2), min: num(own.getAttribute('minPosition'), [0, 0]), max: num(own.getAttribute('maxPosition'), [-1, -1]) };
        if (own && this.grab && this.grab.s.def === s.def) { s = Object.assign(this.grab.s, { min: s.min, max: s.max }); }   // a drag survives a rebuild
        if (own) this.defs.set(s.def, s);
        for (const c of e.children) {
          if (/^(Transform|Group)$/.test(c.tagName)) { const n = new B.TransformNode(c.getAttribute('DEF') || '', this.scene); n.parent = parent; n.position.set(...num(c.getAttribute('translation'), [0, 0, 0])); n.scaling.set(...num(c.getAttribute('scale'), [1, 1, 1])); if (c.getAttribute('DEF')) this.defs.set(c.getAttribute('DEF'), n); if (c.getAttribute('visible') === 'false') n.setEnabled(false); walk(c, n, s); }
          else if (c.tagName === 'Shape') this.shape(c, parent, s, uses);
        }
      };
      walk(doc.querySelector('Scene'), this.root, null); this.resize();
    }
    shape(c, parent, sensor) {
      const m = c.querySelector('UnlitMaterial, Material'), rgb = num(m && m.getAttribute('emissiveColor'), [1, 1, 1]), a = 1 - Number((m && m.getAttribute('transparency')) || 0), r = c.querySelector('Rectangle2D'), t = c.querySelector('Text'); this.z += 0.01;
      if (r) { const [w, h] = num(r.getAttribute('size'), [2, 2]), p = B.MeshBuilder.CreatePlane('r', { size: 1, sideOrientation: B.Mesh.DOUBLESIDE }, this.scene); p.parent = parent; p.scaling.set(w, h, 1); p.position.z = this.z; p.material = this.mat(rgb, a); p.isPickable = false; this.rects.push({ node: parent, sx: w, sy: h, sensor }); if (c.getAttribute('DEF')) this.defs.set(c.getAttribute('DEF'), { mesh: p }); }
      if (t) {
        const fs = c.querySelector('FontStyle'), size = Number((fs && fs.getAttribute('size')) || 12), just = ((fs && fs.getAttribute('justify')) || '"BEGIN"').match(/"(\w+)"/)[1], bold = /BOLD/.test((fs && fs.getAttribute('style')) || ''), W = Number(t.getAttribute('maxExtent')) || 160;
        const k = this.engine.getHardwareScalingLevel() ? 1 / this.engine.getHardwareScalingLevel() : 1, H = Math.ceil(size * 1.5);
        const tex = new B.DynamicTexture('t', { width: Math.ceil(W * k), height: Math.ceil(H * k) }, this.scene, false); tex.hasAlpha = true;
        const mt = new B.StandardMaterial('tm', this.scene); mt.disableLighting = true; mt.emissiveColor = new B.Color3(...rgb); mt.opacityTexture = tex; mt.backFaceCulling = false; mt.disableDepthWrite = true;
        const p = B.MeshBuilder.CreatePlane('t', { width: W, height: H, sideOrientation: B.Mesh.DOUBLESIDE }, this.scene); p.parent = parent; p.material = mt; p.isPickable = false; p.position.set(just === 'BEGIN' ? W / 2 : just === 'END' ? -W / 2 : 0, 0, this.z);
        const x = { tex, mat: mt, size, just, bold, k, W, H, text: null, rgb: rgb.join() }; this.texts.push(x); if (t.getAttribute('DEF')) this.defs.set(t.getAttribute('DEF'), x);
        this.write(x, (t.getAttribute('string') || '').replace(/^\s*"|"\s*$/g, ''));
      }
    }
    write(x, s) { if (x.text === s) return; x.text = s; const c = x.tex.getContext(), w = x.W * x.k, h = x.H * x.k; c.clearRect(0, 0, w, h); c.font = (x.bold ? '600 ' : '') + x.size * x.k + 'px Inter, system-ui, sans-serif'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.textAlign = x.just === 'BEGIN' ? 'left' : x.just === 'END' ? 'right' : 'center'; c.fillText(s, x.just === 'BEGIN' ? 0 : x.just === 'END' ? w : w / 2, h / 2); x.tex.update(true); }
    /** Fields, as an SAI client would write them. */
    text(def, s) { const x = this.defs.get(def); if (x && x.tex) this.write(x, String(s)); }
    translation(def, x, y) { const n = this.defs.get(def); if (n && n.position) { n.position.x = x; n.position.y = y; } }
    scaleX(def, v) { const n = this.defs.get(def); if (n && n.scaling) n.scaling.x = Math.max(1e-4, v); }
    color(def, rgb, a = 1) { const n = this.defs.get(def); if (n && n.mesh) n.mesh.material = this.mat(rgb, a); }
    offset(def, x, y = 0) { const s = this.defs.get(def); if (s && s.offset && !(this.grab && this.grab.s === s)) s.offset = [x, y]; }
    resize() { const c = this.cam, w = this.canvas.clientWidth, h = this.canvas.clientHeight; c.position.set(w / 2, -h / 2, 100); c.setTarget(new B.Vector3(w / 2, -h / 2, 0)); c.orthoLeft = -w / 2; c.orthoRight = w / 2; c.orthoTop = h / 2; c.orthoBottom = -h / 2; }
    render() { this.scene.render(); }
  }
  window.X3DUI = X3DUI;
})();
