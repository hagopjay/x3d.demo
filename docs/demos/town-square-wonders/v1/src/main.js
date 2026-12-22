// Town Square Wonders v2: six landmarks at real size, or far beyond it, and four ways to stand among them.
//   Stand     : first person, eyes at 1.7 m, on the real spots (under the oculus, on the bridge deck, in the King's Chamber)
//   Fair      : orbit all six on a 3 km plaza, real sun, night lights, bloom (any device)
//   Town      : camera + GPS + compass; one wonder or the whole fair arrives at your town centre (any phone)
//   WebXR     : Android Chrome / Quest, hit-test placement, life size down to 1:1000
//   Quick Look: iPhone Safari, life-size USDZ per wonder (plain <a rel="ar"> links in the page)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import qrcode from 'qrcode-generator';
import { LANDMARKS, byId, BELVEDERE } from './landmarks.js';
import { sunPosition } from './sun.js';
import { DIRS, solveLayout, yawForBearing, bearingOf, clearance, packCfg, unpackCfg } from './layout.js';
import { SPOTS, cableY } from './spots.js';
import { ALPHA0, prepare, applyAlpha, setCut, sunU, helix } from './xray.js';
import { loadSplats } from './splats.js';
import { createMission, metres } from './mission.js';
import { buildUSDZ } from './quicklook.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = (s) => document.querySelector(s);
const TC = window.TownCenter;
const qs = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer:coarse)').matches;
const D2R = Math.PI / 180;
const S = { mode: 'fair', night: qs.has('night'), focus: qs.get('w') && (byId[qs.get('w')] || qs.get('w') === 'all') ? qs.get('w') : 'all', all: true, hour: null, snap: false, xrScale: 1, bloom: !coarse,
  ui: ['clean', 'std', 'busy'].includes(qs.get('ui')) ? qs.get('ui') : 'std', bear: DIRS.includes(qs.get('to')) ? DIRS.indexOf(qs.get('to')) * 45 : null, dist: +qs.get('dist') > 0 ? Math.min(5000, +qs.get('dist')) : null,
  ia: 1, cut: 0, rep: qs.get('rep') === 'splats' ? 'splats' : 'mesh', wire: false, people: true, stand: null, linkAll: false };
const ASSET_VER = '3', EYE = 1.7;
// per-wonder settings: k = over-scale, lift = foundation height (m), face = compass bearing the front looks at (null = at you), a = solidity
const CFG = Object.fromEntries(LANDMARKS.map((L) => [L.id, { k: 1, lift: 0, face: null, a: ALPHA0[L.id], a0: ALPHA0[L.id] }]));
unpackCfg(qs.get('cfg'), CFG);
const kOf = (id) => CFG[id].k;

// ------------------------------------------------------------------------------------------------ renderer, scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: qs.has('poster') });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 2 : 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
renderer.localClippingEnabled = true;
const camera = new THREE.PerspectiveCamera(42, 1, 1, 120000);
const pmrem = new THREE.PMREMGenerator(renderer);

const sky = new Sky(); sky.scale.setScalar(45000);
const skyU = sky.material.uniforms;
skyU.turbidity.value = 3.2; skyU.rayleigh.value = 1.1; skyU.mieCoefficient.value = 0.0028; skyU.mieDirectionalG.value = 0.82;
scene.add(sky);
const skyScene = new THREE.Scene(); const skyForEnv = new Sky(); skyForEnv.scale.setScalar(45000); skyScene.add(skyForEnv); skyForEnv.material.uniforms.showSunDisc.value = 0;   // the directional light is the sun; a disc in the environment map blows everything out

const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a48, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 3.0); sun.castShadow = true;
sun.shadow.mapSize.set(coarse ? 2048 : 4096, coarse ? 2048 : 4096);
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 1.2;
scene.add(sun, sun.target);
const fog = new THREE.Fog(0xa9bdd6, 4000, 32000); scene.fog = fog;

// ground: a pale stone plaza with a 50 m grid (fair), or a shadow catcher on your street (town / XR)
function plazaTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#d6cbb8'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2200; i++) { const v = 175 + Math.random() * 60; g.fillStyle = `rgba(${v},${v - 6},${v - 18},.2)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 10, 2 + Math.random() * 10); }
  g.strokeStyle = 'rgba(70,58,44,.35)'; g.lineWidth = 3; g.strokeRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(70,58,44,.14)'; g.lineWidth = 1; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(k * 102.4, 0); g.lineTo(k * 102.4, 512); g.moveTo(0, k * 102.4); g.lineTo(512, k * 102.4); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(800, 800); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const plaza = new THREE.Mesh(new THREE.CircleGeometry(40000, 128).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: plazaTexture(), roughness: 0.92, metalness: 0 }));
plaza.material.color.set(0xded6ca); const basin = [0, 1, 2, 3].map(() => new THREE.Plane()); plaza.material.clippingPlanes = basin; plaza.material.clipIntersection = true;   // the strait is a real opening in the plaza, so nothing z-fights
plaza.receiveShadow = true; scene.add(plaza);
const water = new THREE.Mesh(new THREE.PlaneGeometry(3600, 520).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24415a, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.92 }));
water.position.y = -0.5; water.receiveShadow = true; scene.add(water);
const catcher = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }));
catcher.receiveShadow = true; catcher.visible = false; scene.add(catcher);
// a depth-only street: whatever is sunk below ground stays hidden in camera modes
const street = new THREE.Mesh(new THREE.CircleGeometry(20000, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ colorWrite: false })); street.renderOrder = -10; street.visible = false; scene.add(street);
const plinthMat = new THREE.MeshStandardMaterial({ color: 0xc9bda6, roughness: 0.85 });

// people for scale: always 1.75 m tall, whatever the wonder's scale, so an over-scale wonder reads as one
const personGeo = mergeGeometries([new THREE.CapsuleGeometry(0.21, 0.62, 3, 10).translate(0, 1.0, 0), new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.62, 0), new THREE.CylinderGeometry(0.09, 0.08, 0.8, 7).translate(0.1, 0.4, 0), new THREE.CylinderGeometry(0.09, 0.08, 0.8, 7).translate(-0.1, 0.4, 0)]);
const personMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
const CROWD = {                                   // [x, y, z, spread x, spread z, how many], model metres
  eiffel: [[0, 0, 0, 34, 34, 40], [0, 0, 125, 60, 22, 24, 1], [0, 62.2, 40, 26, 2, 12]], ferris: [[0, 1.2, 46, 60, 6, 26], [0, 0, 75, 70, 14, 20, 1]],
  geosphere: [[0, 0, 46, 26, 12, 30, 1], [0, 29.75, 0, 6, 6, 9]], pantheon: [[0, 0, 0, 13, 13, 16], [0, 0, 47, 13, 6, 14], [0, 0, 72, 24, 14, 26, 1]],
  giza: [[0, 0, 40, 110, 14, 60, 1], [-11.6, 43, 2.6, 1.6, 2, 3], [-240, 0, -120, 40, 40, 24, 1]], bridge: [[0, 67, 12.4, 620, 0.5, 60], [0, 67, -12.4, 620, 0.5, 40], [-600, 0, 60, 40, 20, 24, 1]] };
const SHIRTS = [0x2a3550, 0x8f2f2a, 0xd8cdb8, 0x3c6e71, 0xc98b2b, 0x5d4a7e, 0x23272e, 0x6b8f4e];
function rnd(seed) { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
function crowd(w) {
  const rows = CROWD[w.def.id], n = rows.reduce((q, r) => q + r[5], 0), r = rnd(w.def.id.length * 7919 + w.def.h | 0), k = kOf(w.def.id), M = new THREE.Matrix4(), c = new THREE.Color();
  if (!w.crowd) { w.crowd = new THREE.InstancedMesh(personGeo, personMat, n); w.crowd.castShadow = true; w.holder.add(w.crowd); w.crowd.frustumCulled = false; }
  let i = 0; rows.forEach(([x, y, z, sx, sz, q, out]) => { for (let j = 0; j < q; j++) { const s = (0.9 + r() * 0.18) / k; let px = x + (r() * 2 - 1) * sx, pz = z + (r() * 2 - 1) * sz; if (Math.hypot(px, pz) < 2.6 && y === 0) pz += 5;
    M.makeRotationY(r() * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(px, out ? -CFG[w.def.id].lift / k : y, pz); w.crowd.setMatrixAt(i, M); w.crowd.setColorAt(i++, c.setHex(SHIRTS[(r() * SHIRTS.length) | 0])); } });
  w.crowd.instanceMatrix.needsUpdate = true; if (w.crowd.instanceColor) w.crowd.instanceColor.needsUpdate = true;
}
// cars on the bridge: real-size cars, 24 m/s, both ways
const carGeo = mergeGeometries([new THREE.BoxGeometry(4.4, 0.62, 1.82).translate(0, 0.62, 0), new THREE.CylinderGeometry(1.0, 1.62, 0.55, 4, 1).rotateY(Math.PI / 4).scale(1.05, 1, 0.72).translate(-0.15, 1.2, 0), ...[[1.4, 0.8], [1.4, -0.8], [-1.4, 0.8], [-1.4, -0.8]].map(([x, z]) => new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10).rotateX(Math.PI / 2).translate(x, 0.33, z))]);
const CARS = 70; let cars = null;
function traffic(t) {
  const w = W.bridge; if (!w.model || !w.holder.visible) return; if (!cars) { cars = new THREE.InstancedMesh(carGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.4 }), CARS); cars.frustumCulled = false; const c = new THREE.Color(); for (let i = 0; i < CARS; i++) cars.setColorAt(i, c.setHex([0xd9dde2, 0x1b1e24, 0x8a1d1d, 0x2f4d78, 0xb9b29f, 0x59616b][i % 6])); w.holder.add(cars); }
  cars.visible = S.people; const k = kOf('bridge'), M = new THREE.Matrix4(), s = new THREE.Vector3(1 / k, 1 / k, 1 / k);
  for (let i = 0; i < CARS; i++) { const dir = i % 2 ? 1 : -1, lane = 2.2 + 3.4 * ((i >> 1) % 3), u = ((i * 0.6180339 + t * 24 * (0.85 + (i % 5) * 0.07) / k / 3100) % 1 + 1) % 1; M.makeScale(s.x, s.y, s.z).setPosition(dir * (u - 0.5) * 3100, 67.05, dir * lane); cars.setMatrixAt(i, M); }
  cars.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------------------------------------ wonders
