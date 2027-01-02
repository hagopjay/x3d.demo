/* The picture. three.js r188 WebGPURenderer: WebGPU where the browser offers it, the same node shaders as GLSL on WebGL2 where not.

   One curve drives everything. A wheel is a closed curve c(wheel, u), u in [0, 1) = the whole record from its first day to its last:
     3D    a flywheel in a nested gyroscope                    (weight k.x)
     4D    a fibre of the Hopf fibration of the 3-sphere, turned by a double rotation in 4-space and projected to 3D (k.y);
           any two of these circles are linked exactly once
     8D    the rose window: all wheels in one plane, round the 240 roots of E8 projected from eight dimensions (k.z)
     24D   the same window, round the 196,560 shortest vectors of the Leech lattice (k.z again, with another centre)
     25th  the tiers of a Christmas tree (k.w)
     stage flat rings on the ice (h), round the flame graph (flame.js), the week's models (works.js) or the cameras of what comes next (splats.js)
   Rims, day bars, sparks, threads and comets all sit on c, so they follow it between all of them. The sparks are integrated on the GPU: each has a
   position and a velocity and is pulled to its place on c by a spring, so it keeps its momentum when the wheels move. */
import * as THREE from '../vendor/three-r188.min.js';
import { buildLeech } from './leech.js';
import { makeFlame } from './flame.js';
import { makeWorks } from './works.js';
import { makeSplats } from './splats.js';
import { makeWorld } from './world.js';
import { makeTurns } from './turns.js';
import { makeFireworks } from './fireworks.js';
const { TSL, bloom, OrbitControls } = THREE;
const { Fn, attribute, uniform, uniformArray, vec2, vec3, vec4, float, sin, cos, cross, normalize, mix, smoothstep, step, fract, exp, pow, abs, max, min, clamp, length, dot,
  cameraProjectionMatrix, cameraViewMatrix, positionGeometry, varying, transformNormalToView, pass, uv, mx_noise_float, positionWorld, atan, instanceIndex, instancedArray, If, Loop, reflector, sqrt, mod, positionLocal } = TSL;

