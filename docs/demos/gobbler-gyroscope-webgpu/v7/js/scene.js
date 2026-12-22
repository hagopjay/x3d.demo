/* The picture. three.js r188 WebGPURenderer: WebGPU where the browser offers it, the same node shaders as GLSL on WebGL2 where not.

   One curve drives everything. A wheel is a closed curve c(wheel, u), u in [0, 1) = the whole record from its first day to its last:
     3D  a flywheel in a nested gyroscope                      (weight k.x)
     4D  a fibre of the Hopf fibration of the 3-sphere, turned by a double rotation in 4-space and projected to 3D (k.y);
         any two of these circles are linked exactly once
     8D  the rose window: all wheels in one plane, round the 240 roots of E8 projected from eight dimensions (k.z)
   Rims, day bars, sparks and comets all sit on c, so they follow it between the three. */
import * as THREE from '../vendor/three-r188.min.js';
const { TSL, bloom, OrbitControls } = THREE;
const { Fn, attribute, uniform, uniformArray, vec2, vec3, vec4, float, sin, cos, cross, normalize, mix, smoothstep, step, fract, exp, pow, abs, max, min, clamp, length, dot,
  cameraProjectionMatrix, cameraViewMatrix, positionGeometry, varying, transformNormalToView, pass, uv, mx_noise_float, positionWorld, atan } = TSL;

const TAU = Math.PI * 2, S3D = 1.78;

