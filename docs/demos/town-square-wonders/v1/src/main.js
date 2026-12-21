// Town Square Wonders: six landmarks at real size, three ways to stand them in your world.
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

const $ = (s) => document.querySelector(s);
const TC = window.TownCenter;
const qs = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer:coarse)').matches;
const D2R = Math.PI / 180;
const S = { mode: 'fair', night: qs.has('night'), focus: qs.get('w') && (byId[qs.get('w')] || qs.get('w') === 'all') ? qs.get('w') : 'all', all: true, hour: null, size: 1, snap: false, xrScale: 1, bloom: !coarse };
const ASSET_VER = '1';

// ------------------------------------------------------------------------------------------------ renderer, scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: qs.has('poster') });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 2 : 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 1, 60000);
const pmrem = new THREE.PMREMGenerator(renderer);

const sky = new Sky(); sky.scale.setScalar(45000);
const skyU = sky.material.uniforms;
skyU.turbidity.value = 3.2; skyU.rayleigh.value = 1.1; skyU.mieCoefficient.value = 0.0028; skyU.mieDirectionalG.value = 0.82;
scene.add(sky);
const skyScene = new THREE.Scene(); const skyForEnv = new Sky(); skyForEnv.scale.setScalar(45000); skyScene.add(skyForEnv);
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
plaza.receiveShadow = true; scene.add(plaza);
const water = new THREE.Mesh(new THREE.PlaneGeometry(3600, 520).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24415a, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.92 }));
water.position.y = 0.08; water.receiveShadow = true; scene.add(water);
const catcher = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }));
catcher.receiveShadow = true; catcher.visible = false; scene.add(catcher);

// people for scale: a 1.75 m figure at each wonder's front door (visible when you fly in)
const personGeo = (() => { const g = new THREE.CapsuleGeometry(0.24, 1.25, 4, 8); g.translate(0, 0.87, 0); return g; })();
const personMat = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.7 });