const TAU = Math.PI * 2, S3D = 1.78, FLOOR = -5.75, STAR25 = 4.2;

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
      spin: r * 0.7, prec: a * 0.6, eta: 0.16 + 0.78 * r / (D - 1), xi: r * 2.39996, mass: Math.sqrt(rec.byDomain[d].commits / maxC), color: new THREE.Color(meta.domains[d].color), focus: 1, q: new THREE.Quaternion(), w: 0,
      tr: 0.62 + 3.55 * Math.pow(r / (D - 1), 0.92), ty: 3.2 - 7.4 * r / (D - 1), n: new THREE.Vector3(0, 1, 0), L: new THREE.Vector3(), rest: new THREE.Vector3(0, 1, 0), om: new THREE.Vector3() });
  }
  const uQ = uniformArray(W.map(() => new THREE.Vector4(0, 0, 0, 1))), uA = uniformArray(W.map((w) => new THREE.Vector4(w.R, w.spin, w.eta, w.xi)));
  const uC = uniformArray(W.map((w) => new THREE.Vector4(w.color.r, w.color.g, w.color.b, 1))), uE = uniformArray(W.map((w) => new THREE.Vector4(w.mass, 0, 0, 0)));
  const uG = uniformArray(W.map((w) => new THREE.Vector4(w.tr, w.ty, 0, 0))), uS = uniform(new THREE.Vector3()), uR = uniform(new THREE.Vector2(1, 0)), uHot = uniform(new THREE.Vector2(-1, -1));
  const uH = uniform(new THREE.Vector4(1.2, 5, -5, 0)), uF = uniform(0), uV = uniform(0), uX = uniform(0), uPick = uniform(-1), uAsm = uniform(0);     // the stage: inner and outer ring, height, weight; then flames, works, frontier
  const uK = uniform(new THREE.Vector4(1, 0, 0, 0)), uP = uniform(0), uT = uniform(0), u4 = uniform(new THREE.Vector2()), uPulse = uniform(0), uSpark = uniform(1), uPR = uniform(1);

  const hopf = Fn(([eta, th, xi]) => {
    // (cos eta e^{i(th+xi)}, sin eta e^{i th}), then a turn in the x-w and y-z planes, then stereographic projection (exact, so the links are real)
    const ce = cos(eta), se = sin(eta), x = ce.mul(cos(th.add(xi))), y = ce.mul(sin(th.add(xi))), z = se.mul(cos(th)), w = se.mul(sin(th));
    const ca = cos(u4.x), sa = sin(u4.x), cb = cos(u4.y), sb = sin(u4.y);
    const x2 = x.mul(ca).sub(w.mul(sa)), w2 = x.mul(sa).add(w.mul(ca)), y2 = y.mul(cb).sub(z.mul(sb)), z2 = y.mul(sb).add(z.mul(cb));
    return vec3(x2, y2, z2).mul(float(S3D).div(float(1).sub(w2)));
  });
  const curve = Fn(([iw, u]) => {
    const A = uA.element(iw), q = uQ.element(iw), G = uG.element(iw), th = u.mul(TAU).add(A.y).toVar();
    const flat = vec3(cos(th).mul(A.x), 0, sin(th).mul(A.x)).toVar();
    const p3 = flat.add(cross(q.xyz, cross(q.xyz, flat).add(flat.mul(q.w))).mul(2));
    const p4 = hopf(A.z, th, A.w), p8 = vec3(cos(th), sin(th), 0).mul(A.x.mul(0.62).add(1.62)), pT = vec3(cos(th).mul(G.x), G.y.add(sin(th.mul(3).add(A.w)).mul(0.05)), sin(th).mul(G.x));
    return p3.mul(uK.x).add(p4.mul(uK.y)).add(p8.mul(uK.z)).add(pT.mul(uK.w)).add(vec3(cos(th), 0, sin(th)).mul(mix(uH.x, uH.y, A.x.sub(2.15).div(3.05))).add(vec3(0, uH.z, 0)).mul(uH.w));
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

  const S = { uT, uF, uX, uV, uPick, uP }, flame = makeFlame({ THREE, scene, rec, S }), works = makeWorks({ THREE, scene, renderer, S, cap: rec.files, opts }), world = makeWorld({ THREE, scene, rec, S, opts }); let gauss = null;
  const sun = new THREE.DirectionalLight('#fff0da', 0), rimL = new THREE.DirectionalLight('#7fb6ff', 0); sun.position.set(6, 9, 7); rimL.position.set(-7, 4, -8); scene.add(sun, sun.target, rimL);
  if (!opts.low) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -5; c.right = c.top = 5; c.near = 1; c.far = 26; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; }

  const parts = {}, uModes = uniform(0), uIce = uniform(1);
  // ---- shared: instanced billboards. `place` returns { p: world position, s: size, c: rgb }
  const additive = (m) => { m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; m.fog = false; return m; };
  const quad = new THREE.PlaneGeometry(2, 2);
  function billboards(n, attrs, place, shape) {       // with o.v, a world-space vector, the billboard is drawn out along it
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.instanceCount = n;
    for (const [k, arr, sz] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(arr, sz));
    const m = additive(new THREE.MeshBasicNodeMaterial()), o = place(), v = cameraViewMatrix.mul(vec4(o.p, 1)).toVar();
    let off = positionGeometry.xy.mul(o.s);
    if (o.v) { const sv = cameraViewMatrix.mul(vec4(o.v, 0)).xy.toVar(), l = length(sv).toVar(), dir = mix(vec2(1, 0), sv.div(l.max(1e-5)), step(1e-4, l)).toVar(); off = dir.mul(positionGeometry.x.mul(o.s.add(l))).add(vec2(dir.y.negate(), dir.x).mul(positionGeometry.y.mul(o.s))); }
    m.vertexNode = cameraProjectionMatrix.mul(vec4(v.xyz.add(vec3(off, 0)), 1));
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
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, metalness: 1, roughness: 0.24, clearcoat: 0.6, clearcoatRoughness: 0.3 });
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
  const total = rec.files, sp = new Float32Array(total * 4), sq = new Float32Array(total * 4); let ns = 0;
  {
    const span = rec.t1 - rec.t0, ix = [...Array(total).keys()]; for (let i = total - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ix[i], ix[j]] = [ix[j], ix[i]]; }  // shuffled, so a lower quality setting thins evenly
    commits.forEach(([t, d, n, fix], c) => {
      const deck = [], r = rec.flame.commits[c]; for (let q = 0; q < r.length; q += 2) { const up = []; for (let a = r[q]; a >= 0; a = rec.flame.nodes[a][0]) up.push(a); for (let m = 0; m < r[q + 1]; m++) deck.push(up[Math.floor(rnd() * up.length)]); }     // each spark also belongs to one of its file's folders
      for (let k = 0; k < n; k++) { const j = ix[ns++]; sp.set([d, (t - rec.t0) / span, (k + 1) / (n + 1), rnd()], j * 4); sq.set([Math.log2(n + 1), fix, deck[k], 0], j * 4); } });
  }
  // state on the GPU: position + glow, velocity. WebGPU runs this as a compute shader, WebGL2 as transform feedback; the source is the same
  const cap = Math.ceil(total / 64) * 64, pad = (a, n, w) => { const o = new Float32Array(cap * 4); for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) o[i * 4 + k] = a[i * w + k]; for (let i = n; i < cap; i++) o[i * 4 + 1] = 9; return o; };
  const bS = instancedArray(pad(sp, total, 4), 'vec4'), bQ = instancedArray(pad(sq, total, 4), 'vec4'), bP = instancedArray(new Float32Array(cap * 4), 'vec4'), bV = instancedArray(new Float32Array(cap * 4), 'vec4');
  const uDt = uniform(0.016), uSnap = uniform(1), uShock = uniform(new THREE.Vector2(99, 0)), uRo = uniform(new THREE.Vector3()), uRd = uniform(new THREE.Vector3(0, 0, 1)), uStir = uniform(0);
  const kernel = Fn(() => {
    const s = bS.element(instanceIndex).toVar(), q = bQ.element(instanceIndex).toVar(), P = bP.element(instanceIndex).toVar(), V = bV.element(instanceIndex).toVar();
    const iw = s.x.toInt(), age = uP.sub(s.y).toVar(), born = step(0, age).toVar(), r = fract(s.w.mul(91.7)).toVar(), r2 = fract(s.w.mul(37.3)).toVar();
    const u = mix(s.y.add(r.sub(0.5).mul(0.0035)), s.y.add(fract(s.w.mul(613.7)).sub(0.5)), uK.w).toVar(), f = frame(iw, u);          // on the tree a spark keeps its wheel but not its day, and goes all the way round
    const h = s.z.mul(q.x).mul(uK.w.mul(0.05).add(0.115)).toVar(), sway = sin(uT.mul(r.mul(1.4).add(0.5)).add(s.w.mul(60))).mul(h).mul(0.16);
    const ang = s.w.mul(TAU * 13), rad = float(0.02).add(h.mul(uK.w.mul(0.28).add(0.2))).mul(r2.sqrt());
    const home = f.p.add(f.n.mul(h.add(0.1))).add(f.t.mul(cos(ang).mul(rad).add(sway))).add(f.b.mul(sin(ang).mul(rad).add(sway.mul(0.5)))).sub(vec3(0, h.mul(h.mul(0.4).add(0.55)).mul(uK.w), 0)).toVar();
    If(uF.greaterThan(0.001), () => { home.assign(mix(home, flame.place(q.z, s.w, r2, uT).p, smoothstep(0, 1, uF))); });
    If(uV.greaterThan(0.001), () => { home.assign(mix(home, works.place(instanceIndex).add(vec3(sin(uT.mul(1.3).add(s.w.mul(77))), sin(uT.mul(1.1).add(s.w.mul(41))), cos(uT.mul(0.9).add(s.w.mul(59)))).mul(0.012).mul(r)), smoothstep(0, 1, uV))); });
    // the place itself moves with the wheel: dc/du times the wheel's rate
    const drift = curve(iw, u.add(E)).sub(curve(iw, u.sub(E))).mul(uE.element(iw).z.div(TAU * 2 * E)).mul(uF.max(uV).oneMinus());
    const p = P.xyz.toVar(), v = V.xyz.toVar();
    const wait = normalize(vec3(sin(s.w.mul(71)), cos(s.w.mul(53)), sin(s.w.mul(37).add(1)))), rest = uS.add(wait.mul(0.12));      // not yet committed: waiting in the star
    const grip = smoothstep(0, 0.008, age).mul(mix(16, 58, r)), dp = p.sub(uS), dl = length(dp).max(0.01), shell = exp(dl.sub(uShock.x).div(0.5).pow(2).negate()).mul(uShock.y);
    const breeze = vec3(sin(p.y.mul(1.7).add(uT)), sin(p.z.mul(1.3).add(uT.mul(1.1))), sin(p.x.mul(1.5).add(uT.mul(0.9)))).mul(0.55);
    const near = uRo.add(uRd.mul(dot(p.sub(uRo), uRd))), away = p.sub(near), al = length(away), stir = cross(uRd, away).mul(3).add(away).mul(exp(al.mul(al).mul(-3.2))).mul(uStir);
    const acc = home.sub(p).mul(grip).add(drift.mul(0.94).sub(v).mul(mix(4.5, 8, r2))).add(breeze).add(dp.div(dl).mul(shell)).add(stir);
    v.addAssign(acc.mul(uDt)); p.addAssign(v.mul(uDt));
    const out = wait.mul(mix(2.2, 5.5, r)).add(cross(vec3(0, 1, 0), wait).mul(3));                                                     // thrown out of the star, turning
    const glow = exp(age.max(0).mul(-55));
    bP.element(instanceIndex).assign(vec4(mix(mix(rest, p, born), mix(rest, home, born), uSnap), glow));
    bV.element(instanceIndex).assign(vec4(mix(mix(out, v, born), drift, uSnap), 0));
  })().computeKernel([64]);
  const sparks = billboards(total, [], () => {
    const s = bS.toAttribute(), q = bQ.toAttribute(), P = bP.toAttribute(), V = bV.toAttribute(), iw = s.x.toInt(), born = step(0, uP.sub(s.y)), r = fract(s.w.mul(91.7)), r2 = fract(s.w.mul(37.3)), C = uC.element(iw);
    const tw = sin(uT.mul(r2.mul(3).add(1)).add(s.w.mul(200))).mul(0.3).add(0.7), hot = step(abs(s.y.sub(uHot.y)), 4e-7).mul(step(abs(s.x.sub(uHot.x)), 0.5)).toVar();
    const base = mix(mix(C.rgb, vec3(1, 0.93, 0.78), s.z.oneMinus().mul(0.35)), vec3(1, 0.16, 0.1), q.y.mul(0.85));
    const bough = mix(vec3(0.03, 0.42, 0.13), vec3(0.12, 0.72, 0.22), r), lights = step(0.8, r2.add(s.z.mul(0.12)));                    // on the 25th: green boughs, one spark in five keeps its wheel's colour
    const mc = works.colour(instanceIndex), quiet = mix(float(1), step(0.86, r2).mul(0.5).add(0.05), uAsm.mul(uV)), ember = mix(vec3(0.9, 0.12, 0.02), vec3(1, 0.72, 0.36), exp(uP.sub(s.y).max(0).mul(-22)));
    const col0 = mix(base, mix(bough, base.mul(1.5), lights.max(q.y.mul(0.8))), uK.w), col = mix(mix(col0, ember.mul(0.85), uF.mul(0.86)), mc.rgb.mul(1.05).add(base.mul(0.14)), uV.mul(0.9)).mul(quiet).mul(uF.mul(-0.35).add(1));
    return { p: P.xyz, v: V.xyz.mul(0.021).mul(born), s: born.mul(uK.w.mul(0.55).add(1)).mul(r.mul(0.016).add(0.016).add(P.w.mul(0.022)).add(hot.mul(0.03))).mul(uF.mul(-0.3).add(1)).mul(uV.mul(-0.38).add(1)).mul(uSpark), c: col.mul(C.w.max(hot)).mul(tw.mul(0.8).add(P.w.mul(1.6)).add(hot.mul(3))).mul(born).div(length(V.xyz).mul(0.16).add(1)) };
  });

  // ---- comets: one per merged pull request, from its wheel into the star
  {
    const T = 9, a = new Float32Array(merges.length * T * 4); let k = 0; for (const [t, d] of merges) for (let j = 0; j < T; j++) a.set([d, (t - rec.t0) / (rec.t1 - rec.t0), j / T, rnd()], 4 * k++);
    billboards(merges.length * T, [['aS', a, 4]], () => {
      const s = attribute('aS', 'vec4'), iw = s.x.toInt(), x = uP.sub(s.y).div(0.014).sub(s.z.mul(0.2)).toVar(), on = step(0, x).mul(step(x, 1)), e = x.clamp(0, 1).toVar();
      const a0 = curve(iw, s.y), lift = normalize(cross(a0, vec3(0.3, 1, 0.2))).mul(sin(e.mul(Math.PI)).mul(1.3));
      return { p: mix(a0, uS, e.mul(e)).add(lift.mul(uK.x.add(uK.y).mul(0.8).add(0.2))), s: on.mul(float(0.042).mul(float(1).sub(s.z.mul(0.75)))), c: mix(vec3(1, 0.95, 0.85), uC.element(iw).rgb, s.z).mul(on).mul(smoothstep(1, 0.82, e)).mul(float(1.5).mul(s.z.oneMinus())) };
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
  const flare = billboards(1, [['aS', new Float32Array(4), 4]], () => ({ p: uS.add(normalize(TSL.cameraPosition.sub(uS)).mul(-1.5)).add(attribute('aS', 'vec4').xyz), s: uPulse.mul(0.35).add(3.1).add(uK.z.mul(1.6)), c: vec3(1, 0.72, 0.36).mul(uPulse.mul(0.2).add(0.6)).mul(uK.w.mul(-0.35).add(1)).mul(uR.y.mul(-0.7).add(1)) }), (q) => {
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

  // ---- 4D company: on each wheel's torus, 24 sister fibres, one per hour of the day (UTC), as bright as that wheel's commits in that hour
  {
    const n = opts.low ? 64 : 112, a = []; const H = Array.from({ length: D }, () => new Float32Array(24)); for (const [t, d] of commits) H[d][Math.floor((t % 86400) / 3600)]++;
    for (let d = 0; d < D; d++) { const mx = Math.max(...H[d]); for (let k = 0; k < 24; k++) if (H[d][k]) for (let s = 0; s < n; s++) a.push(d, k / 24, s / n, H[d][k] / mx, d, k / 24, (s + 1) / n, H[d][k] / mx); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a.length / 4 * 3), 3)); g.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(a), 4));
    const m = additive(new THREE.LineBasicNodeMaterial()), F = attribute('aF', 'vec4'), iw = F.x.toInt(), A = uA.element(iw), th = F.z.mul(TAU).add(A.y), C = uC.element(iw);
    m.positionNode = hopf(A.z, th, A.w.add(F.y.mul(TAU))); m.colorNode = varying(C.rgb.mul(C.w).mul(pow(F.w, 1.3).mul(0.34).add(0.02)).mul(exp(fract(F.z.sub(uT.mul(0.05)).add(F.y)).mul(-3)).mul(1.5).add(0.35)).mul(uK.y).mul(uK.y)); m.opacityNode = float(1);
    const l = new THREE.LineSegments(g, m); l.frustumCulled = false; l.visible = false; scene.add(l); parts.fibres = l;
  }

  // ---- threads: a commit on one wheel whose message names a repository of another. Drawn from wheel to wheel at that date
  {
    const seg = 26, a = [], b = [], span = rec.t1 - rec.t0; rec.links.filter((l) => l[1] !== l[2]).forEach(([t, d, e], i) => { for (let s = 0; s < seg; s++) for (const x of [s, s + 1]) { a.push(d, e, (t - rec.t0) / span, x / seg); b.push(((i * 0.618) % 1) - 0.5); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.length * 3), 3)); g.setAttribute('aL', new THREE.BufferAttribute(new Float32Array(a), 4)); g.setAttribute('aJ', new THREE.BufferAttribute(new Float32Array(b), 1));
    const m = additive(new THREE.LineBasicNodeMaterial()), L = attribute('aL', 'vec4'), j = attribute('aJ', 'float'), i0 = L.x.toInt(), i1 = L.y.toInt(), x = L.w, age = uP.sub(L.z);
    m.positionNode = Fn(() => { const p = curve(i0, L.z.add(j.mul(uK.w))).toVar(), q = curve(i1, L.z.add(j.add(0.21).mul(uK.w))).toVar(), mid = p.add(q).mul(0.5), dir = mix(vec3(0, 0, 1), normalize(mid.sub(vec3(0, mid.y, 0).mul(uK.w)).add(1e-4)), uK.z.oneMinus()), arch = x.mul(x.oneMinus()).mul(4);
      return mix(p, q, x).add(dir.mul(arch.mul(length(p.sub(q)).mul(0.22).add(0.35).add(j.mul(0.5))))); })();
    const C0 = uC.element(i0), C1 = uC.element(i1), drawn = step(x, age.mul(140)), beat = exp(fract(uT.mul(0.16).add(j).sub(x)).mul(-9));
    m.colorNode = varying(mix(C0.rgb, C1.rgb, x).mul(C0.w.min(1).mul(C1.w.min(1)).max(C0.w.max(C1.w).sub(1).mul(1.6).clamp(0, 1))).mul(beat.mul(1.1).add(0.13).add(exp(age.max(0).mul(-60)).mul(1.8))).mul(step(0, age)).mul(drawn).mul(uK.z.mul(-0.6).sub(uR.y.mul(0.28)).add(1)).mul(uH.w.mul(-0.86).add(1))); m.opacityNode = float(1);
    const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l); parts.threads = l;
  }

  // ---- the 25th: what hangs on the tree is counted too. Glass = laws of the Loom, candles = theorems Lean has checked, snow = failure modes
  {
    const cone = (y, k) => (0.62 + 3.55 * Math.pow(Math.min(1, Math.max(0, (3.2 - y) / 7.4)), 0.92)) * k, laws = rec.growth[rec.growth.length - 1][1], nt = meta.lean.theorems, snow = rec.growth[rec.growth.length - 1][2], G = 2.39996;
    const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0.6, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }), glass = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 28, 18), m, laws), M0 = new THREE.Matrix4(), hue = new Float32Array(laws * 3);
    m.colorNode = attribute('aC', 'vec3'); m.emissiveNode = attribute('aC', 'vec3').mul(pow(float(1).sub(abs(dot(TSL.normalView, TSL.positionViewDirection))), 2).mul(0.9).add(0.22));
    const hues = ['#e8343a', '#ffc24a', '#2f7bff', '#f4f0e6', '#e8343a', '#ffc24a', '#b14cff'];
    for (let i = 0; i < laws; i++) { const f = Math.sqrt((i + 0.6) / laws), y = 2.9 - 6.9 * f, a = i * G, R = cone(y, 1.1) + 0.14, s = 0.1 + 0.055 * f; glass.setMatrixAt(i, M0.makeScale(s, s, s).setPosition(R * Math.cos(a), y - 0.34, R * Math.sin(a))); hue.set(new THREE.Color(hues[i % hues.length]).toArray(), i * 3); }
    glass.geometry.setAttribute('aC', new THREE.InstancedBufferAttribute(hue, 3));
    glass.frustumCulled = false; scene.add(glass); parts.glass = glass;
    const c = new Float32Array(nt * 4), wax = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.021, 0.17, 8), new THREE.MeshStandardNodeMaterial({ color: '#fff3dc', emissive: '#ff9d3c', emissiveIntensity: 0.25, roughness: 0.6 }), nt);
    for (let i = 0; i < nt; i++) { const f = Math.sqrt((i + 0.3) / nt), y = 3.1 - 7.0 * f, a = i * G + 1.1, R = cone(y, 1.12) + 0.05; c.set([R * Math.cos(a), y + 0.02, R * Math.sin(a), (i * 0.618) % 1], i * 4); wax.setMatrixAt(i, M0.makeTranslation(R * Math.cos(a), y - 0.12, R * Math.sin(a))); }
    wax.frustumCulled = false; scene.add(wax); parts.wax = wax;
    parts.flames = billboards(nt, [['aS', c, 4]], () => { const s = attribute('aS', 'vec4'), fl = sin(uT.mul(s.w.mul(4).add(7)).add(s.w.mul(90))).mul(0.12).add(sin(uT.mul(13).add(s.w.mul(40))).mul(0.06)).add(0.9);
      return { p: s.xyz, s: float(0.2).mul(uK.w), c: vec3(1, 0.62, 0.24).mul(fl.mul(1.5)).mul(uK.w) }; }, (q) => { const y = q.y.add(0.12), w = smoothstep(0.42, -0.2, y).mul(0.17), core = smoothstep(1, 0.2, length(vec2(q.x.div(w.max(0.02)), y.mul(3.2)))); return core.mul(1.6).add(exp(length(q).mul(-5)).mul(0.28)).mul(smoothstep(1, 0.6, length(q))); });
    const f = new Float32Array(snow * 4); for (let i = 0; i < snow; i++) { const a = rnd() * TAU, R = 1.5 + 8.5 * Math.sqrt(rnd()); f.set([R * Math.cos(a), rnd(), R * Math.sin(a), i], i * 4); }
    parts.snow = billboards(snow, [['aS', f, 4]], () => { const s = attribute('aS', 'vec4'), j = fract(s.w.mul(0.61803)), fall = fract(s.y.sub(uT.mul(j.mul(0.018).add(0.022)))), sw = sin(uT.mul(j.add(0.4)).add(s.w)).mul(0.4), on = step(s.w, uModes.sub(0.5)).mul(uK.w);
      return { p: vec3(s.x.add(sw), fall.mul(12.6).add(FLOOR), s.z.add(sw.mul(0.6))), s: on.mul(j.mul(0.07).add(0.07)), c: vec3(0.72, 0.86, 1).mul(on).mul(smoothstep(0, 0.05, fall)).mul(smoothstep(1, 0.93, fall)).mul(0.62) }; }, (q) => {
      const a = abs(mod(atan(q.y, q.x).add(uT.mul(0.12)).add(Math.PI / 6 + TAU), Math.PI / 3).sub(Math.PI / 6)), l = length(q), x = l.mul(cos(a)), y = l.mul(sin(a)), arm = smoothstep(0.075, 0.02, y).mul(step(x, 0.92));
      const twig = (b, w) => smoothstep(0.06, 0.015, abs(y.sub(x.sub(b).mul(1.732)).mul(0.5))).mul(step(b, x)).mul(step(x, b + w)); return arm.add(twig(0.34, 0.16)).add(twig(0.58, 0.13)).add(smoothstep(0.03, 0.0, abs(x.sub(0.22))).mul(0.6)).min(1).mul(smoothstep(1, 0.95, l)); });
  }

  // ---- E8: 240 roots projected from eight dimensions on their Coxeter plane. In time order, each root is 1/240 of the record
  const e8 = buildE8(rec.slots);
  const e8pos = (r, s) => { const a = uT.mul(0.21), z = r.z.mul(cos(a)).add(r.w.mul(sin(a))), k = uR.x.mul(s); return vec3(r.x, r.y, z.mul(0.14)).mul(k); };
  const E8S = 1.92;
  {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(e8.lines.length / 4 * 3), 3)); g.setAttribute('aR', new THREE.BufferAttribute(e8.lines, 4)); g.setAttribute('aH', new THREE.BufferAttribute(e8.heat, 2));
    const m = additive(new THREE.LineBasicNodeMaterial()), r = attribute('aR', 'vec4'), h = attribute('aH', 'vec2');
    m.positionNode = e8pos(r, E8S); m.colorNode = varying(mix(vec3(0.5, 0.2, 0.06), vec3(1, 0.86, 0.55), h.x).mul(h.x.mul(0.42).add(0.03).mul(opts.low ? 0.45 : 1)).mul(step(h.y, uP).mul(0.9).add(0.1)).mul(uR.x)); m.opacityNode = float(1);
    const l = new THREE.LineSegments(g, m); l.frustumCulled = false; scene.add(l); e8.mesh = l;
    e8.dots = billboards(240, [['aR', e8.roots, 4], ['aH', e8.info, 2]], () => { const r = attribute('aR', 'vec4'), h = attribute('aH', 'vec2'), on = step(h.y, uP), hot = exp(uP.sub(h.y).max(0).mul(-45)).mul(on);
      return { p: e8pos(r, E8S), s: h.x.mul(0.075).add(0.028).add(hot.mul(0.07)).mul(uR.x), c: mix(vec3(1, 0.42, 0.16), vec3(1, 0.95, 0.8), h.x).mul(h.x.mul(2.4).add(0.12).mul(on).add(0.05).add(hot.mul(3))) }; });
  }

  // ---- Leech: the 196,560 shortest vectors of the best packing in 24 dimensions. In time order, each is one 33-second slice of the record
  function growLeech() {
    if (parts.leech) return; const L = buildLeech(commits.concat(merges).map((c) => c[0] - rec.t0), rec.t1 - rec.t0), n = opts.low ? 60000 : L.N; st.leechLit = L.lit; st.leechDrawn = n;
    // two planes the 12-fold turn leaves whole: the picture rests on the first, and every so often is carried through the second and back
    const a = sin(uT.mul(0.13)).pow(16).mul(Math.PI / 2);
    parts.leech = billboards(n, [['aP', L.pos, 4], ['aI', L.info, 4]], () => { const P = attribute('aP', 'vec4'), I = attribute('aI', 'vec4'), on = step(I.y, uP), hit = I.z.mul(on).toVar(), hot = exp(uP.sub(I.y).max(0).mul(-60)).mul(hit);
      const xy = P.xy.mul(cos(a)).add(P.zw.mul(sin(a))).toVar(), d = length(P.xy), tw = sin(uT.mul(I.w.mul(2).add(0.5)).add(I.w.mul(300))).mul(0.4).add(0.6), wave = exp(abs(d.sub(fract(uT.mul(0.07)).mul(1.3))).mul(-14));
      const tint = mix(mix(vec3(1, 0.66, 0.2), vec3(0.95, 0.12, 0.16), smoothstep(0.1, 0.42, d)), vec3(0.1, 0.42, 1), smoothstep(0.42, 0.68, d));
      return { p: vec3(xy.mul(4), I.x.mul(0.07)).mul(uR.y), s: float(0.0125).add(hit.mul(0.0075)).add(hot.mul(0.05)).mul(uR.y), c: mix(tint.mul(tw.mul(0.16).add(0.125).add(wave.mul(0.5))).mul(d.mul(0.75).add(0.3)), mix(tint, vec3(1, 0.95, 0.82), 0.35).mul(0.95), hit).add(hot.mul(2)).mul(uR.y) }; });
    parts.leech.visible = false;
  }

  // ---- ice: one mirror under everything, drawn from the reflected camera, with frost to break the reflection
  {
    const mir = reflector({ resolutionScale: opts.low ? 0.3 : 0.5, bounces: false, generateMipmaps: true }); mir.target.rotateX(-Math.PI / 2); mir.target.position.y = FLOOR; scene.add(mir.target);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), w = positionWorld.xz, r = length(w), n = mx_noise_float(vec3(w.mul(1.1), 2)), n2 = mx_noise_float(vec3(w.mul(6), 5)), crack = smoothstep(0.045, 0.0, abs(mx_noise_float(vec3(w.mul(0.55).add(n.mul(0.35)), 9)))).mul(0.5).add(smoothstep(0.02, 0, abs(n)).mul(0.25));
    mir.uvNode = mir.uvNode.add(vec2(n2, n).mul(0.0022)); const view = normalize(TSL.cameraPosition.sub(positionWorld)), fres = pow(float(1).sub(view.y.abs()), 3).mul(0.6).add(0.62);
    m.colorNode = mir.rgb.mul(fres).mul(vec3(0.82, 0.95, 1)).add(vec3(0.012, 0.03, 0.038).mul(crack.mul(0.85).add(n2.mul(0.3)).add(0.3))).add(vec3(0.05, 0.03, 0.012).mul(exp(r.mul(-0.33))).mul(uPulse.mul(0.3).add(1)));
    m.opacityNode = smoothstep(26, 9, r).mul(uIce);
    const ice = new THREE.Mesh(new THREE.CircleGeometry(26, 72), m); ice.rotation.x = -Math.PI / 2; ice.position.y = FLOOR; ice.renderOrder = -1; scene.add(ice); parts.ice = ice;
  }

  // ---- picture finishing: bloom, and light shafts drawn out of it from the star
  const pipe = new THREE.RenderPipeline(renderer), sp0 = pass(scene, camera), col = sp0.getTextureNode('output'), glow = bloom(col, 0.26, 0.42, 0.85), uSun = uniform(new THREE.Vector2(0.5, 0.5)), uShaft = uniform(1);
  function finish(shafts) {
    const d = length(uv().sub(0.5).mul(vec2(1.15, 1))), v = smoothstep(0.95, 0.25, d).mul(0.72).add(0.28); let c = col.rgb.add(glow.rgb);
    if (shafts) { const gt = glow.getTextureNode(); c = c.add(Fn(() => {
      const at = uv().toVar(), stepv = uSun.sub(at).div(22).toVar(), sum = vec3(0).toVar(), k = float(1).toVar(); at.addAssign(stepv.mul(TSL.interleavedGradientNoise(TSL.screenCoordinate)));
      Loop(18, () => { at.addAssign(stepv); sum.addAssign(gt.sample(at).rgb.min(1.5).mul(smoothstep(0.24, 0.03, length(at.sub(uSun).mul(vec2(1.7, 1))))).mul(k)); k.mulAssign(0.93); }); return sum.mul(uShaft.div(18)); })()); }
    const grain = TSL.interleavedGradientNoise(TSL.screenCoordinate.add(fract(uT.mul(7)).mul(61))).sub(0.5).mul(0.006);          // hides banding in the dark
    pipe.outputNode = vec4(c.mul(v).add(grain).max(0), 1); pipe.needsUpdate = true;
  }
  finish(!opts.low);

  // ---- state and motion
  const pk = [0, 1, 2].map(() => new THREE.Vector3()), star = new THREE.Vector3(), st = { mode: 3, k: new THREE.Vector4(1, 0, 0, 0), a4: 0, b4: 0, time: 0, pulse: 0, lastMerge: 0, focus: -1, dpr: Math.min(2, window.devicePixelRatio || 1), sparks: total, r: new THREE.Vector2(1, 0), h: 0, f: 0, v: 0, x: 0, n: 0, o: 0, metre: null, work: 0, shock: 99, blow: 0, snap: true, stir: 0 };
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
  const target = { 3: new THREE.Vector4(1, 0, 0, 0), 4: new THREE.Vector4(0, 1, 0, 0), 8: new THREE.Vector4(0, 0, 1, 0), 24: new THREE.Vector4(0, 0, 1, 0), 25: new THREE.Vector4(0, 0, 0, 1), 5: new THREE.Vector4(0, 0, 0, 0), 6: new THREE.Vector4(0, 0, 0, 0), 7: new THREE.Vector4(0, 0, 0, 0), 9: new THREE.Vector4(0, 0, 0, 0), 10: new THREE.Vector4(0, 0, 0, 0) };
  const RING = { 5: [1.15, 3.35, -5.05], 6: [3.75, 5.4, -4.9], 7: [6.3, 8.4, -4.9], 9: [5.9, 8.1, -5.1], 10: [9.5, 12.5, -5.2] }, STARH = { 5: -0.2, 6: 4.75, 7: 5.2, 9: 5.3, 10: 9 }, LOOK = { 5: -2.55, 6: -1, 7: -0.1, 9: -0.1, 10: 0.35 }, onStage = (m) => m in RING;
  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setPixelRatio(st.dpr); renderer.setSize(w, h, false); camera.aspect = w / h; const fit = Math.max(1, 1.28 / camera.aspect); camera.fov = 2 * Math.atan(Math.tan(18 * Math.PI / 180) * fit) * 180 / Math.PI; if (w > 860 && !st.film) camera.setViewOffset(w, h, 0, h * 0.022, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); }
  function wheelPoint(d, u, out) {     // the same curve on the CPU, for labels
    const w = W[d], th = u * TAU + w.spin, k = st.k; out.set(Math.cos(th) * w.R, 0, Math.sin(th) * w.R).applyQuaternion(w.q).multiplyScalar(k.x);
    const ce = Math.cos(w.eta), se = Math.sin(w.eta), x = ce * Math.cos(th + w.xi), y = ce * Math.sin(th + w.xi), z = se * Math.cos(th), v = se * Math.sin(th), ca = Math.cos(st.a4), sa = Math.sin(st.a4), cb = Math.cos(st.b4), sb = Math.sin(st.b4), s = S3D / (1 - (x * sa + v * ca)) * k.y, R8 = (w.R * 0.62 + 1.62) * k.z;
    out.x += (x * ca - v * sa) * s + Math.cos(th) * (R8 + w.tr * k.w); out.y += (y * cb - z * sb) * s + Math.sin(th) * R8 + (w.ty + 0.05 * Math.sin(3 * th + w.xi)) * k.w; out.z += (y * sb + z * cb) * s + Math.sin(th) * w.tr * k.w; const rs = (uH.value.x + (uH.value.y - uH.value.x) * (w.R - 2.15) / 3.05) * st.h; out.x += Math.cos(th) * rs; out.y += uH.value.z * st.h; out.z += Math.sin(th) * rs; return out;
  }
  /* The wheels are heavy symmetric tops held in soft gimbals. n is the axle, L the angular momentum, S = I3 * spin the motor-held part along the axle.
       n' = (L x n) / I1        L' = K n x rest - F n'        L . n = S
     A fast wheel turns that torque into slow precession and quick, tiny nutation; a slow one swings like a pendulum. Units are the picture's own. */
  const I1 = 1, I3 = 7, K = 2.4, F = 0.55, tq = new THREE.Vector3(), nd = new THREE.Vector3();
  function gyro(w, dt) {
    const S = I3 * w.w, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    for (let i = 0; i < n; i++) { w.L.addScaledVector(w.n, S - w.L.dot(w.n)); nd.crossVectors(w.L, w.n).divideScalar(I1); tq.crossVectors(w.n, w.rest).multiplyScalar(K); tq.addScaledVector(dv.crossVectors(w.n, nd), -F); w.L.addScaledVector(tq, h); nd.crossVectors(w.L, w.n).divideScalar(I1); w.n.addScaledVector(nd, h).normalize(); }
    w.om.copy(nd);
  }
  const strike = (w, k, by) => { dv.set(Math.sin(k * 2.4), Math.cos(k * 1.7), Math.cos(k * 2.4)).cross(w.n).normalize(); w.L.addScaledVector(dv, by); };   // a blow across the axle
  let ringFrom = 5; const px = new THREE.Vector2();
  const turns = makeTurns({ THREE, scene, rec, S, wheelPoint }), sky = makeFireworks({ THREE, scene, rec, S });
  function stage(dt, t, still, e) {          // the three pictures that stand on the ice
    const r = RING[st.mode], q = uH.value; if (r) { const y = st.mode === 6 && works.st.now ? works.st.y0 - 0.28 : r[2], k = st.h < 0.05 || still ? 1 : e; q.x += (r[0] - q.x) * k; q.y += (r[1] - q.y) * k; q.z += (y - q.z) * k; ringFrom = st.mode; } q.w = st.h;
    flame.st.mesh.visible = st.f > 0.01; if (st.f > 0.01) flame.update(dt, t, still);
    works.update(dt, st.v, still, st.metre); turns.update(dt, t, st.n, still); if (sky.update(still ? 0 : dt) >= 0) st.pulse = Math.max(st.pulse, 0.5); world.st.now = t; world.update(Math.max(st.o, st.v * (works.st.ray > 0.5 ? 0.05 : 0.13)), camera); uAsm.value = works.st.asm; sun.intensity = 2.0 * st.v; rimL.intensity = 2.6 * st.v; if (st.n > 0.01) { sun.intensity = Math.max(sun.intensity, 2 * st.n); rimL.intensity = Math.max(rimL.intensity, 2 * st.n); } sun.visible = rimL.visible = st.v + st.n > 0.02; if (works.st.now) sun.target.position.y = (works.st.y0 + works.st.top) / 2; scene.environmentIntensity = 0.5 + 0.55 * st.v;
  }
  function update(dt, t, still) {     // t: seconds since 1970 on the record's clock
    st.time += dt; uT.value = st.time; uP.value = (t - rec.t0) / (rec.t1 - rec.t0);
    const tk = target[st.mode], e = still ? 1 : 1 - Math.exp(-dt * 1.7); st.k.lerp(tk, e); uK.value.copy(st.k); const ease = (a, b) => a + (b - a) * e, up = (m) => (st.mode === m ? 1 : 0); st.h = ease(st.h, onStage(st.mode) ? 1 : 0); st.n = ease(st.n, up(9)); st.o = ease(st.o, up(10)); if (st.mode === 6 || st.mode === 10) world.load().catch(() => {}); st.f = ease(st.f, up(5)); st.v = ease(st.v, up(6)); st.x = ease(st.x, up(7)); uF.value = st.f; uV.value = st.v; uX.value = st.x; stage(dt, t, still, e); if (st.mode === 8 || st.mode === 24) { const x = st.mode === 24 ? 1 : 0; st.mix = still ? x : (st.mix ?? x) + (x - (st.mix ?? x)) * e; } uR.value.set(st.k.z * (1 - (st.mix || 0)), st.k.z * (st.mix || 0));
    st.a4 = 0.1 * Math.sin(st.time * 0.21); st.b4 += dt * 0.12; u4.value.set(st.a4, st.b4);
    const now = rec.at(t), m = now.merges; if (m > st.lastMerge) for (let i = Math.max(st.lastMerge, m - 14); i < m; i++) strike(W[merges[i][1]], i, 0.42);
    for (const w of W) {
      const mom = rec.spin(w.d, t) / rec.maxSpin, om = 0.05 + 1.15 * Math.sqrt(mom); w.w += (om - w.w) * Math.min(1, still ? 1 : dt * 2.5); w.mom = mom;
      const way = w.d % 2 ? 1 : -1, rate = way * w.w * (1 - 0.72 * st.k.w); w.spin += dt * rate; w.prec += dt * 0.03; w.xi += dt * 0.05 * (0.4 + w.w) * (1 - st.k.w);
      ax.set(Math.cos(w.az), 0, Math.sin(w.az)); qa.setFromAxisAngle(UP, w.prec); qb.setFromAxisAngle(ax, w.tilt); w.rest.copy(UP).applyQuaternion(qb).applyQuaternion(qa);
      if (still) { w.n.copy(w.rest); w.L.copy(w.n).multiplyScalar(I3 * w.w); strike(w, w.d, 0.5); } else gyro(w, dt); w.q.setFromUnitVectors(UP, w.n);
      const f = (st.focus < 0 ? 1 : st.focus === w.d ? 1.5 : 0.1) * (1 - 0.35 * st.h); w.focus += (f - w.focus) * (still ? 1 : Math.min(1, dt * 6));
      uQ.array[w.d].set(w.q.x, w.q.y, w.q.z, w.q.w); uA.array[w.d].set(w.R, w.spin, w.eta, w.xi); uC.array[w.d].w = w.focus; uE.array[w.d].y = Math.sqrt(mom); uE.array[w.d].z = rate;
    }
    star.set(0, STAR25 * st.k.w + (STARH[ringFrom] || 0) * st.h, 0); uS.value.copy(star); uModes.value = now.modes;
    if (m > st.lastMerge && st.shock > 7) { st.shock = 0; st.blow = 7; } st.shock += dt * 6.5; uShock.value.set(st.shock, st.shock < 9 ? st.blow * Math.exp(-st.shock * 0.22) : 0);
    uStir.value += ((st.stir && st.k.w < 0.5 ? 1 : 0) - uStir.value) * Math.min(1, dt * 6);
    if (m > st.lastMerge) st.pulse = Math.min(3, st.pulse + 0.35 * (m - st.lastMerge)); st.lastMerge = m; st.pulse *= Math.exp(-dt * 1.6); uPulse.value = st.pulse;
    key.intensity = 13 + 9 * st.pulse + 10 * st.k.w; key.position.copy(star); strut.position.copy(star); corner.position.copy(star);
    strut.visible = corner.visible = uR.value.y < 0.6; cell24(st.time, 1.62 + 0.1 * st.k.z - 0.42 * st.k.y - 0.86 * st.k.w - 1.4 * uR.value.y - (st.v + st.n > st.f ? 0.9 : 0.35) * st.h);
    const s8 = 1 - 0.45 * st.k.z - 0.42 * st.k.w - 0.2 * uR.value.y - (st.f > 0.5 ? 0.2 : 0.42) * st.h; bird.scale.setScalar(0.128 * s8); bird.position.set(0, -0.06, 0).add(star); bird.rotation.y = Math.atan2(camera.position.x, camera.position.z) + 0.35 * Math.sin(st.time * 0.25); bird.updateMatrixWorld(); if (bird.userData.u) bird.userData.u.value.copy(bird.matrixWorld);
    e8.mesh.visible = e8.dots.visible = uR.value.x > 0.01; if (parts.leech) parts.leech.visible = uR.value.y > 0.01; parts.fibres.visible = st.k.y > 0.02;
    const tree = st.k.w > 0.02; for (const k of ['glass', 'wax', 'flames', 'snow']) parts[k].visible = tree; if (tree) { const g = Math.max(0.001, st.k.w); parts.glass.scale.setScalar(g); parts.wax.scale.setScalar(g); parts.glass.count = Math.max(1, now.laws); parts.wax.visible = parts.flames.visible = t >= meta.lean.since; }
    controls.maxDistance = st.mode === 10 ? 34 : 40; controls.maxPolarAngle = Math.acos(Math.max(-1, (FLOOR + 0.6 - controls.target.y) / Math.max(6.2, camera.position.distanceTo(controls.target)))); if (!st.film) { const y = LOOK[st.mode] || 0, d = (y - controls.target.y) * e; controls.target.y += d; camera.position.y += d; controls.update(dt); } camera.updateMatrixWorld();
    dv.copy(star).project(camera); uSun.value.set(dv.x * 0.5 + 0.5, 0.5 - dv.y * 0.5); uShaft.value = (1.5 + 0.8 * st.pulse) * (dv.z < 1 && Math.abs(dv.x) < 1.6 ? 1 : 0);
    // the sparks, on the GPU. A jump on the timeline or a still sets them straight in place
    uSnap.value = still || st.snap ? 1 : 0; uDt.value = Math.min(0.034, dt); st.snap = false; renderer.compute(kernel, st.sparks);
  }
  const face = (from) => { const d = st.mode === 10 ? 6.4 : st.near || from === 10 ? 18.5 * (st.mode === 25 ? 1.16 : 1) : camera.position.length() * (st.mode === 25 ? 1 : 1 / 1.16) * (from === 25 ? 1 : 1.16), to = new THREE.Vector3(...{ 3: [0.29, 0.28, 0.95], 4: [0.12, 0.5, 0.86], 8: [0.05, 0.05, 1], 24: [0.1, 0.16, 0.98], 25: [0.12, 0.1, 1], 5: [0.2, 0.42, 0.9], 6: [0.42, 0.2, 0.88], 7: [0.25, 0.32, 0.92], 9: [0.1, 0.1, 1], 10: [0.64, 0.02, 0.77] }[st.mode]).normalize().multiplyScalar(d); st.camTo = to; };
  return { THREE, renderer, backend, scene, camera, controls, st, star, total, resize, update, wheelPoint,
    render: () => { if (gauss) { renderer.getDrawingBufferSize(px); gauss.update(camera, st.time, px, st.x); } pipe.render(); },
    parts, finish, growLeech, W, flame, works, world, turns, sky, get gauss() { return gauss; }, pickSlab: (i) => { uPick.value = i; },
    growSplats: (dirs) => (st.growing ||= makeSplats({ THREE, scene, renderer, S, opts, dirs }).then((g) => (gauss = g))),
    ray(x, y, w, h, o, d) { o.copy(camera.position); d.set(x / w * 2 - 1, 1 - y / h * 2, 0.5).unproject(camera).sub(camera.position).normalize(); }, kernel, rate: (d) => W[d],
    back() { st.near = false; st.camTo = camera.position.clone().setLength(16); }, setMode(m) { if (m === 24) growLeech(); const from = st.mode; st.mode = m; controls.autoRotate = m !== 8 && m !== 24 && m !== 9 && !opts.calm; face(from); st.near = false; },
    strikeStar() { st.shock = 0; st.blow = 26; st.pulse = 3; W.forEach((w, i) => strike(w, i + st.time, 1.1)); },
    pointer(x, y) { if (x === null) { st.stir = 0; return; } st.stir = 1; dv.set(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize(); uRo.value.copy(camera.position); uRd.value.copy(dv); },
    hot(c) { if (c) uHot.value.set(c[1], (c[0] - rec.t0) / (rec.t1 - rec.t0)); else uHot.value.set(-1, -1); },
    pick(x, y, w, h, t) {           // the commit whose plume is nearest to a point on the screen, within 14 pixels
      const n = rec.at(t).i, a = pk[0], b = pk[1], c = pk[2]; let best = 14, hit = -1;
      for (let i = 0; i < n; i++) {
        const q = commits[i]; if (st.focus >= 0 && q[1] !== st.focus) continue; const u = (q[0] - rec.t0) / (rec.t1 - rec.t0); wheelPoint(q[1], u, a); wheelPoint(q[1], u + E, b); wheelPoint(q[1], u - E, c);
        dv.subVectors(b, c).normalize(); mid.copy(a).multiplyScalar(2).sub(b).sub(c); mid.addScaledVector(dv, -mid.dot(dv)).normalize(); const H = Math.log2(q[2] + 1) * (0.115 + 0.03 * st.k.w) + 0.1; b.copy(a).addScaledVector(mid, H); b.y -= H * (0.42 + 0.35 * H) * st.k.w; a.project(camera); b.project(camera); if (a.z > 1 || b.z > 1) continue;
        const ax0 = (a.x * 0.5 + 0.5) * w, ay0 = (0.5 - a.y * 0.5) * h, dx = (b.x * 0.5 + 0.5) * w - ax0, dy = (0.5 - b.y * 0.5) * h - ay0, k = Math.max(0, Math.min(1, ((x - ax0) * dx + (y - ay0) * dy) / (dx * dx + dy * dy + 1e-6))), d = Math.hypot(ax0 + k * dx - x, ay0 + k * dy - y) + a.z * 2; if (d < best) { best = d; hit = i; } }
      return hit; },
    glide(dt) { if (!st.camTo) return; const e = 1 - Math.exp(-dt * 2), r = camera.position.length(), l = r + (st.camTo.length() - r) * e; camera.position.lerp(st.camTo, e).setLength(l); if (camera.position.distanceTo(st.camTo) < 0.02) { camera.position.copy(st.camTo); st.camTo = null; } },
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
