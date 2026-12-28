/* 3D Gaussian splats, drawn as such: each Gaussian's covariance is projected to the screen (J V S V' J', Kerbl et al. 2023), drawn as an ellipse
   and blended back to front in display colour. The world is the Loomhall, the week's IFC building: source/build_splats.py cut its triangles into 300,000
   Gaussians, so the true shape behind the cloud is known exactly. Round it stand the cameras of the directions still to be explored;
   the picture in each frame is what that camera sees. */
export async function makeSplats({ THREE, scene, renderer, S, opts, dirs }) {
  const { TSL } = THREE, { Fn, attribute, uniform, vec2, vec3, vec4, float, cross, mix, smoothstep, exp, dot, texture, ivec2, varying, positionGeometry, cameraProjectionMatrix, cameraViewMatrix, sqrt, max, sin, fract, step, abs, uv, Discard, length } = TSL;
  const info = await fetch('works/splats.json').then((r) => r.json()), buf = await fetch('works/splats.bin').then((r) => r.arrayBuffer()), n = info.count, W = 512, H = Math.ceil(n / W), dv = new DataView(buf);
  const A = new Float32Array(W * H * 4), B = new Float32Array(W * H * 4), C = new Float32Array(W * H * 4), D = new Float32Array(W * H * 4), P = new Float32Array(n * 3), k = 5.9;
  { const i16 = new Int16Array(buf), u8 = new Uint8Array(buf), e = info.extent / 32767 * k, ls = (info.logmax - info.logmin) / 255; for (let i = 0; i < n; i++) { const a = i * 10, b = i * 20, o = i * 4; for (let j = 0; j < 3; j++) { P[i * 3 + j] = A[o + j] = i16[a + j] * e; C[o + j] = Math.exp(u8[b + 6 + j] * ls + info.logmin) * k; D[o + j] = u8[b + 9 + j] / 255; } A[o + 3] = i / n; D[o + 3] = 0.97; for (let j = 0; j < 4; j++) B[o + j] = i16[a + 6 + j] / 32767; } }
  const tx = (a) => { const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return texture(t); }, tA = tx(A), tB = tx(B), tC = tx(C), tD = tx(D);
  const nl = n, order = new Float32Array(n).map((_, i) => i), oa = new THREE.InstancedBufferAttribute(order, 1); oa.setUsage(THREE.DynamicDrawUsage);
  const uPx = uniform(new THREE.Vector2(1280, 800)), uOn = uniform(0), uY = uniform(-0.25), uWave = uniform(-9);
  const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('aO', oa); g.instanceCount = nl;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), f = attribute('aO', 'float'), at = ivec2(f.mod(W).toInt(), f.div(W).floor().toInt());
  const a = tA.load(at), q = tB.load(at), s = tC.load(at), d = tD.load(at), r = float(length(a.xyz)), wake = smoothstep(0, 1, uOn.mul(5).sub(r)).toVar(), wave = exp(abs(r.sub(uWave)).mul(-3)).toVar();
  const vc = varying(vec4(0)), vq = varying(vec2(0));
  m.vertexNode = Fn(() => {
    const ctrV = cameraViewMatrix.mul(vec4(a.xyz.mul(uOn.mul(0.15).add(0.85)).add(vec3(0, uY, 0)), 1)).xyz.toVar(), z = ctrV.z.negate().max(0.05).toVar(), F = vec2(cameraProjectionMatrix.element(0).element(0).mul(uPx.x).mul(0.5), cameraProjectionMatrix.element(1).element(1).mul(uPx.y).mul(0.5)).toVar();
    const size = s.xyz.mul(wake).mul(wave.mul(-0.72).add(1)).toVar(), axis = (e, l) => { const v = e.add(cross(q.xyz, cross(q.xyz, e).add(e.mul(q.w))).mul(2)); return cameraViewMatrix.mul(vec4(v.mul(l), 0)).xyz; };
    const J = (c) => vec2(F.x.mul(c.x.div(z).add(ctrV.x.mul(c.z).div(z.mul(z)))), F.y.mul(c.y.div(z).add(ctrV.y.mul(c.z).div(z.mul(z)))));
    const u0 = J(axis(vec3(1, 0, 0), size.x)).toVar(), u1 = J(axis(vec3(0, 1, 0), size.y)).toVar(), u2 = J(axis(vec3(0, 0, 1), size.z)).toVar();
    const xx = u0.x.mul(u0.x).add(u1.x.mul(u1.x)).add(u2.x.mul(u2.x)).add(0.3).toVar(), yy = u0.y.mul(u0.y).add(u1.y.mul(u1.y)).add(u2.y.mul(u2.y)).add(0.3).toVar(), xy = u0.x.mul(u0.y).add(u1.x.mul(u1.y)).add(u2.x.mul(u2.y)).toVar();
    const mid = xx.add(yy).mul(0.5).toVar(), rad = sqrt(max(xx.sub(yy).mul(0.5).pow(2).add(xy.mul(xy)), 1e-6)).toVar(), l1 = sqrt(mid.add(rad)).min(420).toVar(), l2 = sqrt(max(mid.sub(rad), 0.09)).min(420).toVar(), e0 = vec2(xy, mid.add(rad).sub(xx)).toVar(), e1 = e0.div(length(e0).max(1e-6)).toVar(), ax = mix(vec2(1, 0), e1, step(1e-4, abs(xy))).toVar();
    const c = positionGeometry.xy.mul(3), px = ax.mul(c.x.mul(l1)).add(vec2(ax.y.negate(), ax.x).mul(c.y.mul(l2))), clip = cameraProjectionMatrix.mul(vec4(ctrV, 1)).toVar(); vq.assign(c); vc.assign(vec4(d.rgb.add(vec3(0.5, 0.75, 1).mul(wave).mul(0.3)), d.w.mul(wake)));
    return vec4(clip.xy.add(px.div(uPx.mul(0.5)).mul(clip.w)), clip.zw); })();
  const al = vc.w.mul(exp(dot(vq, vq).mul(-0.5))); m.colorNode = vc.rgb.mul(al.min(0.99)); m.opacityNode = al.min(0.99);
  const cloud = new THREE.Mesh(g, m); cloud.frustumCulled = false; cloud.renderOrder = 2;
  // back to front, by counting sort on 16-bit depth
  const key = new Uint16Array(nl), dep = new Float32Array(nl), count = new Uint32Array(65537), was = new THREE.Vector3(9, 9, 9), dir = new THREE.Vector3();
  function sort(cam, force) { dir.set(0, 0, -1).applyQuaternion(cam.quaternion); if (!force && dir.distanceToSquared(was) < 2e-5) return; was.copy(dir); let lo = 1e9, hi = -1e9; const x = dir.x, y = dir.y, z = dir.z; for (let j = 0; j < nl; j++) { const o = j * 3, v = P[o] * x + P[o + 1] * y + P[o + 2] * z; dep[j] = v; if (v < lo) lo = v; if (v > hi) hi = v; } const kk = 65535 / (hi - lo + 1e-9); count.fill(0); for (let j = 0; j < nl; j++) count[(key[j] = (hi - dep[j]) * kk | 0) + 1]++; for (let j = 0; j < 65536; j++) count[j + 1] += count[j]; for (let j = 0; j < nl; j++) order[count[key[j]]++] = j; oa.needsUpdate = true; }

  // ---- the cameras: one per direction. First they photograph the world, then their frames hang in the scene
  const N = dirs.length, tileW = 640, tileH = 400, cols = 4, rows = Math.ceil(N / cols), shots = [], aim = new THREE.Vector3(0, -0.1, 0);
  const cams = dirs.map((_, i) => { const t = i / N * Math.PI * 2 + 0.35, c = new THREE.PerspectiveCamera(34, tileW / tileH, 0.1, 60); c.position.set(Math.sin(t) * 6.2, [0.7, 3.1, 1.9][i % 3], Math.cos(t) * 6.2); c.lookAt(aim); c.updateMatrixWorld(); return c; });
  /* Splats are trained to be blended in display colour, not in light, so they get a layer of their own: blended there, then turned back into light. */
  const film = new THREE.Scene(), mkRT = (w, h) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }), pics = [], films = [], black = new THREE.Color(0, 0, 0), was2 = new THREE.Color(); film.add(cloud);
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  function shoot(target, cam, w, h) { uPx.value.set(w, h); const tone = renderer.toneMapping, a = renderer.getClearAlpha(), old = renderer.getRenderTarget(); renderer.getClearColor(was2); renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(black, 0); renderer.setRenderTarget(target); renderer.render(film, cam); renderer.setRenderTarget(old); renderer.setClearColor(was2, a); renderer.toneMapping = tone; }
  uOn.value = 1; for (let i = 0; i < N; i++) { const one = mkRT(tileW, tileH); sort(cams[i], true); shoot(one, cams[i], tileW, tileH); pics.push(one.texture); films.push(one); } uOn.value = 0;
  const light = (c) => TSL.pow(c.rgb.div(c.a.max(1e-3)).clamp(0, 1.4), vec3(2.2)), layer = mkRT(4, 4);
  const lay = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false }), lt = texture(layer.texture, vec2(uv().x, uv().y.oneMinus())); lay.vertexNode = vec4(positionGeometry.xy, 0, 1); lay.colorNode = light(lt).mul(1.15); lay.opacityNode = lt.a; const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lay); sheet.frustumCulled = false; sheet.renderOrder = 2; sheet.visible = false; scene.add(sheet);
  const D0 = 1.5, hh = Math.tan(17 * Math.PI / 180) * D0, hw = hh * tileW / tileH, frames = new THREE.Group(), lines = [], uSel = uniform(-1), v = new THREE.Vector3(), mids = [];
  cams.forEach((c, i) => {
    const cor = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => new THREE.Vector3(x, y, -D0).applyMatrix4(c.matrixWorld)), ap = c.position; mids.push(new THREE.Vector3(0, 0, -D0).applyMatrix4(c.matrixWorld)); const seg = (p, q, dash) => { const l = p.distanceTo(q); lines.push(p.x, p.y, p.z, 0, i, dash, q.x, q.y, q.z, l, i, dash); };
    cor.forEach((p, j) => { seg(ap, p, 0); seg(p, cor[(j + 1) % 4], 0); }); seg(mids[i], aim, 1);
    const gm = new THREE.PlaneGeometry(hw * 2, hh * 2), mm = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }), sel = smoothstep(0.5, 0.2, abs(uSel.sub(i))), any = step(-0.5, uSel); const edge = smoothstep(0.0, 0.05, uv().x.min(uv().x.oneMinus()).min(uv().y.min(uv().y.oneMinus()).mul(1.6)));
    const pic = texture(pics[i], vec2(uv().x, uv().y.oneMinus())); mm.colorNode = mix(vec3(0.004, 0.009, 0.014), light(pic).mul(1.15), pic.a).mul(mix(0.62, 1.05, sel)).mul(edge.mul(0.8).add(0.2)); mm.opacityNode = S.uX.mul(mix(mix(0.92, 0.35, any), 0.96, sel)); const x = new THREE.Mesh(gm, mm); x.position.copy(mids[i]); x.quaternion.copy(c.quaternion); x.renderOrder = 4; x.frustumCulled = false; frames.add(x);
  });
  { const b = new THREE.InterleavedBuffer(new Float32Array(lines), 6), lg = new THREE.BufferGeometry(); const pos = [], ex = []; for (let i = 0; i < lines.length; i += 6) { pos.push(lines[i], lines[i + 1], lines[i + 2]); ex.push(lines[i + 3], lines[i + 4], lines[i + 5]); } lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); lg.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(ex), 3));
    const lm = new THREE.LineBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), E = attribute('aE', 'vec3'), dash = step(0.45, fract(varying(E.x).mul(5).sub(S.uT.mul(0.5)))), sel = varying(smoothstep(0.5, 0.2, abs(uSel.sub(E.y)))), beam = varying(E.z); lm.colorNode = mix(vec3(0.62, 0.8, 1), vec3(1, 0.8, 0.4), sel).mul(mix(float(0.5).add(sel.mul(0.8)), dash.mul(sel.mul(0.8).add(0.16)), beam)).mul(S.uX); lm.opacityNode = float(1); const l = new THREE.LineSegments(lg, lm); l.frustumCulled = false; frames.add(l); }
  frames.visible = false; scene.add(frames);
  const mid0 = new THREE.Vector3(0, uY.value, 0), pane = frames.children.slice(0, N);
  let album = null;
  const pictures = () => (album ||= (async () => { const out = [], cv = document.createElement('canvas'), g2 = cv.getContext('2d'), up = !renderer.backend.isWebGPUBackend; cv.width = tileW; cv.height = tileH; const px = g2.createImageData(tileW, tileH), H16 = THREE.DataUtils.fromHalfFloat;
    for (const f of films) { const raw = await renderer.readRenderTargetPixelsAsync(f, 0, 0, tileW, tileH), row = Math.round(raw.length / tileH); for (let y = 0; y < tileH; y++) for (let x = 0; x < tileW; x++) { const o = (up ? tileH - 1 - y : y) * row + x * 4, d = (y * tileW + x) * 4, a = H16(raw[o + 3]); for (let c = 0; c < 3; c++) px.data[d + c] = (H16(raw[o + c]) + (1 - a) * [0.03, 0.06, 0.08][c]) * 255; px.data[d + 3] = 255; } g2.putImageData(px, 0, 0); out.push(cv.toDataURL('image/jpeg', 0.86)); }
    return out; })());
  return { pictures, cloud, frames, cams, mids, uSel, count: nl, whole: n, sort, layer, shoot, wake: (x) => { uOn.value = x; }, update(cam, time, px, on) {
    const show = on > 0.02; sheet.visible = frames.visible = show; if (!show) return; uOn.value = on; uWave.value = (time * 0.55 % 9) - 1;
    const far = cam.position.distanceTo(mid0); pane.forEach((p, i) => { p.renderOrder = mids[i].distanceTo(cam.position) > far ? 1 : 4; });          // panes behind the world are drawn before it
    if (layer.width !== px.x || layer.height !== px.y) layer.setSize(px.x, px.y); sort(cam); shoot(layer, cam, px.x, px.y); } };
}
