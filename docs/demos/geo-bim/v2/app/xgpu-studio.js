// xgpu-studio.js: the X3D twin drawn by x3d.wgpu (the Rust renderer compiled to WebAssembly).
//
// Uses geo-bim's own build (vendor/xgpu/pkg: x3d.wgpu with InlineGeometry .glb and host-provided files) when it is
// there, else the build already on the site (../../wgpu-web/v1/pkg, crate x3d-web).
// Backend "auto" asks for WebGPU first and falls back to WebGL2, which is the path that works on
// macOS browsers where WebGPU has failed before. The x3d-web API has no picking call, so this lane
// is view-only: selection still shows in CesiumJS and three.js, and the caption says so.
const OWN = new URL('../vendor/xgpu/pkg/x3d_web.js', import.meta.url).href;
const SHARED = new URL('../../../wgpu-web/v1/pkg/x3d_web.js', import.meta.url).href;  // docs/demos/wgpu-web, relative to this module

// The ground GLB with every vertex inside the footprint pressed to just under the slab (as three.js and CesiumJS cut it).
function pressGlb(bytes, offset, fp, margin = 0.6) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jlen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jlen)));
  const binAt = 20 + jlen + 8;
  const acc = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
  const view = json.bufferViews[acc.bufferView];
  const at = binAt + (view.byteOffset || 0) + (acc.byteOffset || 0), stride = view.byteStride || 12;
  const out = bytes.slice(), o = new DataView(out.buffer);
  let pressed = 0;
  for (let i = 0; i < acc.count; i++) {
    const p = at + i * stride, x = o.getFloat32(p, true) + offset[0], y = o.getFloat32(p + 4, true) + offset[1], z = o.getFloat32(p + 8, true) + offset[2];
    if (x > fp[0] - margin && x < fp[2] + margin && z > fp[1] - margin && z < fp[3] + margin && y > -0.06) { o.setFloat32(p + 4, -0.06 - offset[1], true); pressed++; }
  }
  return { bytes: out, pressed };
}

export async function createXgpuStudio(container, { x3dUrl, backend = 'auto', ground = null }) {
  let mod, pkg = OWN;
  try { mod = await import(OWN); } catch { pkg = SHARED; mod = await import(SHARED); }
  await mod.default();
  // a canvas keeps the first context type it gets, so each backend attempt starts on a fresh one
  let canvas = null, viewer = null;
  const notes = [];
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(container.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(container.clientHeight * dpr));
  };
  const order = backend === 'auto' ? (navigator.gpu ? ['webgpu', 'gl'] : ['gl']) : [backend];
  for (const be of order) {
    canvas?.remove();
    canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
    container.appendChild(canvas);
    fit();
    try { viewer = await mod.Viewer.create(canvas, be); break; } catch (e) { notes.push(`${be}: ${e}`); }
  }
  if (!viewer) throw new Error('no usable graphics API: ' + notes.join('; '));
  let xml = await (await fetch(x3dUrl)).text();
  let groundNote = 'none';
  if (ground && pkg === OWN) {
    // The Drillfield ground as X3D: InlineGeometry (.glb) + ImageTexture, both handed to the viewer before load_scene.
    const [g, j] = await Promise.all([fetch(ground.glbUrl).then(r => r.arrayBuffer()), fetch(ground.jpgUrl).then(r => r.arrayBuffer())]);
    const pr = pressGlb(new Uint8Array(g), ground.offset, ground.footprint);
    viewer.provide_file('drillfield.glb', pr.bytes);
    viewer.provide_file('drillfield.jpg', new Uint8Array(j));
    const [x, y, z] = ground.offset.map(v => v.toFixed(3));
    xml = xml.replace('</Scene>', `<Transform DEF="DrillfieldGround" translation="${x} ${y} ${z}"><Shape><Appearance><Material diffuseColor="1 1 1" specularColor="0.02 0.02 0.02" shininess="0.05"/><ImageTexture url='"drillfield.jpg"' repeatS="false" repeatT="false"/></Appearance><InlineGeometry url='"drillfield.glb"' solid="false"/></Shape></Transform>\n</Scene>`);
    groundNote = `drillfield (${pr.pressed} vertices pressed under the slab)`;
  }
  const loadLine = viewer.load_scene(xml);
  const resize = () => { fit(); try { viewer.resize(canvas.width, canvas.height); } catch (e) { /* keep last size */ } };
  new ResizeObserver(resize).observe(container);
  resize();

  let drag = null;
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    drag.pan ? viewer.pan(dx, dy) : viewer.orbit(dx, dy);
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); viewer.zoom(e.deltaY > 0 ? 1 : -1); }, { passive: false });

  let running = true, frames = 0, lastError = null;
  const t0 = performance.now();
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    try { viewer.frame((now - t0) / 1000); frames++; } catch (e) { lastError = String(e); }
  }
  requestAnimationFrame(loop);

  return {
    pause() { running = false; }, resume() { if (!running) { running = true; resize(); requestAnimationFrame(loop); } },
    stats: () => ({ engine: 'x3d.wgpu (wasm)', pkg: pkg === OWN ? 'geo-bim build' : 'shared wgpu-web build', ground: groundNote, losses: viewer.losses?.(), adapter: viewer.adapter(), fallbackNotes: notes, load: loadLine, budget: viewer.budget(),
      msaa: viewer.sample_count(), frames, lastError }),
    select() {}, setHidden() {},
  };
}