export async function makeScene(canvas, rec, opts = {}) {
  const { meta, commits, merges, D, days } = rec;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: !!opts.webgl, powerPreference: 'high-performance' });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  camera.position.set(5.1, 4.9, 17.1);
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.35; controls.minDistance = 5; controls.maxDistance = 40; controls.enablePan = false;

  // ---- wheels: heavier record, larger wheel
  const order = [...Array(D).keys()].sort((a, b) => rec.byDomain[a].commits - rec.byDomain[b].commits), rank = []; order.forEach((d, i) => { rank[d] = i; });
  const maxC = Math.max(...rec.byDomain.map((b) => b.commits)), W = [];
  for (let d = 0; d < D; d++) {
    const r = rank[d], a = r * 2.39996, tilt = 0.35 + 1.05 * ((r * 0.618) % 1);
    W.push({ d, R: 2.15 + 3.05 * r / (D - 1), axis: new THREE.Vector3(Math.sin(tilt) * Math.cos(a), Math.cos(tilt) * 0.55 + 0.1, Math.sin(tilt) * Math.sin(a)).normalize(), tilt, az: a,
      spin: r * 0.7, prec: a, nut: r, eta: 0.16 + 0.78 * r / (D - 1), xi: r * 2.39996, mass: Math.sqrt(rec.byDomain[d].commits / maxC), color: new THREE.Color(meta.domains[d].color), focus: 1, q: new THREE.Quaternion(), w: 0 });
  }
  const uQ = uniformArray(W.map(() => new THREE.Vector4(0, 0, 0, 1))), uA = uniformArray(W.map((w) => new THREE.Vector4(w.R, w.spin, w.eta, w.xi)));
  const uC = uniformArray(W.map((w) => new THREE.Vector4(w.color.r, w.color.g, w.color.b, 1))), uE = uniformArray(W.map((w) => new THREE.Vector4(w.mass, 0, 0, 0)));
  const uK = uniform(new THREE.Vector3(1, 0, 0)), uP = uniform(0), uT = uniform(0), u4 = uniform(new THREE.Vector2()), uPulse = uniform(0), uSpark = uniform(1), uPR = uniform(1);

  const curve = Fn(([iw, u]) => {
    const A = uA.element(iw), q = uQ.element(iw), th = u.mul(TAU).add(A.y).toVar();
    const flat = vec3(cos(th).mul(A.x), 0, sin(th).mul(A.x)).toVar();
    const p3 = flat.add(cross(q.xyz, cross(q.xyz, flat).add(flat.mul(q.w))).mul(2));
    // Hopf fibre: (cos eta e^{i(th+xi)}, sin eta e^{i th}), then a turn in the x-w and y-z planes, then stereographic projection (exact, so the links are real)
    const ce = cos(A.z), se = sin(A.z), x = ce.mul(cos(th.add(A.w))), y = ce.mul(sin(th.add(A.w))), z = se.mul(cos(th)), w = se.mul(sin(th));
    const ca = cos(u4.x), sa = sin(u4.x), cb = cos(u4.y), sb = sin(u4.y);
    const x2 = x.mul(ca).sub(w.mul(sa)), w2 = x.mul(sa).add(w.mul(ca)), y2 = y.mul(cb).sub(z.mul(sb)), z2 = y.mul(sb).add(z.mul(cb));
    const p4 = vec3(x2, y2, z2).mul(float(S3D).div(float(1).sub(w2)));
    const p8 = vec3(cos(th), sin(th), 0).mul(A.x.mul(0.62).add(1.62));
    return p3.mul(uK.x).add(p4.mul(uK.y)).add(p8.mul(uK.z));
  });
  const E = 0.012;
  const frame = (iw, u) => {   // point, outward normal of the circle (from its curvature), axis
    const a = curve(iw, u).toVar(), b = curve(iw, u.add(E)).toVar(), c = curve(iw, u.sub(E)).toVar();
    const t = normalize(b.sub(c)).toVar(), n0 = a.mul(2).sub(b).sub(c), n = normalize(n0.sub(t.mul(dot(n0, t)))).toVar();
    return { p: a, n, b: cross(t, n), t };
  };

  // ---- night: a sky with a faint band, and stars
  const env = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
  {
    const add = (c, i, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    es.background = new THREE.Color('#05090d');
    add('#ffe2a8', 16, 0, 9, 1, 7, 2.2); add('#9fd4ff', 7, -9, 2, 4, 2, 9); add('#ffb46a', 8, 9, 1, -4, 2, 8); add('#ff5a4a', 4, 2, -8, 5, 9, 1.4); add('#d8ecff', 6, 3, 3, 9, 1.2, 6);
    scene.environment = env.fromScene(es, 0.03).texture; scene.environmentIntensity = 0.5;
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
    const d = normalize(positionWorld), n = mx_noise_float(d.mul(2.3).add(4)).mul(0.5).add(0.5), n2 = mx_noise_float(d.mul(7).add(vec3(n.mul(2), 0, 9))).mul(0.5).add(0.5);
    const band = exp(abs(dot(d, normalize(vec3(0.35, 0.8, -0.3)))).mul(-3.2)), dust = pow(n.mul(n2), 1.6);
    m.colorNode = mix(vec3(0.0022, 0.0055, 0.0085), vec3(0.004, 0.012, 0.017), smoothstep(-0.7, 0.9, d.y)).add(mix(vec3(0.02, 0.05, 0.06), vec3(0.09, 0.028, 0.03), n2).mul(band).mul(dust).mul(1.5));
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 48, 24), m); sky.frustumCulled = false; scene.add(sky);
  }
  const key = new THREE.PointLight('#ffc67a', 14, 0, 1.7); scene.add(key);
  scene.add(new THREE.HemisphereLight('#a8d4ff', '#2a0d0a', 0.35));

  // ---- shared: instanced billboards. `place` returns { p: world position, s: size, c: rgb }
  const additive = (m) => { m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.fog = false; return m; };
  const quad = new THREE.PlaneGeometry(2, 2);
  function billboards(n, attrs, place, shape) {
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.instanceCount = n;
    for (const [k, arr, sz] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, sz));
    const m = additive(new THREE.MeshBasicNodeMaterial()), o = place(), v = cameraViewMatrix.mul(vec4(o.p, 1)).toVar();
    m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xyz.add(vec3(positionGeometry.xy.mul(o.s), 0)), 1));
    const d = length(uv().sub(0.5).mul(2)), body = shape ? shape(uv().sub(0.5).mul(2)) : exp(d.mul(d).mul(-5)).mul(smoothstep(1, 0.7, d));
    m.colorNode = varying(o.c).mul(body); m.opacityNode = float(1);
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh); return mesh;
  }
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };       // placement jitter only
  {
    const n = 2600, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const z = rnd() * 2 - 1, t = rnd() * TAU, r = Math.sqrt(1 - z * z); a.set([r * Math.cos(t) * 70, z * 70, r * Math.sin(t) * 70, rnd()], i * 4); }
    billboards(n, [['aS', a, 4]], () => { const s = attribute('aS', 'vec4'), b = pow(s.w, 9).mul(5).add(0.18), tw = sin(uT.mul(s.w.mul(2).add(0.6)).add(s.w.mul(90))).mul(0.25).add(0.75);
      return { p: s.xyz, s: s.w.mul(0.05).add(0.06).add(b.mul(0.02)), c: mix(vec3(0.6, 0.8, 1), vec3(1, 0.86, 0.62), fract(s.w.mul(17))).mul(b).mul(tw) }; });
  }

  // ---- rims: machined metal, a bevelled section swept along the curve; engraved with every day of the record
  const seg = opts.low ? 180 : 288, prof = [[1, .55], [.62, 1], [-.62, 1], [-1, .55], [-1, -.55], [-.62, -1], [.62, -1], [1, -.55]], sides = prof.length;
  {
    const U = [], P = [], N = [], I = [], ix = [];
    for (let d = 0; d < D; d++) for (let f = 0; f < sides; f++) {
      const a = prof[f], b = prof[(f + 1) % sides], n = new THREE.Vector2(b[1] - a[1], a[0] - b[0]).normalize().multiplyScalar(-1), base = U.length;
      for (let s = 0; s <= seg; s++) for (const e of [a, b]) { U.push(s / seg); P.push(e[0], e[1]); N.push(n.x, n.y); I.push(d); }
      for (let s = 0; s < seg; s++) { const k = base + s * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(U.length * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(U.length * 3).fill(1), 3));
    for (const [k, a, n] of [['aU', U, 1], ['aP', P, 2], ['aN', N, 2], ['aW', I, 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: 1, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.15 });
    const iw = attribute('aW', 'float').toInt(), u = attribute('aU', 'float'), P2 = attribute('aP', 'vec2'), N2 = attribute('aN', 'vec2');
    const mass = uE.element(iw).x;
    m.positionNode = Fn(() => { const f = frame(iw, u); return f.p.add(f.n.mul(P2.x.mul(0.032))).add(f.b.mul(P2.y.mul(mass.mul(0.1).add(0.028)))); })();
    m.normalNode = normalize(transformNormalToView(varying(Fn(() => { const f = frame(iw, u); return f.n.mul(N2.x).add(f.b.mul(N2.y)); })())));
    const C = varying(uC.element(iw)), En = varying(uE.element(iw).y), vU = varying(u), vP = varying(P2), vN = varying(N2);
    m.colorNode = mix(vec3(0.62, 0.5, 0.34), C.rgb, 0.6).mul(C.w.mul(0.75).add(0.25));
    const day = fract(vU.mul(days)), tick = smoothstep(0.1, 0.02, abs(day.sub(0.5))), week = smoothstep(0.05, 0.015, abs(fract(vU.mul(days / 7)).sub(0.5)));
    const face = step(0.9, abs(vN.x)), past = smoothstep(0.0, 0.002, uP.sub(vU)), head = exp(uP.sub(vU).max(0).mul(-26)).mul(past);
    const line = smoothstep(0.16, 0.0, abs(vP.y).sub(0.0)).mul(face);
    const engr = face.mul(tick.mul(0.35).add(week.mul(0.9))).mul(step(abs(vP.y), 0.54));
    m.emissiveNode = C.rgb.mul(C.w).mul(engr.mul(past.mul(0.85).add(0.08)).add(line.mul(past).mul(En.mul(2.2).add(0.35))).add(head.mul(1.7)));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh);
  }

  // ---- day bars: commits on that wheel on that day, standing on the rim
  {
    const a = []; for (let d = 0; d < D; d++) for (let k = 0; k < days; k++) if (rec.perDay[d][k]) a.push(d, (k + 0.5) / days, Math.sqrt(rec.perDay[d][k]) * 0.082, rec.perDay[d][k]);
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1); g.index = box.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, box.attributes[k]);
    g.instanceCount = a.length / 4; g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(a), 4));
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.75, roughness: 0.3 }), B = attribute('aB', 'vec4'), iw = B.x.toInt(), up = smoothstep(0, 0.012, uP.sub(B.y)), h = B.z.mul(up).add(0.0005);
    m.positionNode = Fn(() => { const f = frame(iw, B.y); return f.p.add(f.n.mul(positionGeometry.y.add(0.5).mul(h).add(0.032))).add(f.t.mul(positionGeometry.x.mul(0.05))).add(f.b.mul(positionGeometry.z.mul(uE.element(iw).x.mul(0.1).add(0.03)))); })();
    m.normalNode = normalize(transformNormalToView(varying(Fn(() => { const f = frame(iw, B.y), n = attribute('normal', 'vec3'); return f.n.mul(n.y).add(f.t.mul(n.x)).add(f.b.mul(n.z)); })())));
    const C = varying(uC.element(iw)), y = varying(positionGeometry.y.add(0.5)), hot = varying(exp(uP.sub(B.y).max(0).mul(-40)));
    m.colorNode = C.rgb.mul(0.8); m.emissiveNode = C.rgb.mul(C.w).mul(pow(y, 3).mul(1.5).add(0.12).add(hot.mul(2.5)));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh);
  }

  // ---- sparks: one per file change. A commit is a plume; its height is how many files it touched
  const total = rec.files, sp = new Float32Array(total * 4), sq = new Float32Array(total * 2); let ns = 0;
  {
    const span = rec.t1 - rec.t0, ix = [...Array(total).keys()]; for (let i = total - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }  // shuffled, so a lower quality setting thins evenly
    for (const [t, d, n, fix] of commits) for (let k = 0; k < n; k++) { const j = ix[ns++]; sp.set([d, (t - rec.t0) / span, (k + 1) / (n + 1), rnd()], j * 4); sq.set([Math.log2(n + 1), fix], j * 2); }
  }
  const sparks = billboards(total, [['aS', sp, 4], ['aQ', sq, 2]], () => {
    const s = attribute('aS', 'vec4'), q = attribute('aQ', 'vec2'), iw = s.x.toInt(), age = uP.sub(s.y).toVar(), born = step(0, age).toVar(), r = fract(s.w.mul(91.7)).toVar(), r2 = fract(s.w.mul(37.3)).toVar();
    const f = frame(iw, s.y.add(r.sub(0.5).mul(0.0035)));
    const h = s.z.mul(q.x).mul(0.115), sway = sin(uT.mul(r.mul(1.4).add(0.5)).add(s.w.mul(60))).mul(h).mul(0.16);
    const ang = s.w.mul(TAU * 13), rad = float(0.02).add(h.mul(0.2)).mul(r2.sqrt());
    const home = f.p.add(f.n.mul(h.add(0.1))).add(f.t.mul(cos(ang).mul(rad).add(sway))).add(f.b.mul(sin(ang).mul(rad).add(sway.mul(0.5)))).toVar();
    const fly = smoothstep(0, 0.011, age), swirl = float(1).sub(fly).mul(3);                        // born in the star, thrown to its day
    const p = mix(vec3(home.x.mul(cos(swirl)).sub(home.z.mul(sin(swirl))), home.y, home.x.mul(sin(swirl)).add(home.z.mul(cos(swirl)))).mul(0.12), home, fly);
    const fresh = exp(age.max(0).mul(-55)), C = uC.element(iw), tw = sin(uT.mul(r2.mul(3).add(1)).add(s.w.mul(200))).mul(0.3).add(0.7);
    const col = mix(mix(C.rgb, vec3(1, 0.93, 0.78), s.z.oneMinus().mul(0.35)), vec3(1, 0.16, 0.1), q.y.mul(0.85));
    return { p, s: born.mul(r.mul(0.016).add(0.016).add(fresh.mul(0.022))).mul(uSpark), c: col.mul(C.w).mul(tw.mul(0.8).add(fresh.mul(1.6))).mul(born) };
  });

  // ---- comets: one per merged pull request, from its wheel into the star
  {
    const T = 9, a = new Float32Array(merges.length * T * 4); let k = 0; for (const [t, d] of merges) for (let j = 0; j < T; j++) a.set([d, (t - rec.t0) / (rec.t1 - rec.t0), j / T, rnd()], 4 * k++);
    billboards(merges.length * T, [['aS', a, 4]], () => {
      const s = attribute('aS', 'vec4'), iw = s.x.toInt(), x = uP.sub(s.y).div(0.014).sub(s.z.mul(0.2)).toVar(), on = step(0, x).mul(step(x, 1)), e = x.clamp(0, 1).toVar();
      const a0 = curve(iw, s.y), lift = normalize(cross(a0, vec3(0.3, 1, 0.2))).mul(sin(e.mul(Math.PI)).mul(1.3));
      return { p: mix(a0, vec3(0), e.mul(e)).add(lift.mul(uK.x.add(uK.y).mul(0.8).add(0.2))), s: on.mul(float(0.042).mul(float(1).sub(s.z.mul(0.75)))), c: mix(vec3(1, 0.95, 0.85), uC.element(iw).rgb, s.z).mul(on).mul(smoothstep(1, 0.82, e)).mul(float(1.5).mul(s.z.oneMinus())) };
    });
  }

  // ---- the star at the centre: a 24-cell, the regular solid that exists only in four dimensions. One corner per hour of the day (UTC)
  const V24 = []; for (let k = 0; k < 4; k++) for (const s of [1, -1]) { const v = [0, 0, 0, 0]; v[k] = s; V24.push(v); }
  for (let b = 0; b < 16; b++) V24.push([0, 1, 2, 3].map((k) => (b >> k & 1 ? 0.5 : -0.5)));
  const E24 = []; for (let i = 0; i < 24; i++) for (let j = i + 1; j < 24; j++) if (Math.abs(V24[i].reduce((s, x, k) => s + x * V24[j][k], 0) - 0.5) < 1e-6) E24.push([i, j]);
  const strut = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1), new THREE.MeshStandardNodeMaterial({ color: '#c79a4a', metalness: 1, roughness: 0.2, emissive: '#ffb648', emissiveIntensity: 0.3 }), E24.length);
  const corner = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicNodeMaterial(), 24), maxH = Math.max(...rec.hours);
  for (let i = 0; i < 24; i++) corner.setColorAt(i, new THREE.Color('#ff7a3a').lerp(new THREE.Color('#fff0c8'), rec.hours[i] / maxH).multiplyScalar(0.15 + 0.95 * rec.hours[i] / maxH));
  strut.frustumCulled = corner.frustumCulled = false; scene.add(strut, corner);
  const v3 = V24.map(() => new THREE.Vector3()), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), dv = new THREE.Vector3(), mid = new THREE.Vector3(), sc = new THREE.Vector3();
  function cell24(t, size) {
    const a = t * 0.31, b = t * 0.19, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    V24.forEach(([x, y, z, w], i) => { const x2 = x * ca - w * sa, w2 = x * sa + w * ca, y2 = y * cb - z * sb, z2 = y * sb + z * cb, k = size * 1.5 / (2.1 - w2); v3[i].set(x2 * k, y2 * k, z2 * k);
      const s = (0.018 + 0.03 * rec.hours[i] / maxH) * k * 0.9; corner.setMatrixAt(i, M.makeScale(s, s, s).setPosition(v3[i])); });
    E24.forEach(([i, j], n) => { dv.subVectors(v3[j], v3[i]); const l = dv.length(); mid.addVectors(v3[i], v3[j]).multiplyScalar(0.5); strut.setMatrixAt(n, M.compose(mid, Q.setFromUnitVectors(UP, dv.divideScalar(l)), sc.set(0.0085, l, 0.0085))); });
    strut.instanceMatrix.needsUpdate = corner.instanceMatrix.needsUpdate = true;
  }
  // its light: eight rays, brighter with every merge
  const flare = billboards(1, [['aS', new Float32Array(4), 4]], () => ({ p: normalize(TSL.cameraPosition).mul(-1.5).add(attribute('aS', 'vec4').xyz), s: uPulse.mul(0.35).add(3.1).add(uK.z.mul(1.6)), c: vec3(1, 0.72, 0.36).mul(uPulse.mul(0.2).add(0.6)) }), (q) => {
    const x = abs(q.x).toVar(), y = abs(q.y).toVar(), r = length(q).toVar(), fade = smoothstep(1, 0.1, r), dx = abs(x.sub(y)).mul(0.7071);
    const ray = exp(x.mul(-120)).add(exp(y.mul(-120))).mul(pow(fade, 2.2)).mul(0.85).add(exp(dx.mul(-150)).mul(pow(smoothstep(0.55, 0, r), 2)).mul(0.6));
    return ray.add(exp(r.mul(-22)).mul(0.5)).add(exp(r.mul(-7)).mul(0.07)).mul(fade);
  });
  flare.renderOrder = 5;

  // ---- the Gobbler: the glass mascot's own X3D faces and points (x3d.gobbler), standing in the star
  const bird = new THREE.Group(); scene.add(bird);
  (async () => {
    const [buf, info] = await Promise.all([fetch('bird/gobbler.bin').then((r) => r.arrayBuffer()), fetch('bird/gobbler.json').then((r) => r.json())]);
    const nT = info.triangle_vertices, i16 = new Int16Array(buf), u8 = new Uint8Array(buf), i8 = new Int8Array(buf), all = buf.byteLength / 16, nP = all - nT;
    const p = new Float32Array(nT * 3), c = new Float32Array(nT * 3), n = new Float32Array(nT * 3), a = new Float32Array(nP * 4), b = new Float32Array(nP * 4), lin = (x) => Math.pow(x / 255, 2.2);
    for (let i = 0; i < all; i++) {
      const x = i16[i * 8] / 2000, y = i16[i * 8 + 1] / 2000 - 5.2, z = i16[i * 8 + 2] / 2000, o = i * 16;
      if (i < nT) { p.set([x, y, z], i * 3); c.set([lin(u8[o + 8]), lin(u8[o + 9]), lin(u8[o + 10])], i * 3); n.set([i8[o + 12] / 127, i8[o + 13] / 127, i8[o + 14] / 127], i * 3); }
      else { const k = i - nT; a.set([x, y, z, u8[o + 11] / 255], k * 4); b.set([lin(u8[o + 8]), lin(u8[o + 9]), lin(u8[o + 10]), i16[i * 8 + 3]], k * 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    // cut glass, shaded in view space: a warm key from upper left, a cool fill, bright grazing edges
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.93 }), nv = TSL.normalView, vd = TSL.positionViewDirection, al = attribute('color', 'vec3');
    const facing = abs(dot(nv, vd)), rim = pow(float(1).sub(facing), 2.4), kl = normalize(vec3(-0.5, 0.7, 0.55)), df = dot(nv, kl).mul(0.5).add(0.5), hl = pow(abs(dot(nv, normalize(kl.add(vd)))), 48);
    m.colorNode = al.mul(vec3(1.25, 1.08, 0.86).mul(df.mul(df)).add(vec3(0.1, 0.16, 0.22))).add(al.mul(rim).mul(uPulse.mul(0.25).add(1.1))).add(vec3(1, 0.93, 0.8).mul(hl.mul(0.55)));
    bird.add(new THREE.Mesh(g, m));
    const uB = uniform(new THREE.Matrix4()); bird.userData.u = uB;
    billboards(nP, [['aS', a, 4], ['aQ', b, 4]], () => { const s = attribute('aS', 'vec4'), q = attribute('aQ', 'vec4'), gem = step(3.5, q.w).mul(step(q.w, 4.5));
      return { p: uB.mul(vec4(s.xyz, 1)).xyz, s: gem.mul(0.006).add(0.0065), c: q.xyz.mul(gem.mul(1.1).add(0.35)).mul(sin(uT.mul(s.w.mul(3).add(1)).add(s.w.mul(40))).mul(0.3).add(0.7)) }; });
  })().catch((e) => console.warn('[gobbler]', e));

  // ---- E8: 240 roots projected from eight dimensions on their Coxeter plane. In time order, each root is 1/240 of the record
  const e8 = buildE8(rec.slots);
  const e8pos = (r, s) => { const a = uT.mul(0.21), z = r.z.mul(cos(a)).add(r.w.mul(sin(a))), k = uK.z.mul(s); return vec3(r.x, r.y, z.mul(0.14)).mul(k); };
  const E8S = 1.92;
  {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(e8.lines.length / 4 * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(e8.lines, 4)); g.setAttribute('aH', new THREE.BufferAttribute(e8.heat, 2));
    const m = additive(new THREE.LineBasicNodeMaterial()), r = attribute('aR', 'vec4'), h = attribute('aH', 'vec2');
    m.positionNode = e8pos(r, E8S); m.colorNode = varying(mix(vec3(0.5, 0.2, 0.06), vec3(1, 0.86, 0.55), h.x).mul(h.x.mul(0.42).add(0.03).mul(opts.low ? 0.45 : 1)).mul(step(h.y, uP).mul(0.9).add(0.1)).mul(uK.z)); m.opacityNode = float(1);
    const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l); e8.mesh = l;
    e8.dots = billboards(240, [['aR', e8.roots, 4], ['aH', e8.info, 2]], () => { const r = attribute('aR', 'vec4'), h = attribute('aH', 'vec2'), on = step(h.y, uP), hot = exp(uP.sub(h.y).max(0).mul(-45)).mul(on);
      return { p: e8pos(r, E8S), s: h.x.mul(0.075).add(0.028).add(hot.mul(0.07)).mul(uK.z), c: mix(vec3(1, 0.42, 0.16), vec3(1, 0.95, 0.8), h.x).mul(h.x.mul(2.4).add(0.12).mul(on).add(0.05).add(hot.mul(3))) }; });
  }

  // ---- picture finishing
  const pipe = new THREE.RenderPipeline(renderer), sp0 = pass(scene, camera), col = sp0.getTextureNode('output'), glow = bloom(col, 0.26, 0.42, 0.85);
  { const d = length(uv().sub(0.5).mul(vec2(1.15, 1))), v = smoothstep(0.95, 0.25, d).mul(0.72).add(0.28); pipe.outputNode = vec4(col.rgb.add(glow.rgb).mul(v), 1); }

  // ---- state and motion
  const st = { mode: 3, k: new THREE.Vector3(1, 0, 0), a4: 0, b4: 0, time: 0, pulse: 0, lastMerge: 0, focus: -1, dpr: Math.min(2, window.devicePixelRatio || 1), sparks: total };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
  const target = { 3: new THREE.Vector3(1, 0, 0), 4: new THREE.Vector3(0, 1, 0), 8: new THREE.Vector3(0, 0, 1) };
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setPixelRatio(st.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; const fit = Math.max(1, 1.28 / camera.aspect); camera.fov = 2 * Math.atan(Math.tan(18 * Math.PI / 180) * fit) * 180 / Math.PI; camera.updateProjectionMatrix(); }
  function wheelPoint(d, u, out) {     // the same curve on the CPU, for labels
    const w = W[d], th = u * TAU + w.spin, k = st.k; out.set(Math.cos(th) * w.R, 0, Math.sin(th) * w.R).applyQuaternion(w.q).multiplyScalar(k.x);
    const ce = Math.cos(w.eta), se = Math.sin(w.eta), x = ce * Math.cos(th + w.xi), y = ce * Math.sin(th + w.xi), z = se * Math.cos(th), v = se * Math.sin(th), ca = Math.cos(st.a4), sa = Math.sin(st.a4), cb = Math.cos(st.b4), sb = Math.sin(st.b4), s = S3D / (1 - (x * sa + v * ca)) * k.y, R8 = (w.R * 0.62 + 1.62) * k.z;
    out.x += (x * ca - v * sa) * s + Math.cos(th) * R8; out.y += (y * cb - z * sb) * s + Math.sin(th) * R8; out.z += (y * sb + z * cb) * s; return out;
  }
  function update(dt, t, still) {     // t: seconds since 1970 on the record's clock
    st.time += dt; uT.value = st.time; uP.value = (t - rec.t0) / (rec.t1 - rec.t0);
    const tk = target[st.mode], e = still ? 1 : 1 - Math.exp(-dt * 1.7); st.k.lerp(tk, e); uK.value.copy(st.k);
    st.a4 = 0.1 * Math.sin(st.time * 0.21); st.b4 += dt * 0.12; u4.value.set(st.a4, st.b4);
    for (const w of W) {
      // a real gyroscope's rule of thumb: the faster it spins, the slower it precesses and the steadier it stands
      const mom = rec.spin(w.d, t) / rec.maxSpin, om = 0.05 + 1.15 * Math.sqrt(mom); w.w += (om - w.w) * Math.min(1, still ? 1 : dt * 2.5); w.mom = mom;
      w.spin += dt * w.w * (w.d % 2 ? 1 : -1); w.prec += dt * 0.03 / (0.15 + w.w); w.nut += dt * 1.7; w.xi += dt * 0.05 * (0.4 + w.w);
      const wob = 0.16 * Math.exp(-w.w * 4.5) * Math.sin(w.nut);
      ax.set(Math.cos(w.az), 0, Math.sin(w.az)); qa.setFromAxisAngle(UP, w.prec * 0.6); qb.setFromAxisAngle(ax, w.tilt + wob); w.q.multiplyQuaternions(qa, qb);
      const f = st.focus < 0 ? 1 : st.focus === w.d ? 1.5 : 0.1; w.focus += (f - w.focus) * (still ? 1 : Math.min(1, dt * 6));
      uQ.array[w.d].set(w.q.x, w.q.y, w.q.z, w.q.w); uA.array[w.d].set(w.R, w.spin, w.eta, w.xi); uC.array[w.d].w = w.focus; uE.array[w.d].y = Math.sqrt(mom);
    }
    const m = rec.at(t).merges; if (m > st.lastMerge) st.pulse = Math.min(3, st.pulse + 0.35 * (m - st.lastMerge)); st.lastMerge = m; st.pulse *= Math.exp(-dt * 1.6); uPulse.value = st.pulse;
    key.intensity = 13 + 9 * st.pulse;
    cell24(st.time, 1.62 + 0.1 * st.k.z - 0.42 * st.k.y);
    const s8 = 1 - 0.45 * st.k.z; bird.scale.setScalar(0.128 * s8); bird.position.set(0, -0.06, 0); bird.rotation.y = Math.atan2(camera.position.x, camera.position.z) + 0.35 * Math.sin(st.time * 0.25); bird.updateMatrixWorld(); if (bird.userData.u) bird.userData.u.value.copy(bird.matrixWorld);
    e8.mesh.visible = e8.dots.visible = st.k.z > 0.01;
    controls.update(dt);
  }
  const face = () => { const d = camera.position.length(), to = new THREE.Vector3(...{ 3: [0.29, 0.28, 0.95], 4: [0.12, 0.5, 0.86], 8: [0.05, 0.05, 1] }[st.mode]).normalize().multiplyScalar(d); st.camTo = to; };
  return { THREE, renderer, backend, scene, camera, controls, st, W, total, resize, update, wheelPoint,
    render: () => pipe.render(),
    setMode(m) { st.mode = m; controls.autoRotate = m !== 8 && !opts.calm; face(); },
    glide(dt) { if (!st.camTo) return; const r = camera.position.length(); camera.position.lerp(st.camTo, 1 - Math.exp(-dt * 2)).setLength(r); if (camera.position.distanceTo(st.camTo) < 0.05) st.camTo = null; },
    setSparks(f) { st.sparks = Math.round(total * f); sparks.geometry.instanceCount = st.sparks; uSpark.value = f < 1 ? Math.min(1.5, 1 / Math.sqrt(f)) : 1; } };
}