const fair = new THREE.Group(); scene.add(fair);           // the layout group; town/XR moves and scales this
const W = {};                                               // id -> { def, holder, model, glow, mixer, ... }
LANDMARKS.forEach((L) => {
  const holder = new THREE.Group(); holder.name = L.id; fair.add(holder);
  const plinth = new THREE.Group(); plinth.visible = false; fair.add(plinth);
  W[L.id] = { def: L, holder, plinth, model: null, loading: null, glow: null, mixer: null, mats: [] };
});
// puts one wonder at x/z in the fair group's frame, with its scale, heading and foundation
function put(id, x, z, yaw) {
  const w = W[id], c = CFG[id], h = w.holder; h.position.set(x, c.lift, z); h.rotation.set(0, yaw, 0); h.scale.setScalar(c.k);
  const ck = c.k + '|' + c.lift; if (w.crowd && w.crowdK !== ck) { w.crowdK = ck; crowd(w); } if (w.crowd) w.crowd.visible = S.people;
  // raised foundations get a stone plinth down to the street
  const P = w.plinth; P.position.set(x, 0, z); P.rotation.y = yaw; P.visible = h.visible && c.lift > 0.05;
  if (P.visible) { const key = c.lift + '|' + c.k; if (P.userData.key !== key) { P.userData.key = key; P.children.forEach((m) => m.geometry.dispose()); P.clear();
    w.def.plinth.forEach(([px, pz, a, b]) => { [[1, 0, 1], [1.05, 0, 0.5], [1.1, 0, 0.22]].forEach(([g, , f]) => { const H = c.lift * f - (f < 1 ? 0 : 0.02), geo = b ? new THREE.BoxGeometry(a * c.k * g, H, b * c.k * g) : new THREE.CylinderGeometry(a * c.k * g, a * c.k * g, H, 96);
      const m = new THREE.Mesh(geo, plinthMat); m.position.set(px * c.k, H / 2, pz * c.k); m.castShadow = m.receiveShadow = true; P.add(m); }); }); } }
}
let LAY = null;
const solve = (bear = S.bear) => solveLayout(Object.fromEntries(LANDMARKS.map((L) => [L.id, kOf(L.id)])), Object.fromEntries(LANDMARKS.map((L) => [L.id, CFG[L.id].face])), bear || 0);
const BZ = -BELVEDERE.n;                          // the Belvedere in world coordinates is (0, 0, BZ)
function layoutFair() {
  LAY = solve();
  LANDMARKS.forEach((L) => { const p = LAY[L.id]; W[L.id].holder.visible = true; put(L.id, p.x, p.z + BZ, p.yaw); });
  const b = W.bridge.holder; water.position.set(b.position.x, -0.5, b.position.z); water.rotation.y = b.rotation.y; water.scale.setScalar(kOf('bridge')); water.updateMatrixWorld();
  [[1, 0, 1800], [-1, 0, 1800], [0, 1, 260], [0, -1, 260]].forEach(([x, z, d], i) => basin[i].setComponents(x, 0, z, -d + 1).applyMatrix4(water.matrixWorld));
}
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const progress = {};
function updateLoadbar() {
  const v = Object.values(progress); if (!v.length) return;
  const f = v.reduce((a, b) => a + b, 0) / v.length; $('#loadbar').style.width = (100 * f).toFixed(1) + '%';
  $('#loadtxt').textContent = `Loading ${v.filter((x) => x >= 1).length} of ${v.length} wonders…`;
  if (v.every((x) => x >= 1)) $('#loading').classList.add('done');
}
function loadWonder(id) {
  const w = W[id]; if (w.loading) return w.loading;
  progress[id] = 0; updateLoadbar();
  w.loading = new Promise((res, rej) => loader.load(`assets/${id}.glb?v=${ASSET_VER}`, (g) => {
    const m = g.scene; w.model = m; m.updateMatrixWorld(true); w.bbox0 = new THREE.Box3().setFromObject(m); w.holder.add(m);
    m.traverse((o) => { if (!o.isMesh) return;
      const mat = o.material; o.castShadow = !(mat.transparent); o.receiveShadow = !mat.isMeshBasicMaterial;
      if (mat.transparent) mat.depthWrite = false;
      if (mat.isMeshBasicMaterial) mat.toneMapped = false;            // baked light (Giza's Cycles bake, the Pantheon capture) is already display-referred
      w.mats.push({ m: mat, e: mat.emissive ? mat.emissive.clone() : null, c: mat.color ? mat.color.clone() : null });
    });
    if (g.animations.length) { w.mixer = new THREE.AnimationMixer(m); g.animations.forEach((a) => w.mixer.clipAction(a).play()); }
    prepare(w); applyAlpha(w, CFG[id], S.ia, S.wire); crowd(w); w.crowd.visible = S.people;
    buildGlow(w); applyNight(); progress[id] = 1; updateLoadbar(); res(w);
    if (id === 'pantheon' && S.rep === 'splats') setRep('splats');
    if (S.stand && S.stand.id === id) aimStand();
    if (S.mode === 'fair' && id === S.focus && !S.stand) frameFocus(false);
  }, (e) => { if (e.total) { progress[id] = Math.min(0.99, e.loaded / e.total); updateLoadbar(); } }, (err) => { progress[id] = 1; updateLoadbar(); toast(`Could not load ${id}: ${err.message || err}`); rej(err); }));
  return w.loading;
}

// ------------------------------------------------------------------------------------------------ night lights
const glowMat = (color, size) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uSize: { value: size }, uPx: { value: 600 }, uColor: { value: new THREE.Color(...color) }, uMode: { value: 0 } },
  vertexShader: `attribute float aPhase; uniform float uTime,uSize,uPx,uMode; varying float vA; varying vec3 vC; uniform vec3 uColor;
    vec3 hsv(float h){ return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
    void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
      float tw;
      if(uMode<0.5){ float t=uTime*(.6+fract(aPhase*7.31)*1.4)+aPhase*6.2831; tw=pow(max(0.,sin(t)),10.); vC=uColor; }
      else if(uMode<1.5){ tw=.55+.45*sin(aPhase*40.-uTime*3.); vC=hsv(fract(aPhase+uTime*.05)); }
      else { tw=.8+.2*sin(uTime*1.3+aPhase*20.); vC=uColor; }
      vA=tw; gl_PointSize=max(1.5,uSize*uPx/(-mv.z)*(.5+2.*tw)); }`,
  fragmentShader: `varying float vA; varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,0.,d); a*=a;
      gl_FragColor=vec4(vC*(.6+vA)*1.3,a*(.15+.85*vA)); }` });
function pointsFrom(pos, ph, mat) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const p = new THREE.Points(g, mat); p.frustumCulled = false; p.visible = false; return p;
}
function sampleMats(root, rx, n) {
  const pts = []; root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  root.traverse((o) => { if (o.isMesh && rx.test(o.material.name)) { const p = o.geometry.attributes.position; const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const step = Math.max(1, Math.floor(p.count / (n * 2))); for (let i = 0; i < p.count; i += step) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(M)); } });
  const k = Math.min(n, pts.length), pos = new Float32Array(k * 3), ph = new Float32Array(k);
  for (let i = 0; i < k; i++) { const v = pts[Math.floor(Math.random() * pts.length)]; pos.set([v.x, v.y, v.z], i * 3); ph[i] = Math.random(); }
  return [pos, ph];
}
function buildGlow(w) {
  const G = w.def.glow, m = w.model; let obj = null;
  if (G.kind === 'sparkle' || G.kind === 'facets') { const [pos, ph] = sampleMats(m, G.mats, G.count); obj = pointsFrom(pos, ph, glowMat(G.color, G.kind === 'facets' ? 0.9 : 1.6)); m.add(obj); }
  else if (G.kind === 'rim') {                     // a ring of LEDs on the rotor: rainbow chase, turns with the wheel
    const rotor = m.getObjectByName('Rotor'); const pos = new Float32Array(G.count * 3), ph = new Float32Array(G.count);
    for (let i = 0; i < G.count; i++) { const a = i / G.count * Math.PI * 2; pos.set([G.radius * Math.cos(a), G.radius * Math.sin(a), (i % 2 ? 1 : -1) * 2.5], i * 3); ph[i] = i / G.count; }
    obj = pointsFrom(pos, ph, glowMat([1, 1, 1], 1.4)); obj.material.uniforms.uMode.value = 1; (rotor || m).add(obj);
  } else if (G.kind === 'necklace') {              // lamps along both main cables
    const [pos, ph] = sampleMats(m, /^GG_Cable/, G.count); obj = pointsFrom(pos, ph, glowMat([1, 0.86, 0.55], 1.3)); obj.material.uniforms.uMode.value = 2; m.add(obj);
  } else if (G.kind === 'oculus') {                // the sun's shaft through the oculus (day) / a warm glow column (night)
    const h = 43.3, geo = new THREE.CylinderGeometry(4.0, 4.0, h, 48, 1, true); geo.translate(0, -h / 2, 0);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uI: { value: 1 }, uC: { value: new THREE.Color(1, 0.93, 0.78) } },
      vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY=-position.y/43.3; vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform float uI; uniform vec3 uC; varying float vY; varying vec3 vN, vV; void main(){ float r=1.-abs(dot(vN,vV)); float a=(.05+.22*pow(1.-r,2.))*(1.-vY*.45)*uI; gl_FragColor=vec4(uC*a,a); }' });
    obj = new THREE.Mesh(geo, mat); obj.position.set(0, 43.6, 0); obj.renderOrder = 5; obj.userData.shaft = true; m.add(obj);
  } else if (G.kind === 'sonlumiere') { obj = new THREE.Group(); obj.userData.son = true; m.add(obj); }
  w.glow = obj;
}

// ------------------------------------------------------------------------------------------------ sun, sky, day/night
function setSun(az, alt) {                         // az clockwise from north, alt above the horizon, degrees
  const a = az * D2R, e = Math.max(alt, -6) * D2R;
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  skyU.sunPosition.value.copy(dir); skyForEnv.material.uniforms.sunPosition.value.copy(dir);
  S.sunDir = dir; S.sunAlt = alt;
  const warm = THREE.MathUtils.clamp(alt / 25, 0, 1);
  sun.color.setRGB(1, 0.72 + 0.26 * warm, 0.5 + 0.42 * warm);
  refreshEnv();
}
let envRT = null, envT = 0;
function refreshEnv() {
  const now = performance.now(); clearTimeout(refreshEnv.t); if (envRT && now - envT < 400) { refreshEnv.t = setTimeout(refreshEnv, 420); return; } envT = now;
  ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'].forEach((k) => { skyForEnv.material.uniforms[k].value = skyU[k].value; });
  if (envRT) envRT.dispose(); envRT = pmrem.fromScene(skyScene, 0, 1, 60000); scene.environment = envRT.texture;
}
function applyNight() {
  const n = S.night || (S.sunAlt != null && S.sunAlt < -4); S.dark = n; sunU.uDim.value = n ? 0.34 : 0.55 + 0.45 * (S.sunAlt != null ? THREE.MathUtils.clamp((S.sunAlt + 2) / 14, 0, 1) : 1);
  const dusk = S.sunAlt != null ? THREE.MathUtils.clamp((S.sunAlt + 2) / 10, 0, 1) : 1;
  sun.intensity = n ? 0.0 : 0.4 + 2.5 * dusk;
  const city = S.mode !== 'fair';                 // over a camera feed at night, a little street light keeps the shapes readable
  hemi.intensity = n ? (city ? 0.5 : 0.3) : 0.35 + 0.38 * dusk; hemi.color.set(n ? (city ? 0xffc890 : 0x5060a0) : 0xcfe0ff);
  scene.environmentIntensity = n ? (S.mode === 'fair' ? 0.025 : 0.12) : 0.05 + 0.10 * dusk;
  sky.visible = S.mode === 'fair' && !n; scene.background = S.mode === 'fair' && n ? new THREE.Color(0x02040c) : null;
  fog.color.set(n ? 0x060912 : 0xbfd0e6);
  Object.values(W).forEach((w) => {
    w.mats.forEach(({ m, e }) => { if (e && m.emissive) m.emissive.copy(e).multiplyScalar(n ? (/^Pan_/.test(m.name) ? 1 : /Geo_Skin/.test(m.name) ? 3 : 9) : 1); });
    if (w.glow) { if (w.glow.isPoints) w.glow.visible = n; if (w.glow.userData.shaft) w.glow.material.uniforms.uI.value = n ? 0.55 : 1; }
  });
  bloomPass.strength = n ? 0.95 : 0.0; bloomPass.threshold = n ? 0.25 : 1; S.bloomOn = n && S.bloom;
  document.body.classList.toggle('night', n); document.querySelectorAll('.nightbtn').forEach((b) => b.classList.toggle('on', S.night));
}
function setHour(h) {                               // hero sun: an arbitrary June day at Paris-ish latitude unless we know where you are
  S.hour = h;                                       // local solar time on the June solstice: long golden evenings
  const lat = T.pos ? T.pos.lat : 41.9, lon = T.pos ? T.pos.lon : 12.5;
  const d = new Date(Date.UTC(new Date().getUTCFullYear(), 5, 21) + (h - lon / 15) * 3600e3);
  const s = sunPosition(d, lat, lon); setSun(s.az, s.alt); applyNight();
  S.date = d; if ($('#hour').value !== String(h)) $('#hour').value = h;
  $('#hourlbl').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
}

