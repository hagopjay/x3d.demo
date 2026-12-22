// See-through materials, the section cut, the sun through the oculus, and what you find inside the geodesic sphere.
import * as THREE from 'three';
export const ALPHA0 = { eiffel: 1, ferris: 1, geosphere: 0.42, pantheon: 0.35, giza: 1, bridge: 1 };
const OUTER = { pantheon: /^Pan_(Brick|Lead)/, geosphere: /^Geo_(Skin|Inner)/, giza: /outer_courses|section_face|Khafre|Menkaure/ };
const setA = (m, a, order) => { const t = a < 0.985; if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; } m.opacity = a; m.depthWrite = !t || a > 0.9; m.visible = a > 0.012; m.userData.order = order; };
export const sunU = { uPan: { value: new THREE.Matrix4() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uInt: { value: 1 }, uDim: { value: 1 } };
export const SUN_GLSL = `float oculusHit(vec3 p, vec3 s){ if(s.y<.06) return 0.; vec2 h=p.xz+s.xz*((43.4-p.y)/s.y); return 1.-smoothstep(3.7,4.3,length(h)); }`;
export function prepare(w) {
  const id = w.def.id, rx = OUTER[id]; w.parts = [];
  w.model.traverse((o) => { if (!o.isMesh) return; const m = o.material, n = m.name; const kind = /^Pan_(Interior|Band)/.test(n) ? 'inner' : id === 'pantheon' && !rx.test(n) ? 'portico' : !rx || rx.test(n) ? 'outer' : 'core'; w.parts.push({ o, m, kind, a0: m.opacity, side: m.side, baseT: m.transparent }); });
  if (id === 'pantheon') w.parts.filter((p) => p.kind === 'inner').forEach(({ o, m }) => {
    const band = m.name === 'Pan_Band'; if (!band) w.interior = o; m.side = p1side(o); m.toneMapped = false; o.castShadow = false;
    m.customProgramCacheKey = () => m.name; m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, sunU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPl; uniform mat4 uPan;').replace('#include <project_vertex>', '#include <project_vertex>\nvPl=(uPan*modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vPl; uniform vec3 uSun; uniform float uInt,uDim; ${SUN_GLSL}`)
        .replace('#include <opaque_fragment>', `${band ? 'float q=length(vPl.xz), a=atan(vPl.z,vPl.x); outgoingLight*=(1.28-.055*q)*(.96+.025*sin(a*5.+q*1.3)+.02*sin(a*11.-q*2.1));' : ''} float hit=oculusHit(vPl,uSun)*uInt; outgoingLight=outgoingLight*uDim*mix(vec3(1.),vec3(2.7,2.35,1.8),hit)+hit*vec3(.05,.042,.03);\n#include <opaque_fragment>`); }; m.needsUpdate = true;
  });
  if (id === 'geosphere') geoInterior(w);
}
const p1side = () => THREE.FrontSide;           // the capture is a room: its faces look inward, so from outside the near wall drops away
export function applyAlpha(w, cfg, ia, wire) {
  if (!w.parts) return;
  w.parts.forEach(({ o, m, kind, a0, side, baseT }) => {
    let a = kind === 'inner' ? ia : kind === 'core' ? 1 : kind === 'portico' ? Math.min(1, cfg.a / 0.3) : cfg.a;
    if (/Geo_Inner/.test(m.name)) a = cfg.a >= 0.985 ? 1 : cfg.a * 0.16;
    if (baseT) a = Math.min(a, 1) * a0;
    setA(m, a, 0); if (baseT) { m.transparent = true; m.depthWrite = false; }
    o.renderOrder = kind === 'inner' ? 1 : m.transparent ? 3 : 0; o.castShadow = !baseT && kind !== 'inner' && a > 0.08;
    if (kind !== 'inner') m.side = /Geo_Skin/.test(m.name) && a < 0.985 ? THREE.DoubleSide : side;
    if ('wireframe' in m) m.wireframe = !!wire;
  });
}
export function setCut(w, cut) {                  // a vertical section plane that walks in from the front
  if (!w.parts) return; const on = cut > 0.005;
  if (!w.plane) w.plane = new THREE.Plane();
  if (on) { const b = w.bbox0, z = b.max.z - cut * (b.max.z - b.min.z); w.plane.setComponents(0, 0, -1, z).applyMatrix4(w.holder.matrixWorld); }
  if (w.cutOn !== on) { w.cutOn = on; w.parts.forEach(({ m }) => { m.clippingPlanes = on ? [w.plane] : null; m.clipShadows = on; m.needsUpdate = true; }); }
}
export const helix = (t) => { const a = t * Math.PI * 8, u = t, y = 13 + 33 * u, r = Math.min(17, Math.sqrt(Math.max(1, 23 * 23 - (y - 29.75) ** 2)) - 3.2); return [Math.cos(a) * r, y, Math.sin(a) * r, a]; };
function geoInterior(w) {
  const g = new THREE.Group(); g.name = 'GeoInterior'; const steel = new THREE.MeshStandardMaterial({ color: 0xb9c6d8, metalness: 0.7, roughness: 0.35 }), ramp = new THREE.MeshStandardMaterial({ color: 0x8c98ab, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x18304c, emissiveIntensity: 0.7 });
  const N = 420, P = [], I = []; for (let i = 0; i <= N; i++) { const [x, y, z] = helix(i / N), r = Math.hypot(x, z), k = 1.7 / r; P.push(x * (1 - k), y, z * (1 - k), x * (1 + k), y, z * (1 + k)); if (i < N) { const a = 2 * i; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setIndex(I); rg.computeVertexNormals(); g.add(new THREE.Mesh(rg, ramp));
  const rail = (s, dy, c) => { const pts = []; for (let i = 0; i <= N; i++) { const [x, y, z] = helix(i / N), r = Math.hypot(x, z), k = 1 + s * 1.7 / r; pts.push(x * k, y + dy, z * k); } const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); return new THREE.Line(b, new THREE.LineBasicMaterial({ color: c, toneMapped: false })); };
  g.add(rail(1, 1.05, 0x9fd4ff), rail(-1, 1.05, 0x9fd4ff), rail(1, 0.04, 0xffd28a), rail(-1, 0.04, 0xffd28a));
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.2, 0.3, 64), steel); deck.position.y = 29.6; g.add(deck);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.09, 8, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc56e, toneMapped: false })); lip.position.y = 30.8; g.add(lip);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.3, 40, 24), steel); mast.position.y = 24.8; mast.scale.y = 0.24; mast.position.y = 24.6; g.add(mast);
  const lat = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(23.9, 5), 0.1), new THREE.LineBasicMaterial({ color: 0xbfd2ea, transparent: true, opacity: 0.4 })); lat.position.y = 29.75; g.add(lat);
  const earth = new THREE.Group(); earth.position.y = 45; const orb = new THREE.Mesh(new THREE.SphereGeometry(3.1, 48, 32), new THREE.MeshStandardMaterial({ color: 0x1b5fae, emissive: 0x1b66c4, emissiveIntensity: 0.9, roughness: 0.4 }));
  const cloud = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(3.16, 24, 12)), new THREE.LineBasicMaterial({ color: 0xa9dcff, transparent: true, opacity: 0.55, toneMapped: false })); earth.add(orb, cloud); g.add(earth); g.userData.earth = earth;
  g.traverse((o) => { if (o.isMesh) o.receiveShadow = true; }); w.model.add(g); w.geoIn = g;
}
