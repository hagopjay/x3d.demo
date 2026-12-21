// Tour Eiffel AR - one GLB, four ways to see it: Quick Look (iOS, plain links in index.html), WebXR (Android/Quest),
// Town Square (camera + GPS + compass, any phone), Camera desk (laptop webcam).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import qrcode from 'qrcode-generator';

const $ = (s) => document.querySelector(s);
const TC = window.TownCenter;
const qs = new URLSearchParams(location.search);
const TOWER_H = 334.5;                       // metres, as authored (datum to antenna tip)
const coarse = matchMedia('(pointer:coarse)').matches;
const S = { mode: 'hero', night: false, snap: false, size: 1, scale: 1 };

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
$('#stage').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 20000);
const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x3a2f28, 0.5);
scene.add(hemi);

// rig = tower + its sun + shadow catcher + sparkle; scaling the rig scales everything consistently
const rig = new THREE.Group(); scene.add(rig);
const sun = new THREE.DirectionalLight(0xffd7a8, 2.6);
sun.position.set(180, 330, 120); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 50, far: 900 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
rig.add(sun, sun.target);
const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.ShadowMaterial({ opacity: 0.38 }));
shadowPlane.rotation.x = -Math.PI / 2; shadowPlane.position.y = 0.05; shadowPlane.receiveShadow = true; rig.add(shadowPlane);

// soft ground glow for the hero
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, 'rgba(255,190,110,.55)'); r.addColorStop(1, 'rgba(255,190,110,0)');
  g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
const glow = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
glow.rotation.x = -Math.PI / 2; glow.position.y = 0.2; rig.add(glow);

let tower = null, sparkle = null; const ironMats = [];
function buildSparkle(root) {
  const pts = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o.isMesh && /^App_(Iron|Highlight)/.test(o.material.name)) {
    const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 9) pts.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)); } });
  const n = Math.min(3600, pts.length), pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = pts[Math.floor(Math.random() * pts.length)]; pos.set([v.x, v.y, v.z], i * 3); ph[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSize: { value: 2 }, uPx: { value: 600 } },
    vertexShader: `attribute float aPhase; uniform float uTime,uSize,uPx; varying float vA;
      void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mv;
        float t=uTime*(.6+fract(aPhase*7.31)*1.4)+aPhase*6.2831; float tw=pow(max(0.,sin(t)),10.); vA=tw;
        gl_PointSize=max(1.,uSize*uPx/(-mv.z)*(.4+2.2*tw)); }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,0.,d); a*=a;
        gl_FragColor=vec4(vec3(1.,.82,.5)*(.6+vA)*1.2,a*(.12+.88*vA)); }` });
  sparkle = new THREE.Points(g, m); sparkle.visible = false; sparkle.frustumCulled = false; rig.add(sparkle);
}

const loadbar = $('#loadbar');
new GLTFLoader().load('eiffel.glb', (gltf) => {
  tower = gltf.scene;
  tower.traverse((o) => { if (o.isMesh) { o.castShadow = o.material.opacity >= 1; o.frustumCulled = false;
    if (/^App_(Iron|Highlight|Deck|Roof)/.test(o.material.name)) { ironMats.push({ m: o.material, e: o.material.emissive.clone() }); }
    if (o.material.transparent) o.material.depthWrite = false; } });
  rig.add(tower); buildSparkle(tower); applyNight();
  $('#loading').classList.add('done'); document.body.classList.add('ready');
  if (qs.get('poster')) document.body.classList.add('poster');
}, (e) => { if (e.total) loadbar.style.width = (100 * e.loaded / e.total) + '%'; },
(err) => { $('#loadtxt').textContent = 'Could not load eiffel.glb: ' + (err.message || err); });

// ---------------------------------------------------------------- day / night
function applyNight() {
  const n = S.night;
  scene.environmentIntensity = n ? 0.18 : 0.9;
  sun.intensity = n ? 0.25 : 2.3; sun.color.set(n ? 0x7f9bff : 0xffd7a8);
  hemi.intensity = n ? 0.15 : 0.5;
  ironMats.forEach(({ m, e }) => { m.emissive.copy(e).multiplyScalar(n ? 7 : 1); });
  renderer.toneMappingExposure = n ? 1.15 : 1.0;
  if (sparkle) sparkle.visible = n;
  document.body.classList.toggle('night', n);
  $('#btnNight').textContent = n ? 'Day' : 'Night sparkle';
}
$('#btnNight').onclick = $('#btnNight2').onclick = () => { S.night = !S.night; applyNight(); };