// ------------------------------------------------------------------------------------------------ post (fair only)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.6, 0.9); composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ------------------------------------------------------------------------------------------------ fair camera
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 20; controls.maxDistance = 45000;
controls.autoRotate = !qs.has('poster'); controls.autoRotateSpeed = 0.25;
const fly = { t: 1, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Vector3(), q1: new THREE.Vector3() };
function focusPose(id) {
  const w = W[id], L = w.def, k = kOf(id), h = L.h * k, c = w.holder.position.clone(); c.y = 0;
  const back = new THREE.Vector3(-c.x, 0, BZ - c.z).normalize(), side = new THREE.Vector3(back.z, 0, -back.x), portrait = innerWidth / innerHeight < 0.8 ? 1.35 : 1;   // seen from the Belvedere's side
  const front = CFG[id].face == null ? back : new THREE.Vector3(0, 0, 1).applyQuaternion(w.holder.quaternion), fs = CFG[id].face == null ? side : new THREE.Vector3(front.z, 0, -front.x);
  const kd = k ** 0.8, dist = (id === 'bridge' ? 900 * kd : id === 'giza' ? 520 * kd : Math.max(h / k * kd * 2.1, 130)) * portrait;   // a little less than k: bigger should look bigger
  const pos = c.clone().addScaledVector(front, dist).addScaledVector(fs, dist * (id === 'bridge' ? 0.85 : 0.45)); pos.y = id === 'bridge' ? 120 * k : id === 'giza' ? 62 * k : Math.max(h * 0.5, 28);
  const tgt = c.clone(); tgt.y = id === 'bridge' ? 95 * k : h * (id === 'pantheon' ? 0.42 : id === 'giza' ? 0.36 : 0.42);
  if (id === 'giza') tgt.add(front.clone().multiplyScalar(-110 * k)).add(fs.clone().multiplyScalar(-95 * k));
  return [pos, tgt];
}
function allPose() {                              // frame whatever the solver produced
  let f = 1; const c = new THREE.Vector3(); let n = 0; LANDMARKS.forEach((L) => { const p = LAY[L.id], b = Math.hypot(p.x, p.z), d0 = Math.hypot(L.e, L.n - BELVEDERE.n); f = Math.max(f, L.id === 'bridge' ? b / d0 * 0.8 : (b + L.h * p.k * 1.2) / (d0 + L.h * 1.2)); if (L.id !== 'bridge') { c.x += p.x; c.z += p.z; n++; } });
  f = Math.min(f, 9); const a = -(S.bear || 0) * D2R, p = new THREE.Vector3(1050 * f, 330 * f, 1050 * f).applyAxisAngle(upY, a); p.z += BZ; const t = new THREE.Vector3(60 * f, 60 * f, -760 * f).applyAxisAngle(upY, a); t.z += BZ; return [p, t];
}
function frameFocus(animate = true) {
  const [p, t] = S.focus === 'all' ? allPose() : focusPose(S.focus);
  if (!animate) { camera.position.copy(p); controls.target.copy(t); fly.t = 1; return; }
  fly.p0.copy(camera.position); fly.q0.copy(controls.target); fly.p1.copy(p); fly.q1.copy(t); fly.t = 0;
}
function fairPose() {
  camera.fov = innerWidth / innerHeight < 0.8 ? 55 : 42; camera.near = 1; camera.far = 120000; camera.updateProjectionMatrix();
  controls.enabled = true; plaza.visible = true; water.visible = true; catcher.visible = false; street.visible = false;
  fair.position.set(0, 0, 0); fair.rotation.set(0, 0, 0); fair.scale.setScalar(1); layoutFair();
}

// ------------------------------------------------------------------------------------------------ UI: cards
function cards() {
  const box = $('#cards'); box.innerHTML = '';
  const ql = S.ql;
  [{ id: 'all', name: 'All six', place: 'The whole fair', h: null, color: '#e7bd73' }, ...LANDMARKS].forEach((L) => {
    const el = document.createElement('div'); el.className = 'card' + ((S.focus === L.id) ? ' on' : ''); el.dataset.id = L.id; el.style.setProperty('--c', L.color);
    el.innerHTML = `<button class="cb"><b>${L.name}</b><span>${L.place}</span>${L.h ? `<i class="hh">${L.h} m</i>` : '<i>3 km</i>'}</button>` +
      (ql && L.id !== 'all' ? `<a class="qlink" rel="ar" href="${arLife(L.id)}"><img src="assets/${L.id}-poster.jpg" alt="${L.name} in AR, life size"><em>AR life size</em></a>` : '');
    el.querySelector('.cb').onclick = () => select(L.id); box.appendChild(el);
  });
  ['#tcards', '#xrcards'].forEach((sel) => { const b = $(sel); b.innerHTML = '';
    [{ id: 'all', name: 'All six' }, ...LANDMARKS].forEach((L) => { const c = document.createElement('button'); c.className = 'chip wchip'; c.dataset.id = L.id; c.textContent = L.name; c.onclick = () => select(L.id); b.appendChild(c); }); });
}
const fmtH = (L) => metres(L.h * kOf(L.id));
function facts() {
  const L = byId[S.focus]; $('#ftitle').textContent = L ? L.name : 'All six wonders';
  $('#fline').textContent = L ? L.line : 'Every wonder on one plaza at true relative scale. Pick one, push it over-scale, turn it to glass, or go and stand in it.';
  $('#facts').innerHTML = L ? L.facts.map((f) => `<li>${f}</li>`).join('') : LANDMARKS.map((x) => `<li><b>${x.name}</b> ${fmtH(x)}${kOf(x.id) !== 1 ? ` (×${kOf(x.id).toFixed(1)})` : ''}</li>`).join('');
  document.querySelectorAll('.card').forEach((c) => { const l = byId[c.dataset.id]; if (l) c.querySelector('.hh').textContent = fmtH(l) + (kOf(l.id) !== 1 ? ` · ×${kOf(l.id).toFixed(1)}` : ''); });
}
function select(id, keepStand) {
  if (S.stand && !keepStand && S.stand.id !== id) leaveStand(false);
  if (S.focus !== id) arPick = null;
  S.focus = id; document.querySelectorAll('.card,.wchip').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
  { const box = $('#cards'), c = box.querySelector('.on'); if (c) box.scrollLeft = c.offsetLeft - box.offsetLeft - 60; }
  if (id !== 'all') loadWonder(id).catch(() => {});
  facts(); syncUI();
  if (S.stand) return url();
  if (S.mode === 'fair') frameFocus(true); else if (S.mode === 'town') placeTown(true); else if (S.mode === 'xr' && xr.placed) placeXR(xr.lastHit);
  url();
}
let urlT; function url() {                         // every setting lives in the address bar, so a link reproduces the view
  clearTimeout(urlT); urlT = setTimeout(() => {
    const p = [['w', S.focus]], c = packCfg(CFG); if (c) p.push(['cfg', c]); if (S.stand) p.push(['spot', S.stand.id + '.' + S.stand.spot.id]); if (S.ui !== 'std') p.push(['ui', S.ui]); if (S.bear != null) p.push(['to', DIRS[S.bear / 45]]); if (S.dist) p.push(['dist', S.dist]);
    if (S.rep !== 'mesh') p.push(['rep', S.rep]); if (S.ia !== 1) p.push(['ia', S.ia.toFixed(2)]); if (S.cut) p.push(['cut', S.cut.toFixed(2)]); if (S.hour != null && Math.abs(S.hour - 8.8) > 0.02 && S.mode === 'fair') p.push(['hour', S.hour.toFixed(2)]); ['lat', 'lon'].forEach((k) => { if (qs.has(k)) p.push([k, qs.get(k)]); });
    history.replaceState(null, '', '?' + p.map(([a, b]) => a + '=' + encodeURIComponent(b)).join('&') + (S.night ? '&night' : '')); }, 250);
}

// ------------------------------------------------------------------------------------------------ settings: scale, heading, foundation, glass
const targets = () => (S.focus === 'all' || S.linkAll ? LANDMARKS.map((l) => l.id) : [S.focus]);
function relayout() {
  if (S.mode === 'fair') layoutFair(); else if (S.mode === 'town') { if (S.stand) { const L = byId[S.stand.id]; put(L.id, 0, 0, W[L.id].holder.rotation.y); } else placeTown(false); } else if (S.mode === 'xr' && xr.placed) placeXR(xr.lastHit);
  street.visible = S.mode !== 'fair' && Object.values(CFG).some((c) => c.lift < 0);
}
function setCfg(patch, { frame: reframe = false } = {}) {
  targets().forEach((id) => { const c = CFG[id]; Object.assign(c, patch); c.k = THREE.MathUtils.clamp(c.k, 1, 10); c.lift = THREE.MathUtils.clamp(c.lift, -10, 10); });
  relayout(); if ('a' in patch) glass(); if (S.mode === 'fair' && !S.stand && reframe) frameFocus(true); facts(); syncUI(); url();
}
function glass() { Object.values(W).forEach((w) => applyAlpha(w, CFG[w.def.id], S.ia, S.wire)); }
function setBear(b) { S.bear = b; if (S.mode !== 'town' || !S.stand) relayout(); if (S.mode === 'fair' && !S.stand) frameFocus(true); syncUI(); url(); }
function setCutAll(v) { S.cut = v; syncUI(); url(); }
async function setRep(kind) {
  const w = W.pantheon; S.rep = kind; syncUI(); url(); await loadWonder('pantheon');
  if (kind === 'splats' && !w.splats) { if (w.splatP) return; $('#repnote').textContent = 'Loading 485,000 splats (7.4 MB)…';
    try { w.splatP = loadSplats(`assets/pantheon.splat.gz?v=${ASSET_VER}`, (f) => { $('#repnote').textContent = `Loading 485,000 splats… ${Math.round(f * 100)}%`; }); w.splats = await w.splatP; w.splats.renderOrder = 1.5; w.model.add(w.splats); }
    catch (e) { w.splatP = null; S.rep = 'mesh'; toast('Live splats could not load: ' + (e.message || e)); } }
  $('#repnote').textContent = S.rep === 'splats' ? 'The capture itself: every splat sorted and drawn live. Heavier than the mesh.' : 'The capture fused to a 200,000-triangle mesh with a baked texture. Light enough for a phone.';
  if (w.splats) w.splats.visible = S.rep === 'splats'; if (w.interior) w.interior.visible = S.rep !== 'splats'; syncUI(); url();
}

