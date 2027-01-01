/* The week's works: real models from the project, with the motion their solver recorded. source/build_works.py made the files.
   A model arrives the way it was made: first the sparks of the record settle on its surface, then its parts fly in from the ground up, hot, and cool. */
export function makeWorks({ THREE, scene, S, cap, opts }) {
  const { TSL } = THREE, { Fn, attribute, uniform, vec2, vec3, vec4, float, cross, normalize, mix, smoothstep, pow, abs, exp, fract, dot, sin, texture, ivec2, varying, transformNormalToView, max, clamp } = TSL;
  const PW = 256, PH = Math.ceil(cap / PW), blank = (w, h) => { const t = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const tPose = texture(blank(2, 1)), tPt = texture(blank(PW, PH)), tCol = texture(blank(PW, PH));
  const uFr = uniform(new THREE.Vector3(0, 0, 0)), uPut = uniform(new THREE.Vector2(1, 0)), uAsm = uniform(0), uScan = uniform(-1), uUp = uniform(1);          // frame a, frame b, blend; scale and height; how far assembled
  const spin = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
  const poseOf = (bone) => { const y = bone.toInt(), a = uFr.x.toInt().mul(2), b = uFr.y.toInt().mul(2), qa = tPose.load(ivec2(a, y)), qb = tPose.load(ivec2(b, y)), ta = tPose.load(ivec2(a.add(1), y)), tb = tPose.load(ivec2(b.add(1), y)); return { q: normalize(mix(qa, qb, uFr.z)), t: mix(ta, tb, uFr.z) }; };
  const put = (p) => vec3(p.x.mul(uPut.x), p.y.mul(uPut.x).add(uPut.y), p.z.mul(uPut.x));
  const cell = (i) => { const f = float(i); return ivec2(f.mod(PW).toInt(), f.div(PW).floor().toInt()); };
  /* where spark i sits on the model, and the colour there */
  const place = (i) => { const p = tPt.load(cell(i)).toVar(), m = poseOf(p.w); return put(spin(m.q, p.xyz.mul(m.t.w)).add(m.t.xyz)); }, colour = (i) => tCol.load(cell(i));

  const shape = () => {                 // shared by the solid, the glass and the edges
    const P = attribute('aPos', 'vec4'), Q = attribute('aCtr', 'vec4'), m = poseOf(P.w), at = spin(m.q, P.xyz.mul(m.t.w)).add(m.t.xyz).toVar(), late = Q.y.div(uUp).mul(0.72).add(Q.w.mul(0.28)), x = clamp(uAsm.mul(1.75).sub(late).div(0.75), 0, 1).toVar(), e = x.mul(x).mul(float(3).sub(x.mul(2))).toVar();
    const out = normalize(vec3(Q.x, 0, Q.z).add(1e-4)).mul(0.55).add(vec3(0, 0.5, 0)).mul(pow(e.oneMinus(), 2)); return { p: put(Q.xyz.add(at.sub(Q.xyz).mul(e)).add(out)), q: m.q, e };
  };
  const solid = (glass) => {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, clearcoat: glass ? 1 : 0.35, clearcoatRoughness: 0.15, transparent: glass, depthWrite: !glass }), s = shape(), Nn = attribute('aNor', 'vec4'), C = attribute('aCol', 'vec4');
    m.positionNode = s.p; m.normalNode = normalize(transformNormalToView(varying(spin(s.q, Nn.xyz)))).mul(TSL.faceDirection);
    const c = varying(pow(C.rgb, vec3(2.2))), k = varying(Nn.w.mul(127)), metal = smoothstep(0.5, 0.6, k.mod(2)), glow = smoothstep(0.5, 0.6, k.div(2).floor().mod(2)), e = varying(s.e), y = varying(s.p.y);
    m.colorNode = c.mul(0.92).add(0.012); m.metalnessNode = metal.mul(0.72).add(0.06); m.roughnessNode = metal.mul(-0.16).add(glass ? 0.06 : 0.46);
    const scan = exp(abs(y.sub(uScan)).mul(-26)).mul(0.5).add(exp(abs(y.sub(uScan)).mul(-160)));
    m.emissiveNode = c.mul(glow).mul(0.9).add(vec3(1, 0.26, 0.05).mul(pow(e.oneMinus(), 0.8)).mul(2.6)).add(vec3(0.35, 0.8, 1).mul(scan).mul(0.32)); if (glass) m.opacityNode = float(0.3).add(pow(float(1).sub(abs(TSL.normalView.z)), 2).mul(0.5)).mul(e); return m;
  };
  const mats = { solid: solid(false), glass: solid(true), edge: (() => { const m = new THREE.LineBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), s = shape(), C = attribute('aCol', 'vec4'); m.positionNode = s.p; m.colorNode = varying(mix(pow(C.rgb, vec3(2.2)).mul(0.7), vec3(0.75, 0.55, 0.3), 0.35).mul(s.e.mul(0.34)).add(vec3(1, 0.4, 0.1).mul(s.e.mul(s.e.oneMinus())).mul(2))); m.opacityNode = float(1); return m; })() };

  const have = {}, st = { now: null, next: null, asm: 0, t: 0, wait: 0, list: [] };
  async function load(k) {
    if (have[k]) return have[k]; const get = (f) => fetch(f).then((r) => { if (!r.ok) throw Error(`${f}: HTTP ${r.status}`); return r; });
    return (have[k] = (async () => {
      const [info, buf] = await Promise.all([get(`works/${k}.json`).then((r) => r.json()), get(`works/${k}.bin`).then((r) => r.arrayBuffer())]), n = info.verts, dv = new DataView(buf), pos = new Float32Array(n * 4), ctr = new Float32Array(n * 4), nor = new Int8Array(n * 4), col = new Uint8Array(n * 4);
      const i16 = new Int16Array(buf, 0, n * 12), i8 = new Int8Array(buf, 0, n * 24), u8 = new Uint8Array(buf, 0, n * 24), hash = (a, b, c) => { const x = Math.sin(a * 12.99 + b * 78.23 + c * 37.7) * 43758.5; return x - Math.floor(x); };
      for (let i = 0; i < n; i++) { const a = i * 12, b = i * 24, o = i * 4, q = [i16[a + 8] / 16000, i16[a + 9] / 16000, i16[a + 10] / 16000]; pos.set([i16[a] / 32767 * info.scale, i16[a + 1] / 32767 * info.scale, i16[a + 2] / 32767 * info.scale, i16[a + 3]], o); nor.set([i8[b + 8], i8[b + 9], i8[b + 10], u8[b + 11]], o); col.set([u8[b + 12], u8[b + 13], u8[b + 14], 255], o); ctr.set([...q, hash(...q)], o); }
      let o = n * 24; const poses = new Float32Array(buf.slice(o, o += info.bones * info.frames * 32)), I = n < 65536 ? Uint16Array : Uint32Array, z = I.BYTES_PER_ELEMENT, tri = new I(buf.slice(o, o += info.tris * 3 * z)), edge = new I(buf.slice(o, o += info.edges * 2 * z));
      const pose = new THREE.DataTexture(poses, info.frames * 2, info.bones, THREE.RGBAFormat, THREE.FloatType); pose.needsUpdate = true;
      const mk = (index) => { const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(index, 1)); return g; }, A = { position: new THREE.BufferAttribute(new Float32Array(n * 3), 3), normal: new THREE.BufferAttribute(new Float32Array(n * 3), 3), aPos: new THREE.BufferAttribute(pos, 4), aNor: new THREE.BufferAttribute(nor, 4, true), aCol: new THREE.BufferAttribute(col, 4, true), aCtr: new THREE.BufferAttribute(ctr, 4) };
      const part = [[], []]; for (let i = 0; i < tri.length; i += 3) part[nor[tri[i] * 4 + 3] & 4 ? 1 : 0].push(tri[i], tri[i + 1], tri[i + 2]);
      const group = new THREE.Group(); [[part[0], mats.solid], [part[1], mats.glass]].forEach(([ix, m], j) => { if (!ix.length) return; const g = mk(new I(ix)); for (const a in A) g.setAttribute(a, A[a]); const x = new THREE.Mesh(g, m); x.frustumCulled = false; x.castShadow = !j; x.receiveShadow = !j; if (j) x.renderOrder = 3; group.add(x); });
      { const g = mk(edge); for (const a in A) g.setAttribute(a, A[a]); const x = new THREE.LineSegments(g, mats.edge); x.frustumCulled = false; group.add(x); } group.visible = false; scene.add(group);
      // sparks on the surface, evenly by area
      const pt = new Float32Array(PW * PH * 4), pc = new Float32Array(PW * PH * 4), cum = new Float64Array(tri.length / 3); let s = 0; const V = (i, k) => pos[i * 4 + k], ps = (b) => poses[b * info.frames * 8 + 7];
      for (let i = 0; i < cum.length; i++) { const a = tri[i * 3], b = tri[i * 3 + 1], c = tri[i * 3 + 2], u = [0, 1, 2].map((k) => V(b, k) - V(a, k)), v = [0, 1, 2].map((k) => V(c, k) - V(a, k)), q = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); s += q; cum[i] = s; }
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < PW * PH; i++) { const x = rnd() * s; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < x) lo = m + 1; else hi = m; } let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const T = [tri[lo * 3], tri[lo * 3 + 1], tri[lo * 3 + 2]], j = T[0] * 4; for (let k = 0; k < 3; k++) pt[i * 4 + k] = V(T[0], k) * (1 - u - v) + V(T[1], k) * u + V(T[2], k) * v + nor[j + k] / 127 * 0.003; pt[i * 4 + 3] = pos[j + 3]; for (let k = 0; k < 3; k++) pc[i * 4 + k] = Math.pow(col[j + k] / 255, 2.2); pc[i * 4 + 3] = 1; }
      const tex = (a) => { const t = new THREE.DataTexture(a, PW, PH, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
      const fit = Math.min(6.9 / Math.max(info.box[0], info.box[2], 0.72), 7.7 / info.height), y0 = Math.max(-4.55, -0.75 - fit * info.height / 2);
      return { k: fit, y0, info, group, pose, pt: tex(pt), pc: tex(pc), name: k };
    })());
  }
  function use(m) { for (const x of Object.values(st.shown || {})) x.group.visible = false; st.shown = { m }; tPose.value = m.pose; tPt.value = m.pt; tCol.value = m.pc; uPut.value.set(m.k, m.y0); uUp.value = Math.max(0.05, m.info.height); st.y0 = m.y0; st.top = m.y0 + m.k * m.info.height; }
  return { st, place, colour, load, mats, uAsm,
    /* show model k; the old one is taken apart first */
    async show(k, still) { st.want = k; const m = await load(k); if (st.want !== k) return; st.next = m; if (still || !st.now) { st.now = m; st.next = null; use(m); st.asm = 0; st.t = 0; st.wait = still ? 0 : 0.9; if (still) st.asm = 1; } },
    update(dt, on, still) {
      if (!st.now) return; dt *= st.pace || 1;
      if (st.next) { st.asm -= dt * 1.5; if (st.asm <= 0 || still) { st.now = st.next; st.next = null; use(st.now); st.asm = still ? 1 : 0; st.t = 0; st.wait = 1.15; } }
      else if ((st.wait -= dt) < 0 && on > 0.4) st.asm = Math.min(1, st.asm + dt * 0.42); if (on < 0.35) { st.asm = Math.max(0, st.asm - dt * 2); }
      if (still && on > 0.4) st.asm = 1; uAsm.value = st.asm; const i = st.now.info; if (st.asm > 0.02) st.t += dt * (i.speed || 1); const L = i.frames / i.fps, f = i.frames > 1 ? (i.once ? Math.min(st.t, L - 1.01 / i.fps) : st.t % L) * i.fps : 0, a = Math.floor(f) % i.frames, b = Math.min(i.frames - 1, a + 1); uFr.value.set(a, b, f - Math.floor(f));
      const s = (st.t - 3.2) % 7; uScan.value = st.asm > 0.98 && s > 0 && s < 2.4 ? st.y0 + (st.top - st.y0) * s / 2.4 : -99; st.now.group.visible = st.asm > 0.001 && on > 0.05;
    } };
}