// ---------------------------------------------------------------- hero (orbit)
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.7;
controls.target.set(0, 150, 0); controls.minDistance = 60; controls.maxDistance = 1800; controls.maxPolarAngle = Math.PI * 0.52;
function heroPose() {
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.scale.setScalar(1);
  const portrait = innerWidth / innerHeight < 0.8;     // leave room for the title above and the buttons below
  camera.fov = 35; camera.position.set(420, 140, 500).multiplyScalar(portrait ? 1.75 : 1); camera.updateProjectionMatrix(); controls.target.set(0, portrait ? 95 : 150, 0);
  controls.enabled = true; glow.visible = true; shadowPlane.visible = false; camera.quaternion.identity();
}
heroPose();

// ---------------------------------------------------------------- camera backdrop
const video = $('#cam'); let stream = null, mirror = false;
async function startVideo() {
  const facing = coarse ? 'environment' : 'user'; mirror = !coarse;
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  video.srcObject = stream; video.style.transform = mirror ? 'scaleX(-1)' : ''; await video.play(); document.body.classList.add('camera');
}
function stopVideo() { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; document.body.classList.remove('camera'); }

// ---------------------------------------------------------------- orientation (phone)
const zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
function orientationQuaternion(out, alphaDeg, betaDeg, gammaDeg, screenDeg) {   // three.js DeviceOrientationControls maths
  const d = Math.PI / 180; eul.set(betaDeg * d, alphaDeg * d, -gammaDeg * d, 'YXZ'); out.setFromEuler(eul); out.multiply(q1);
  return out.multiply(q0.setFromAxisAngle(zee, -screenDeg * d));
}
const O = { kind: 'none', q: new THREE.Quaternion(), compass: null, yawOff: 0, seen: false };
function onOrient(e, abs) {
  if (e.alpha == null || e.beta == null) return;
  if (abs) O.kind = 'absolute'; else if (O.kind === 'absolute') return; else O.kind = e.webkitCompassHeading != null ? 'ios' : 'relative';
  O.seen = true; O.compass = e.webkitCompassHeading != null ? e.webkitCompassHeading : null;
  orientationQuaternion(O.q, e.alpha, e.beta, e.gamma, (screen.orientation && screen.orientation.angle) || window.orientation || 0);
}
async function startOrientation() {
  const D = window.DeviceOrientationEvent;
  if (!O.bound) { O.bound = true; addEventListener('deviceorientationabsolute', (e) => onOrient(e, true), true); addEventListener('deviceorientation', (e) => onOrient(e, false), true); }
  // iOS: this must be the first await inside the tap. A denial just means no events arrive, so we still fall back to drag-to-look.
  if (D && typeof D.requestPermission === 'function') { try { await D.requestPermission(); } catch (e) { /* denied or not a gesture */ } }
  await new Promise((r) => setTimeout(r, 900)); return O.seen;
}
const look = { yaw: 0, pitch: 0, trim: 0 };       // manual look (laptop) or compass trim (phone), radians
const tmpV = new THREE.Vector3(), yawQ = new THREE.Quaternion(), upY = new THREE.Vector3(0, 1, 0);
function updateCameraFromSensors() {
  if (!O.seen) { camera.quaternion.setFromEuler(eul.set(look.pitch, look.yaw, 0, 'YXZ')); return; }
  if (O.kind === 'ios' && O.compass != null) {            // yaw from compass, tilt from the gyro (robust to the arbitrary alpha on iOS)
    tmpV.set(0, 0, -1).applyQuaternion(O.q);
    if (Math.abs(tmpV.y) < 0.82) { const h = Math.atan2(tmpV.x, -tmpV.z), c = O.compass * Math.PI / 180; let err = c - h; err = Math.atan2(Math.sin(err), Math.cos(err));
      O.yawOff = Math.atan2(Math.sin(O.yawOff + (err - O.yawOff) * 0.04), Math.cos(O.yawOff + (err - O.yawOff) * 0.04)); if (!O.init) { O.yawOff = err; O.init = true; } }
  }
  yawQ.setFromAxisAngle(upY, -(O.kind === 'ios' ? O.yawOff : 0) + look.trim);   // world +Y rotation is counter-clockwise; headings are clockwise
  camera.quaternion.copy(yawQ).multiply(O.q);
}