// ------------------------------------------------------------------------------------------------ stand here: first person at 1.7 m
const keys = new Set(), joy = { x: 0, y: 0 }; const wp = new THREE.Vector3(), wl = new THREE.Vector3();
const SPEED = 4;
function spotLocal(st, out) {                      // feet, in the wonder's metres; rides move by themselves
  const s = st.spot;
  if (s.ride === 'capsule') { const c = W.ferris.model && W.ferris.model.getObjectByName('Carrier_0'); if (c) { c.getWorldPosition(out); W.ferris.holder.worldToLocal(out); const cap = c.children[0]; if (cap) { cap.getWorldPosition(out); W.ferris.holder.worldToLocal(out); } } out.y -= 1.15; out.z += 2.2; return out; }
  if (s.ride === 'cable') { const x = -640 + 1280 * st.t; return out.set(x, cableY(x) + 0.5, 13.7); }
  if (s.ride === 'helix') { const [x, y, z] = helix(THREE.MathUtils.clamp(st.t, 0, 1)); return out.set(x, y, z); }
  if (s.edge) { const k = kOf(st.id); return out.set(s.edge[0] + (s.p[0] - s.edge[0]) / k, 0, s.edge[2] + (s.p[2] - s.edge[2]) / k); }
  return out.fromArray(s.p);
}
function aimStand() {                              // face what the spot is about
  const st = S.stand, w = W[st.id]; if (!st) return; w.holder.updateWorldMatrix(true, false); if (w.model) w.model.updateWorldMatrix(true, true);
  const k = kOf(st.id) * fair.scale.x; spotLocal(st, wp); w.holder.localToWorld(wp); wp.y += EYE;
  if (st.spot.ride === 'cable') { spotLocal({ ...st, t: Math.min(1, st.t + 0.12) }, wl); w.holder.localToWorld(wl); } else if (st.spot.ride === 'helix') { spotLocal({ ...st, t: st.t + 0.05 }, wl); w.holder.localToWorld(wl); wl.y += EYE; } else w.holder.localToWorld(wl.fromArray(st.spot.look));
  wl.sub(wp); st.dirYaw = Math.atan2(-wl.x, -wl.z); look.yaw = st.dirYaw; look.pitch = THREE.MathUtils.clamp(Math.atan2(wl.y, Math.hypot(wl.x, wl.z)), -1.45, st.spot.edge && k > 1 ? 0.62 : 1.52);
}
function enterStand(id, sid) {
  const spot = SPOTS[id].find((s) => s.id === sid) || SPOTS[id][0]; S.stand = { id, spot, walk: new THREE.Vector3(), t: 0.02, dir: 1, dirYaw: 0 };
  select(id, true); document.body.classList.add('standing'); controls.enabled = false; fly.t = 1; loadWonder(id).catch(() => {});
  if (S.mode === 'fair') { camera.fov = (spot.fov || 70) * (innerWidth < innerHeight ? 1.12 : 1); camera.near = /inside|king|oculus|floor|doors|helix/.test(spot.id) ? 0.08 : 0.25; camera.updateProjectionMatrix(); aimStand(); }
  else if (S.mode === 'town') { Object.values(W).forEach((w) => { w.holder.visible = w.def.id === id; w.plinth.visible = false; }); camera.near = 0.15; camera.updateProjectionMatrix();
    const head = heading(); put(id, 0, 0, CFG[id].face == null ? 0 : yawForBearing(CFG[id].face)); aimStand();
    if (CFG[id].face == null) { put(id, 0, 0, -head * D2R - look.yaw); aimStand(); }      // turn the wonder so the view you came for is straight ahead
    if (O.seen) look.pitch = 0; hud(`${byId[id].name}: ${spot.name.toLowerCase()}`, O.seen ? 'Turn and look up. Walk with the stick.' : 'Drag to look. Walk with the stick or W A S D.'); }
  else if (S.mode === 'xr' && xr.placed) placeXR(xr.lastHit);
  $('#stname').textContent = spot.name; $('#stsub').textContent = `${byId[id].name}${kOf(id) !== 1 ? ` at ×${kOf(id).toFixed(1)}` : ''}`; syncUI(); url();
}
function leaveStand(reframe = true) {
  if (!S.stand) return; S.stand = null; document.body.classList.remove('standing'); look.trim = 0;
  if (S.mode === 'fair') { fairPose(); if (reframe) frameFocus(false); } else if (S.mode === 'town') { camera.near = 1; camera.updateProjectionMatrix(); look.yaw = 0; look.pitch = 0.12; if (reframe) placeTown(true); } else if (S.mode === 'xr' && xr.placed && reframe) placeXR(xr.lastHit);
  syncUI(); url();
}
function walk(dt) {
  const st = S.stand, id = st.id, k = kOf(id), fx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + joy.x, fz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - joy.y, run = keys.has('shift') ? 4 : 1;
  if (st.spot.ride) { if (st.spot.ride !== 'capsule') { const len = st.spot.ride === 'cable' ? 1350 : 390; if (fz) st.dir = Math.sign(fz); st.t += st.dir * dt * (fz ? 14 * run : 5) / len; if (st.t > 1) { st.t = 1; st.dir = -1; } if (st.t < 0) { st.t = 0; st.dir = 1; } } return; }
  if (!fx && !fz) return; const v = SPEED * run * Math.max(1, k ** 0.7) * (/base|shore|under|gate|deck|foot|corner|between|legs/.test(st.spot.id) ? 1.6 : 1) * dt, y = Math.atan2(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]);
  const d = tmpV.set(Math.sin(y) * fz - Math.cos(y) * fx, 0, Math.cos(y) * fz + Math.sin(y) * fx); if (d.lengthSq() > 1) d.normalize(); d.multiplyScalar(v);
  // keep feet on the floor: walls of the rotunda, edges of decks and chambers
  const yaw = W[id].holder.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw), n = st.walk.clone().add(d), P = st.spot.p, lx = P[0] + (n.x * c - n.z * s) / k, lz = P[2] + (n.x * s + n.z * c) / k; let ok = true;
  if (id === 'pantheon' && P[1] < 1) ok = Math.hypot(lx, lz) < 19.6 || (Math.abs(lx) < 2.2 && lz > 0 && lz < 33) || lz >= 32; if (st.spot.id === 'rim') ok = Math.hypot(lx, lz) > 4.4 && Math.hypot(lx, lz) < 7.5;
  if (/deck|gate/.test(st.spot.id)) ok = Math.abs(lz) < 13 && Math.abs(lx) < 1550; if (st.spot.id === 'king') ok = lx > -13.9 && lx < -9.4 && lz > -2.2 && lz < 6.9; if (id === 'geosphere' && st.spot.id === 'inside') ok = Math.hypot(lx, lz) < 8.1 && Math.hypot(lx, lz) > 1.5; if (st.spot.id === 'summit' || st.spot.id === 'top') ok = Math.hypot(n.x, n.z) < 3 * k;
  if (ok) st.walk.copy(n);
}
function standFrame(dt) {                          // fair: the camera goes to the spot. town: the spot comes to the camera.
  const st = S.stand, w = W[st.id]; walk(dt); w.holder.updateWorldMatrix(true, false); spotLocal(st, wp); const street0 = !st.spot.ride && st.spot.p[1] === 0 && !(st.id === 'pantheon' && Math.hypot(st.spot.p[0], st.spot.p[2]) < 60);
  w.holder.localToWorld(wp); wp.add(st.walk); if (street0) wp.y = fair.position.y;
  if (S.mode === 'fair') { camera.position.set(wp.x, wp.y + EYE, wp.z); camera.quaternion.setFromEuler(eul.set(look.pitch, look.yaw, 0, 'YXZ')); controls.target.copy(camera.position); }
  else if (S.mode === 'town') camera.position.set(0, 0, 0), fair.position.sub(wp).add(tmpV.set(0, -EYE, 0));
}
const heading = () => { const f = tmpH.set(0, 0, -1).applyQuaternion(camera.quaternion); if (Math.abs(f.y) > 0.97) f.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(f.y > 0 ? -1 : 1); return (Math.atan2(f.x, -f.z) / D2R + 360) % 360; }, tmpH = new THREE.Vector3();
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range') return; const k = e.key.toLowerCase(); if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (S.stand && /^(w|a|s|d|shift|arrow)/.test(k)) { keys.add(k); if (k.startsWith('arrow')) e.preventDefault(); return; }
  if (k === 'h') setUI(S.ui === 'clean' ? S.lastUI || 'std' : 'clean'); else if (k === 'm') setUI(S.ui === 'busy' ? 'std' : 'busy'); else if (k === 'n') $('#btnNight').click(); else if (k === 'escape') { if (S.stand) leaveStand(); else if (S.ui === 'clean') setUI(S.lastUI || 'std'); }
  else if (k === '=' || k === '+') bumpK(1.25); else if (k === '-') bumpK(0.8); else if (/^[0-6]$/.test(k)) select(k === '0' ? 'all' : LANDMARKS[k - 1].id);
});
addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (e.key === 'Shift') ['w', 'a', 's', 'd'].forEach((q) => { if (!e.shiftKey) keys.delete('shift'); void q; }); }); addEventListener('blur', () => keys.clear());
const bumpK = (f) => { const ids = targets(); setCfg({ k: Math.round(kOf(ids[0]) * f * 10) / 10 }, { frame: true }); };
{ const j = $('#joy'), n = $('#joy i'); let id = null; const mv = (e) => { const r = j.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.x = Math.abs(x) < 0.12 ? 0 : x; joy.y = Math.abs(y) < 0.12 ? 0 : y; n.style.transform = `translate(${x * 30}px,${y * 30}px)`; };
  j.addEventListener('pointerdown', (e) => { id = e.pointerId; j.setPointerCapture(id); mv(e); }); j.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); ['pointerup', 'pointercancel'].forEach((k) => j.addEventListener(k, () => { id = null; joy.x = joy.y = 0; n.style.transform = ''; })); }

