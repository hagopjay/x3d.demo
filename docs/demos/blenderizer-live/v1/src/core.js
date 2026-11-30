// The shared scene of Blenderizer Live: one X3D-shaped document, four peers that each keep their own state, and the rules
// that carry an edit between them. No DOM and no engine in here, so node tests it (live/core.test.mjs).
//
// X3D space: Y up, right handed, sRGB display colours as authored. Blender space (the simulated peer): Z up, right handed,
// linear colours. The two conversions below are exact inverses; a planted fault breaks one of them on purpose.
(function (G) {
  const FIELDS = ['t', 'q', 's', 'base', 'emit', 'mr'];   // translation, rotation quaternion, scale, base colour, emissive, [metallic, roughness]
  const WIDTH = { t: 3, q: 4, s: 3, base: 3, emit: 3, mr: 2 };
  const X3D_NAME = { t: 'translation', q: 'rotation', s: 'scale', base: 'baseColor', emit: 'emissiveColor', mr: 'metallic, roughness' };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const qn = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
  const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const qaxis = (x, y, z, a) => { const l = Math.hypot(x, y, z) || 1, k = Math.sin(a / 2) / l; return [x * k, y * k, z * k, Math.cos(a / 2)]; };
  const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
  const toAxis = (q) => { const p = q[3] < 0 ? q.map((v) => -v) : q, s = Math.hypot(p[0], p[1], p[2]); return s < 1e-9 ? [0, 0, 1, 0] : [p[0] / s, p[1] / s, p[2] / s, 2 * Math.atan2(s, p[3])]; };
  const qdeg = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI;

  // ---- X3D <-> Blender -------------------------------------------------------------------------------------------------
  // C maps X3D (x, y, z) to Blender (x, -z, y); a rotation is conjugated by C, and a scale permutes with its axes.
  const toBlender = (f, v) => f === 't' ? [v[0], -v[2], v[1]] : f === 'q' ? [v[0], -v[2], v[1], v[3]] : f === 's' ? [v[0], v[2], v[1]] : f === 'base' || f === 'emit' ? v.map(s2l) : v.slice();
  const fromBlender = (f, v) => f === 't' ? [v[0], v[2], -v[1]] : f === 'q' ? [v[0], v[2], -v[1], v[3]] : f === 's' ? [v[0], v[2], v[1]] : f === 'base' || f === 'emit' ? v.map(l2s) : v.slice();

  // ---- the document ----------------------------------------------------------------------------------------------------
  class Doc {
    constructor() { this.objects = new Map(); }
    add(o) {
      const d = Object.assign({ geo: 'Box', t: [0, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1], base: [0.8, 0.8, 0.8], emit: [0, 0, 0], mr: [0, 0.5], rev: {}, by: {}, at: {}, gen: false, pinned: {} }, o, { rev: {}, by: {}, at: {}, pinned: {} });
      for (const f of FIELDS) d[f] = d[f].slice(); this.objects.set(d.def, d); return d;
    }
    get(def) { return this.objects.get(def); }
    list() { return [...this.objects.values()]; }
    get radius() { let r = 1; for (const o of this.objects.values()) r = Math.max(r, Math.hypot(...o.t)); return r; }
  }
  const GEO = { Box: "<Box size='1 1 1'/>", Sphere: "<Sphere radius='0.5'/>", Cone: "<Cone bottomRadius='0.5' height='1'/>", Cylinder: "<Cylinder radius='0.5' height='1'/>", Petal: null };
  // the bloom's petal: a pinched diamond of eight faces, the same triangles in every engine
  const PETAL = { points: [[0, 0.5, 0], [0.5, 0, 0], [0, 0, 0.16], [-0.5, 0, 0], [0, 0, -0.16], [0, -0.5, 0]], faces: [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]] };
  PETAL.faces = PETAL.faces.map((f) => { const [a, b, c] = f.map((i) => PETAL.points[i]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), nrm = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; return nrm.reduce((t, v, i) => t + v * (a[i] + b[i] + c[i]), 0) >= 0 ? f : [f[0], f[2], f[1]]; });   // counter-clockwise seen from outside, as X3D's solid faces are
  GEO.Petal = `<IndexedFaceSet creaseAngle='0' coordIndex='${PETAL.faces.map((f) => f.join(' ') + ' -1').join(' ')}'><Coordinate point='${PETAL.points.map((p) => p.join(' ')).join(', ')}'/></IndexedFaceSet>`;
  const meshX3D = (m) => `<IndexedFaceSet solid='${m.solid ? 'true' : 'false'}' creaseAngle='0' coordIndex='${m.faces.map((f) => f.join(' ') + ' -1').join(' ')}'><Coordinate point='${m.points.map((p) => p.map(n).join(' ')).join(', ')}'/></IndexedFaceSet>`;
  const n = (x) => { const r = Math.round(x * 1e5) / 1e5; return Object.is(r, -0) ? '0' : String(r); }, ns = (a) => a.map(n).join(' ');
  /** The document as X3D 4.0. `sensors`: a PlaneSensor per object (X_ITE's own drag); `graph`: idle ROUTEs that put every node in an event graph. */
  function toX3D(doc, opts = {}) {
    const out = ["<?xml version='1.0' encoding='UTF-8'?>", "<X3D profile='Immersive' version='4.0'><head><meta name='title' content='Blenderizer Live'/></head><Scene>",
      `<Viewpoint DEF='View' position='0 6 22' fieldOfView='0.7854'/><NavigationInfo type='"NONE"' headlight='false'/>`,
      "<DirectionalLight DEF='Key' direction='-0.45 -0.8 -0.4' intensity='0.95' color='1 0.96 0.9' global='true'" + (opts.sensors ? '' : " shadows='true'") + "/><DirectionalLight DEF='Rim' direction='0.7 0.15 0.6' intensity='0.45' color='0.55 0.7 1' global='true'/>",
      `<Background skyColor='${ns(opts.sky || [0.035, 0.045, 0.065])}'/>`];
    for (const o of doc.list()) {
      const shape = `<Transform DEF='${o.def}' translation='${ns(o.t)}' rotation='${ns(toAxis(o.q))}' scale='${ns(o.s)}'><Shape><Appearance><PhysicalMaterial DEF='M_${o.def}' baseColor='${ns(o.base)}' emissiveColor='${ns(o.emit)}' metallic='${n(o.mr[0])}' roughness='${n(o.mr[1])}'/></Appearance>${o.mesh ? meshX3D(o.mesh) : GEO[o.geo] || GEO.Box}</Shape></Transform>`;
      out.push(opts.sensors ? `<Group><PlaneSensor DEF='P_${o.def}' offset='${ns(o.t)}'/>${shape}</Group><ROUTE fromNode='P_${o.def}' fromField='translation_changed' toNode='${o.def}' toField='translation'/>` : shape);
    }
    if (opts.graph) {
      out.push("<PositionInterpolator DEF='Nul' key='0 1' keyValue='0 0 0 0 0 0'/><ColorInterpolator DEF='NulC' key='0 1' keyValue='0 0 0 0 0 0'/>");
      for (const o of doc.list()) out.push(`<ROUTE fromNode='Nul' fromField='value_changed' toNode='${o.def}' toField='translation'/><ROUTE fromNode='NulC' fromField='value_changed' toNode='M_${o.def}' toField='baseColor'/>`);
    }
    out.push('</Scene></X3D>'); return out.join('\n');
  }
  /** Read that X3D back: the transforms and materials of every DEFed Transform with a Shape. Only what this page writes. */
  function fromX3D(xml, parse) {
    const root = parse(xml), got = new Map(), num = (s, d) => (s ? s.trim().split(/[\s,]+/).map(Number) : d);
    for (const e of root.querySelectorAll('Transform')) {
      const def = e.getAttribute('DEF'), m = e.querySelector('PhysicalMaterial'); if (!def || !m) continue;
      const r = num(e.getAttribute('rotation'), [0, 0, 1, 0]);
      got.set(def, { t: num(e.getAttribute('translation'), [0, 0, 0]), q: qaxis(...r), s: num(e.getAttribute('scale'), [1, 1, 1]), base: num(m.getAttribute('baseColor'), [1, 1, 1]), emit: num(m.getAttribute('emissiveColor'), [0, 0, 0]), mr: [...num(m.getAttribute('metallic'), [1]), ...num(m.getAttribute('roughness'), [1])] });
    }
    return got;
  }

  // ---- the live link ---------------------------------------------------------------------------------------------------
  // Every edit has an origin and, per field, a revision. An edit made while another peer's edit to the same field is younger
  // than CONFLICT_MS is a conflict: it is counted and shown, and the policy says who wins. An edit that only repeats what the
  // document already holds is an echo, and stops here.
  const CONFLICT_MS = 250, EPS = { t: 1e-4, q: 2e-4, s: 1e-4, base: 2e-3, emit: 2e-3, mr: 2e-3 };
  const same = (f, a, b) => f === 'q' ? Math.min(Math.max(...a.map((v, i) => Math.abs(v - b[i]))), Math.max(...a.map((v, i) => Math.abs(v + b[i])))) <= EPS.q : a.every((v, i) => Math.abs(v - b[i]) <= EPS[f]);
  class Link {
    constructor(doc, clock) { this.doc = doc; this.now = clock; this.peers = new Map(); this.policy = 'last'; this.stats = { edits: 0, sent: 0, echoes: 0, conflicts: 0, refused: 0 }; this.log = []; this.rev = 0; this.queue = new Map(); this.fault = null; this.n = 0; this.late = []; this.linked = true; }
    peer(name, p) { this.peers.set(name, p); this.queue.set(name, new Map()); p.name = name; }
    /** One edit. Returns 'ok', 'echo', 'refused', 'unlinked' or 'unknown'. */
    edit(origin, def, f, value, opts = {}) {
      const o = this.doc.get(def); if (!o || !FIELDS.includes(f) || value.length !== WIDTH[f] || !value.every(Number.isFinite)) return 'unknown';
      if (!this.linked && !opts.force) return 'unlinked';
      let v = value.slice(); if (f === 'q') v = qn(v); if (f === 'base' || f === 'emit' || f === 'mr') v = v.map((x) => clamp(x, 0, 1));
      if (same(f, v, o[f])) { this.stats.echoes++; return 'echo'; }
      const t = this.now(), last = o.by[f];
      if (last && last !== origin && last !== 'nodes' && t - o.at[f] < CONFLICT_MS && !opts.quiet) {
        this.stats.conflicts++;
        const wins = this.policy === 'blender' && last === 'blender' ? last : origin;
        this.note({ kind: 'conflict', def, f, a: last, b: origin, wins, t });
        if (wins !== origin) { this.stats.refused++; this.push(origin, o, f); return 'refused'; }   // the loser is put back
      }
      o[f] = v; o.by[f] = origin; o.at[f] = t; o.rev[f] = ++this.rev; this.stats.edits++;
      if (opts.pin !== false && o.gen && origin !== 'nodes') o.pinned[f] = true;     // a hand edit outlives the generator
      const clipped = !same(f, v, value);   // the origin asked for more than the field allows: it is told what it got
      for (const name of this.peers.keys()) if (name !== origin || clipped) this.push(name, o, f, origin);
      return 'ok';
    }
    push(name, o, f, origin) { const q = this.queue.get(name); let m = q.get(o.def); if (!m) q.set(o.def, (m = {})); m[f] = { at: origin ? o.at[f] : 0 }; }   // a resend is not an edit, so it carries no time
    /** Deliver what is queued: each peer gets whole batches, the latest value of each field. Planted faults act here. */
    flush() {
      for (const [name, q] of this.queue) {
        if (!q.size) continue; const peer = this.peers.get(name), batch = [];
        for (const [def, fields] of q) {
          const o = this.doc.get(def); if (!o) continue; const c = { def, fields: {}, at: {} };
          for (const f of Object.keys(fields)) {
            let v = o[f].slice(); this.n++;
            if (this.fault && this.fault.peer === name) {
              const k = this.fault.kind;
              if (k === 'drop' && (Math.imul(this.n, 2654435761) >>> 0) % 3 === 0) continue;   // scattered, so it cannot fall into step with the data
              if (k === 'stale') { this.late.push({ name, def, f, v, until: this.now() + 900 }); continue; }
              if (k === 'axes' && f === 't') v = [v[0], v[2], -v[1]];
              if (k === 'scale' && f === 't') v = v.map((x) => x * 1.15);
              if (k === 'gamma' && f === 'base') v = v.map(l2s);
            }
            c.fields[f] = v; c.at[f] = fields[f].at; this.stats.sent++;
          }
          if (Object.keys(c.fields).length) batch.push(c);
        }
        q.clear(); if (batch.length) try { peer.apply(batch); } catch (e) { peer.broken = String(e.message || e); if (this.onbreak) this.onbreak(name, e); }   // one engine failing never holds up the others
      }
      if (this.late.length) { const due = this.late.filter((l) => l.until <= this.now()); this.late = this.late.filter((l) => l.until > this.now()); for (const l of due) this.peers.get(l.name).apply([{ def: l.def, fields: { [l.f]: l.v } }]); }
    }
    /** No fault, nothing late, and the peer is sent everything again. */
    heal() { const f = this.fault; this.fault = null; this.late = []; if (f) this.resend(f.peer); this.flush(); }
    resend(name) { for (const o of this.doc.list()) for (const f of FIELDS) this.push(name, o, f); }
    note(e) { this.log.push(e); if (this.log.length > 60) this.log.shift(); }
  }

  // ---- the referee: what each peer really holds against the document --------------------------------------------------
  const LIMIT = { rel: [0.02, 0.08], deg: [2, 8], col: [0.02, 0.08] };
  const kind = (f) => (f === 'q' ? 'deg' : f === 't' || f === 's' ? 'rel' : 'col');
  function error(f, a, b, R) { return f === 'q' ? qdeg(qn(a), qn(b)) : f === 't' ? Math.hypot(...a.map((v, i) => v - b[i])) / R : f === 's' ? Math.max(...a.map((v, i) => Math.abs(v - b[i]) / Math.max(1e-3, Math.abs(b[i])))) : Math.max(...a.map((v, i) => Math.abs(v - b[i]))); }
  const grade = (f, e) => { const [a, b] = LIMIT[kind(f)]; return e <= a ? 'AGREE' : e <= b ? 'NEAR' : 'FAR'; };
  /** Grade one peer over every object and field it can report. */
  function referee(doc, peer) {
    const out = { AGREE: 0, NEAR: 0, FAR: 0, unread: 0, worst: {}, bad: [] }, R = doc.radius;
    for (const o of doc.list()) {
      const got = peer.read(o.def); if (!got) { out.unread++; continue; }
      for (const f of FIELDS) {
        if (!got[f]) { out.unread++; continue; }
        const e = error(f, got[f], o[f], R), g = grade(f, e); out[g]++;
        if (!(f in out.worst) || e > out.worst[f].e) out.worst[f] = { e, def: o.def, g };
        if (g !== 'AGREE') out.bad.push({ def: o.def, f, e, g });
      }
    }
    out.bad.sort((a, b) => (a.g === b.g ? b.e - a.e : a.g === 'FAR' ? -1 : 1)); return out;
  }

  // ---- the bloom: the simulated Geometry Nodes tree --------------------------------------------------------------------
  const BLOOM = { count: 160, angle: 137.508, spread: 0.46, lift: 0.9, size: 0.62, twist: 35, wave: 0.35, hue: 0.04, metal: 0.35, rough: 0.34 };
  const RANGE = { count: [8, 300, 1], angle: [100, 170, 0.001], spread: [0.2, 0.9, 0.001], lift: [-1.5, 3, 0.01], size: [0.15, 1.4, 0.01], twist: [-180, 180, 1], wave: [0, 1.5, 0.01], hue: [0, 1, 0.001], metal: [0, 1, 0.01], rough: [0.04, 1, 0.01] };
  const hsv = (h, s, v) => { const f = (k) => { const x = (k + h * 6) % 6; return v - v * s * Math.max(0, Math.min(x, 4 - x, 1)); }; return [f(5), f(3), f(1)]; };
  function petal(P, i, time) {
    const N = P.count, u = i / Math.max(1, N - 1), a = i * P.angle * Math.PI / 180, r = P.spread * Math.sqrt(i + 0.5), y = P.lift * 3.2 * (1 - u) ** 1.5 + P.wave * Math.sin(time * 1.7 - r * 0.9) * (0.25 + 0.75 * u);
    const yaw = qaxis(0, 1, 0, -a + Math.PI / 2), tilt = qaxis(1, 0, 0, -(1.2 - 1.05 * u)), tw = qaxis(0, 1, 0, P.twist * u * Math.PI / 180), k = P.size * (0.55 + 0.75 * Math.sqrt(u));
    const h = (P.hue + 0.42 * u) % 1, glow = Math.max(0, 1 - u * 2.4) * 0.35;
    return { t: [r * Math.cos(a), y, r * Math.sin(a)], q: qn(qmul(qmul(yaw, tilt), tw)), s: [k * 0.8, k * 1.55, k * 0.8], base: hsv(h, 0.78 - 0.25 * u, 0.98), emit: hsv(h, 0.8, 1).map((c) => c * glow), mr: [P.metal, P.rough] };
  }
  const API = { FIELDS, WIDTH, X3D_NAME, CONFLICT_MS, Doc, Link, toX3D, fromX3D, toBlender, fromBlender, referee, error, grade, kind, same, petal, BLOOM, RANGE, PETAL, hsv, qmul, qaxis, qrot, qn, qdeg, toAxis, s2l, l2s, clamp };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else G.Core = API;
})(typeof window === 'undefined' ? globalThis : window);