// pointer: drag = look (laptop) / trim (phone sensors) / rotate tower (desk);  wheel + pinch = size
const ptr = new Map(); let pinch0 = 0;
renderer.domElement.addEventListener('pointerdown', (e) => { ptr.set(e.pointerId, e); renderer.domElement.setPointerCapture(e.pointerId); if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); } });
renderer.domElement.addEventListener('pointerup', (e) => ptr.delete(e.pointerId));
renderer.domElement.addEventListener('pointercancel', (e) => ptr.delete(e.pointerId));
renderer.domElement.addEventListener('pointermove', (e) => {
  const prev = ptr.get(e.pointerId); if (!prev || S.mode === 'hero' || S.mode === 'xr') return;
  if (ptr.size === 2) { ptr.set(e.pointerId, e); const [a, b] = [...ptr.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch0) setSize(S.size * d / pinch0); pinch0 = d; return; }
  const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY; ptr.set(e.pointerId, e);
  if (S.mode === 'desk') rig.rotation.y += dx * 0.01;
  else if (O.seen) look.trim += dx * 0.004;
  else { look.yaw += dx * 0.004; look.pitch = Math.max(-1.2, Math.min(1.2, look.pitch + dy * 0.004)); }
});
renderer.domElement.addEventListener('wheel', (e) => { if (S.mode === 'desk' || S.mode === 'town') { setSize(S.size * Math.exp(-e.deltaY * 0.001)); e.preventDefault(); } }, { passive: false });

function setSize(v) {
  S.size = Math.max(S.mode === 'town' ? 1 : 0.2, Math.min(S.mode === 'town' ? 8 : 6, v)); $('#size').value = S.size;
  if (S.mode === 'desk') rig.scale.setScalar(S.scale * S.size); else if (S.mode === 'town') rig.scale.setScalar(S.size);
  updateTownHud();
}
$('#size').oninput = (e) => setSize(+e.target.value);

// ---------------------------------------------------------------- desk (laptop webcam)
async function enterDesk() {
  try { await startVideo(); } catch (e) { return toast('Camera unavailable: ' + (e.message || e.name) + '. Allow camera access, or use HTTPS.'); }
  S.mode = 'desk'; S.scale = 1 / 500; S.size = 1; document.body.dataset.mode = 'desk'; $('#size').min = 0.2; $('#size').max = 6;
  controls.enabled = false; glow.visible = false; shadowPlane.visible = true;
  camera.fov = 50; camera.position.set(0, 0, 0); camera.updateProjectionMatrix(); look.yaw = look.pitch = 0; camera.quaternion.identity();
  rig.rotation.set(0, 0.6, 0); rig.scale.setScalar(S.scale); rig.position.set(0, -0.32, -1.1);
  $('#hudtitle').textContent = 'Camera desk'; $('#hudline').textContent = 'Drag to turn the tower · scroll or pinch to resize · not tracked: it floats where you put the camera';
}