// ------------------------------------------------------------------------------------------------ camera backdrop + sensors
const video = $('#cam'); let stream = null;
async function startVideo() {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: coarse ? 'environment' : 'user', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  video.srcObject = stream; video.style.transform = coarse ? '' : 'scaleX(-1)'; await video.play(); document.body.classList.add('camera');
}
function stopVideo() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; document.body.classList.remove('camera'); }
const zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
function orientationQuaternion(out, a, b, g, scr) { eul.set(b * D2R, a * D2R, -g * D2R, 'YXZ'); out.setFromEuler(eul); out.multiply(q1); return out.multiply(q0.setFromAxisAngle(zee, -scr * D2R)); }
const O = { kind: 'none', q: new THREE.Quaternion(), compass: null, yawOff: 0, seen: false };
function onOrient(e, abs) {
  if (e.alpha == null || e.beta == null) return;
  if (abs) O.kind = 'absolute'; else if (O.kind === 'absolute') return; else O.kind = e.webkitCompassHeading != null ? 'ios' : 'relative';
  O.seen = true; O.compass = e.webkitCompassHeading != null ? e.webkitCompassHeading : null;
  orientationQuaternion(O.q, e.alpha, e.beta, e.gamma, (screen.orientation && screen.orientation.angle) || window.orientation || 0);
}
async function startOrientation() {
  const DOE = window.DeviceOrientationEvent;
  if (!O.bound) { O.bound = true; addEventListener('deviceorientationabsolute', (e) => onOrient(e, true), true); addEventListener('deviceorientation', (e) => onOrient(e, false), true); }
  if (DOE && typeof DOE.requestPermission === 'function') { try { await DOE.requestPermission(); } catch (e) { /* denied: drag-to-look */ } }
  await new Promise((r) => setTimeout(r, 900)); return O.seen;
}
const look = { yaw: 0, pitch: 0.12, trim: 0 };
const tmpV = new THREE.Vector3(), yawQ = new THREE.Quaternion(), upY = new THREE.Vector3(0, 1, 0);
function cameraFromSensors() {
  if (!O.seen) { camera.quaternion.setFromEuler(eul.set(look.pitch, look.yaw, 0, 'YXZ')); return; }
  if (O.kind === 'ios' && O.compass != null) {
    tmpV.set(0, 0, -1).applyQuaternion(O.q);
    if (Math.abs(tmpV.y) < 0.82) { const h = Math.atan2(tmpV.x, -tmpV.z), c = O.compass * D2R; let err = Math.atan2(Math.sin(c - h), Math.cos(c - h));
      if (!O.init) { O.yawOff = err; O.init = true; } else O.yawOff = Math.atan2(Math.sin(O.yawOff + (err - O.yawOff) * 0.04), Math.cos(O.yawOff + (err - O.yawOff) * 0.04)); }
  }
  yawQ.setFromAxisAngle(upY, -(O.kind === 'ios' ? O.yawOff : 0) + look.trim);
  camera.quaternion.copy(yawQ).multiply(O.q);
}
const ptr = new Map(); let pinch0 = 0;
const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => { ptr.set(e.pointerId, e); if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); } });
['pointerup', 'pointercancel', 'pointerleave'].forEach((k) => cv.addEventListener(k, (e) => ptr.delete(e.pointerId)));
cv.addEventListener('pointermove', (e) => {
  const prev = ptr.get(e.pointerId); if (!prev || !(S.mode === 'town' || (S.mode === 'fair' && S.stand))) return;
  if (ptr.size === 2) { ptr.set(e.pointerId, e); const [a, b] = [...ptr.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch0) zoomOr(d / pinch0); pinch0 = d; return; }
  const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY; ptr.set(e.pointerId, e);
  if (O.seen && S.mode === 'town') look.trim += dx * 0.004; else { look.yaw += dx * 0.004; look.pitch = THREE.MathUtils.clamp(look.pitch + dy * 0.004, -1.52, 1.52); }
});
const zoomOr = (f) => { if (S.stand) { camera.fov = THREE.MathUtils.clamp(camera.fov / f, 18, 100); camera.updateProjectionMatrix(); } else setSize(kOf(targets()[0]) * f); };
cv.addEventListener('wheel', (e) => { if (S.mode === 'town' || S.stand) { zoomOr(Math.exp(-e.deltaY * 0.001)); e.preventDefault(); } }, { passive: false });
function setSize(v) { setCfg({ k: v }); }
$('#size').oninput = (e) => setSize(+e.target.value);

// ------------------------------------------------------------------------------------------------ town square
const T = { pos: null, anchor: null, cands: [], watch: null, method: null, fairE: 0, fairN: 0 };
const compass8 = (b) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
async function getPosition() {
  if (qs.has('lat')) return { lat: +qs.get('lat'), lon: +qs.get('lon'), acc: 5, fake: true };
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }));
}
async function enterTown() {
  if (S.stand) leaveStand(false);
  S.mode = 'town'; document.body.dataset.mode = 'town'; document.body.classList.remove('sheet'); toast('Allow motion, camera and location when asked.');
  let sensors = false; try { sensors = await startOrientation(); } catch (e) { /* none */ }
  try { await startVideo(); } catch (e) { toast('No camera (' + (e.message || e.name) + '): showing a sky instead.'); }
  controls.enabled = false; plaza.visible = false; water.visible = false; catcher.visible = true; sky.visible = !stream;
  camera.fov = coarse ? 62 : 55; camera.near = 1; camera.far = 40000; camera.position.set(0, 0, 0); camera.updateProjectionMatrix();
  look.yaw = 0; look.pitch = 0.12; look.trim = 0; syncUI();
  hud('Finding your town centre…', sensors ? 'Drag sideways to trim the compass.' : 'No motion sensor: drag to look around.');
  try { T.pos = await getPosition(); } catch (e) { T.pos = null; toast('No location (' + (e.message || 'denied') + '): the fair opens in front of you, facing north.'); }
  const s = sunPosition(new Date(), T.pos ? T.pos.lat : 45, T.pos ? T.pos.lon : 0); setSun(s.az, s.alt); applyNight();
  if (T.pos) {
    hud('Asking OpenStreetMap for the town centre…', '');
    const r = await TC.find(T.pos.lat, T.pos.lon, { noCache: qs.has('nocache') });
    T.cands = [r.anchor, ...r.others]; T.method = r.method; setAnchor(r.anchor);
    if (!T.pos.fake && navigator.geolocation) { if (T.watch) navigator.geolocation.clearWatch(T.watch);
      T.watch = navigator.geolocation.watchPosition((p) => { if (p.coords.accuracy < 60) { T.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }; placeTown(false); } }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 }); }
  } else { T.anchor = null; placeTown(true); }
}
function setAnchor(a) {
  T.anchor = a; if (S.bear != null) { S.bear = null; syncUI(); } placeTown(true);
  const l = $('#cands'); l.innerHTML = '';
  T.cands.forEach((c) => { const b = document.createElement('button'); b.className = 'chip' + (c === a ? ' on' : ''); b.textContent = `${c.name} · ${c.kind} · ${Math.round(c.dist)} m`; b.onclick = () => setAnchor(c); l.appendChild(b); });
}
// Where does each wonder stand, in metres east/north of you?
function townLayout() {
  let ae = 0, an = 600;                                   // no anchor: 600 m north
  if (T.pos && T.anchor) { const o = TC.enu(T.pos, T.anchor); ae = o.e; an = o.n; }
  if (S.bear != null) { const d = S.dist || Math.max(250, Math.min(1200, Math.hypot(ae, an))); ae = d * Math.sin(S.bear * D2R); an = d * Math.cos(S.bear * D2R); }   // you chose a direction: it goes there
  let d = Math.hypot(ae, an); const b = d < 5 ? 0 : Math.atan2(ae, an), out = []; if (S.dist) d = S.dist;
  if (S.focus === 'all') {
    // the fair stands with you at its Belvedere; if the centre is far off, the whole fair moves out to it
    const lay = solve(b / D2R), over = LANDMARKS.some((L) => kOf(L.id) > 1), shift = d >= 400 && !over ? d + BELVEDERE.n : 0; T.moved = !shift;
    LANDMARKS.forEach((L) => { const p = lay[L.id]; out.push({ id: L.id, e: p.x + Math.sin(b) * shift, n: -p.z + Math.cos(b) * shift, yaw: p.yaw }); });
  } else {
    const L = byId[S.focus], min = Math.max(L.h * kOf(L.id) * 0.35, clearance(L, kOf(L.id)) + 40, S.dist ? 0 : 250); T.moved = d < min; const r = Math.max(d, min), e = r * Math.sin(b), n = r * Math.cos(b);
    out.push({ id: L.id, e, n, yaw: CFG[L.id].face == null ? Math.atan2(-e, n) : yawForBearing(CFG[L.id].face) });
  }
  return out;
}
function placeTown(snap) {
  if (S.mode !== 'town' || S.stand) return;
  const lay = townLayout(); const ids = new Set(lay.map((x) => x.id));
  fair.position.set(0, -1.5, 0); fair.rotation.set(0, 0, 0); fair.scale.setScalar(1);
  Object.values(W).forEach((w) => { w.holder.visible = ids.has(w.def.id); if (!w.holder.visible) w.plinth.visible = false; });
  lay.forEach(({ id, e, n, yaw }) => { const w = W[id]; loadWonder(id).catch(() => {}); put(id, e, -n, yaw); w.e = e; w.n = n; });
  T.lay = lay; street.visible = Object.values(CFG).some((c) => c.lift < 0); updateTownHud();
}
function updateTownHud() {
  if (S.mode !== 'town') return;
  const f = T.lay && T.lay[0]; if (!f) return;
  const L = S.focus === 'all' ? null : byId[S.focus];
  const d = Math.hypot(f.e, f.n), b = (Math.atan2(f.e, f.n) / D2R + 360) % 360;
  const where = S.bear != null ? `to the ${{ N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' }[DIRS[S.bear / 45]]}` : T.anchor && T.method !== 'you' ? `at ${T.anchor.name}` : 'around you';
  const ang = L ? Math.atan2(L.h * kOf(L.id), d) / D2R : 0;
  hud(L ? `${L.name} ${where}` : `The World’s Fair ${where}`,
    (L ? `${Math.round(d)} m ${compass8(b)} · looks ${ang.toFixed(0)}° tall (a fist at arm’s length is ~10°)` : `${T.moved ? 'You are at its Belvedere' : `${Math.round(d)} m ${compass8(b)}`} · turn around: it spans 3 km`) +
    (T.moved && L ? ' · set back so you are not inside it' : '') + (T.method === 'nominatim' ? ' · centre from Nominatim' : T.method === 'you' ? ' · no civic landmark found' : ''));
}