// ------------------------------------------------------------------------------------------------ wonders
const fair = new THREE.Group(); scene.add(fair);           // the layout group; town/XR moves and scales this
const W = {};                                               // id -> { def, holder, model, glow, mixer, ... }
LANDMARKS.forEach((L) => {
  const holder = new THREE.Group(); holder.name = L.id; fair.add(holder);
  const p = new THREE.Mesh(personGeo, personMat); p.castShadow = true; holder.add(p);
  W[L.id] = { def: L, holder, person: p, model: null, loading: null, glow: null, mixer: null, mats: [] };
});
function layoutFair() {
  LANDMARKS.forEach((L) => {
    const w = W[L.id]; w.holder.position.set(L.e, 0, -L.n);
    // face the Belvedere: model +Z should point from the wonder toward the viewer
    const dx = BELVEDERE.e - L.e, dz = -BELVEDERE.n + L.n; w.holder.rotation.set(0, Math.atan2(dx, dz), 0);
    w.holder.visible = true;
  });
  water.position.set(byId.bridge.e, 0.08, -byId.bridge.n); water.rotation.y = W.bridge.holder.rotation.y;
}
layoutFair();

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
    const m = g.scene; w.model = m; w.holder.add(m);
    m.traverse((o) => { if (!o.isMesh) return;
      const mat = o.material; o.castShadow = !(mat.transparent || /Splats|InnerShell/.test(mat.name)); o.receiveShadow = !mat.isMeshBasicMaterial;
      if (mat.transparent) mat.depthWrite = false;
      if (mat.isMeshBasicMaterial) mat.toneMapped = false;            // baked light (Giza's Cycles bake, the Pantheon capture) is already display-referred
      if (mat.map && /Splats/.test(mat.name)) { mat.map.magFilter = THREE.NearestFilter; mat.map.generateMipmaps = false; mat.map.minFilter = THREE.NearestFilter; mat.map.needsUpdate = true; }
      w.mats.push({ m: mat, e: mat.emissive ? mat.emissive.clone() : null, c: mat.color ? mat.color.clone() : null });
    });
    if (g.animations.length) { w.mixer = new THREE.AnimationMixer(m); g.animations.forEach((a) => w.mixer.clipAction(a).play()); }
    // the person stands just outside the footprint, in front
    const bb = new THREE.Box3().setFromObject(m); w.person.position.set(Math.min(bb.max.x, 14) * 0.2, 0, bb.max.z + 6);
    w.bbox = bb; buildGlow(w); applyNight(); progress[id] = 1; updateLoadbar(); res(w);
    if (S.mode === 'fair' && id === S.focus) frameFocus(false);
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
    const h = 43.3, geo = new THREE.CylinderGeometry(4.1, 4.6, h, 40, 1, true); geo.translate(0, -h / 2, 0);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uI: { value: 1 }, uC: { value: new THREE.Color(1, 0.93, 0.78) } },
      vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY=-position.y/43.3; vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform float uI; uniform vec3 uC; varying float vY; varying vec3 vN, vV; void main(){ float r=1.-abs(dot(vN,vV)); float a=(.05+.22*pow(1.-r,2.))*(1.-vY*.6)*uI; gl_FragColor=vec4(uC*a,a); }' });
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
  const now = performance.now(); if (now - envT < 400) return; envT = now;
  ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'].forEach((k) => { skyForEnv.material.uniforms[k].value = skyU[k].value; });
  if (envRT) envRT.dispose(); envRT = pmrem.fromScene(skyScene, 0, 1, 60000); scene.environment = envRT.texture;
}
function applyNight() {
  const n = S.night || (S.sunAlt != null && S.sunAlt < -4);
  const dusk = S.sunAlt != null ? THREE.MathUtils.clamp((S.sunAlt + 2) / 10, 0, 1) : 1;
  sun.intensity = n ? 0.0 : 0.4 + 2.8 * dusk;
  const city = S.mode !== 'fair';                 // over a camera feed at night, a little street light keeps the shapes readable
  hemi.intensity = n ? (city ? 0.5 : 0.3) : 0.35 + 0.6 * dusk; hemi.color.set(n ? (city ? 0xffc890 : 0x5060a0) : 0xcfe0ff);
  scene.environmentIntensity = n ? 0.12 : 0.35 + 0.65 * dusk;
  sky.visible = S.mode === 'fair' && !n; scene.background = S.mode === 'fair' && n ? new THREE.Color(0x02040c) : null;
  fog.color.set(n ? 0x060912 : 0xbfd0e6);
  Object.values(W).forEach((w) => {
    w.mats.forEach(({ m, e }) => { if (e && m.emissive) m.emissive.copy(e).multiplyScalar(n ? (/Geo_Skin/.test(m.name) ? 6 : 9) : 1); });
    if (w.glow) { if (w.glow.isPoints) w.glow.visible = n; if (w.glow.userData.shaft) w.glow.material.uniforms.uI.value = n ? 0.55 : 1; }
  });
  bloomPass.strength = n ? 0.95 : 0.0; bloomPass.threshold = n ? 0.25 : 1; S.bloomOn = n && S.bloom;
  document.body.classList.toggle('night', n); $('#btnNight').classList.toggle('on', S.night);
}
function setHour(h) {                               // hero sun: an arbitrary June day at Paris-ish latitude unless we know where you are
  S.hour = h;                                       // local solar time on the June solstice: long golden evenings
  const lat = T.pos ? T.pos.lat : 41.9, lon = T.pos ? T.pos.lon : 12.5;
  const d = new Date(Date.UTC(new Date().getUTCFullYear(), 5, 21) + (h - lon / 15) * 3600e3);
  const s = sunPosition(d, lat, lon); setSun(s.az, s.alt); applyNight();
  $('#hourlbl').textContent = `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
}

// ------------------------------------------------------------------------------------------------ post (fair only)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.3, 0.6, 0.9); composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ------------------------------------------------------------------------------------------------ fair camera
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 20; controls.maxDistance = 9000;
controls.autoRotate = !qs.has('poster'); controls.autoRotateSpeed = 0.25;
const fly = { t: 1, p0: new THREE.Vector3(), p1: new THREE.Vector3(), q0: new THREE.Vector3(), q1: new THREE.Vector3() };
function focusPose(id) {
  const w = W[id], L = w.def, h = L.h;
  const c = new THREE.Vector3(L.e, 0, -L.n);
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(w.holder.quaternion);
  const side = new THREE.Vector3(front.z, 0, -front.x);
  const dist = id === 'bridge' ? 2300 : id === 'giza' ? 760 : Math.max(h * 2.1, 120);
  const pos = c.clone().addScaledVector(front, dist).addScaledVector(side, dist * 0.45); pos.y = id === 'bridge' ? 320 : Math.max(h * 0.55, 28);
  const tgt = c.clone(); tgt.y = id === 'bridge' ? 90 : h * (id === 'pantheon' ? 0.35 : 0.42);
  if (id === 'giza') { tgt.add(front.clone().multiplyScalar(-260)).add(side.clone().multiplyScalar(-200)); pos.y = 300; }
  return [pos, tgt];
}
function frameFocus(animate = true) {
  const [p, t] = S.all && S.focus === 'all' ? [new THREE.Vector3(1500, 700, 2300), new THREE.Vector3(0, 80, -300)] : focusPose(S.focus);
  if (!animate) { camera.position.copy(p); controls.target.copy(t); fly.t = 1; return; }
  fly.p0.copy(camera.position); fly.q0.copy(controls.target); fly.p1.copy(p); fly.q1.copy(t); fly.t = 0;
}
function fairPose() {
  camera.fov = innerWidth / innerHeight < 0.8 ? 55 : 42; camera.near = 1; camera.far = 60000; camera.updateProjectionMatrix();
  controls.enabled = true; plaza.visible = true; water.visible = true; catcher.visible = false;
  fair.position.set(0, 0, 0); fair.rotation.set(0, 0, 0); fair.scale.setScalar(1); layoutFair();
  Object.values(W).forEach((w) => { w.person.visible = true; });
}

// ------------------------------------------------------------------------------------------------ UI: cards
function cards() {
  const box = $('#cards'); box.innerHTML = '';
  const ql = S.ql;
  [{ id: 'all', name: 'All six', place: 'The whole fair', h: null, color: '#fff' }, ...LANDMARKS].forEach((L) => {
    const el = document.createElement('div'); el.className = 'card' + ((S.focus === L.id) ? ' on' : ''); el.dataset.id = L.id; el.style.setProperty('--c', L.color);
    el.innerHTML = `<button class="cb"><b>${L.name}</b><span>${L.place}</span>${L.h ? `<i>${L.h} m</i>` : '<i>3 km</i>'}</button>` +
      (ql && L.id !== 'all' ? `<a class="qlink" rel="ar" href="assets/${L.id}.usdz#allowsContentScaling=1"><img src="assets/${L.id}-poster.jpg" alt="${L.name} in AR, life size"><em>AR life size</em></a>` : '');
    el.querySelector('.cb').onclick = () => select(L.id); box.appendChild(el);
  });
  ['#tcards', '#xrcards'].forEach((sel) => { const b = $(sel); b.innerHTML = '';
    [{ id: 'all', name: 'All six' }, ...LANDMARKS].forEach((L) => { const c = document.createElement('button'); c.className = 'chip wchip'; c.dataset.id = L.id; c.textContent = L.name; c.onclick = () => select(L.id); b.appendChild(c); }); });
}
function select(id) {
  S.focus = id; document.querySelectorAll('.card,.wchip').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
  const L = byId[id];
  $('#ftitle').textContent = L ? L.name : 'All six wonders';
  $('#fline').textContent = L ? L.line : 'Every wonder at true size on one 3 km plaza: stand at the Belvedere, 420 m south of the tower, and turn around.';
  $('#facts').innerHTML = L ? L.facts.map((f) => `<li>${f}</li>`).join('') : LANDMARKS.map((x) => `<li><b style="color:${x.color}">${x.name}</b> ${x.h} m</li>`).join('');
  if (id !== 'all') loadWonder(id);
  if (S.mode === 'fair') frameFocus(true); else if (S.mode === 'town') placeTown(true); else if (S.mode === 'xr' && xr.placed) placeXR(xr.lastHit);
  history.replaceState(null, '', '?w=' + id + (S.night ? '&night' : ''));
}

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
  const prev = ptr.get(e.pointerId); if (!prev || S.mode !== 'town') return;
  if (ptr.size === 2) { ptr.set(e.pointerId, e); const [a, b] = [...ptr.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch0) setSize(S.size * d / pinch0); pinch0 = d; return; }
  const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY; ptr.set(e.pointerId, e);
  if (O.seen) look.trim += dx * 0.004; else { look.yaw += dx * 0.004; look.pitch = THREE.MathUtils.clamp(look.pitch + dy * 0.004, -1.2, 1.2); }
});
cv.addEventListener('wheel', (e) => { if (S.mode === 'town') { setSize(S.size * Math.exp(-e.deltaY * 0.001)); e.preventDefault(); } }, { passive: false });
function setSize(v) { S.size = THREE.MathUtils.clamp(v, 1, 6); $('#size').value = S.size; if (S.mode === 'town') placeTown(false); }
$('#size').oninput = (e) => setSize(+e.target.value);

// ------------------------------------------------------------------------------------------------ town square
const T = { pos: null, anchor: null, cands: [], watch: null, method: null, fairE: 0, fairN: 0 };
const compass8 = (b) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((b % 360) + 360) % 360 / 45) % 8];
async function getPosition() {
  if (qs.has('lat')) return { lat: +qs.get('lat'), lon: +qs.get('lon'), acc: 5, fake: true };
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }));
}
async function enterTown() {
  S.mode = 'town'; document.body.dataset.mode = 'town'; toast('Allow motion, camera and location when asked.');
  let sensors = false; try { sensors = await startOrientation(); } catch (e) { /* none */ }
  try { await startVideo(); } catch (e) { toast('No camera (' + (e.message || e.name) + '): showing a sky instead.'); }
  controls.enabled = false; plaza.visible = false; water.visible = false; catcher.visible = true; sky.visible = !stream;
  camera.fov = coarse ? 62 : 55; camera.near = 1; camera.far = 40000; camera.position.set(0, 0, 0); camera.updateProjectionMatrix();
  look.yaw = 0; look.pitch = 0.12; look.trim = 0; S.size = 1; $('#size').value = 1;
  Object.values(W).forEach((w) => { w.person.visible = false; });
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
  T.anchor = a; placeTown(true);
  const l = $('#cands'); l.innerHTML = '';
  T.cands.forEach((c) => { const b = document.createElement('button'); b.className = 'chip' + (c === a ? ' on' : ''); b.textContent = `${c.name} · ${c.kind} · ${Math.round(c.dist)} m`; b.onclick = () => setAnchor(c); l.appendChild(b); });
}
// Where does each wonder stand, in metres east/north of you?
function townLayout() {
  let ae = 0, an = 600;                                   // no anchor: 600 m north
  if (T.pos && T.anchor) { const o = TC.enu(T.pos, T.anchor); ae = o.e; an = o.n; }
  const out = [];
  if (S.focus === 'all') {
    // the fair's origin is the town centre; if you are standing in it, the fair shifts so you are at its Belvedere
    let fe = ae, fn = an; const d = Math.hypot(ae, an);
    if (d < 400) { const b = d < 5 ? 0 : Math.atan2(ae, an); fe = Math.sin(b) * -BELVEDERE.n; fn = Math.cos(b) * -BELVEDERE.n; T.moved = true; } else T.moved = false;
    const rot = Math.atan2(fe, fn);                          // turn the layout so its north axis points away from you
    const c = Math.cos(rot), s = Math.sin(rot);
    LANDMARKS.forEach((L) => { const e = L.e * c + L.n * s, n = -L.e * s + L.n * c; out.push({ id: L.id, e: fe + e * S.size, n: fn + n * S.size }); });
  } else {
    const L = byId[S.focus], min = Math.max(250, L.r * 1.6 + 60);
    let e = ae, n = an, d = Math.hypot(e, n);
    if (d < min) { const b = d < 5 ? 0 : Math.atan2(e, n); e = min * Math.sin(b); n = min * Math.cos(b); T.moved = true; } else T.moved = false;
    out.push({ id: L.id, e, n });
  }
  return out;
}
function placeTown(snap) {
  if (S.mode !== 'town') return;
  const lay = townLayout(); const ids = new Set(lay.map((x) => x.id));
  fair.position.set(0, -1.5, 0); fair.rotation.set(0, 0, 0); fair.scale.setScalar(1);
  Object.values(W).forEach((w) => { w.holder.visible = ids.has(w.def.id); });
  lay.forEach(({ id, e, n }) => { const w = W[id]; loadWonder(id); w.holder.position.set(e, 0, -n); w.holder.scale.setScalar(S.focus === 'all' ? 1 : S.size); w.holder.rotation.set(0, Math.atan2(-e, n), 0); w.e = e; w.n = n; });
  T.lay = lay; updateTownHud();
}
function updateTownHud() {
  if (S.mode !== 'town') return;
  const f = T.lay && T.lay[0]; if (!f) return;
  const L = S.focus === 'all' ? null : byId[S.focus];
  const d = Math.hypot(f.e, f.n), b = (Math.atan2(f.e, f.n) / D2R + 360) % 360;
  const where = T.anchor && T.method !== 'you' ? `at ${T.anchor.name}` : 'around you';
  const ang = L ? Math.atan2(L.h * S.size, d) / D2R : 0;
  hud(L ? `${L.name} ${where}` : `The World’s Fair ${where}`,
    (L ? `${Math.round(d)} m ${compass8(b)} · looks ${ang.toFixed(0)}° tall (a fist at arm’s length is ~10°)` : `${T.moved ? 'You are at its Belvedere: the tower is 420 m ahead' : `${Math.round(d)} m ${compass8(b)}`} · turn around: it spans 3 km`) +
    (T.moved && L ? ' · you are at the centre, so it stands back a little' : '') + (T.method === 'nominatim' ? ' · centre from Nominatim' : T.method === 'you' ? ' · no civic landmark found' : ''));
}

// ------------------------------------------------------------------------------------------------ labels + edge arrows + mini-map
const labels = {};
LANDMARKS.forEach((L) => { const el = document.createElement('div'); el.className = 'lbl'; el.style.setProperty('--c', L.color); el.innerHTML = `<b>${L.name}</b><span></span>`; el.onclick = () => select(L.id); $('#labels').appendChild(el); labels[L.id] = el; });
const pv = new THREE.Vector3();
function updateLabels() {
  const show = S.mode !== 'xr';
  const camPos = camera.getWorldPosition(new THREE.Vector3());
  let off = null;
  LANDMARKS.forEach((L) => {
    const w = W[L.id], el = labels[L.id];
    if (!show || !w.holder.visible || !w.model) { el.style.display = 'none'; return; }
    w.holder.getWorldPosition(pv); const sc = w.holder.getWorldScale(tmpV).x * (fair.scale.x);
    const dist = pv.distanceTo(camPos);
    pv.y += (L.h * 1.06 + 4) * sc; pv.project(camera);
    const vis = pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.1;
    if (!vis) { el.style.display = 'none'; if (S.focus === L.id || S.focus === 'all') { if (!off || dist < off.d) off = { d: dist, L, x: pv.x * (pv.z < 1 ? 1 : -1) }; } return; }
    el.style.display = ''; el.style.transform = `translate(${((pv.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - pv.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
    el.querySelector('span').textContent = dist > 1500 ? `${(dist / 1000).toFixed(1)} km · ${L.h} m` : `${Math.round(dist)} m · ${L.h} m`;
    el.classList.toggle('dim', S.focus !== 'all' && S.focus !== L.id);
  });
  const a = $('#edge');
  if (S.mode === 'town' && off) { a.textContent = off.x < 0 ? `◀ ${off.L.name}` : `${off.L.name} ▶`; a.className = 'show ' + (off.x < 0 ? 'l' : 'r'); } else a.className = '';
}
const mm = $('#minimap'), mg = mm.getContext('2d');
function drawMinimap() {
  if (S.mode !== 'town' && S.mode !== 'fair') return;
  const dpr = Math.min(2, devicePixelRatio), R = mm.clientWidth / 2; if (R < 12) return; if (mm.width !== R * 2 * dpr) { mm.width = mm.height = R * 2 * dpr; }
  mg.setTransform(dpr, 0, 0, dpr, 0, 0); mg.clearRect(0, 0, R * 2, R * 2);
  const me = S.mode === 'town' ? { x: 0, z: 0 } : { x: camera.position.x, z: camera.position.z };
  const fw = tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion); const head = Math.atan2(fw.x, -fw.z);
  let ext = 300; Object.values(W).forEach((w) => { if (w.holder.visible) { w.holder.getWorldPosition(pv); ext = Math.max(ext, Math.hypot(pv.x - me.x, pv.z - me.z) + w.def.r * (w.def.id === 'bridge' ? 0.5 : 1)); } });
  ext = Math.min(ext, 5000); const k = (R - 8) / ext;
  mg.save(); mg.translate(R, R); mg.beginPath(); mg.arc(0, 0, R - 1, 0, 7); mg.fillStyle = 'rgba(10,14,26,.66)'; mg.fill(); mg.clip();
  mg.strokeStyle = 'rgba(255,255,255,.08)'; for (let r = 500; r < ext; r += 500) { mg.beginPath(); mg.arc(0, 0, r * k, 0, 7); mg.stroke(); }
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
  S.mode = 'xr'; document.body.dataset.mode = 'xr'; controls.enabled = false; plaza.visible = false; water.visible = false; sky.visible = false; catcher.visible = true; scene.background = null; xr.placed = false;
  camera.near = 0.05; camera.far = 20000;              // three passes these to the XR session's depthNear/depthFar
  fair.visible = false;
  if (!xr.reticle) { xr.reticle = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd28a })); xr.reticle.matrixAutoUpdate = false; scene.add(xr.reticle); }
  await renderer.xr.setSession(xr.session);
  const viewer = await xr.session.requestReferenceSpace('viewer'); xr.hit = await xr.session.requestHitTestSource({ space: viewer });
  xr.session.addEventListener('select', () => { if (xr.reticle.visible) { xr.lastHit = new THREE.Matrix4().copy(xr.reticle.matrix); placeXR(xr.lastHit); } });
  xr.session.addEventListener('end', () => { xr.hit = null; renderer.xr.enabled = false; xr.session = null; fair.visible = true; exitToFair(); });
  const s = sunPosition(new Date(), 45, 0); setSun(s.az, Math.max(25, s.alt)); applyNight();
  setXRScale(S.xrScale);
}
function placeXR(M) {
  if (!M) return; const hitP = new THREE.Vector3().setFromMatrixPosition(M);
  const cam = renderer.xr.getCamera(); const cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  const fwd = hitP.clone().sub(cp); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
  const sc = 1 / S.xrScale; fair.scale.setScalar(sc); fair.visible = true; xr.placed = true;
  Object.values(W).forEach((w) => { w.person.visible = false; });
  if (S.focus === 'all') {
    layoutFair(); Object.values(W).forEach((w) => { w.holder.visible = true; loadWonder(w.def.id); });
    // the Belvedere goes to the hit point, the fair's north to your forward direction
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    fair.rotation.set(0, yaw, 0);
    const bel = new THREE.Vector3(BELVEDERE.e, 0, -BELVEDERE.n).multiplyScalar(sc).applyAxisAngle(upY, yaw);
    fair.position.copy(hitP).sub(bel);
  } else {
    const w = W[S.focus]; Object.values(W).forEach((v) => { v.holder.visible = v === w; }); loadWonder(S.focus);
    w.holder.position.set(0, 0, 0); w.holder.rotation.set(0, 0, 0);
    fair.rotation.set(0, Math.atan2(-fwd.x, -fwd.z) + Math.PI, 0);
    // life size: push it back so its nearest edge lands on the hit point instead of swallowing you
    const push = S.xrScale === 1 ? w.def.r * (S.focus === 'bridge' ? 0.06 : 1) + 10 : 0;
    fair.position.copy(hitP).addScaledVector(fwd, push * sc);
  }
  $('#xrhint').textContent = 'Tap again to move it · ' + (S.xrScale === 1 ? 'life size: look up' : `1:${S.xrScale}`);
}
function setXRScale(k) { S.xrScale = k; document.querySelectorAll('[data-xrscale]').forEach((b) => b.classList.toggle('on', +b.dataset.xrscale === k)); if (xr.placed) placeXR(xr.lastHit); }
document.querySelectorAll('[data-xrscale]').forEach((b) => b.onclick = () => setXRScale(+b.dataset.xrscale));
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
  stopVideo(); if (T.watch) { navigator.geolocation.clearWatch(T.watch); T.watch = null; }
  S.mode = 'fair'; document.body.dataset.mode = 'fair'; fairPose(); setHour(S.hour ?? 8.8); frameFocus(false);
}
function hud(a, b) { $('#hudtitle').textContent = a; $('#hudline').textContent = b; }
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 6000); }
$('#btnExit').onclick = exitToFair;
$('#goTown').onclick = () => enterTown().catch((e) => toast('Town Square failed: ' + (e.message || e)));
$('#goXR').onclick = () => enterXR().catch((e) => { toast('WebXR failed: ' + (e.message || e)); exitToFair(); });
$('#btnNight').onclick = $('#btnNight2').onclick = () => { S.night = !S.night; applyNight(); history.replaceState(null, '', '?w=' + S.focus + (S.night ? '&night' : '')); };
$('#hour').oninput = (e) => { S.night = false; setHour(+e.target.value); };
$('#btnPanel').onclick = () => { const on = document.body.classList.toggle('more'); $('#btnPanel').textContent = on ? 'Less ▴' : 'More ▾'; };