// ---------------------------------------------------------------- town square
const T = { pos: null, anchor: null, cands: [], watch: null, distShown: 0, bearing: 0 };
const compass = (b) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(b / 45) % 8];
async function getPosition() {
  if (qs.has('lat')) return { lat: +qs.get('lat'), lon: +qs.get('lon'), acc: 5, fake: true };
  return new Promise((res, rej) => navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }));
}
async function enterTown() {
  S.mode = 'town'; document.body.dataset.mode = 'town'; toast('Starting: allow motion, camera and location when asked.');
  let sensors = false;
  try { sensors = await startOrientation(); } catch (e) { /* no sensors */ }
  try { await startVideo(); } catch (e) { toast('No camera (' + (e.message || e.name) + '): showing the tower against a sky instead.'); }
  controls.enabled = false; glow.visible = false; shadowPlane.visible = false;
  camera.fov = coarse ? 60 : 55; camera.near = 1; camera.far = 30000; camera.position.set(0, 0, 0); camera.updateProjectionMatrix();
  look.yaw = look.pitch = look.trim = 0; S.size = 1; $('#size').min = 1; $('#size').max = 8; $('#size').value = 1; rig.scale.setScalar(1);
  $('#hudtitle').textContent = 'Finding your town centre…'; $('#hudline').textContent = sensors ? 'Drag sideways to trim the compass.' : 'No motion sensor: drag to look around.';
  try { T.pos = await getPosition(); } catch (e) { T.pos = null; toast('No location (' + (e.message || 'denied') + '): placing it 500 m north of you.'); }
  if (T.pos) {
    $('#hudtitle').textContent = 'Asking OpenStreetMap for the town centre…';
    const r = await TC.find(T.pos.lat, T.pos.lon, { noCache: qs.has('nocache') });
    T.cands = [r.anchor, ...r.others]; T.method = r.method; T.notes = r.notes; setAnchor(r.anchor);
    if (r.notes.length) console.info('[town-center] handled:', r.notes);
    if (!navigator.geolocation || T.pos.fake) return; if (T.watch) navigator.geolocation.clearWatch(T.watch);
    T.watch = navigator.geolocation.watchPosition((p) => { if (p.coords.accuracy < 60) { T.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }; placeTower(false); } }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
  } else { T.anchor = null; placeTower(true); }
}
function setAnchor(a) { T.anchor = a; placeTower(true); const l = $('#cands'); l.innerHTML = ''; T.cands.forEach((c) => { const b = document.createElement('button'); b.className = 'chip' + (c === a ? ' on' : ''); b.textContent = `${c.name} · ${c.kind} · ${Math.round(c.dist)} m`; b.onclick = () => setAnchor(c); l.appendChild(b); }); }
function placeTower(snap) {
  let e = 0, n = -500, d = 500;
  if (T.pos && T.anchor) { const o = TC.enu(T.pos, T.anchor); e = o.e; n = o.n; d = Math.hypot(e, n);
    if (d < 250) { const h = Math.atan2(e, n); const b = d < 5 ? 0 : h; e = 250 * Math.sin(b); n = 250 * Math.cos(b); d = 250; T.moved = true; } else T.moved = false; }
  T.bearing = (Math.atan2(e, n) * 180 / Math.PI + 360) % 360; T.distShown = Math.hypot(e, n);
  rig.position.set(e, -1.5, -n); rig.rotation.y = Math.atan2(-e, n) + Math.PI / 4;   // a corner of the base faces you
  updateTownHud();
}
function updateTownHud() {
  if (S.mode !== 'town') return;
  const ang = Math.atan2(TOWER_H * S.size, T.distShown) * 180 / Math.PI;
  $('#hudtitle').textContent = T.anchor ? `Tour Eiffel at ${T.anchor.name}` : 'Tour Eiffel, 500 m north of you';
  $('#hudline').textContent = `${Math.round(T.distShown)} m ${compass(T.bearing)} · appears ${ang.toFixed(0)}° tall (a fist at arm's length is ~10°)` + (T.moved ? ' · you are at the centre, so it stands 250 m away' : '') + (T.method === 'you' ? ' · no civic landmark found' : T.method === 'nominatim' ? ' · centre from Nominatim' : '');
}

// ---------------------------------------------------------------- WebXR (Android Chrome, Quest)
let xrSession = null, reticle = null, hitSource = null, placed = false;
async function xrSupported() { try { return !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar')); } catch (e) { return false; } }
async function enterXR() {
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
  xrSession = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay'], domOverlay: { root: $('#xrui') } });
  S.mode = 'xr'; document.body.dataset.mode = 'xr'; controls.enabled = false; glow.visible = false; shadowPlane.visible = true; placed = false; S.scale = 1 / 500;
  rig.scale.setScalar(S.scale); rig.visible = false; scene.background = null;
  if (!reticle) { reticle = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd6a866 })); reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle); }
  await renderer.xr.setSession(xrSession);
  const viewer = await xrSession.requestReferenceSpace('viewer'); hitSource = await xrSession.requestHitTestSource({ space: viewer });
  xrSession.addEventListener('select', () => { if (reticle.visible) { rig.position.setFromMatrixPosition(reticle.matrix); rig.visible = true; placed = true; } });
  xrSession.addEventListener('end', () => { hitSource = null; renderer.xr.enabled = false; xrSession = null; exitToHero(); });
  document.body.classList.add('xr');
}
document.querySelectorAll('[data-xrscale]').forEach((b) => b.onclick = () => { S.scale = 1 / +b.dataset.xrscale; rig.scale.setScalar(S.scale); });
$('#xrExit').onclick = () => xrSession && xrSession.end();
function xrFrame(frame) {
  if (!hitSource || placed) { if (reticle) reticle.visible = false; return; }
  const hits = frame.getHitTestResults(hitSource);
  if (hits.length) { const pose = hits[0].getPose(renderer.xr.getReferenceSpace()); reticle.visible = true; reticle.matrix.fromArray(pose.transform.matrix); } else reticle.visible = false;
}