// ------------------------------------------------------------------------------------------------ labels + edge arrows + mini-map
const labels = {};
LANDMARKS.forEach((L) => { const el = document.createElement('div'); el.className = 'lbl'; el.style.setProperty('--c', L.color); el.innerHTML = `<b>${L.name}</b><span></span>`; el.onclick = () => select(L.id); $('#labels').appendChild(el); labels[L.id] = el; });
const pv = new THREE.Vector3();
function updateLabels() {
  const show = S.mode !== 'xr' && !S.stand;
  const camPos = camera.getWorldPosition(new THREE.Vector3());
  let off = null;
  LANDMARKS.forEach((L) => {
    const w = W[L.id], el = labels[L.id];
    if (!show || !w.holder.visible || !w.model) { el.style.display = 'none'; return; }
    w.holder.getWorldPosition(pv); const sc = kOf(L.id) * fair.scale.x;
    const dist = pv.distanceTo(camPos);
    pv.y += (L.h * 1.06 + 4) * sc; pv.project(camera);
    const vis = pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.1;
    if (!vis) { el.style.display = 'none'; if (S.focus === L.id || S.focus === 'all') { if (!off || dist < off.d) off = { d: dist, L, x: pv.x * (pv.z < 1 ? 1 : -1) }; } return; }
    el.style.display = ''; el.style.transform = `translate(${((pv.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - pv.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
    el.querySelector('span').textContent = `${metres(dist)} away · ${fmtH(L)} tall` + (kOf(L.id) !== 1 ? ` ×${kOf(L.id).toFixed(1)}` : '');
    el.classList.toggle('dim', S.focus !== 'all' && S.focus !== L.id);
  });
  const a = $('#edge');
  if (S.mode === 'town' && off && show) { a.textContent = off.x < 0 ? `◀ ${off.L.name}` : `${off.L.name} ▶`; a.className = 'show ' + (off.x < 0 ? 'l' : 'r'); } else a.className = '';
}
const mm = $('#minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  if (S.mode !== 'town' && S.mode !== 'fair') return;
  const dpr = Math.min(2, devicePixelRatio), R = mm.clientWidth / 2; if (R < 12) return; if (mm.width !== R * 2 * dpr) { mm.width = mm.height = R * 2 * dpr; }
  mg.setTransform(dpr, 0, 0, dpr, 0, 0); mg.clearRect(0, 0, R * 2, R * 2);
  const me = S.mode === 'town' ? { x: 0, z: 0 } : { x: camera.position.x, z: camera.position.z };
  const fw = tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion); const head = Math.atan2(fw.x, -fw.z);
  let ext = 300; Object.values(W).forEach((w) => { if (w.holder.visible) { w.holder.getWorldPosition(pv); ext = Math.max(ext, Math.hypot(pv.x - me.x, pv.z - me.z) + w.def.r * (w.def.id === 'bridge' ? 0.5 : 1)); } });
  ext = Math.min(ext, 24000); const k = (R - 8) / ext;
  mg.save(); mg.translate(R, R); mg.beginPath(); mg.arc(0, 0, R - 1, 0, 7); mg.fillStyle = 'rgba(10,14,26,.66)'; mg.fill(); mg.clip();
  mg.strokeStyle = 'rgba(255,255,255,.08)'; const st = ext > 6000 ? 5000 : ext > 2400 ? 1000 : 500; for (let r = st; r < ext; r += st) { mg.beginPath(); mg.arc(0, 0, r * k, 0, 7); mg.stroke(); }
  LANDMARKS.forEach((L) => { const w = W[L.id]; if (!w.holder.visible) return; w.holder.getWorldPosition(pv); const x = (pv.x - me.x) * k, y = (pv.z - me.z) * k;
    mg.fillStyle = L.color; mg.globalAlpha = S.focus === 'all' || S.focus === L.id ? 0.95 : 0.35;
    if (L.id === 'bridge') { const ang = w.holder.rotation.y; mg.save(); mg.translate(x, y); mg.rotate(-ang); mg.fillRect(-1563 * k * w.holder.scale.x, -2, 3126 * k * w.holder.scale.x, 4); mg.restore(); }
    else { mg.beginPath(); mg.arc(x, y, Math.max(3, L.r * 0.6 * k * w.holder.scale.x), 0, 7); mg.fill(); } });
  mg.globalAlpha = 1; mg.rotate(head); mg.beginPath(); mg.moveTo(0, 0); mg.arc(0, 0, R * 0.55, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); mg.closePath(); mg.fillStyle = 'rgba(255,255,255,.14)'; mg.fill();
  mg.beginPath(); mg.arc(0, 0, 4, 0, 7); mg.fillStyle = '#fff'; mg.fill(); mg.restore();
  mg.fillStyle = 'rgba(255,255,255,.75)'; mg.font = '600 10px system-ui'; mg.textAlign = 'center'; mg.fillText('N', R, 11);
  $('#mmscale').textContent = ext > 1500 ? `${(ext / 1000).toFixed(1)} km` : `${Math.round(ext)} m`;
}

// ------------------------------------------------------------------------------------------------ WebXR
const xr = { session: null, hit: null, placed: false, reticle: null, lastHit: null };
async function xrSupported() { try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch (e) { return false; } }
async function enterXR() {
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
  xr.session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'light-estimation'], domOverlay: { root: $('#xrui') } });
  if (S.stand) leaveStand(false); S.mode = 'xr'; document.body.dataset.mode = 'xr'; document.body.classList.remove('sheet'); $('#xrui').appendChild($('#side')); controls.enabled = false; plaza.visible = false; water.visible = false; sky.visible = false; catcher.visible = true; scene.background = null; xr.placed = false;
  camera.near = 0.05; camera.far = 20000;              // three passes these to the XR session's depthNear/depthFar
  fair.visible = false;
  if (!xr.reticle) { xr.reticle = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd28a })); xr.reticle.matrixAutoUpdate = false; scene.add(xr.reticle); }
  await renderer.xr.setSession(xr.session);
  const viewer = await xr.session.requestReferenceSpace('viewer'); xr.hit = await xr.session.requestHitTestSource({ space: viewer });
  xr.session.addEventListener('select', () => { if (xr.reticle.visible) { xr.lastHit = new THREE.Matrix4().copy(xr.reticle.matrix); placeXR(xr.lastHit); } });
  xr.session.addEventListener('end', () => { xr.hit = null; renderer.xr.enabled = false; xr.session = null; fair.visible = true; document.body.insertBefore($('#side'), $('#dock')); S.stand = null; document.body.classList.remove('standing', 'sheet'); exitToFair(); });
  const s = sunPosition(new Date(), 45, 0); setSun(s.az, Math.max(25, s.alt)); applyNight();
  setXRScale(S.xrScale);
}
function placeXR(M) {
  if (!M) return; const hitP = new THREE.Vector3().setFromMatrixPosition(M);
  const cam = renderer.xr.getCamera(); const cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const fwd = hitP.clone().sub(cp); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
  const sc = 1 / S.xrScale; fair.scale.setScalar(sc); fair.visible = true; xr.placed = true;
  street.visible = Object.values(CFG).some((c) => c.lift < 0);
  if (S.stand) {                                   // life size, standing on the spot: your feet are the spot's feet
    const st = S.stand; fair.scale.setScalar(1); Object.values(W).forEach((v) => { v.holder.visible = v.def.id === st.id; v.plinth.visible = false; }); fair.position.set(0, 0, 0); fair.rotation.set(0, 0, 0); put(st.id, 0, 0, 0); aimStand();
    fair.rotation.y = Math.atan2(-fwd.x, -fwd.z) - st.dirYaw; fair.updateMatrixWorld(true); spotLocal(st, wp); W[st.id].holder.localToWorld(wp); fair.position.set(cp.x, hitP.y, cp.z).sub(wp); street.visible = false;
    $('#xrhint').textContent = `${st.spot.name} · look around, look up`; return;
  }
  if (S.focus === 'all') {
    layoutFair(); LANDMARKS.forEach((L) => loadWonder(L.id).catch(() => {}));
    // the Belvedere goes to the hit point, the fair's north to your forward direction
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    fair.rotation.set(0, yaw, 0);
    const bel = new THREE.Vector3(0, 0, BZ).multiplyScalar(sc).applyAxisAngle(upY, yaw);
    fair.position.copy(hitP).sub(bel);
  } else {
    const w = W[S.focus]; Object.values(W).forEach((v) => { v.holder.visible = v === w; if (v !== w) v.plinth.visible = false; }); loadWonder(S.focus).catch(() => {});
    // no compass in WebXR: N means straight at you, and the eight headings turn it from there
    put(S.focus, 0, 0, CFG[S.focus].face == null ? 0 : -CFG[S.focus].face * D2R);
    fair.rotation.set(0, Math.atan2(-fwd.x, -fwd.z) + Math.PI, 0);
    // life size: push it back so its nearest edge lands on the hit point instead of swallowing you
    const push = S.xrScale === 1 ? clearance(w.def, kOf(S.focus)) : 0;
    fair.position.copy(hitP).addScaledVector(fwd, push * sc);
  }
  $('#xrhint').textContent = 'Tap again to move it · ' + (S.xrScale === 1 ? (kOf(S.focus === 'all' ? 'eiffel' : S.focus) > 1 ? `×${kOf(S.focus === 'all' ? 'eiffel' : S.focus).toFixed(1)} over life size` : 'life size: look up') : `1:${S.xrScale}`);
}
function setXRScale(k) { S.xrScale = k; document.querySelectorAll('[data-xrscale]').forEach((b) => b.classList.toggle('on', +b.dataset.xrscale === k)); if (xr.placed) placeXR(xr.lastHit); }
document.querySelectorAll('[data-xrscale]').forEach((b) => b.onclick = () => setXRScale(+b.dataset.xrscale));
['#xrui .in', '#side'].forEach((q) => $(q).addEventListener('beforexrselect', (e) => e.preventDefault()));
$('#xrExit').onclick = () => xr.session && xr.session.end();
function xrFrame(frame) {
  if (!xr.hit) { if (xr.reticle) xr.reticle.visible = false; return; }
  const hits = frame.getHitTestResults(xr.hit);
  if (hits.length) { const pose = hits[0].getPose(renderer.xr.getReferenceSpace()); xr.reticle.visible = true; xr.reticle.matrix.fromArray(pose.transform.matrix); } else xr.reticle.visible = false;
}

// ------------------------------------------------------------------------------------------------ photo
function composite() {
  const Wd = renderer.domElement.width, H = renderer.domElement.height, c = document.createElement('canvas'); c.width = Wd; c.height = H; const g = c.getContext('2d');
  if (stream && video.videoWidth) { const vr = video.videoWidth / video.videoHeight, cr = Wd / H; let sw = video.videoWidth, sh = video.videoHeight, sx = 0, sy = 0;
    if (vr > cr) { sw = sh * cr; sx = (video.videoWidth - sw) / 2; } else { sh = sw / cr; sy = (video.videoHeight - sh) / 2; }
    if (!coarse) { g.translate(Wd, 0); g.scale(-1, 1); } g.drawImage(video, sx, sy, sw, sh, 0, 0, Wd, H); g.setTransform(1, 0, 0, 1, 0, 0); }
  g.drawImage(renderer.domElement, 0, 0); g.font = `600 ${Math.round(Wd / 36)}px Georgia, serif`; g.fillStyle = 'rgba(255,255,255,.88)';
  g.fillText((S.focus === 'all' ? 'Six wonders' : byId[S.focus].name) + (T.anchor ? ' at ' + T.anchor.name : '') + ' · Town Square Wonders', Wd / 40, H - Wd / 40);
  c.toBlob(async (b) => { const f = new File([b], 'town-square-wonders.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'Town Square Wonders' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); toast('Saved town-square-wonders.png'); }, 'image/png');
}
$('#btnSnap').onclick = () => { S.snap = true; };

// ------------------------------------------------------------------------------------------------ navigation
function exitToFair() {
  S.stand = null; document.body.classList.remove('standing', 'sheet'); stopVideo(); if (T.watch) { navigator.geolocation.clearWatch(T.watch); T.watch = null; }
  S.mode = 'fair'; document.body.dataset.mode = 'fair'; fairPose(); setHour(S.hour ?? 8.8); frameFocus(false);
}
function hud(a, b) { $('#hudtitle').textContent = a; $('#hudline').textContent = b; }
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 6000); }
$('#btnExit').onclick = exitToFair;
$('#goTown').onclick = () => enterTown().catch((e) => toast('Town Square failed: ' + (e.message || e)));
$('#goXR').onclick = () => enterXR().catch((e) => { toast('WebXR failed: ' + (e.message || e)); exitToFair(); });
document.querySelectorAll('.nightbtn').forEach((b) => b.onclick = () => { S.night = !S.night; applyNight(); url(); });
$('#hour').oninput = (e) => { S.night = false; setHour(+e.target.value); url(); };
// ------------------------------------------------------------------------------------------------ control panel
const SCENES = [
  { name: 'Under the oculus', sub: 'Pantheon, late morning sun', go: () => { reset(); setHour(10.6); enterStand('pantheon', 'oculus'); } },
  { name: 'Domineering Giza', sub: '×4, from the sand', go: () => { reset(); S.focus = 'giza'; CFG.giza.k = 4; relayout(); setHour(17.6); enterStand('giza', 'front'); } },
  { name: 'Bridge roadway', sub: 'Between the towers', go: () => { reset(); setHour(8.4); enterStand('bridge', 'gate'); } },
  { name: 'Foot of the tower', sub: 'Bridge ×2, look up', go: () => { reset(); CFG.bridge.k = 2; relayout(); setHour(16.5); enterStand('bridge', 'base'); } },
  { name: 'Glass Pantheon', sub: 'The capture inside its shell', go: () => { reset(); CFG.pantheon.a = 0.16; glass(); setHour(9.5); select('pantheon'); } },
  { name: 'Colossal sphere', sub: '×8, over the whole fair', go: () => { reset(); CFG.geosphere.k = 8; relayout(); setHour(18.6); select('geosphere'); } },
  { name: 'Inside the sphere', sub: 'On the ride deck', go: () => { reset(); setHour(10); enterStand('geosphere', 'inside'); } },
  { name: 'Mythic fair', sub: 'All six at ×3, night', go: () => { reset(); LANDMARKS.forEach((L) => { CFG[L.id].k = 3; }); relayout(); S.night = true; applyNight(); select('all'); } }];
function reset() { if (S.stand) leaveStand(false); LANDMARKS.forEach((L) => Object.assign(CFG[L.id], { k: 1, lift: 0, face: null, a: ALPHA0[L.id] })); S.bear = null; S.dist = null; S.ia = 1; S.cut = 0; S.wire = false; S.night = false; S.linkAll = false; glass(); relayout(); applyNight(); }
const rose = (el, fn) => { const o = [['NW', 'N', 'NE'], ['W', null, 'E'], ['SW', 'S', 'SE']]; $(el).innerHTML = o.flat().map((d) => `<button data-d="${d == null ? 'auto' : DIRS.indexOf(d) * 45}">${d || 'Auto'}</button>`).join(''); $(el).onclick = (e) => { const b = e.target.closest('button'); if (b) fn(b.dataset.d === 'auto' ? null : +b.dataset.d); }; };
rose('#roseTo', setBear); rose('#roseFace', (d) => setCfg({ face: d }, { frame: true }));
$('#k').oninput = (e) => setCfg({ k: 10 ** +e.target.value }); $('#k').onchange = () => { if (S.mode === 'fair' && !S.stand) frameFocus(true); };
document.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => setCfg({ k: +b.dataset.k }, { frame: true }));
$('#lift').oninput = (e) => setCfg({ lift: +e.target.value }); document.querySelectorAll('[data-lift]').forEach((b) => b.onclick = () => setCfg({ lift: +b.dataset.lift }));
$('#dist').oninput = (e) => { S.dist = +e.target.value; relayout(); syncUI(); url(); }; $('#distAuto').onclick = () => { S.dist = null; relayout(); syncUI(); url(); };
$('#alpha').oninput = (e) => setCfg({ a: +e.target.value }); $('#ia').oninput = (e) => { S.ia = +e.target.value; glass(); syncUI(); url(); }; $('#cut').oninput = (e) => setCutAll(+e.target.value);
$('#linkAll').onchange = (e) => { S.linkAll = e.target.checked; syncUI(); }; $('#wire').onchange = (e) => { S.wire = e.target.checked; glass(); }; $('#people').onchange = (e) => { S.people = e.target.checked; Object.values(W).forEach((w) => { if (w.crowd) w.crowd.visible = S.people; }); };
document.querySelectorAll('[data-rep]').forEach((b) => b.onclick = () => setRep(b.dataset.rep));
$('#btnReset').onclick = () => { reset(); if (S.mode === 'fair') frameFocus(true); facts(); syncUI(); url(); toast('Everything back to true size.'); };
$('#btnLink').onclick = async () => { url(); await new Promise((r) => setTimeout(r, 300)); try { await navigator.clipboard.writeText(location.href); toast('Link copied. It reopens exactly this view.'); } catch (e) { toast('Copy the address bar: it holds this exact view.'); } };
function tab(t) { document.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); }); document.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== t; }); $('#panes').scrollTop = 0; if (t === 'ar') setTimeout(drawQR, 320); }
document.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => { const again = b.classList.contains('on') && innerWidth <= 860; tab(b.dataset.tab); document.body.classList.toggle('sheet', !again || !document.body.classList.contains('sheet')); });
document.querySelectorAll('.adjust').forEach((b) => b.onclick = () => { document.body.classList.toggle('sheet'); if (document.body.classList.contains('sheet')) tab('size'); });
$('#sheetX').onclick = () => document.body.classList.remove('sheet');
$('#scenes').innerHTML = SCENES.map((s, i) => `<button data-s="${i}"><b>${s.name}</b><span>${s.sub}</span></button>`).join(''); $('#scenes').onclick = (e) => { const b = e.target.closest('button'); if (b) { document.body.classList.remove('sheet'); if (S.mode !== 'fair') { toast('Tours run in the fair. Exit this mode first.'); return; } SCENES[+b.dataset.s].go(); facts(); syncUI(); url(); } };
$('#stexit').onclick = () => leaveStand();
function setUI(m) { if (m !== 'clean') S.lastUI = m; S.ui = m; document.body.dataset.ui = m; document.querySelectorAll('[data-setui]').forEach((b) => b.classList.toggle('on', b.dataset.setui === m)); document.body.classList.remove('sheet'); url(); }
document.querySelectorAll('[data-setui]').forEach((b) => b.onclick = () => setUI(b.dataset.setui)); $('#restore').onclick = () => setUI(S.lastUI || 'std');
let spotKey = '';
function syncUI() {
  const ids = targets(), c = CFG[ids[0]], one = byId[S.focus], who = S.linkAll || !one ? 'all six' : one.name; $('#who').textContent = who;
  $('#k').value = Math.log10(c.k); $('#kv').textContent = `×${c.k.toFixed(1)}`; $('#kh').textContent = one ? `${fmtH(one)} tall, ${Math.round(one.h * c.k / 1.75).toLocaleString('en-US')} people high` : 'every wonder, same factor'; document.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.k - c.k) < 0.03));
  $('#size').value = c.k; $('#lift').value = c.lift; $('#liftv').textContent = `${c.lift > 0 ? '+' : ''}${c.lift.toFixed(1)} m`; document.querySelectorAll('[data-lift]').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.lift - c.lift) < 0.01));
  const mk = (el, v) => document.querySelectorAll(el + ' button').forEach((b) => { const on = b.dataset.d === (v == null ? 'auto' : String(v)); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); mk('#roseTo', S.bear); mk('#roseFace', c.face);
  $('#tonote').textContent = S.mode === 'town' ? 'Auto stands it at your town centre.' : S.mode === 'xr' ? 'In WebXR you aim and tap instead: there is no compass.' : 'Swings the fair around you. The sun stays put, so the light changes.';
  $('#alpha').value = c.a; $('#alphav').textContent = `${Math.round(c.a * 100)}%`; $('#ia').value = S.ia; $('#iav').textContent = `${Math.round(S.ia * 100)}%`; $('#cut').value = S.cut; $('#cutv').textContent = S.cut ? `${Math.round(S.cut * 100)}%` : 'off';
  $('#dist').value = S.dist || 600; $('#distv').textContent = S.dist ? metres(S.dist) : 'auto'; $('#linkAll').checked = S.linkAll || !one; $('#linkAll').disabled = !one; $('#wire').checked = S.wire; $('#people').checked = S.people;
  document.querySelectorAll('[data-rep]').forEach((b) => b.classList.toggle('on', b.dataset.rep === S.rep)); $('#panrow').hidden = !(S.focus === 'pantheon' || S.focus === 'all');
  syncAR();
  const key = S.focus + (S.stand ? S.stand.id + S.stand.spot.id : ''); if (key !== spotKey) { spotKey = key;
    const list = one ? [one] : LANDMARKS; $('#spots').innerHTML = list.map((L) => (one ? '' : `<h4>${L.name}</h4>`) + SPOTS[L.id].map((s) => `<button data-w="${L.id}" data-sp="${s.id}" class="${S.stand && S.stand.id === L.id && S.stand.spot === s ? 'on' : ''}">${s.name}</button>`).join('')).join(''); }
}
$('#spots').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (innerWidth <= 860 || S.mode !== 'fair') document.body.classList.remove('sheet'); if (S.stand && S.stand.id === b.dataset.w && S.stand.spot.id === b.dataset.sp) leaveStand(); else enterStand(b.dataset.w, b.dataset.sp); };

// ------------------------------------------------------------------------------------------------ AR: iPhone files (USDZ) and WebXR, table to life size
const TABLE = { eiffel: 600, ferris: 500, geosphere: 100, pantheon: 150, giza: 1200, bridge: 2500, all: 2500 };   // same numbers as tools/ar.py
const MB = { eiffel: 4.2, ferris: 1.7, geosphere: 1.3, pantheon: 5.3, giza: 2.3, bridge: 0.8, all: 15.5 };
const arLife = (id) => `assets/${id}.usdz?v=${ASSET_VER}#allowsContentScaling=1`, arTable = (id) => `assets/${id === 'all' ? 'fair' : id}-table.usdz?v=${ASSET_VER}#allowsContentScaling=1`;
const arName = (k) => (k > 1.001 ? `×${+k.toFixed(1)}` : k > 0.999 ? 'Life size' : `1:${Math.round(1 / k)}`);
async function arFile(id, k = kOf(id)) {
  if (id === 'all') return buildUSDZ(`assets/fair-table.usdz?v=${ASSET_VER}`, { k, base: 1 / TABLE.all, z: -420 * k });
  const c = CFG[id]; return buildUSDZ(`assets/${id}.usdz?v=${ASSET_VER}`, { k, lift: c.lift * Math.min(1, k), yaw: c.face == null ? 0 : -c.face });
}
let arT = null, arKey = null, arURL = null, arPick = null;                        // arPick: a scale chosen in the AR tab
const setLink = (a, href, label, sub) => { a.hidden = !href; if (href) a.href = href; a.querySelector('b').textContent = label; a.querySelector('i').textContent = sub; };
function syncAR() {
  const id = S.focus, L = byId[id], c = CFG[id], k = arPick || (L ? c.k : Math.min(...LANDMARKS.map((l) => kOf(l.id)))), img = L ? `assets/${id}-poster.jpg?v=${ASSET_VER}` : 'assets/og.jpg';
  document.querySelectorAll('.arimg').forEach((e) => { if (e.getAttribute('src') !== img) e.src = img; }); $('#arwho').textContent = L ? L.name : 'All six wonders, together';
  document.querySelectorAll('.artable').forEach((a) => setLink(a, arTable(id), 'AR on a table', `1:${TABLE[id]}`)); document.querySelectorAll('.arlife').forEach((a) => setLink(a, L ? arLife(id) : null, 'AR life size', L ? `${L.h} m tall` : ''));
  document.querySelectorAll('[data-arscale]').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.arscale / k - 1) < 0.01));
  const custom = L ? Math.abs(k - 1) > 0.001 || c.lift || c.face != null : arPick, key = custom ? [id, k.toFixed(4), L && c.lift, L && c.face].join() : ''; if (key === arKey) return; arKey = key; clearTimeout(arT);
  const mine = document.querySelectorAll('.armine'); mine.forEach((a) => { a.hidden = true; }); $('#arnote').textContent = ''; if (!key || !(S.ql || arPick)) return;
  $('#arnote').textContent = 'Preparing your size…';
  arT = setTimeout(async () => { try { const f = await arFile(id, k); if (arKey !== key) return; if (arURL) URL.revokeObjectURL(arURL); arURL = URL.createObjectURL(f); mine.forEach((a) => { setLink(a, arURL, `AR at ${arName(k)}`, L ? `${metres(L.h * k)} tall` : 'the whole fair'); a.download = S.ql ? '' : `${id}-${arName(k).replace(/[^\w.]/g, '-')}.usdz`; if (S.ql) a.removeAttribute('download'); }); $('#arnote').textContent = ''; }
    catch (e) { if (arKey === key) { arKey = ''; $('#arnote').textContent = 'That size could not be prepared. Use Table or Life size and pinch.'; } } }, 350);
}
document.querySelectorAll('[data-arscale]').forEach((b) => b.onclick = () => { arPick = +b.dataset.arscale; if (S.focus !== 'all' && arPick >= 1) { const v = arPick; arPick = null; setCfg({ k: v }, { frame: true }); } syncAR(); });
document.querySelectorAll('[data-xrgo]').forEach((b) => b.onclick = () => { S.xrScale = b.dataset.xrgo === 'table' ? TABLE[S.focus] : 1; $('#goXR').click(); });
$('#barTown').onclick = () => $('#goTown').click();
function drawQR() { if (!document.body.classList.contains('has-qr')) return; try { const q = qrcode(0, 'M'); q.addData(location.href.split('#')[0]); q.make(); document.querySelectorAll('.qr').forEach((e) => { e.innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); }); } catch (e) { /* too long for a code */ } }
const mission = createMission({ select, toast, mode: () => S.mode, focus: () => S.focus, heading: () => heading(), hour: () => S.mode === 'fair' ? S.hour : (Date.now() / 3600e3 + (T.pos ? T.pos.lon : 0) / 15 + 48) % 24,
  sun: () => ({ alt: S.sunAlt || 0, az: S.sunDir ? bearingOf(S.sunDir.x, S.sunDir.z) : 0 }),
  place: () => { const lat = T.pos ? T.pos.lat : 41.9, lon = T.pos ? T.pos.lon : 12.5, y = new Date(), base = S.mode === 'fair' ? Date.UTC(y.getUTCFullYear(), 5, 21) : Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate()); return { lat, lon, at: (h) => new Date(base + (h - lon / 15) * 3600e3) }; },
  rows: () => LANDMARKS.map((L) => { const w = W[L.id], c = CFG[L.id], p = w.holder.getWorldPosition(new THREE.Vector3()), dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz), fr = tmpH.set(0, 0, 1).applyQuaternion(w.holder.getWorldQuaternion(tmpQ)); return { id: L.id, k: c.k, h: L.h * c.k, dist: d, bearing: bearingOf(dx, dz), ang: Math.atan2(L.h * c.k, Math.max(1, d)) / D2R, face: bearingOf(fr.x, fr.z), lift: c.lift, a: c.a, shown: w.holder.visible, x: p.x, z: p.z, yaw: w.holder.rotation.y }; }),
  view: () => { const q = camera.quaternion, a = 2 * Math.acos(THREE.MathUtils.clamp(q.w, -1, 1)), s = Math.sqrt(Math.max(1e-9, 1 - q.w * q.w)); return { p: camera.position.toArray(), o: [q.x / s, q.y / s, q.z / s, a], fov: camera.fov * D2R }; },
  project: (v) => { v.project(camera); return v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] : null; } });
