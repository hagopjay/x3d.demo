// Shared start-up for the pages in this folder that run x3d.wgpu itself (the Rust renderer as WebAssembly).
// WebGPU first; if the browser has no WebGPU adapter, the same canvas element is replaced and wgpu's WebGL2
// backend is tried. ?backend=webgpu|gl forces one.
import init, { Viewer } from "./pkg/x3d_web.js";

let ready = null;
export const wasmReady = () => (ready ??= init());

/** Replace `canvas` with a fresh element (a canvas keeps the first context type it gets) and size it. */
function fresh(canvas) {
  const c = document.createElement("canvas");
  c.id = canvas.id; c.className = canvas.className;
  for (const a of canvas.getAttributeNames()) if (!["id", "class", "width", "height"].includes(a)) c.setAttribute(a, canvas.getAttribute(a));
  canvas.replaceWith(c);
  sizeCanvas(c);
  return c;
}

export function sizeCanvas(c, maxDpr = 2) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const r = c.getBoundingClientRect();
  c.width = Math.max(1, Math.round(r.width * dpr));
  c.height = Math.max(1, Math.round(r.height * dpr));
}

/** Returns { viewer, canvas, backend, notes }; throws with every attempt's reason when nothing works. */
export async function startViewer(canvas, mode) {
  await wasmReady();
  mode = mode || new URLSearchParams(location.search).get("backend") || "auto";
  const order = mode === "auto" ? ["webgpu", "gl"] : [mode];
  const notes = [];
  for (const be of order) {
    canvas = fresh(canvas);
    try {
      const viewer = await Viewer.create(canvas, be);
      return { viewer, canvas, backend: be, notes };
    } catch (e) { notes.push(`${be}: ${e}`); }
  }
  const err = new Error(notes.join(" | ") || "no backend");
  err.notes = notes;
  throw err;
}

/** Orbit, pan, zoom and the scene's pointer sensors on a canvas. `get()` returns the live viewer. */
export function attachOrbit(c, get, { orbit = true } = {}) {
  let drag = null;
  const px = (e) => [e.offsetX * c.width / c.clientWidth, e.offsetY * c.height / c.clientHeight];
  const sense = (e, kind) => (get() ? get().pointer(...px(e), kind) : false);
  c.addEventListener("pointerdown", (e) => {
    c.setPointerCapture(e.pointerId);
    const sensed = e.button === 0 && !e.shiftKey && sense(e, 0);
    drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, sensed };
  });
  c.addEventListener("pointerup", (e) => { if (drag?.sensed || !drag) sense(e, 2); drag = null; });
  c.addEventListener("pointermove", (e) => {
    if (!drag || drag.sensed) { sense(e, 1); return; }
    const v = get(); if (!v || !orbit) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) v.pan(dx, dy); else v.orbit(dx, dy);
  });
  c.addEventListener("wheel", (e) => { if (!orbit) return; e.preventDefault(); get()?.zoom(-Math.sign(e.deltaY)); }, { passive: false });
  c.addEventListener("contextmenu", (e) => e.preventDefault());
}
