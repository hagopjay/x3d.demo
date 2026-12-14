// three-studio.js: the IFC tile drawn by three.js r187 for look, picked by IFC identity.
//
// Reads the SAME glb CesiumJS streams (data/ifc/confluence-features.glb): positions are the
// building frame (X3D/glTF Y-up, metres), and every vertex carries _FEATURE_ID_0, the row of
// the EXT_structural_metadata property table. This module does not read that table from the glb;
// the page hands it the same rows as data/ifc/ifc-index.json (written by the same tool run).
//
// Look: WebGL2 renderer (no WebGPU dependency, so it runs on Safari/macOS), physical materials
// chosen by the IFC Pset "Surface" value, PMREM room environment for reflections, a sun shadow
// whose direction the page computes from CesiumJS's own sun at the same clock time, GTAO, ACES
// tone mapping and 4x MSAA. Every quality step can be turned down (setQuality) for slow GPUs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Physical look per IFC surface family (Pset_Bridge.Surface in the model)
const SURFACES = {
  wood:   () => new THREE.MeshPhysicalMaterial({ color: 0x8b5a33, roughness: 0.58, clearcoat: 0.25, clearcoatRoughness: 0.5, sheen: 0.2, sheenColor: 0x5a3a20 }),
  bronze: () => new THREE.MeshPhysicalMaterial({ color: 0xb08350, metalness: 1.0, roughness: 0.34 }),
  stone:  () => new THREE.MeshPhysicalMaterial({ color: 0xbdb3a2, roughness: 0.82 }),
  light:  () => new THREE.MeshPhysicalMaterial({ color: 0xfff6dc, emissive: 0xffe9b8, emissiveIntensity: 2.2, roughness: 0.4 }),
  glass:  () => new THREE.MeshPhysicalMaterial({ color: 0xe6f6ff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.03, ior: 1.5, transparent: true, opacity: 1, side: THREE.DoubleSide }),
  green:  () => new THREE.MeshPhysicalMaterial({ color: 0x55783f, roughness: 0.9, sheen: 0.6, sheenColor: 0x9bc47a }),
  teal:   () => new THREE.MeshPhysicalMaterial({ color: 0x3b8c8a, roughness: 0.45, clearcoat: 0.4 }),
  water:  () => new THREE.MeshPhysicalMaterial({ color: 0x245a73, roughness: 0.03, metalness: 0, clearcoat: 1, transmission: 0.25, thickness: 0.2, ior: 1.33 }),
  other:  () => new THREE.MeshPhysicalMaterial({ color: 0xcccccc, roughness: 0.6 }),
  concrete: () => new THREE.MeshPhysicalMaterial({ color: 0x9d9d98, roughness: 0.93 }),
  steel:  () => new THREE.MeshPhysicalMaterial({ color: 0x8e949c, metalness: 0.9, roughness: 0.38, clearcoat: 0.1 }),
  plaster: () => new THREE.MeshPhysicalMaterial({ color: 0xe6e1d8, roughness: 0.92 }),
  soil:   () => new THREE.MeshPhysicalMaterial({ color: 0x6b5340, roughness: 1.0 }),
  asphalt: () => new THREE.MeshPhysicalMaterial({ color: 0x2c2c30, roughness: 0.95 }),
};