S.ql = (() => { const a = document.createElement('a'); return !!(a.relList && a.relList.supports && a.relList.supports('ar')); })();
if (S.ql) document.body.classList.add('has-ql');
xrSupported().then((ok) => { if (ok) document.body.classList.add('has-xr'); });
if (!coarse && !qs.has('poster')) { try { const q = qrcode(0, 'M'); q.addData(location.href.split('#')[0]); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); document.body.classList.add('has-qr'); } catch (e) { /* ignore */ } }

// ------------------------------------------------------------------------------------------------ boot
cards(); fairPose();
$('#hour').value = qs.has('hour') ? +qs.get('hour') : 8.8; setHour(+$('#hour').value);
const poster = qs.get('poster');
if (poster) { document.body.classList.add('poster'); S.focus = poster; }
select(S.focus);
const order = [...(byId[S.focus] ? [S.focus] : []), ...LANDMARKS.map((l) => l.id).filter((id) => id !== S.focus)];
(poster && byId[poster] ? [poster] : order).reduce((p, id) => p.then(() => loadWonder(id).catch(() => {})), Promise.resolve()).then(() => { document.body.classList.add('ready'); window.__ready = true; });

function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const clock = new THREE.Timer(); let tAcc = 0, mmT = 0;
const sunTarget = new THREE.Vector3();
function frame(t, xrf) {
  clock.update(); const dt = Math.min(0.1, clock.getDelta()); tAcc += dt;
  if (S.mode === 'fair') {
    if (fly.t < 1) { fly.t = Math.min(1, fly.t + dt / 2.2); const e = fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2; camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.q0, fly.q1, e); }
    controls.update();
  } else if (S.mode === 'town') cameraFromSensors();
  if (xrf) xrFrame(xrf);
  Object.values(W).forEach((w) => { if (w.mixer && w.holder.visible) w.mixer.update(dt);
    if (w.glow && w.glow.isPoints && w.glow.visible) { const u = w.glow.material.uniforms; u.uTime.value = tAcc; const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera;
      u.uPx.value = renderer.domElement.height / (2 * Math.tan((cam.fov || 50) * D2R / 2)); u.uSize.value = (w.def.glow.kind === 'facets' ? 0.9 : 1.5) * fair.scale.x * w.holder.scale.x; }
    if (w.glow && w.glow.userData.son && w.model && document.body.classList.contains('night')) {      // son et lumière: slow colour washes
      const h = (tAcc * 0.03) % 1; w.mats.forEach(({ m, c }, i) => { if (c && m.color) m.color.copy(c).multiply(tmpV2.setHSL((h + i * 0.13) % 1, 0.7, 0.62)); });
    } else if (w.glow && w.glow.userData.son && w.model && w.sonOn) { w.mats.forEach(({ m, c }) => { if (c && m.color) m.color.copy(c); }); }
    if (w.glow && w.glow.userData.son) w.sonOn = document.body.classList.contains('night');
    if (w.glow && w.glow.userData.shaft && S.sunDir) {         // the oculus shaft leans along the sun (into the building)
      const sd = S.sunDir; const q = new THREE.Quaternion().setFromUnitVectors(upY, tmpV.copy(sd).applyQuaternion(w.holder.getWorldQuaternion(tmpQ).invert()).normalize());
      w.glow.quaternion.copy(q); w.glow.visible = S.sunAlt > 8 || document.body.classList.contains('night');
    }
  });
  // shadows follow what you're looking at
  const fw = S.mode === 'fair' ? controls.target : (W[S.focus === 'all' ? 'eiffel' : S.focus] || W.eiffel).holder.getWorldPosition(sunTarget);
  const span = S.mode === 'fair' ? THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.9, 250, 1600) : 420 * fair.scale.x * (S.size || 1);
  sun.target.position.copy(fw); if (S.sunDir) sun.position.copy(fw).addScaledVector(S.sunDir, span * 2.5);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: span * 0.5, far: span * 5 }); sun.shadow.camera.updateProjectionMatrix();
  catcher.position.set(fw.x, S.mode === 'town' ? -1.5 : (fair.position.y + 0.002), fw.z);
  updateLabels();
  if (tAcc - mmT > 0.1) { mmT = tAcc; drawMinimap(); }
  if (S.mode === 'fair' && S.bloomOn && !renderer.xr.isPresenting) composer.render(); else renderer.render(scene, camera);
  if (S.snap) { S.snap = false; composite(); }
}
const tmpV2 = new THREE.Color(), tmpQ = new THREE.Quaternion();
renderer.setAnimationLoop(frame);
window.__wonders = { S, W, T, O, camera, renderer, scene, fair, select, setHour, setAnchor, enterTown, frameFocus, controls, placeTown, look };