function buildE8(slots) {
  const roots = []; for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) for (const a of [1, -1]) for (const b of [1, -1]) { const v = Array(8).fill(0); v[i] = a; v[j] = b; roots.push(v); }
  for (let m = 0; m < 256; m++) { let s = 0; for (let k = 0; k < 8; k++) s += m >> k & 1; if (s % 2 === 0) roots.push([...Array(8).keys()].map((k) => (m >> k & 1 ? -0.5 : 0.5))); }
  const dot8 = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0), h = 0.5;
  const simple = [[h, -h, -h, -h, -h, -h, -h, h], [1, 1, 0, 0, 0, 0, 0, 0], [-1, 1, 0, 0, 0, 0, 0, 0], [0, -1, 1, 0, 0, 0, 0, 0], [0, 0, -1, 1, 0, 0, 0, 0], [0, 0, 0, -1, 1, 0, 0, 0], [0, 0, 0, 0, -1, 1, 0, 0], [0, 0, 0, 0, 0, -1, 1, 0]];
  const cox = (v) => simple.reduce((x, r) => { const k = dot8(x, r); return x.map((y, i) => y - k * r[i]); }, v);         // the Coxeter element, of order 30
  const plane = (m) => { const u = Array(8).fill(0), w = Array(8).fill(0); let x = [1, 0.3, -0.2, 0.5, 0.1, -0.7, 0.4, 0.9]; for (let k = 0; k < 30; k++) { const c = Math.cos(2 * Math.PI * m * k / 30), s = Math.sin(2 * Math.PI * m * k / 30); x.forEach((y, i) => { u[i] += c * y; w[i] += s * y; }); x = cox(x); } const nu = Math.sqrt(dot8(u, u)); const kk = dot8(u, w) / (nu * nu); const w2 = w.map((y, i) => y - kk * u[i]), nw = Math.sqrt(dot8(w2, w2)); return [u.map((y) => y / nu), w2.map((y) => y / nw)]; };
  const [a, b] = plane(1), [c, d] = plane(7), P = roots.map((r) => [dot8(r, a), dot8(r, b), dot8(r, c), dot8(r, d)]);
  // time order: ring by ring from the centre out, clockwise from the top
  const idx = P.map((p, i) => ({ i, r: Math.round(Math.hypot(p[0], p[1]) * 1000), th: (Math.atan2(p[0], p[1]) + 2 * Math.PI) % (2 * Math.PI) })).sort((x, y) => x.r - y.r || x.th - y.th), slot = []; idx.forEach((x, k) => { slot[x.i] = k; });
  const mx = Math.max(...slots), rootsA = new Float32Array(960), info = new Float32Array(480);
  P.forEach((p, i) => { rootsA.set(p, i * 4); info.set([Math.sqrt(slots[slot[i]] / mx), slot[i] / 240], i * 2); });
  const lines = [], heat = []; for (let i = 0; i < 240; i++) for (let j = i + 1; j < 240; j++) if (Math.abs(dot8(roots[i], roots[j]) - 1) < 1e-6) { const q = Math.sqrt(info[i * 2] * info[j * 2]), t = Math.max(info[i * 2 + 1], info[j * 2 + 1]); lines.push(...P[i], ...P[j]); heat.push(q, t, q, t); }
  return { roots: rootsA, info, lines: new Float32Array(lines), heat: new Float32Array(heat), rings: new Set(idx.map((x) => x.r)).size, edges: lines.length / 8 };
}
export { buildE8 };
