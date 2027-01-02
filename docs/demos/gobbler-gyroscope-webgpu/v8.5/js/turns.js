/* Turns: what a flywheel made of work would have to show. Each ring is one lesson, followed from commit to commit (source/build_turns.py checks each one).
   It has five stations: a signal, a reproduction, a guard, a merge, and use by somebody else. Only a ring that reached the fifth is closed, and only a closed ring spins.
   The belts run from a station to the day of its commit on the wheel of its repository. */
export function makeTurns({ THREE, scene, rec, S, wheelPoint }) {
  const C = rec.turns.chains, RAD = 0.72, TUBE = 0.062, STEP = Math.PI * 2 / 5, GAP = 0.13, root = new THREE.Group(), st = { on: 0, hot: -1, rings: [] }, span = rec.t1 - rec.t0; root.visible = false; scene.add(root);
  const arc = new THREE.TorusGeometry(RAD, TUBE, 14, 36, STEP - GAP), ghostArc = new THREE.TorusGeometry(RAD, 0.014, 6, 36, STEP - GAP), bead = new THREE.SphereGeometry(0.105, 24, 16), order = C.map((c, i) => i).sort((a, b) => C[b].closed - C[a].closed || C[b].steps.length - C[a].steps.length || a - b);
  const home = (r) => rec.homeOf[rec.meta.repos.indexOf(r)], color = (r) => new THREE.Color(rec.meta.domains[home(r)].color), LAY = [4, 4, 3, 3]; let k = 0;
  LAY.forEach((n, row) => { for (let j = 0; j < n; j++, k++) {
    const i = order[k], c = C[i], g = new THREE.Group(), turn = new THREE.Group(), x = (j - (n - 1) / 2) * 2.08; g.position.set(x, 3.3 - row * 2.02, -0.05 * x * x); g.rotation.y = -x * 0.05; g.add(turn); root.add(g); const parts = [];
    for (let s = 0; s < 5; s++) {
      const a = Math.PI / 2 - (s + 1) * STEP + GAP / 2, step = c.steps[s], col = step ? color(step.repo) : new THREE.Color('#31464c'), m = new THREE.MeshPhysicalMaterial({ color: col, metalness: 0.55, roughness: 0.25, clearcoat: 0.7, emissive: col, emissiveIntensity: 0.25 });
      const solid = new THREE.Mesh(arc, m), line = new THREE.Mesh(ghostArc, new THREE.MeshBasicMaterial({ color: '#4a666e', transparent: true, opacity: 0.55 })), b = new THREE.Mesh(bead, m); solid.rotation.z = line.rotation.z = a; b.position.set(Math.cos(Math.PI / 2 - s * STEP) * RAD, Math.sin(Math.PI / 2 - s * STEP) * RAD, 0); turn.add(solid, line, b);
      parts.push({ solid, line, b, m, d: step ? home(step.repo) : -1, t: step ? step.t ?? c.steps.find((q) => q.t)?.t ?? rec.t1 - 86400 : Infinity });
    }
    st.rings[i] = { g, turn, parts, w: 0, c, lit: 0 };
  } });
  const N = 26, belts = [], B = []; st.rings.forEach((r, i) => r.parts.forEach((p, s) => { if (p.d >= 0 && r.c.steps[s].t && (s === 0 || r.c.steps[s].sha !== r.c.steps[s - 1].sha)) belts.push({ i, s, p, u: (p.t - rec.t0) / span }); }));
  const pos = new Float32Array(belts.length * N * 6), colr = new Float32Array(belts.length * N * 6), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  const bm = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), line = new THREE.LineSegments(bg, bm); line.frustumCulled = false; scene.add(line); line.visible = false;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), o = new THREE.Vector3();
  return { st, order, mid: (i, v, dy = 0) => v.copy(st.rings[i].g.position).setY(st.rings[i].g.position.y + dy),
    update(dt, t, on, still) {
      st.on = on; root.visible = line.visible = on > 0.02; if (!root.visible) return; root.scale.setScalar(Math.max(0.001, on)); let any = st.hot;
      st.rings.forEach((r, i) => {
        const done = r.parts.filter((p) => p.t <= t).length, shut = done === 5, f = any < 0 || any === i ? 1 : 0.35; r.w += ((shut ? 0.55 : 0) - r.w) * Math.min(1, still ? 1 : dt * 0.8); r.turn.rotation.z -= dt * r.w; if (!shut) r.turn.rotation.z += (Math.sin(S.uT.value * 0.9 + i) * 0.03 - r.turn.rotation.z) * Math.min(1, dt * 2); r.g.scale.setScalar(i === any ? 1.1 : 1);
        r.parts.forEach((p) => { const have = p.t <= t, fresh = Math.exp(-Math.max(0, t - p.t) / 86400 / 1.5); p.solid.visible = p.b.visible = have; p.line.visible = !have; if (have) p.m.emissiveIntensity = ((shut ? 0.42 : 0.1) + fresh * 1.4) * f; }); r.done = done; });
      belts.forEach((e, j) => {
        const r = st.rings[e.i], have = e.p.t <= t, f = (any < 0 ? (r.done === 5 ? 0.2 : 0.07) : any === e.i ? 0.9 : 0.015) * (have ? on : 0); e.p.b.getWorldPosition(a); wheelPoint(e.p.d, e.u, b); o.copy(a).lerp(b, 0.5); o.y -= 0.6; o.z += 1.7; let was = null; const col = e.p.m.color;
        for (let s = 0; s <= N; s++) { const x = s / N, y = 1 - x; q.set(y * y * a.x + 2 * x * y * o.x + x * x * b.x, y * y * a.y + 2 * x * y * o.y + x * x * b.y, y * y * a.z + 2 * x * y * o.z + x * x * b.z); if (was) { const k0 = (j * N + s - 1) * 6, beat = f * (0.45 + 1.1 * Math.pow(0.5 + 0.5 * Math.sin(x * 16 + S.uT.value * (r.done === 5 ? 3.2 : 0) + j), 6)); pos.set(was, k0); pos[k0 + 3] = q.x; pos[k0 + 4] = q.y; pos[k0 + 5] = q.z; for (const d of [0, 3]) { colr[k0 + d] = col.r * beat; colr[k0 + d + 1] = col.g * beat; colr[k0 + d + 2] = col.b * beat; } } was = [q.x, q.y, q.z]; }
      }); bg.attributes.position.needsUpdate = bg.attributes.color.needsUpdate = true;
    } };
}