// ---------------------------------------------------------------- snapshot / share
function composite() {
  const W = renderer.domElement.width, H = renderer.domElement.height, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  if (stream && video.videoWidth) { const vr = video.videoWidth / video.videoHeight, cr = W / H; let sw = video.videoWidth, sh = video.videoHeight, sx = 0, sy = 0;
    if (vr > cr) { sw = sh * cr; sx = (video.videoWidth - sw) / 2; } else { sh = sw / cr; sy = (video.videoHeight - sh) / 2; }
    if (mirror) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(video, sx, sy, sw, sh, 0, 0, W, H); g.setTransform(1, 0, 0, 1, 0, 0);
  } else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, S.night ? '#050a1c' : '#2a3f6a'); gr.addColorStop(1, S.night ? '#1a1a2a' : '#e9b07a'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  g.drawImage(renderer.domElement, 0, 0); g.font = `600 ${Math.round(W / 34)}px Georgia, serif`; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('La Tour Eiffel · X3D to AR', W / 40, H - W / 40);
  c.toBlob(async (b) => { const f = new File([b], 'tour-eiffel-ar.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: 'Tour Eiffel in AR' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); toast('Saved tour-eiffel-ar.png'); }, 'image/png');
}
$('#btnSnap').onclick = () => { S.snap = true; };

// ---------------------------------------------------------------- navigation
function exitToHero() {
  stopVideo(); if (T.watch) { navigator.geolocation.clearWatch(T.watch); T.watch = null; }
  S.mode = 'hero'; document.body.dataset.mode = 'hero'; document.body.classList.remove('xr'); rig.visible = true; camera.near = 0.01; camera.far = 20000; heroPose();
}
$('#btnExit').onclick = exitToHero;
$('#goDesk').onclick = enterDesk; $('#goTown').onclick = () => enterTown().catch((e) => toast('Town Square failed: ' + (e.message || e)));
$('#goXR').onclick = () => enterXR().catch((e) => { toast('WebXR failed: ' + (e.message || e)); exitToHero(); });
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 6000); }

// capability-aware UI
const ql = document.createElement('a').relList && document.createElement('a').relList.supports && document.createElement('a').relList.supports('ar');
if (ql) document.body.classList.add('has-ql');
xrSupported().then((ok) => { if (ok) document.body.classList.add('has-xr'); });
if (!coarse && !qs.get('poster')) { try { const q = qrcode(0, 'M'); q.addData(location.href.split('#')[0].split('?')[0]); q.make(); $('#qr').innerHTML = q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); document.body.classList.add('has-qr'); } catch (e) { /* ignore */ } }

// ---------------------------------------------------------------- loop
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
renderer.setAnimationLoop((t, frame) => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.mode === 'hero') controls.update(); else if (S.mode === 'desk' || S.mode === 'town') updateCameraFromSensors();
  if (frame) xrFrame(frame);
  if (sparkle && sparkle.visible) { const u = sparkle.material.uniforms; u.uTime.value += dt; u.uSize.value = 1.4 * rig.scale.x;
    const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; u.uPx.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov || 50) / 2)); }
  if (S.mode === 'town' && T.anchor !== undefined) { const fw = tmpV.set(0, 0, -1).applyQuaternion(camera.quaternion); const hd = Math.atan2(fw.x, -fw.z) * 180 / Math.PI;
    let diff = T.bearing - hd; diff = ((diff + 540) % 360) - 180; const hf = camera.fov * camera.aspect / 2; const a = $('#edge');
    if (Math.abs(diff) > hf * 0.9) { a.textContent = diff < 0 ? `◀ ${Math.abs(diff).toFixed(0)}°` : `${diff.toFixed(0)}° ▶`; a.classList.add('show'); } else a.classList.remove('show'); }
  renderer.render(scene, camera);
  if (S.snap) { S.snap = false; composite(); }
});
window.__eiffel = { S, rig, camera, renderer, scene, T, O, look, setAnchor, orientationQuaternion };