scene.add(mission.rose);

S.ql = (() => { const a = document.createElement('a'); return !!(a.relList && a.relList.supports && a.relList.supports('ar')) || /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); })();
if (S.ql) document.body.classList.add('has-ql');
xrSupported().then((ok) => { if (ok) document.body.classList.add('has-xr'); });
if (!coarse && !qs.has('poster')) { try { const q = qrcode(0, 'M'); q.addData(location.href.split('#')[0]); q.make(); document.querySelectorAll('.qr').forEach((e) => { e.innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); }); document.body.classList.add('has-qr'); } catch (e) { /* ignore */ } }

// ------------------------------------------------------------------------------------------------ boot
if (qs.has('ia')) S.ia = THREE.MathUtils.clamp(+qs.get('ia') || 0, 0, 1); if (qs.has('cut')) S.cut = THREE.MathUtils.clamp(+qs.get('cut') || 0, 0, 1);
cards(); fairPose(); setUI(S.ui);
const h0 = qs.has('hour') && Number.isFinite(+qs.get('hour')) ? THREE.MathUtils.clamp(+qs.get('hour'), 4.5, 21.5) : 8.8; setHour(h0);
const poster = qs.get('poster');
if (poster) { document.body.classList.add('poster'); S.focus = poster; }
const sp0 = (qs.get('spot') || '').split('.'); if (Object.hasOwn(SPOTS, sp0[0])) enterStand(sp0[0], sp0[1]); else select(S.focus);
const order = [...(byId[S.focus] ? [S.focus] : []), ...LANDMARKS.map((l) => l.id).filter((id) => id !== S.focus)];
(poster && byId[poster] ? [poster] : order).reduce((p, id) => p.then(() => loadWonder(id).catch(() => {})), Promise.resolve()).then(() => { document.body.classList.add('ready'); window.__ready = true; });

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const clock = new THREE.Timer(); let tAcc = 0, mmT = 0;
const sunTarget = new THREE.Vector3();
function frame(t, xrf) {
  clock.update(); const dt = Math.min(0.1, clock.getDelta()); tAcc += dt;
  if (S.mode === 'fair' && S.stand) standFrame(dt);
  else if (S.mode === 'fair') {
    if (fly.t < 1) { fly.t = Math.min(1, fly.t + dt / 2.2); const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2; camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.q0, fly.q1, e); }
    controls.update();
  } else if (S.mode === 'town') { cameraFromSensors(); if (S.stand) { camera.updateMatrixWorld(); standFrame(dt); } }
  sky.position.copy(camera.position); traffic(tAcc);
  if (xrf) xrFrame(xrf);
  Object.values(W).forEach((w) => { if (w.mixer && w.holder.visible) w.mixer.update(dt);
    if (w.glow && w.glow.isPoints && w.glow.visible) { const u = w.glow.material.uniforms; u.uTime.value = tAcc; const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
      u.uPx.value = renderer.domElement.height / (2 * Math.tan((cam.fov || 50) * D2R / 2)); u.uSize.value = (w.def.glow.kind === 'facets' ? 0.9 : 1.5) * fair.scale.x * w.holder.scale.x; }
    if (w.glow && w.glow.userData.son && w.model && document.body.classList.contains('night')) {      // son et lumière: slow colour washes
      const h = (tAcc * 0.03) % 1; w.mats.forEach(({ m, c }, i) => { if (c && m.color) m.color.copy(c).multiply(tmpV2.setHSL((h + i * 0.13) % 1, 0.7, 0.27)); });
    } else if (w.glow && w.glow.userData.son && w.model && w.sonOn) { w.mats.forEach(({ m, c }) => { if (c && m.color) m.color.copy(c); }); }
    if (w.glow && w.glow.userData.son) w.sonOn = document.body.classList.contains('night');
    if (w.glow && w.glow.userData.shaft && S.sunDir) {         // the oculus shaft leans along the sun (into the building)
      const sd = S.sunDir; const q = new THREE.Quaternion().setFromUnitVectors(upY, tmpV.copy(sd).applyQuaternion(w.holder.getWorldQuaternion(tmpQ).invert()).normalize());
      const sh = Math.hypot(tmpV.x, tmpV.z), sy = Math.max(0.05, tmpV.y); let len = 43.3 / sy; if (len * sh > 21.6) { len = 21.6 / sh; if (43.3 - len * sy > 21.65) len = 43.3 * sy; }   // stops where it lands: floor, wall or coffers
      w.glow.quaternion.copy(q); w.glow.scale.y = len / 43.3; w.glow.visible = S.sunAlt > 6 && !S.dark; sunU.uSun.value.copy(tmpV); sunU.uPan.value.copy(w.holder.matrixWorld).invert(); sunU.uInt.value = S.dark || S.sunAlt < 6 ? 0 : 1;
    }
  });
  Object.values(W).forEach((w) => { if (!w.model) return; setCut(w, S.focus === 'all' || S.focus === w.def.id ? S.cut : 0); if (w.geoIn) { w.geoIn.visible = CFG.geosphere.a < 0.985 || (S.stand && S.stand.id === 'geosphere'); w.geoIn.userData.earth.rotation.y = tAcc * 0.15; } });
  if (W.pantheon.splats && W.pantheon.splats.visible && W.pantheon.holder.visible) { const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; W.pantheon.splats.userData.tick(cam, renderer, S.ia, sunU); }
  // shadows follow what you're looking at
  const fw = S.mode === 'fair' ? (S.stand ? camera.position : controls.target) : (W[S.focus === 'all' ? 'eiffel' : S.focus] || W.eiffel).holder.getWorldPosition(sunTarget);
  const fk = kOf(S.focus === 'all' ? 'eiffel' : S.focus), span = S.stand ? THREE.MathUtils.clamp(byId[S.stand.id].h * fk * 1.1, 90, 1600) : S.mode === 'fair' ? THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.9, 250, 7000) : 420 * fair.scale.x * fk;
  sun.shadow.normalBias = THREE.MathUtils.clamp(span / 900, 0.12, 6);
  sun.target.position.copy(fw); if (S.sunDir) sun.position.copy(fw).addScaledVector(S.sunDir, span * 2.5);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: span * 0.5, far: span * 5 }); sun.shadow.camera.updateProjectionMatrix();
  catcher.position.set(fw.x, fair.position.y + 0.004, fw.z); street.position.set(0, fair.position.y, 0);
  updateLabels(); const busy = S.ui === 'busy' && S.mode !== 'xr', dw = S.focus === 'all' || S.stand ? null : W[S.focus]; mission.rose.position.set(0, 0.06, BZ);
  mission.tick(performance.now(), busy, dw, dw && CFG[S.focus], stats); renderer.info.reset();
  if (tAcc - mmT > 0.1) { mmT = tAcc; if (S.ui !== 'clean') drawMinimap(); }
  if (S.mode === 'fair' && S.bloomOn && !renderer.xr.isPresenting) composer.render(); else renderer.render(scene, camera);
  stats.tris = renderer.info.render.triangles; stats.calls = renderer.info.render.calls; stats.tex = renderer.info.memory.textures;
  if (S.snap) { S.snap = false; composite(); }
}
renderer.info.autoReset = false; const stats = { tris: 0, calls: 0, tex: 0 };
const tmpV2 = new THREE.Color(), tmpQ = new THREE.Quaternion();
renderer.setAnimationLoop(frame);
window.__wonders = { S, W, T, O, camera, renderer, scene, fair, select, setHour, CFG, setCfg, setBear, setUI, enterStand, leaveStand, setRep, setCutAll, SPOTS, LAY: () => LAY, mission, xr, placeXR, stats, arFile, step: frame, composite, setAnchor, enterTown, frameFocus, controls, placeTown, look };