export async function createThreeStudio(container, { glbUrl, index, onPick, shadowHalf = 22 }) {
  const rows = index.elements;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.background = skyTexture();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
  camera.position.set(24, 14, 26);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 2, 0.8);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.495;

  // light: hemisphere fill + sun with a tight shadow frustum around the 24 x 18 m building
  scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x4a4032, 0.55));
  const sun = new THREE.DirectionalLight(0xfff1de, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -shadowHalf, right: shadowHalf, top: shadowHalf, bottom: -shadowHalf, near: 1, far: 140 + shadowHalf * 4 });
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  sun.target.position.set(0, 0, 0.8);
  function setSun(dir) {  // dir: unit vector towards the sun in the building frame (x east, y up, z south)
    const D = 60 + shadowHalf * 2;
    sun.position.set(dir[0] * D, Math.max(dir[1], 0.05) * D, dir[2] * D).add(sun.target.position);
    const el = Math.max(0, Math.min(1, dir[1]));
    sun.intensity = dir[1] > 0 ? 1.2 + 2.2 * Math.sqrt(el) : 0.15;
    sun.color.setRGB(1, 0.78 + 0.2 * el, 0.6 + 0.35 * el);  // warmer as the sun drops
  }
  setSun([-0.54, 0.82, 0.2]);

  // ground: a large matte plane that takes the shadow, with a faint 1 m grid near the building
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x46533f, roughness: 1 }));
  ground.position.y = -0.005; ground.receiveShadow = true; scene.add(ground);
  const grid = new THREE.GridHelper(60, 60, 0x6f7d66, 0x57644f);
  grid.material.transparent = true; grid.material.opacity = 0.25; grid.position.y = 0.002; scene.add(grid);

  // ---------------------------------------------------------------- real ground: the Drillfield 0.25 m orthophoto on its DSM
  // Placed in the building frame by the page (offset = DSM centre minus the building origin, metres, x east y up z south).
  // Inside the footprint (plus a margin) the surface is pressed down to just under the slab, so lawn, kerbs and trees
  // under the building do not poke through: the same cut CesiumJS makes with a clipping polygon.
  let realGround = null;
  async function setGround({ url, offset, footprint, margin = 0.6, rotY = 0 }) {
    const g = await new GLTFLoader().loadAsync(url);
    const mesh = g.scene.getObjectByProperty('isMesh', true);
    if (!mesh) throw new Error('ground GLB has no mesh');
    mesh.updateWorldMatrix(true, false);
    const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    geo.translate(offset[0], offset[1], offset[2]);
    if (rotY) geo.rotateY(rotY);
    const pos = geo.getAttribute('position');
    const [x0, z0, x1, z1] = [footprint[0] - margin, footprint[1] - margin, footprint[2] + margin, footprint[3] + margin];
    let pressed = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (x > x0 && x < x1 && z > z0 && z < z1 && pos.getY(i) > -0.06) { pos.setY(i, -0.06); pressed++; }
    }
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mat = mesh.material; mat.roughness = 0.92; mat.metalness = 0; mat.envMapIntensity = 0.6;
    if (mat.map) { mat.map.anisotropy = renderer.capabilities.getMaxAnisotropy(); mat.map.needsUpdate = true; }
    realGround = new THREE.Mesh(geo, mat); realGround.receiveShadow = true; realGround.name = 'drillfield';
    scene.add(realGround);
    ground.visible = false; grid.visible = false;
    controls.maxDistance = 600; camera.far = 4000; camera.updateProjectionMatrix();
    return { vertices: pos.count, pressed };
  }
  function showGround(on) { if (realGround) { realGround.visible = on; ground.visible = grid.visible = !on; } }

  // ---------------------------------------------------------------- the IFC tile
  const gltf = await new GLTFLoader().loadAsync(glbUrl);
  const byKey = new Map();         // `${surface}|${class}` -> {pos:[], nor:[], fid:[]}
  const featureTris = new Map();   // fid -> Float32 triangle soup, for the highlight
  let triCount = 0;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const fidAttr = g.getAttribute('_feature_id_0') || g.getAttribute('_FEATURE_ID_0');
    if (!fidAttr) throw new Error('glb has no _FEATURE_ID_0: not an IFC feature tile');
    const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.index;
    const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    const tri = I ? I.count / 3 : P.count / 3;
    for (let t = 0; t < tri; t++) {
      const ids = [0, 1, 2].map(k => I ? I.getX(t * 3 + k) : t * 3 + k);
      const fid = Math.round(fidAttr.getX(ids[0]));
      const row = rows[fid] || {};
      const key = `${row.surface || 'other'}|${row.ifcClass || '?'}`;
      if (!byKey.has(key)) byKey.set(key, { pos: [], nor: [], fid: [] });
      const b = byKey.get(key);
      if (!featureTris.has(fid)) featureTris.set(fid, []);
      const ft = featureTris.get(fid);
      for (const i of ids) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        b.pos.push(v.x, v.y, v.z); b.nor.push(n.x, n.y, n.z); b.fid.push(fid);
        ft.push(v.x, v.y, v.z);
      }
      triCount++;
    }
  });
  const materials = {};
  const groups = [];
  const building = new THREE.Group();
  for (const [key, b] of byKey) {
    const [surface, cls] = key.split('|');
    materials[surface] ??= (SURFACES[surface] || SURFACES.other)();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('featureId', new THREE.Float32BufferAttribute(b.fid, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(b.pos.length).fill(1), 3));
    const m = new THREE.Mesh(g, materials[surface]);
    m.userData.fid = Float32Array.from(b.fid);
    m.castShadow = surface !== 'glass'; m.receiveShadow = true;
    Object.assign(m.userData, { surface, ifcClass: cls });
    building.add(m); groups.push(m);
  }
  scene.add(building);
  const box = new THREE.Box3().setFromObject(building);
  { // frame the model, whatever its size: orbit target, first camera, ground/grid scale, sun target
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), r = Math.max(sz.x, sz.z, sz.y * 1.5, 4);
    controls.target.copy(c); camera.position.set(c.x + r * 0.95, c.y + r * 0.55, c.z + r * 1.05);
    sun.target.position.copy(c); controls.maxDistance = Math.max(600, r * 20);
    grid.scale.setScalar(Math.max(1, r / 30)); camera.far = Math.max(5000, r * 60); camera.updateProjectionMatrix();
  }

  // selection: translucent fill + crisp edges, built from the feature's own triangles
  // drawn x-ray style (no depth test): a picked element is often inside the glass or behind a louvre
  const hiFill = new THREE.MeshBasicMaterial({ color: 0xffa31a, transparent: true, opacity: 0.42, depthTest: false, depthWrite: false, toneMapped: false });
  const hiLine = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, depthTest: false, toneMapped: false });
  let hi = null;
  function select(gid) {
    if (hi) { scene.remove(hi); hi.traverse(o => o.geometry?.dispose()); hi = null; }
    const row = gid && rows.find(r => r.globalId === gid);
    if (!row) return;
    const soup = featureTris.get(row.featureId); if (!soup) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(soup, 3));
    hi = new THREE.Group();
    hi.add(new THREE.Mesh(g, hiFill), new THREE.LineSegments(new THREE.EdgesGeometry(g, 25), hiLine));
    hi.traverse(o => { o.renderOrder = 999; });
    scene.add(hi);
  }
  // frame an element: keep the current viewing direction, move the orbit target to its centre
  function focus(gid) {
    const row = gid && rows.find(r => r.globalId === gid);
    if (!row || !row.boundsScene || linked) return;
    const [a, b] = row.boundsScene;
    const c = new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    const r = Math.max(2.5, 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    // keep the current azimuth, look from 28 degrees above the horizon (a thin pane seen from straight above is a line)
    const dir = camera.position.clone().sub(controls.target); dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 1);
    dir.normalize().multiplyScalar(Math.cos(0.49)); dir.y = Math.sin(0.49);
    const from = { p: camera.position.clone(), t: controls.target.clone() };
    const to = { p: c.clone().addScaledVector(dir, r * 4.5), t: c };
    const t0 = performance.now();
    (function step() {
      const k = Math.min(1, (performance.now() - t0) / 900), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(from.p, to.p, e); controls.target.lerpVectors(from.t, to.t, e);
      if (k < 1) requestAnimationFrame(step);
    })();
  }
  // Per-element state (4D date, colour-by, live values). states: Map fid -> { hide?: bool, rgb?: [r,g,b] 0..1 }.
  // Hidden elements leave the index buffer (and so the shadow); a colour switches the mesh to a lit, vertex-coloured data material.
  const dataMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  let dataMode = false;
  function setElementStates(states, { data = false } = {}) {
    for (const m of groups) {
      const fid = m.userData.fid, col = m.geometry.getAttribute('color'), idx = [];
      for (let t = 0; t < fid.length; t += 3) {
        const st = states && states.get(fid[t]);
        if (st && st.hide) continue;
        idx.push(t, t + 1, t + 2);
        const c = st && st.rgb || [1, 1, 1];
        for (let k = 0; k < 3; k++) col.setXYZ(t + k, c[0], c[1], c[2]);
      }
      col.needsUpdate = true;
      m.geometry.setIndex(idx.length === fid.length ? null : new THREE.Uint32BufferAttribute(idx, 1));
      m.material = data ? dataMat : materials[m.userData.surface];
    }
    dataMode = data;
  }
  function setHidden(hidden) { for (const m of groups) m.visible = !hidden.has(m.userData.ifcClass); }

  // picking by IFC identity: raycast, read the featureId attribute of the hit triangle
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    onPick(pickAt(ndc), 'three.js (raycast, featureId attribute)');
  });
  function pickAt(p) {
    ray.setFromCamera(p, camera);
    const hit = ray.intersectObjects(groups.filter(m => m.visible), false)[0];
    if (!hit) return null;
    const fid = Math.round(hit.object.geometry.getAttribute('featureId').getX(hit.face.a));
    return rows[fid]?.globalId ?? null;
  }

  // ---------------------------------------------------------------- post
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 16 });
  gtao.blendIntensity = 0.85;
  composer.addPass(gtao);
  composer.addPass(new OutputPass());
  let quality = 'high';
  function setQuality(q) {
    quality = q;
    gtao.enabled = q === 'high';
    renderer.shadowMap.type = q === "low" ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    sun.shadow.mapSize.set(q === 'low' ? 1024 : 4096, q === 'low' ? 1024 : 4096);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    materials.glass && (materials.glass.transmission = q === 'low' ? 0 : 1, materials.glass.opacity = q === 'low' ? 0.35 : 1);
  }

  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  // camera link: the page hands over Cesium's camera already turned into the building frame
  let linked = false;
  function setLinked(on) { linked = on; controls.enabled = !on; }
  function setCamera(pos, dir, up, fovyRad) {
    camera.position.set(...pos);
    camera.up.set(...up);
    camera.lookAt(pos[0] + dir[0], pos[1] + dir[1], pos[2] + dir[2]);
    if (fovyRad) { camera.fov = THREE.MathUtils.radToDeg(fovyRad); camera.updateProjectionMatrix(); }
  }

  let running = true, frames = 0;
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    if (!linked) controls.update();
    composer.render();
    frames++;
  }
  loop();

  return {
    select, focus, setHidden, setSun, setQuality, setLinked, setCamera, pickAt, resize, setGround, showGround,
    setElementStates, dispose() { running = false; try { composer.dispose?.(); renderer.dispose(); renderer.forceContextLoss?.(); renderer.domElement.remove(); } catch {} },
    pause() { running = false; }, resume() { if (!running) { running = true; resize(); loop(); } },
    stats: () => ({ engine: 'three.js r' + THREE.REVISION, triangles: triCount, features: featureTris.size,
      meshes: groups.length, materials: Object.keys(materials), quality, frames, ground: realGround ? (realGround.visible ? 'drillfield' : 'off') : 'plane',
      bounds: [box.min.toArray(), box.max.toArray()], webgl2: renderer.capabilities.isWebGL2 !== false }),
    camera, renderer, scene,
  };
}

function skyTexture() {
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d'); const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, '#2f5d8e'); grd.addColorStop(0.55, '#8db4d6'); grd.addColorStop(1, '#e6dccb');
  g.fillStyle = grd; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
