/* The flame graph: every repository, folder and subfolder of the record as a ring of fire.
   Width is commits (a commit that touched n files is shared equally between them), so the parts of a folder always add up to the folder. A slab is
   as hot as it is fresh: white if somebody worked there today, an ember if nobody has for weeks. Nothing is laid out by hand: at every moment
   the ring is the flame graph of the record up to the playhead, and it grows as the record is replayed. */
export const COOL = 4 * 86400;           // seconds for a slab to lose about two thirds of its heat
const TW = 64, SPAN = Math.PI * 2 - 0.16;

export function makeFlame({ THREE, scene, rec, S }) {
  const { TSL } = THREE, { Fn, vec2, vec3, float, sin, cos, mix, smoothstep, pow, abs, positionGeometry, normalGeometry, varying, transformNormalToView, instanceIndex, ivec2, texture, normalize, mx_noise_float, exp, fract, clamp } = TSL;
  const nodes = rec.flame.nodes, N = nodes.length, rows = rec.flame.commits, commits = rec.commits, TH = Math.ceil(N / TW), roots = nodes.map((n, i) => i).filter((i) => nodes[i][0] < 0), kids = nodes.map(() => []); nodes.forEach((n, i) => { if (n[0] >= 0) kids[n[0]].push(i); });
  const W = new Float64Array(N), F = new Uint32Array(N), C = new Uint32Array(N), L = new Float64Array(N).fill(-1e15), x0 = new Float64Array(N), x1 = new Float64Array(N), cur = new Float64Array(N), seen = new Int32Array(N).fill(-1);
  let at = 0, total = 0;
  function add(i) {
    const t = commits[i][0], r = rows[i]; let n = 0; for (let k = 1; k < r.length; k += 2) n += r[k]; total++;
    for (let k = 0; k < r.length; k += 2) { const w = n ? r[k + 1] / n : 1; for (let a = r[k]; a >= 0; a = nodes[a][0]) { W[a] += w; F[a] += r[k + 1]; L[a] = t; if (seen[a] !== i) { seen[a] = i; C[a]++; } } }
  }
  /* the flame graph at time t, in 0..1 */
  function lay(t) {
    let k = at; while (k < commits.length && commits[k][0] <= t) k++; while (k > 0 && commits[k - 1][0] > t) k--;
    if (k < at) { W.fill(0); F.fill(0); C.fill(0); L.fill(-1e15); seen.fill(-1); at = 0; total = 0; } while (at < k) add(at++);
    let x = 0; for (const r of roots) { x0[r] = x; x += W[r] / Math.max(1, total); x1[r] = x; } cur.set(x0);
    for (let i = 0; i < N; i++) { const p = nodes[i][0]; if (p >= 0) { x0[i] = cur[p]; cur[p] += W[i] / Math.max(1, total); x1[i] = cur[p]; } cur[i] = x0[i]; }
  }
  // what the graphics card reads: [from, to, level, heat] for every folder
  const buf = new Float32Array(TW * TH * 4), tex = new THREE.DataTexture(buf, TW, TH, THREE.RGBAFormat, THREE.FloatType), tint = new Float32Array(TW * TH * 4), tex2 = new THREE.DataTexture(tint, TW, TH, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const rootOf = nodes.map((n, i) => { while (nodes[i][0] >= 0) i = nodes[i][0]; return i; }), col = new THREE.Color();
  nodes.forEach((n, i) => { const r = rec.meta.repos.indexOf(nodes[rootOf[i]][1]); col.set(rec.meta.domains[rec.homeOf[r]].color); tint.set([col.r, col.g, col.b, (i * 0.61803) % 1], i * 4); }); tex2.needsUpdate = true;
  const view = [0, 1], st = { zoom: -1, R: 3.95, H: 0.62, y: -4.75, thick: 0.17 };
  function update(dt, t, still) {
    lay(t); const z = st.zoom, a = z < 0 ? 0 : x0[z], b = z < 0 ? 1 : Math.max(x1[z], a + 1e-6), e = still ? 1 : 1 - Math.exp(-dt * 3.2), e2 = still ? 1 : 1 - Math.exp(-dt * 7); view[0] += (a - view[0]) * e; view[1] += (b - view[1]) * e; const w = view[1] - view[0];
    for (let i = 0; i < N; i++) { const o = i * 4, p = Math.min(1, Math.max(0, (x0[i] - view[0]) / w)), q = Math.min(1, Math.max(0, (x1[i] - view[0]) / w)), h = Math.exp(-(t - L[i]) / COOL); buf[o] += (p - buf[o]) * e2; buf[o + 1] += (q - buf[o + 1]) * e2; buf[o + 2] = nodes[i][2]; buf[o + 3] += (h - buf[o + 3]) * e2; }
    tex.needsUpdate = true;
  }
  const tn = texture(tex), tn2 = texture(tex2), cell = (i) => { const f = float(i); return ivec2(f.mod(TW).toInt(), f.div(TW).floor().toInt()); };
  const angle = (x) => x.mul(SPAN).add(Math.PI / 2 + 0.08);
  /* a place on the ring, for a spark that belongs to folder `id` */
  const place = (id, r, r2, uT) => { const n = tn.load(cell(id)).toVar(), hot = n.w, up = fract(uT.mul(r2.mul(0.35).add(0.12)).add(r.mul(17))), fly = smoothstep(0.8, 0.81, r).mul(hot), a = angle(mix(n.x, n.y, fract(r.mul(7.31)))), rr = float(st.R).add(mix(-0.13, 0.13, smoothstep(0.35, 0.36, r2))).add(fly.mul(up).mul(sin(r.mul(90).add(up.mul(6))).mul(0.3)));
    return { p: vec3(cos(a).mul(rr), float(st.y).add(n.z.add(mix(r2, r2.add(up.mul(2.6)), fly)).mul(st.H)), sin(a).mul(rr)), hot, fly: fly.mul(up.oneMinus()) }; };
  const fire = (h) => { const x = clamp(h, 0, 1); return mix(mix(mix(vec3(0.035, 0.006, 0.008), vec3(0.34, 0.028, 0.012), smoothstep(0, 0.18, x)), vec3(1.0, 0.2, 0.022), smoothstep(0.12, 0.5, x)), mix(vec3(1, 0.5, 0.09), vec3(1, 0.86, 0.6), smoothstep(0.7, 1, x)), smoothstep(0.42, 0.85, x)); };
  // slabs, bent round the ring
  {
    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1, 72, 1, 1); g.index = box.index; for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, box.attributes[k]); g.instanceCount = N;
    const m = new THREE.MeshPhysicalNodeMaterial({ metalness: 0.55, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, transparent: true }), n = tn.load(cell(instanceIndex)), c = tn2.load(cell(instanceIndex)), on = S.uF;
    const wide = n.y.sub(n.x), gap = wide.mul(0.12).min(0.0011), a = angle(mix(n.x.add(gap), n.y.sub(gap), positionGeometry.x.add(0.5))), live = smoothstep(0, 0.0004, wide), rr = float(st.R).add(positionGeometry.z.mul(st.thick)), y = float(st.y).add(n.z.add(positionGeometry.y.add(0.5).mul(live).mul(0.92)).mul(st.H).mul(on.mul(0.96).add(0.04)));
    m.positionNode = vec3(cos(a).mul(rr), y, sin(a).mul(rr)); const N0 = normalGeometry; m.normalNode = normalize(transformNormalToView(varying(vec3(cos(a).mul(N0.z).sub(sin(a).mul(N0.x)), N0.y, sin(a).mul(N0.z).add(cos(a).mul(N0.x))))));
    const h = varying(n.w), u = varying(positionGeometry.x.add(0.5)), v = varying(positionGeometry.y.add(0.5)), len = varying(wide.mul(SPAN * st.R)), C2 = varying(c.rgb), id = varying(float(instanceIndex)), lv = varying(n.z), ang = varying(a), sel = S.uPick;
    const edge = smoothstep(0.035, 0.0, u.min(u.oneMinus()).mul(len)).max(smoothstep(0.05, 0.0, v.min(v.oneMinus()).mul(st.H))), lick = mx_noise_float(vec3(ang.mul(9), v.add(lv).mul(1.6).sub(S.uT.mul(0.9)), id.mul(0.37))).mul(0.5).add(0.5), glow = fire(h.mul(0.82).add(lick.mul(h).mul(0.3)));
    m.colorNode = mix(vec3(0.05, 0.035, 0.035), glow, 0.55); const base = smoothstep(0.5, 0.0, lv), pick = smoothstep(0.5, 0.0, abs(id.sub(sel)));
    m.emissiveNode = glow.mul(pow(v.oneMinus(), 1.5).mul(0.8).add(0.3)).mul(h.mul(0.62).add(0.26)).add(mix(glow, C2, base.mul(0.75)).mul(edge).mul(h.mul(1.2).add(0.4))).add(C2.mul(base).mul(0.12)).add(vec3(1, 0.9, 0.7).mul(pick).mul(0.5)).mul(on);
    m.opacityNode = on.mul(live); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh); st.mesh = mesh;
  }
  const path = (i) => { const p = []; for (let a = i; a >= 0; a = nodes[a][0]) p.unshift(nodes[a][1]); return p; };
  const o = new THREE.Vector3();
  return { st, nodes, roots, kids, update, lay, place, path, tex, N, info: (i) => ({ path: path(i), commits: C[i], share: W[i], files: F[i], last: L[i], total, level: nodes[i][2], x0: x0[i], x1: x1[i] }), rootOf, xs: [x0, x1], heat: (i, t) => Math.exp(-(t - L[i]) / COOL),
    point(i, out, lift = 0) { const k = i * 4, a = (buf[k] + buf[k + 1]) / 2 * SPAN + Math.PI / 2 + 0.08, r = st.R + st.thick; out.set(Math.cos(a) * r, st.y + (nodes[i][2] + 0.5 + lift) * st.H, Math.sin(a) * r); return buf[k + 1] - buf[k]; },
    /* which slab is under a ray */
    pick(from, dir) {
      const r = st.R + st.thick / 2, a = dir.x * dir.x + dir.z * dir.z, b = 2 * (from.x * dir.x + from.z * dir.z), c = from.x * from.x + from.z * from.z - r * r, d = b * b - 4 * a * c; if (d < 0) return -1;
      for (const s of [-1, 1]) { const k = (-b + s * Math.sqrt(d)) / (2 * a); if (k < 0) continue; o.copy(from).addScaledVector(dir, k); const lv = Math.floor((o.y - st.y) / st.H); if (lv < 0 || lv > 7) continue; let q = Math.atan2(o.z, o.x) - Math.PI / 2 - 0.08; q = ((q % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / SPAN; if (q > 1) continue;
        for (let i = 0; i < N; i++) if (nodes[i][2] === lv && q >= buf[i * 4] && q < buf[i * 4 + 1]) return i; } return -1; } };
}
/* the same graph, flat: one repository on a 2D canvas, `lv` rows high */
export function drawFlat(g, w, h, flame, root, t, hover = -1) {
  const { nodes, kids } = flame, [x0, x1] = flame.xs, a = x0[root], k = w / Math.max(1e-9, x1[root] - a), L0 = nodes[root][2], rows = 6, rh = h / rows, hit = [], ramp = (q) => { const s = [[38, 14, 14], [116, 26, 14], [232, 84, 20], [255, 172, 62], [255, 240, 205]], p = Math.min(3.999, Math.max(0, q) * 4), i = Math.floor(p), f = p - i; return `rgb(${[0, 1, 2].map((c) => Math.round(s[i][c] + (s[i + 1][c] - s[i][c]) * f))})`; };
  g.clearRect(0, 0, w, h); const walk = (i) => { const d = nodes[i][2] - L0; if (d >= rows) return; const x = (x0[i] - a) * k, ww = (x1[i] - x0[i]) * k; if (ww < 0.6) return; const q = flame.heat(i, t), y = h - (d + 1) * rh; g.fillStyle = i === hover ? '#ffffff' : ramp(Math.pow(q, 0.6)); g.fillRect(x + 0.4, y + 0.5, Math.max(0.6, ww - 0.8), rh - 1); hit.push([x, y, ww, rh, i]);
    if (rh > 11 && ww > 26) { g.fillStyle = Math.pow(q, 0.6) > 0.55 || i === hover ? '#1c0a02' : '#f3ead8'; let s = nodes[i][1]; const room = Math.floor((ww - 6) / 5.6); if (s.length > room) s = room > 3 ? s.slice(0, room - 1) + '…' : ''; g.fillText(s, x + 3, y + rh / 2 + 4); } for (const c of kids[i]) walk(c); };
  walk(root); return hit;
}
