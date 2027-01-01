// Draws one desk four times. The wood, the books and the mug are the page's own; the colour of the shade, the metal of the
// stem and the turn of the hand come from what each library answered. Every still picture is a mean of 96 passes: each pass
// moves the lamp light, the window, the sky and the lens a little, which gives soft shadows, soft corners and depth of field.
import * as T from './v/three.module.js';
const CELLS = 4, PASSES = 96;
const canvasTex = (w, h, f, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const lathe = (pts, n = 96) => /* profiles run upwards on the outside */ new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), n);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
function box(w, h, d, r = .03) {
  const s = new T.Shape(), x = w / 2 - r, y = d / 2 - r; s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const b = Math.min(r, h / 3) * .6, g = new T.ExtrudeGeometry(s, { depth: h - 2 * b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 6 }); g.rotateX(-Math.PI / 2); g.translate(0, b, 0); return g;
}
export function makeDesk(canvas) {
  const R = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.shadowMap.autoUpdate = false; R.toneMapping = T.NoToneMapping; R.autoClear = false;
  const S = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, .5, 80), focus = new T.Vector3(.2, 1.28, .1), eye = new T.Vector3(1.5, 4.1, 13.4);
  const wallC = new T.Color('#e79aa9');
  // what shines in the metal
  { const E = new T.Scene(); E.background = new T.Color('#8c5a63'); const win = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); E.add(m); };
    win(-6, 4, 3, 3, 5, '#fff4e0', 9); win(-6, 4, -1, 1.6, 5, '#fff4e0', 6); win(5, 3, 5, 2, 4, '#dfe9ff', 3); win(0, 7, 0, 6, 6, '#ffffff', 1.4); win(0, -4, 0, 14, 14, '#5b3420', .7);
    const pm = new T.PMREMGenerator(R); S.environment = pm.fromScene(E, .02).texture; S.environmentIntensity = .34; }
  const add = (g, m, x = 0, y = 0, z = 0, p = S) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const std = (c, r, o = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: r, ...o });
  // wall, one bent sheet
  { const p = []; for (let i = 0; i <= 24; i++) { const a = Math.PI / 2 * i / 24; p.push([-4.2 - 2.5 * Math.sin(a), 2.0 - 2.5 * Math.cos(a) + .5]); }
    const q = [[6, 0], ...p.map(([z, y]) => [z, y]), [-6.7, 14]], v = [], ix = []; q.forEach(([z, y]) => v.push(-22, y, z, 22, y, z)); for (let i = 0; i < q.length - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals(); const m = add(g, new T.MeshStandardMaterial({ color: wallC, roughness: .95, side: 2 }), 0, -.62, 0); m.castShadow = false; }
  // desk top
  const wood = canvasTex(2048, 1024, (c, w, h) => { c.fillStyle = '#b9743f'; c.fillRect(0, 0, w, h); for (let k = 0; k < 4; k++) { const y0 = k * h / 4; c.fillStyle = ['#ba7741', '#b26c39', '#c07e47', '#b5713c'][k]; c.fillRect(0, y0, w, h / 4); const s = rnd() * 9, bend = 10 + rnd() * 26;
    for (let i = 0; i < 230; i++) { const y = y0 + rnd() * h / 4, a = .03 + rnd() * .13; c.strokeStyle = rnd() < .7 ? `rgba(92,44,16,${a})` : `rgba(240,190,130,${a})`; c.lineWidth = .6 + rnd() * 2.2; c.beginPath(); for (let x = 0; x <= w; x += 32) { const yy = y + Math.sin(x / 420 + s) * bend * (1 - Math.abs((y - y0) / (h / 4) - .5)) + Math.sin(x / 90 + y) * 1.2; x ? c.lineTo(x, yy) : c.moveTo(x, yy); } c.save(); c.beginPath; c.stroke(); c.restore(); }
    c.fillStyle = 'rgba(60,26,8,.55)'; c.fillRect(0, y0, w, 1.6); } });
  add(box(12.4, .34, 6.2, .12), [std('#ffffff', .42, { map: wood, clearcoat: .35, clearcoatRoughness: .3 }), std('#9a5c30', .55)], 0, -.34, .2);
  { const g = S.children.at(-1).geometry, p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 12.4 + .5, p.getZ(i) / 6.2 + .5); }
  // tray, lamp
  const tray = new T.Group(); S.add(tray); add(lathe([[0, 0], [1.4, 0], [1.5, .12], [1.51, .17], [1.47, .17], [1.36, .05], [1.28, .03], [0, .03]]), std('#f3efe6', .22, { clearcoat: 1, clearcoatRoughness: .08 }), 0, 0, 0, tray); add(new T.TorusGeometry(1.49, .022, 10, 120).rotateX(Math.PI / 2), std('#23424a', .3), 0, .17, 0, tray); tray.position.set(-1.25, 0, 0);
  const lamp = new T.Group(); S.add(lamp); lamp.position.set(-1.25, 0, 0);
  const metal = std('#d49e45', .24, { metalness: 1 }), shadeM = std('#db2b1f', .5, { side: T.FrontSide, sheen: .3, sheenRoughness: .5, emissive: '#000' }), innerM = new T.MeshStandardMaterial({ color: '#fff3dc', roughness: .8, emissive: '#ffc070', emissiveIntensity: .85 });
  add(lathe([[0, .02], [.74, .02], [.76, .05], [.74, .085], [.6, .125], [.34, .15], [0, .15]]), metal, 0, 0, 0, lamp); add(lathe([[.2, .13], [.16, .17], [.075, .22], [.055, .32], [.05, 1.2], [.075, 1.24], [.075, 1.3], [.05, 1.34], [.045, 2.25], [.09, 2.28], [.09, 2.44], [0, 2.46]]), metal, 0, 0, 0, lamp);
  add(lathe([[1.13, 1.86], [.5, 3.02]]), shadeM, 0, 0, 0, lamp); add(lathe([[.49, 3.015], [1.12, 1.865]]), innerM, 0, 0, 0, lamp); add(new T.TorusGeometry(1.125, .017, 10, 120).rotateX(Math.PI / 2), metal, 0, 1.862, 0, lamp); add(new T.TorusGeometry(.495, .015, 10, 90).rotateX(Math.PI / 2), metal, 0, 3.02, 0, lamp);
  { const b = add(new T.SphereGeometry(.17, 32, 24), new T.MeshBasicMaterial({ color: new T.Color('#ffdca8').multiplyScalar(6) }), 0, 2.5, 0, lamp); b.castShadow = false; }
  // clock
  const clock = new T.Group(); S.add(clock); clock.position.set(1.72, 1.17, .3); clock.rotation.y = -.05;
  const dial = canvasTex(1024, 1024, (c, w) => { const r = w / 2; c.fillStyle = '#fbf7ee'; c.fillRect(0, 0, w, w); c.translate(r, r); c.fillStyle = '#1c1613'; for (let i = 0; i < 60; i++) { c.save(); c.rotate(i * Math.PI / 30); const b = i % 5 === 0; c.fillRect(b ? -7 : -2.5, -r * .93, b ? 14 : 5, b ? 62 : 30); c.restore(); } c.font = '700 150px Familjen Grotesk, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; [[12, 0, -1], [3, 1, 0], [6, 0, 1], [9, -1, 0]].forEach(([t, x, y]) => c.fillText(t, x * r * .62, y * r * .62 + 8)); });
  const caseM = std('#23424a', .3, { clearcoat: 1, clearcoatRoughness: .1 }); const cs = add(lathe([[0, -.28], [.95, -.28], [1.08, -.2], [1.12, 0], [1.12, .16], [1.07, .2], [1.0, .17], [.99, .02], [0, .02]]), caseM, 0, 0, 0, clock); cs.rotation.x = Math.PI / 2;
  const face = add(new T.CircleGeometry(.995, 96), new T.MeshStandardMaterial({ map: dial, roughness: .75 }), 0, 0, .025, clock); face.castShadow = false;
  const foot = (x, a) => { const f = add(new T.CylinderGeometry(.05, .075, .34, 24), metal, x, -1.06, 0, clock); f.rotation.z = a; }; foot(-.56, -.42); foot(.56, .42);
  const hands = new T.Group(); clock.add(hands); hands.position.z = .07; { const s = new T.Shape(); s.moveTo(-.035, -.2); s.lineTo(.035, -.2); s.lineTo(.026, .8); s.lineTo(0, .85); s.lineTo(-.026, .8); add(new T.ExtrudeGeometry(s, { depth: .015, bevelEnabled: false }), std('#db2b1f', .4), 0, 0, 0, hands); add(new T.CylinderGeometry(.075, .075, .05, 32).rotateX(Math.PI / 2), std('#db2b1f', .35), 0, 0, .01, hands); }
  // company
  const book = (w, h, d, c, x, y, z, a) => { const g = new T.Group(); S.add(g); g.position.set(x, y, z); g.rotation.y = a; const m = std(c, .62), t = .035; add(box(w, t, d, .02), m, 0, 0, 0, g); add(box(w, t, d, .02), m, 0, h - t, 0, g); add(box(t, h, d, .015), m, -w / 2 + t / 2, 0, 0, g); add(box(w - .1, h - 2 * t, d - .1, .01), std('#efe4cd', .9), 0, t, 0, g); };
  book(1.75, .27, 1.25, '#23424a', 3.95, 0, -.75, .16); book(1.6, .2, 1.15, '#e8b23a', 3.92, .27, -.72, -.07); book(1.45, .24, 1.05, '#c9bda8', 3.97, .47, -.74, .24);
  { const g = new T.Group(); S.add(g); g.position.set(3.55, 0, 1.55); const m = std('#f3efe6', .2, { clearcoat: 1, clearcoatRoughness: .07 }); add(lathe([[0, 0], [.36, 0], [.4, .05], [.4, .66], [.385, .68], [.36, .66], [.36, .1], [.33, .04], [0, .04]]), m, 0, 0, 0, g); add(lathe([[.36, .5], [0, .5]], 64), std('#3a1d10', .12), 0, 0, 0, g); const h = add(new T.TorusGeometry(.19, .042, 16, 48, Math.PI * 1.15), m, .4, .35, 0, g); h.rotation.z = -Math.PI * .575; g.rotation.y = -.5; }
  { const paper = canvasTex(1024, 720, (c, w, h) => { c.fillStyle = '#fdfaf2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#3c3230'; c.lineWidth = 5; for (let i = 0; i < 6; i++) { const x = 60 + i % 3 * 310, y = 60 + (i / 3 | 0) * 320; c.strokeRect(x, y, 270, 180); c.save(); c.beginPath(); c.rect(x, y, 270, 180); c.clip(); c.fillStyle = i % 2 ? '#e8b2bb' : '#f3d9a4'; c.fillRect(x, y, 270, 180); c.beginPath(); c.moveTo(x, y + 140); c.lineTo(x + 270, y + 140); c.stroke(); const s = 1 + i * .16, a = x + 95, b = y + 140; c.fillStyle = '#db2b1f'; c.beginPath(); c.moveTo(a - 32 * s, b - 55 * s); c.lineTo(a + 32 * s, b - 55 * s); c.lineTo(a + 14 * s, b - 92 * s); c.lineTo(a - 14 * s, b - 92 * s); c.closePath(); c.fill(); c.stroke(); c.beginPath(); c.moveTo(a, b - 55 * s); c.lineTo(a, b); c.stroke(); c.beginPath(); c.arc(x + 200, b - 34, 30, 0, 7); c.stroke(); const t = i * 1.05; c.beginPath(); c.moveTo(x + 200, b - 34); c.lineTo(x + 200 + 24 * Math.sin(t), b - 34 - 24 * Math.cos(t)); c.stroke(); c.restore(); c.fillStyle = '#8a7c76'; for (let k = 0; k < 3; k++) c.fillRect(x, y + 200 + k * 22, 250 - k * 50, 5); } });
    const p = add(box(2.3, .012, 1.62, .01), [new T.MeshStandardMaterial({ map: paper, roughness: .95 }), std('#fdfaf2', .95)], .45, 0, 2.0); const g = p.geometry, q = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < q.count; i++) u.setXY(i, q.getX(i) / 2.3 + .5, .5 - q.getZ(i) / 1.62); p.rotation.y = -.16; }
  { const g = new T.Group(); S.add(g); g.position.set(1.9, .075, 2.25); g.rotation.set(Math.PI / 2, 0, 1.05); add(new T.CylinderGeometry(.062, .062, 1.55, 6), std('#e8b23a', .4, { clearcoat: .6 }), 0, 0, 0, g); add(new T.CylinderGeometry(.062, .012, .2, 6), std('#e7c79b', .8), 0, -.87, 0, g); add(new T.CylinderGeometry(.064, .064, .1, 20), metal, 0, .81, 0, g); add(new T.CylinderGeometry(.06, .06, .12, 20), std('#e58a97', .8), 0, .9, 0, g); }
  // light
  const sun = (c, k, s) => { const l = new T.DirectionalLight(c, k); l.castShadow = true; l.shadow.mapSize.set(2048, 2048); Object.assign(l.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 40 }); l.shadow.bias = -.0006; l.shadow.normalBias = .012; l.shadow.radius = 1; S.add(l, l.target); return l; };
  const key = sun('#ffe6c4', 2.1, 8), sky = sun('#ffeef0', 1.55, 9); key.target.position.set(.5, .5, 0); sky.target.position.set(0, 1, 0);
  const spot = new T.SpotLight('#ffbf73', 34, 9, .98, .85, 2); spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -.002; spot.shadow.camera.near = .3; S.add(spot, spot.target); spot.target.position.set(-1.25, 0, 0);
  const up = new T.SpotLight('#ffbf73', 9, 14, .75, .9, 2); up.position.set(-1.25, 2.6, 0); up.target.position.set(-1.25, 9, -2.2); S.add(up, up.target); S.add(new T.HemisphereLight('#f6c7cf', '#a86b45', .5));
  // mean of passes, then the picture
  const rt = (type, depth) => new T.WebGLRenderTarget(4, 4, { type, depthBuffer: depth, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const cur = rt(T.HalfFloatType, true), ft = R.extensions.has('EXT_color_buffer_float') ? T.FloatType : T.HalfFloatType; let sum = rt(ft, false), alt = rt(ft, false);
  const quadC = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new T.Mesh(new T.PlaneGeometry(2, 2)), Q = new T.Scene(); quad.frustumCulled = false; Q.add(quad); const vs = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const mix = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 u;uniform sampler2D a,b;uniform float k;void main(){vec3 c=min(texture2D(b,u).rgb,vec3(12.));gl_FragColor=vec4(mix(texture2D(a,u).rgb,c,k),1.);}', uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false });
  const show = new T.ShaderMaterial({ vertexShader: vs, depthTest: false, depthWrite: false, uniforms: { a: { value: null }, n: { value: new T.Vector2(2, 2) }, px: { value: new T.Vector2() }, e: { value: 1 } }, fragmentShader: `varying vec2 u;uniform sampler2D a;uniform vec2 n,px;uniform float e;
    vec3 fit(vec3 v){vec3 x=v*(v+.0245786)-.000090537;vec3 y=v*(.983729*v+.432951)+.238081;return x/y;}
    void main(){vec2 q=fract(u*n)-.5;vec3 c=texture2D(a,u).rgb,g=vec3(0.);float w=0.;for(int i=-3;i<=3;i++)for(int j=-3;j<=3;j++){vec2 o=vec2(float(i),float(j));vec2 p=u+o*px*3.;if(floor(p*n)!=floor(u*n))continue;float k=exp(-dot(o,o)*.16);g+=max(texture2D(a,p).rgb-1.,0.)*k;w+=k;}
    c+=g/max(w,1.)*.35;c*=e*(1.-.42*dot(q,q));const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);c=clamp(B*fit(A*c*1.35),0.,1.);
    c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor=vec4(c,1.);}` });
  let W = 0, H = 0, cols = 2, rows = 2, n = 0, state = [], dark = false, playing = false, raf = 0, orbit = [0, 0], lost = false; const col = { s: new T.Color(.62, .035, .022), a: new T.Color(.05, .26, .24) }, met = { b: ['#e2ad52', 1, .24], e: ['#f2f1ec', 0, .2] }, V = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()];
  function pass(i) {
    const h = k => halton(i + 1, k), disc = (a, b, r) => [Math.sqrt(a) * Math.cos(b * 6.2832) * r, Math.sqrt(a) * Math.sin(b * 6.2832) * r]; let [x, y] = disc(h(2), h(3), 1.5); key.position.set(-8 + x * .5, 9 + y * .8, 6.5 + x); { const z = .06 + .94 * h(5), a = 6.2832 * h(7), r = Math.sqrt(1 - z * z); sky.position.set(r * Math.cos(a) * 14, 1 + z * 14, r * Math.sin(a) * 14 + 3); }
    [x, y] = disc(h(3), h(5), .1); spot.position.set(-1.25 + x, 2.5, y); R.shadowMap.needsUpdate = true;
    const cw = W / cols, ch = H / rows; cam.aspect = cw / ch; cam.fov = cam.aspect < 1.15 ? 31 : 25.5; const [lx, ly] = disc(h(5), h(2), .07);
    V[0].copy(eye).sub(focus).applyAxisAngle(V[1].set(0, 1, 0), orbit[0]); V[0].y += orbit[1] * 5; V[2].crossVectors(V[1], V[0]).normalize(); V[3].crossVectors(V[0], V[2]).normalize(); cam.position.copy(focus).add(V[0]).addScaledVector(V[2], lx).addScaledVector(V[3], ly); cam.lookAt(focus); cam.setViewOffset(cw, ch, h(2) - .5, h(3) - .5, cw, ch);
    R.setRenderTarget(cur); R.setScissorTest(true);
    for (let k = 0; k < CELLS; k++) { const s = state[k]; if (!s) continue; shadeM.color.copy(col[s.shade] || col.a); shadeM.emissive.copy(shadeM.color).multiplyScalar(.2); const m = met[s.stem] || met.b; metal.color.set(m[0]); metal.metalness = m[1]; metal.roughness = m[2]; hands.rotation.z = s.turn * Math.PI / 180; tray.visible = s.tray;
      const vx = k % cols * cw, vy = (rows - 1 - (k / cols | 0)) * ch; cur.viewport.set(vx, vy, cw, ch); cur.scissor.set(vx, vy, cw, ch); cur.scissorTest = true; R.setRenderTarget(cur); R.clear(); R.render(S, cam); }
    R.setScissorTest(false); mix.uniforms.a.value = sum.texture; mix.uniforms.b.value = cur.texture; mix.uniforms.k.value = playing ? (n ? .22 : 1) : 1 / (n + 1); quad.material = mix; R.setRenderTarget(alt); R.render(Q, quadC); [sum, alt] = [alt, sum];
  }
  function picture() { show.uniforms.a.value = sum.texture; show.uniforms.n.value.set(cols, rows); show.uniforms.px.value.set(1 / W, 1 / H); show.uniforms.e.value = dark ? .8 : 1; quad.material = show; R.setRenderTarget(null); R.setViewport(0, 0, W, H); R.render(Q, quadC); }
  let slow = 0; function frame() { raf = 0; if (lost || !W) return; const t0 = performance.now(), many = playing ? 2 : n < 4 ? 2 : slow > 40 ? 1 : 3; for (let i = 0; i < many; i++) { pass(playing ? n % 64 : n); n++; } picture(); slow = slow * .7 + (performance.now() - t0) * .3; if (playing || n < PASSES) raf = requestAnimationFrame(frame); }
  const go = () => { if (!raf) raf = requestAnimationFrame(frame); };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; }); canvas.addEventListener('webglcontextrestored', () => { lost = false; n = 0; go(); });
  return {
    size(w, h, c, r) { const d = Math.min(devicePixelRatio || 1, 2); W = Math.round(w * d); H = Math.round(h * d); W -= W % c; H -= H % r; cols = c; rows = r; R.setSize(W, H, false); for (const t of [cur, sum, alt]) t.setSize(W, H); n = 0; go(); },
    set(s, moving = false) { state = s; playing = moving; if (!moving) n = 0; go(); }, look(x, y) { orbit = [x, y]; n = 0; go(); }, night(d) { dark = d; go(); if (n >= PASSES) picture(); }, get passes() { return n; }
  };
}
