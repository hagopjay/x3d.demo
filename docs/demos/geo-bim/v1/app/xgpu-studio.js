// xgpu-studio.js: the X3D twin drawn by x3d.wgpu (the Rust renderer compiled to WebAssembly).
//
// Uses the build already on the site (../../wgpu-web/v1/pkg, crate x3d-web) so there is one copy.
// Backend "auto" asks for WebGPU first and falls back to WebGL2, which is the path that works on
// macOS browsers where WebGPU has failed before. The x3d-web API has no picking call, so this lane
// is view-only: selection still shows in CesiumJS and three.js, and the caption says so.
const PKG = new URL('../../../wgpu-web/v1/pkg/x3d_web.js', import.meta.url).href;  // docs/demos/wgpu-web, relative to this module

export async function createXgpuStudio(container, { x3dUrl, backend = 'auto' }) {
  const mod = await import(PKG);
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
  const xml = await (await fetch(x3dUrl)).text();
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
    stats: () => ({ engine: 'x3d.wgpu (wasm)', adapter: viewer.adapter(), fallbackNotes: notes, load: loadLine, budget: viewer.budget(),
      msaa: viewer.sample_count(), frames, lastError }),
    select() {}, setHidden() {},
  };
}
