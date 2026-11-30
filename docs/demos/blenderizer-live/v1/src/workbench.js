// The simulated Blender: its own store in Blender's conventions (Z up, linear colours), a Babylon viewport on that store, and
// an interface written as an X3D document (X3DUI plays it). It is a peer like the engines: what it holds is read back and graded.
(() => {
  const C = window.Core, B = window.BABYLON;
  const COL = { bar: '0.11 0.115 0.125', panel: '0.16 0.165 0.175', head: '0.2 0.205 0.22', field: '0.25 0.255 0.27', fill: '0.28 0.42 0.62', hot: '0.95 0.52 0.16', text: '0.86 0.87 0.89', dim: '0.58 0.6 0.64', line: '0.08 0.085 0.09' };
  const rgb = (s) => s.split(' ').map(Number), esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const AX = ['X', 'Y', 'Z'];
  const FRAMES = 120, FPS = 24;
  // Blender's XYZ Euler, degrees, from and to a quaternion: R = Rz Ry Rx
  const euler = ([x, y, z, w]) => { const sp = C.clamp(2 * (w * y - z * x), -1, 1); return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)), Math.asin(sp), Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))].map((r) => r * 180 / Math.PI); };
  const quat = (e) => { const r = Math.PI / 180; return C.qmul(C.qmul(C.qaxis(0, 0, 1, e[2] * r), C.qaxis(0, 1, 0, e[1] * r)), C.qaxis(1, 0, 0, e[0] * r)); };
  const rgb2hsv = ([r, g, b]) => { const v = Math.max(r, g, b), d = v - Math.min(r, g, b); return [d ? ((v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6) : 0, v ? d / v : 0, v]; };

  class Workbench {
    constructor() { this.label = 'Blender (simulated)'; this.store = new Map(); this.m = new Map(); this.tab = 'nodes'; this.tool = 't'; this.sel = null; this.frameNo = 0; this.playing = false; this.hook = {}; this.solid = false; }
    start(canvas) {
      this.canvas = canvas; const e = (this.engine = new B.Engine(canvas, true, { stencil: true, adaptToDeviceRatio: true }));
      this.ui = new X3DUI(e, canvas);                                                   // first, so its capture listeners see the pointer first
      const s = (this.scene = new B.Scene(e)); s.useRightHandedSystem = true; s.clearColor = new B.Color4(0.225, 0.23, 0.24, 1);
      this.cam = babCamera(s, 'view'); this.root = new B.TransformNode('z-up', s); this.root.rotation.x = -Math.PI / 2;   // Blender's Z up shown in a Y-up view
      const h = new B.HemisphericLight('studio', new B.Vector3(0.3, 1, 0.4), s); h.intensity = 0.8; h.groundColor = new B.Color3(0.34, 0.35, 0.4); const d = new B.DirectionalLight('d', new B.Vector3(-0.5, -0.8, -0.5), s); d.intensity = 0.8;
      const lines = [], cols = [], N = 12; for (let i = -N; i <= N; i++) for (const ax of [0, 1]) { const p = ax ? [[i, -N], [i, N]] : [[-N, i], [N, i]], c = i ? [0.33, 0.335, 0.345] : ax ? [0.35, 0.55, 0.2] : [0.62, 0.24, 0.27]; lines.push(p.map(([x, y]) => new B.Vector3(x, y, -1.2))); cols.push([0, 1].map(() => new B.Color4(...c, 1))); }
      const grid = B.MeshBuilder.CreateLineSystem('grid', { lines, colors: cols }, s); grid.parent = this.root; grid.isPickable = false;
      this.gm = new B.GizmoManager(s); this.gm.usePointerToAttachGizmos = false; this.gm.clearGizmoOnEmptyPointerEvent = false; this.gm.positionGizmoEnabled = true; this.gm.utilityLayer.setRenderCamera(this.cam); this.gm.keepDepthUtilityLayer.setRenderCamera(this.cam);
      let at = null; canvas.addEventListener('pointerdown', (x) => { at = [x.clientX, x.clientY]; }); canvas.addEventListener('pointerup', (x) => { if (!at || Math.hypot(x.clientX - at[0], x.clientY - at[1]) > 4 || this.busy()) return; const k = s.pick(s.pointerX, s.pointerY, (m) => this.m.has(m.name)); this.hook.select(k && k.hit ? k.pickedMesh.name : null); });
      new ResizeObserver(() => { e.resize(); this.build(); }).observe(canvas);
    }
    busy() { return !!(this.gm && (this.gm.isDragging || this.gm.isHovered)); }
    // ---- peer ----
    load(doc) {
      this.doc = doc; for (const [def, m] of this.m) if (!doc.get(def) || doc.get(def) !== m.doc) { m.material.dispose(); m.dispose(); this.m.delete(def); this.store.delete(def); }
      for (const o of doc.list()) if (!this.m.has(o.def)) { const m = babMesh(this.scene, o.geo, o.def, true, o.mesh), p = (m.material = new B.StandardMaterial('w', this.scene)); p.specularColor = new B.Color3(0.12, 0.12, 0.12); m.parent = this.root; m.metadata = o.geo; m.doc = o; if (o.mesh) p.backFaceCulling = false; m.outlineColor = new B.Color3(...rgb(COL.hot)); m.outlineWidth = 0.045; this.m.set(o.def, m); this.store.set(o.def, {}); this.apply([{ def: o.def, fields: o }]); }
      this.build();
    }
    apply(batch) { for (const c of batch) { const b = this.store.get(c.def); if (!b) continue; for (const f of C.FIELDS) if (c.fields[f]) b[f] = C.toBlender(f, c.fields[f]); this.show(c.def); } }
    read(def) { const b = this.store.get(def); if (!b) return null; const o = {}; for (const f of C.FIELDS) if (b[f]) o[f] = C.fromBlender(f, b[f]); return o; }
    show(def) { const b = this.store.get(def), m = this.m.get(def); if (!b || !m || !b.t) return; m.position.set(...b.t); m.rotationQuaternion.set(...b.q); m.scaling.set(...b.s); const p = m.material; if (this.solid) p.diffuseColor.set(0.72, 0.72, 0.72), p.emissiveColor.set(0, 0, 0); else { p.diffuseColor.set(...b.base.map(C.l2s)); p.emissiveColor.set(...b.emit.map((x) => C.l2s(x) * 0.8)); } }
    /** An edit made in here: Blender's own store first, then out over the link in X3D terms. */
    own(def, f, v) { const b = this.store.get(def); if (!b) return; b[f] = v; this.show(def); this.hook.edit(def, f, C.fromBlender(f, v)); }
    poll() { if (!this.sel || !this.gm.isDragging) return; const m = this.m.get(this.sel), b = this.store.get(this.sel); if (!m || !b) return; const now = { t: [m.position.x, m.position.y, m.position.z], q: [m.rotationQuaternion.x, m.rotationQuaternion.y, m.rotationQuaternion.z, m.rotationQuaternion.w], s: [m.scaling.x, m.scaling.y, m.scaling.z] }; for (const f in now) if (!C.same(f, now[f], b[f])) this.own(this.sel, f, now[f]); }
    select(def) { if (this.sel && this.m.get(this.sel)) this.m.get(this.sel).renderOutline = false; this.sel = def && this.m.has(def) ? def : null; const m = this.sel && this.m.get(this.sel); if (m) m.renderOutline = true; this.gizmo(); if (def && this.tab === 'nodes' && !this.doc.get(def).gen) this.tab = 'object'; this.build(); }
    gizmo() { this.gm.positionGizmoEnabled = this.tool === 't'; this.gm.rotationGizmoEnabled = this.tool === 'q'; this.gm.scaleGizmoEnabled = this.tool === 's'; this.gm.attachToMesh(this.sel ? this.m.get(this.sel) : null); }

    // ---- the interface, as X3D ----
    rect(x, y, w, h, col, def = '', a = 1) { return `<Transform translation='${x + w / 2} ${-(y + h / 2)} 0'><Shape${def ? ` DEF='${def}'` : ''}><Appearance><UnlitMaterial emissiveColor='${col}' transparency='${1 - a}'/></Appearance><Rectangle2D size='${w} ${h}'/></Shape></Transform>`; }
    txt(x, y, s, o = {}) { return `<Transform translation='${x} ${-y} 0'><Shape><Appearance><UnlitMaterial emissiveColor='${o.col || COL.text}'/></Appearance><Text${o.def ? ` DEF='${o.def}'` : ''} string='"${esc(s)}"' maxExtent='${o.w || 150}'><FontStyle size='${o.size || 11.5}' justify='"${o.just || 'BEGIN'}"'${o.bold ? " style='BOLD'" : ''}/></Text></Shape></Transform>`; }
    button(def, x, y, w, h, s, on) { return `<Group><TouchSensor DEF='${def}' description='${esc(s)}'/>${this.rect(x, y, w, h, on ? COL.fill : COL.field, def + '_bg')}${this.txt(x + w / 2, y + h / 2, s, { just: 'MIDDLE', w: w - 4, size: 11 })}</Group>`; }
    /** A number field: dragging sideways is a PlaneSensor; get and set are in the field's own units. */
    slider(def, x, y, w, name, [lo, hi], get, set, fmt) {
      this.fields.push({ def, x, w, lo, hi, get, fmt: fmt || ((v) => v.toFixed(3)) }); this.ui.on[def + '.translation_changed'] = (p) => { set(lo + (hi - lo) * C.clamp(p[0] / w, 0, 1)); this.sync(true); };
      return `<Group><PlaneSensor DEF='${def}' minPosition='0 0' maxPosition='${w} 0'/>${this.rect(x, y, w, 18, COL.field)}<Transform translation='${x} ${-(y + 9)} 0'><Transform DEF='${def}_f'><Transform translation='${w / 2} 0 0'><Shape><Appearance><UnlitMaterial emissiveColor='${COL.fill}'/></Appearance><Rectangle2D size='${w} 18'/></Shape></Transform></Transform></Transform>${this.txt(x + 6, y + 9, name, { w: w * 0.55 })}${this.txt(x + w - 6, y + 9, '', { def: def + '_v', just: 'END', w: w * 0.55 })}</Group>`;
    }
    build() {
      const W = this.canvas.clientWidth, H = this.canvas.clientHeight; if (!W || !H || !this.doc) return;
      const small = W < 640, P = small ? 176 : 236, TL = 74, TOP = 28, on = (d, f) => (this.ui.on[d + '.touchTime'] = f), o = this.sel ? this.doc.get(this.sel) : null; this.fields = []; this.P = P; this.TL = TL; let x = '';
      // the header
      x += this.rect(0, 0, W, TOP, COL.bar) + this.txt(10, TOP / 2, small ? 'Blenderizer' : 'Blenderizer · simulated Blender', { bold: true, w: 230, size: 12.5 });
      const tools = [['t', small ? 'G' : 'Move G'], ['q', small ? 'R' : 'Rotate R'], ['s', small ? 'S' : 'Scale S']]; let bx = small ? 96 : 236; for (const [k, l] of tools) { const w = small ? 24 : 66; x += this.button('tool_' + k, bx, 4, w, 20, l, this.tool === k); on('tool_' + k, () => { this.tool = k; this.gizmo(); this.hook.tool(k); this.build(); }); bx += w + 3; }
      if (!small) { x += this.button('solid', bx + 8, 4, 64, 20, this.solid ? 'Solid' : 'Material', this.solid); on('solid', () => { this.solid = !this.solid; for (const d of this.store.keys()) this.show(d); this.build(); }); }
      // the outliner
      const px = W - P, rows = this.doc.list().filter((k) => !k.gen), gens = this.doc.list().filter((k) => k.gen), list = [...(gens.length ? [['__bloom', 'Bloom · Geometry Nodes', gens.length + ' petals']] : []), ...rows.map((k) => [k.def, k.def, k.geo])]; if (o && o.gen) list.splice(1, 0, [o.def, '   ' + o.def + (Object.keys(o.pinned).length ? ' · pinned' : ''), 'petal']);
      { const i = list.findIndex((r) => r[0] === this.sel); if (i > 4) list.splice(1, 0, ...list.splice(i, 1)); }
      const max = Math.max(3, Math.min(list.length, Math.floor((H - TL - 380) / 19))), shown = list.slice(0, max), oh = 22 + max * 19 + 4;
      x += this.rect(px, TOP, P, H - TOP, COL.panel) + this.rect(px, TOP, 1, H - TOP, COL.line) + this.rect(px, TOP, P, 20, COL.head) + this.txt(px + 8, TOP + 10, 'Scene Collection', { bold: true });
      shown.forEach(([d, n, k], i) => { const y = TOP + 22 + i * 19, sel = d === this.sel || (d === '__bloom' && !this.sel); x += `<Group><TouchSensor DEF='row_${d}'/>${this.rect(px + 1, y, P - 1, 18, sel ? '0.22 0.32 0.46' : i % 2 ? '0.15 0.155 0.165' : COL.panel, 'rowbg_' + d)}${this.txt(px + 10, y + 9, n, { w: P * 0.62 })}${this.txt(W - 8, y + 9, k, { just: 'END', col: COL.dim, w: P * 0.36, size: 10.5 })}</Group>`; on('row_' + d, () => { if (d === '__bloom') { this.tab = 'nodes'; this.hook.select(null); } else this.hook.select(d); }); });
      // properties
      let y = TOP + oh; x += this.rect(px, y, P, 24, COL.head); const tabs = [['nodes', 'Nodes'], ['object', 'Object'], ['material', 'Material']], tw = (P - 8) / 3; tabs.forEach(([k, l], i) => { x += this.button('tab_' + k, px + 4 + i * tw, y + 3, tw - 2, 18, l, this.tab === k); on('tab_' + k, () => { this.tab = k; this.build(); }); }); y += 30;
      const sx = px + 8, sw = P - 16, row = (d, n, r, g, s, f) => { x += this.slider(d, sx, y, sw, n, r, g, s, f); y += 21; };
      if (this.tab === 'nodes' && !gens.length) { x += this.txt(sx, y + 8, 'A pasted scene has no node tree.', { col: COL.dim, w: sw }); y += 20; } else if (this.tab === 'nodes') for (const [k, n] of [['count', 'Petals'], ['angle', 'Angle'], ['spread', 'Spread'], ['lift', 'Lift'], ['size', 'Size'], ['twist', 'Twist'], ['wave', 'Wave'], ['hue', 'Hue'], ['metal', 'Metallic'], ['rough', 'Roughness']]) row('n_' + k, n, C.RANGE[k], () => this.hook.param(k), (v) => this.hook.setParam(k, k === 'count' || k === 'twist' ? Math.round(v) : v), k === 'count' || k === 'twist' ? (v) => v.toFixed(0) : k === 'angle' ? (v) => v.toFixed(2) + '°' : undefined);
      else if (!o) { x += this.txt(sx, y + 8, 'Select an object, in any view.', { col: COL.dim, w: sw }); y += 20; }
      else if (this.tab === 'object') {
        const b = () => this.store.get(this.sel) || {}, put = (f, i, v) => { const n = b()[f].slice(); n[i] = v; this.own(this.sel, f, n); };
        AX.forEach((a, i) => row('o_t' + i, 'Location ' + a, [-14, 14], () => (b().t || [0, 0, 0])[i], (v) => put('t', i, v)));
        AX.forEach((a, i) => row('o_r' + i, 'Rotation ' + a, [-180, 180], () => euler(b().q || [0, 0, 0, 1])[i], (v) => { const e = euler(b().q); e[i] = v; this.own(this.sel, 'q', quat(e)); }, (v) => v.toFixed(1) + '°'));
        AX.forEach((a, i) => row('o_s' + i, 'Scale ' + a, [0.05, 6], () => (b().s || [1, 1, 1])[i], (v) => put('s', i, v)));
      } else {
        const b = () => this.store.get(this.sel) || {}, hsv = () => rgb2hsv((b().base || [1, 1, 1]).map(C.l2s)), setH = (i, v) => { const h = hsv(); h[i] = v; this.own(this.sel, 'base', C.hsv(...h).map(C.s2l)); };
        ['Hue', 'Saturation', 'Value'].forEach((l, i) => row('m_h' + i, l, [0, 0.9999], () => hsv()[i], (v) => setH(i, v)));
        row('m_me', 'Metallic', [0, 1], () => (b().mr || [0, 0])[0], (v) => this.own(this.sel, 'mr', [v, b().mr[1]])); row('m_ro', 'Roughness', [0.04, 1], () => (b().mr || [0, 0])[1], (v) => this.own(this.sel, 'mr', [b().mr[0], v]));
        row('m_em', 'Emission', [0, 1], () => Math.max(...(b().emit || [0, 0, 0])), (v) => { const c = b().base, k = Math.max(1e-4, ...c); this.own(this.sel, 'emit', c.map((q) => (q / k) * v)); });
      }
      if (o) { y += 4; x += this.button('key', sx, y, sw / 2 - 2, 20, 'Key object  I', false) + this.button('unpin', sx + sw / 2 + 2, y, sw / 2 - 2, 20, o.gen ? 'Back to nodes' : 'Delete', false); on('key', () => this.hook.key('object')); on('unpin', () => this.hook.release(this.sel)); } else if (gens.length) { y += 4; x += this.button('key', sx, y, sw, 20, 'Key the node values  I', false); on('key', () => this.hook.key('nodes')); }
      // the timeline
      const ty = H - TL, tx = 92, tw2 = W - P - tx - 14; this.tx = tx; this.tw = tw2; x += this.rect(0, ty, W - P, TL, COL.bar) + this.rect(0, ty, W - P, 1, COL.line) + this.button('play', 10, ty + 10, 36, 24, this.playing ? 'Stop' : 'Play', this.playing) + this.txt(10, ty + 50, 'frame 0', { def: 'frameText', w: 78, col: COL.dim }) + this.button('rew', 50, ty + 10, 32, 24, '|◀', false);
      on('play', () => this.hook.play(!this.playing)); on('rew', () => this.hook.seek(0));
      x += `<Group><PlaneSensor DEF='scrub' minPosition='0 0' maxPosition='${tw2} 0'/>${this.rect(tx, ty + 8, tw2, TL - 18, COL.panel)}</Group>`; this.ui.on['scrub.translation_changed'] = (p) => this.hook.seek(Math.round((p[0] / tw2) * FRAMES));
      const step = tw2 < 320 ? 40 : 20; for (let f = 0; f <= FRAMES; f += step) { const fx = tx + (f / FRAMES) * tw2; x += this.rect(fx, ty + 8, 1, TL - 18, COL.line) + this.txt(fx + 3, ty + 16, String(f), { col: COL.dim, size: 10, w: 30 }); }
      for (const [lane, ks, c] of [[0, this.hook.keys('nodes'), '0.95 0.78 0.3'], [1, this.sel ? this.hook.keys(this.sel) : [], COL.hot]]) for (const f of ks) { const fx = tx + (f / FRAMES) * tw2; x += this.rect(fx - 4, ty + 28 + lane * 17, 8, 8, c); }
      x += `<Transform DEF='head'>${this.rect(-1, ty + 4, 2, TL - 10, '0.35 0.6 0.95')}</Transform>`;
      this.xml = `<?xml version='1.0' encoding='UTF-8'?>\n<X3D profile='Interactive' version='4.0'><head><component name='Geometry2D' level='1'/><component name='Text' level='1'/><meta name='title' content='Blenderizer Live: the workbench interface'/></head><Scene>${x}</Scene></X3D>`;
      for (const k of Object.keys(this.ui.on)) if (/\.isOver$/.test(k)) delete this.ui.on[k];
      this.ui.load(this.xml); this.cam.viewport = new B.Viewport(0, TL / H, (W - P) / W, (H - TL - TOP) / H); this.sync(true); this.nodes = (this.xml.match(/<(?!\?|\/)[A-Z]\w*/g) || []).length;
    }
    /** Field values into the interface (cheap: only what changed is drawn). */
    sync(force) {
      const t = performance.now(); if (!force && t - (this.synced || 0) < 60) return; this.synced = t;
      for (const f of this.fields || []) { const v = f.get(); if (!Number.isFinite(v)) continue; const k = C.clamp((v - f.lo) / (f.hi - f.lo), 0, 1); this.ui.scaleX(f.def + '_f', k); this.ui.text(f.def + '_v', f.fmt(v)); this.ui.offset(f.def, k * f.w); }
      this.ui.text('frameText', 'frame ' + Math.round(this.frameNo)); this.ui.translation('head', this.tx + (this.frameNo / FRAMES) * this.tw, 0); this.ui.offset('scrub', (this.frameNo / FRAMES) * this.tw);
    }
    frame() { this.cam.sync(); this.sync(); this.scene.render(); this.ui.render(); }
  }
  Workbench.FRAMES = FRAMES; Workbench.FPS = FPS; Workbench.euler = euler; Workbench.quat = quat; window.Workbench = Workbench;
})();
