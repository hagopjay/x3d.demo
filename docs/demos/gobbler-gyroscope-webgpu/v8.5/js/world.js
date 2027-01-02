/* Demo World 3000: every demo on the public shelf of x3d.demo, as a picture on a wall all round the stage. They are hung in the order they were published, column by
   column, and each lights up on its own day of the record. source/build_world.py made the list and the sheet of pictures. */
export function makeWorld({ THREE, scene, rec, S, opts }) {
  const { TSL } = THREE, { attribute, uniform, vec2, vec3, float, sin, cos, mix, smoothstep, step, exp, abs, max, length, texture, varying, positionGeometry, fract } = TSL;
  const L = rec.world.demos, ROWS = 4, COLS = Math.ceil(L.length / ROWS), R = 20, A = Math.PI * 2 / COLS, W = R * A * 0.94, H = W * 0.625, GAP = H * 1.1, Y0 = -3.55;
  const uOn = uniform(0), uHot = uniform(-1), uHall = uniform(-1), halls = [...new Set(L.map((d) => d.hall))], st = { hot: -1, on: 0, tex: null }, span = rec.t1 - rec.t0, seg = 6, n = L.length;
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1, seg, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.instanceCount = n;
  const at = (i) => ({ a: Math.floor(i / ROWS) * A, y: Y0 + (ROWS - 1 - i % ROWS) * GAP }), T = new Float32Array(n * 4), Q = new Float32Array(n * 4); L.forEach((d, i) => { const p = at(i); T.set([p.a, p.y, i, Math.max(0, (d.t - rec.t0) / span)], i * 4); Q.set([i % rec.world.cols / rec.world.cols, Math.floor(i / rec.world.cols) / rec.world.rows, halls.indexOf(d.hall), 0], i * 4); });
  g.setAttribute('aT', new THREE.InstancedBufferAttribute(T, 4)); g.setAttribute('aQ', new THREE.InstancedBufferAttribute(Q, 4));
  const blank = new THREE.DataTexture(new Uint8Array([10, 20, 26, 255]), 1, 1); blank.needsUpdate = true; const pic = texture(blank);
  const t = attribute('aT', 'vec4'), k = attribute('aQ', 'vec4'), hot = smoothstep(0.6, 0.2, abs(t.z.sub(uHot))), r = float(R).sub(hot.mul(1.6)).sub(sin(S.uT.mul(0.6).add(t.z.mul(1.7))).mul(0.07)), ang = t.x.add(positionGeometry.x.mul(W / R).mul(hot.mul(0.3).add(1)));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.positionNode = vec3(sin(ang).mul(r), t.y.add(positionGeometry.y.mul(H).mul(hot.mul(0.3).add(1))), cos(ang).mul(r).negate());
  const u = attribute('uv', 'vec2'), cw = 1 / rec.world.cols, ch = 1 / rec.world.rows, born = varying(step(t.w, S.uP)), fresh = varying(exp(S.uP.sub(t.w).max(0).mul(-40)).mul(step(t.w, S.uP))), h = varying(hot), same = varying(step(uHall, -0.5).max(step(abs(k.z.sub(uHall)), 0.5)));
  const c = pic.sample(vec2(varying(k.x).add(u.x.mul(0.985).add(0.0075).mul(cw)), varying(k.y).add(float(1).sub(u.y).mul(0.985).add(0.0075).mul(ch)))).rgb, p = abs(u.sub(0.5)).mul(vec2(1.6, 1)), d = length(max(p.sub(vec2(0.74, 0.44)), 0)).sub(0.05), body = smoothstep(0.008, 0, d), rim = smoothstep(0.022, 0.004, abs(d.add(0.004)));
  m.colorNode = mix(vec3(0.012, 0.03, 0.038), c.mul(mix(float(0.1), float(0.74), same)).mul(h.mul(0.3).add(1)), born).add(mix(vec3(0.16, 0.3, 0.36), vec3(1, 0.72, 0.3), h.max(fresh)).mul(rim).mul(h.mul(1.2).add(fresh.mul(1.6)).add(0.22))); m.opacityNode = body.max(rim).mul(uOn).mul(born.mul(0.75).add(0.25));
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = -0.5; scene.add(mesh);
  const inside = new THREE.Vector3();
  return { st, L, halls, uHall, R,
    load() { return (st.job ||= fetch('works/world.webp').then((x) => { if (!x.ok) throw Error('HTTP ' + x.status); return x.blob(); }).then((b) => createImageBitmap(b, opts.low ? { resizeWidth: 1920 } : {})).then((b) => { const x = new THREE.Texture(b); x.flipY = false; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.needsUpdate = true; pic.value = x; st.tex = x; })); },
    update(on, camera) { const out = Math.hypot(camera.position.x, camera.position.z) / R; uOn.value = on * Math.min(1, Math.max(0, (1.9 - out) / 0.8)); mesh.visible = uOn.value > 0.004; uHot.value = st.hot; },
    place(i, v, r = R) { const p = at(i); return v.set(Math.sin(p.a) * r, p.y, -Math.cos(p.a) * r); },
    /* the picture a ray meets */
    hit(o, d) { const a = d.x * d.x + d.z * d.z, b = o.x * d.x + o.z * d.z, c2 = o.x * o.x + o.z * o.z - R * R, s = b * b - a * c2; if (s < 0) return -1; const k = (-b + Math.sqrt(s)) / a; if (k < 0) return -1; inside.copy(o).addScaledVector(d, k); let an = Math.atan2(inside.x, -inside.z); if (an < 0) an += Math.PI * 2; const col = Math.round(an / A) % COLS, row = ROWS - 1 - Math.round((inside.y - Y0) / GAP), i = col * ROWS + row; return row < 0 || row >= ROWS || i >= n || L[i].t > st.now ? -1 : i; } };
}
