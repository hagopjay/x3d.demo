// Structures Observatory: loads a masterclass X3D scene in X_ITE, lays the analysis model over it through SAI,
// and gives each page a small kit (colour maps, deformed shapes, mode animation, charts, a solver worker).
import { expand } from "./model.mjs";

const XITE = ["../../x3d-mujoco-bridge/v1/vendor/x_ite/x_ite.min.js", "https://cdn.jsdelivr.net/npm/x_ite@16.7.0/dist/x_ite.min.js"];

function loadScript(srcs) {
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = srcs[0];
    s.onload = ok;
    s.onerror = () => (srcs.length > 1 ? loadScript(srcs.slice(1)).then(ok, fail) : fail(new Error("X_ITE did not load")));
    document.head.append(s);
  });
}

// ------------------------------------------------------------------ colour maps
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (stops, t) => {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [t0, c0] = stops[i - 1], [t1, c1] = stops[i], f = (t - t0) / (t1 - t0 || 1);
    return [lerp(c0[0], c1[0], f), lerp(c0[1], c1[1], f), lerp(c0[2], c1[2], f)];
  }
  return stops[stops.length - 1][1];
};
export const MAPS = {
  // utilisation: 0 teal, 0.5 green, 0.8 amber, 1 red, 1.5+ magenta (over capacity)
  util: { stops: [[0, [0.16, 0.55, 0.62]], [0.33, [0.3, 0.85, 0.55]], [0.53, [1, 0.82, 0.3]], [0.67, [1, 0.35, 0.35]], [1, [0.95, 0.3, 1]]], range: [0, 1.5],
          css: "linear-gradient(90deg,#298d9e,#4dd98c 33%,#ffd14d 53%,#ff5959 67%,#f24dff)", ticks: ["0", "0.5", "0.8", "1.0", "1.5+"] },
  // axial force, symmetric: compression warm, tension cool
  force: { stops: [[0, [1, 0.42, 0.28]], [0.5, [0.86, 0.86, 0.9]], [1, [0.3, 0.68, 1]]], range: [-1, 1],
           css: "linear-gradient(90deg,#ff6b47,#dcdce6,#4dadff)", ticks: ["compression", "0", "tension"] },
  disp: { stops: [[0, [0.25, 0.3, 0.55]], [0.5, [0.35, 0.8, 0.95]], [1, [1, 0.95, 0.6]]], range: [0, 1],
          css: "linear-gradient(90deg,#404d8c,#59ccf2,#fff299)", ticks: ["0", "", "max"] },
};
export function colorOf(map, v) {
  const m = MAPS[map], t = (v - m.range[0]) / (m.range[1] - m.range[0]);
  return ramp(m.stops, t);
}

// ------------------------------------------------------------------ charts (canvas, DPR aware)
export function lineChart(canvas, { series = [], xLabel = "", yLabel = "", markers = [], hlines = [], yMin = null, yMax = null, xMin = null, xMax = null, bars = false }) {
  const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const g = canvas.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
  const L = 46, R = 10, T = 12, B = 30;
  const xs = series.flatMap((s) => s.x), ys = series.flatMap((s) => s.y).filter(Number.isFinite).concat(hlines.map((h) => h.y));
  const x0 = xMin ?? Math.min(...xs), x1 = xMax ?? Math.max(...xs);
  let y0 = yMin ?? Math.min(0, ...ys), y1 = yMax ?? Math.max(...ys);
  if (y1 === y0) y1 = y0 + 1;
  const px = (x) => L + (x - x0) / (x1 - x0 || 1) * (W - L - R), py = (y) => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  g.strokeStyle = "#ffffff1f"; g.fillStyle = "#98a2b6"; g.font = "11px Inter, system-ui, sans-serif"; g.lineWidth = 1;
  const nice = (a, b, n) => { const step = 10 ** Math.floor(Math.log10((b - a) / n)), c = [1, 2, 5, 10].map((k) => k * step).find((s) => (b - a) / s <= n) || step * 10; const o = []; for (let v = Math.ceil(a / c) * c; v <= b + 1e-9; v += c) o.push(+v.toFixed(10)); return o; };
  for (const v of nice(y0, y1, 4)) { g.beginPath(); g.moveTo(L, py(v)); g.lineTo(W - R, py(v)); g.stroke(); g.fillText(fmt(v), 4, py(v) + 4); }
  for (const v of nice(x0, x1, 6)) { g.fillText(fmt(v), px(v) - 8, H - 12); }
  g.fillText(xLabel, W - R - g.measureText(xLabel).width, H - 1); g.save(); g.translate(10, T + 2); g.fillText(yLabel, 0, 8); g.restore();
  for (const h of hlines) { g.strokeStyle = h.color || "#ffd166"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, py(h.y)); g.lineTo(W - R, py(h.y)); g.stroke(); g.setLineDash([]); if (h.label) { g.fillStyle = h.color || "#ffd166"; g.fillText(h.label, W - R - g.measureText(h.label).width, py(h.y) - 4); } }
  for (const s of series) {
    g.strokeStyle = s.color || "#e8c77a"; g.fillStyle = s.color || "#e8c77a"; g.lineWidth = s.width || 1.8;
    if (bars || s.bars) { const bw = Math.max(1, (W - L - R) / s.x.length * 0.7); s.x.forEach((x, i) => { const y = s.y[i]; g.fillRect(px(x) - bw / 2, Math.min(py(y), py(0)), bw, Math.abs(py(y) - py(0))); }); continue; }
    if (s.dots) { s.x.forEach((x, i) => { g.beginPath(); g.arc(px(x), py(s.y[i]), s.r || 2.5, 0, 7); g.fill(); }); continue; }
    g.beginPath(); let first = true;
    s.x.forEach((x, i) => { const y = s.y[i]; if (!Number.isFinite(y)) { first = true; return; } if (first) g.moveTo(px(x), py(y)); else g.lineTo(px(x), py(y)); first = false; });
    g.stroke();
  }
  for (const m of markers) { g.strokeStyle = m.color || "#fff"; g.beginPath(); g.moveTo(px(m.x), T); g.lineTo(px(m.x), H - B); g.stroke(); if (m.label) { g.fillStyle = m.color || "#fff"; g.fillText(m.label, px(m.x) + 4, T + 10); } }
  const legend = series.filter((s) => s.label);
  legend.forEach((s, i) => { g.fillStyle = s.color || "#e8c77a"; g.fillRect(L + 6 + i * 120, T + 2, 10, 3); g.fillStyle = "#cfd5e2"; g.fillText(s.label, L + 20 + i * 120, T + 7); });
}
export const fmt = (v, d = 3) => {
  if (v === null || v === undefined || Number.isNaN(v)) return "n/a";
  if (!Number.isFinite(v)) return v > 0 ? "inf" : "-inf";
  const a = Math.abs(v);
  if (a >= 1e5) return v.toExponential(1);
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  if (a === 0) return "0";
  return v.toPrecision(d);
};

// ------------------------------------------------------------------ the page
export async function boot(cfg) {
  document.documentElement.style.setProperty("--acc", cfg.accent || "#e8c77a");
  document.title = cfg.title + " - Structures Observatory";
  const root = document.createElement("div"); root.className = "obs";
  root.innerHTML = `
    <section class="stage" aria-label="3D scene">
      <x3d-canvas splashScreen="false" contextMenu="false" notifications="false" antialiased="true"></x3d-canvas>
      <div class="hud"><div class="title"><div class="kicker"></div><h1></h1></div>
        <nav class="crumbs"><a href="../index.html">All structures</a><a class="classic" href="classic.html">Original masterclass page</a></nav></div>
      <div class="legend" hidden><div class="lt"></div><div class="bar"></div><div class="ticks"></div></div>
      <div class="toolbar" role="toolbar" aria-label="Overlays"></div>
      <div class="busy" role="status"></div>
    </section>
    <aside class="panel"></aside>`;
  document.body.append(root);
  root.querySelector(".kicker").textContent = cfg.kicker;
  root.querySelector("h1").textContent = cfg.title;
  const panel = root.querySelector(".panel"), toolbar = root.querySelector(".toolbar"), busy = root.querySelector(".busy");
  const canvas = root.querySelector("x3d-canvas");
  const setBusy = (msg) => { busy.textContent = msg || ""; busy.classList.toggle("on", !!msg); };
  setBusy("Loading X3D and the analysis model");

  const [modelJson, results] = await Promise.all([fetch(cfg.model).then((r) => r.json()), fetch(cfg.results).then((r) => r.json())]);
  const model = expand(modelJson);
  await loadScript(XITE);
  const X3D = window.X3D;
  const browser = canvas.browser;
  await browser.loadURL(new X3D.MFString(cfg.scene));
  const scene = browser.currentScene;

  // keep the masterclass scene as is, under one Group we can hide
  const original = scene.createNode("Group");
  original.children = new X3D.MFNode(...Array.from(scene.rootNodes));
  scene.rootNodes = new X3D.MFNode(original);

  // ---- overlay: one line set per layer (static, and an optional rotating layer)
  const drawn = model.members.map((m, k) => k).filter((k) => model.groups[model.members[k].g].draw !== false);
  const rotorSet = cfg.rotor ? new Set(cfg.rotor.nodes) : null;
  const layers = [];
  const mkLayer = (name, members, offset, route) => {
    const nodeIds = [...new Set(members.flatMap((k) => [model.members[k].i, model.members[k].j]))];
    const local = new Map(nodeIds.map((n, i) => [n, i]));
    const idx = members.map((k) => `${local.get(model.members[k].i)} ${local.get(model.members[k].j)} -1`).join(" ");
    const pts = nodeIds.map((n) => `${model.nodes[3 * n] - offset[0]} ${model.nodes[3 * n + 1] - offset[1]} ${model.nodes[3 * n + 2] - offset[2]}`).join(" ");
    const cols = members.map(() => "0.9 0.9 0.95").join(" ");
    return { name, members, nodeIds, offset, route,
      xml: `<Transform DEF='OBS_${name}_T' translation='${offset.join(" ")}'><Shape><Appearance><LineProperties linewidthScaleFactor='${cfg.lineWidth || 2}'/><UnlitMaterial/></Appearance>`
        + `<IndexedLineSet DEF='OBS_${name}_L' colorPerVertex='false' coordIndex='${idx}'><Coordinate DEF='OBS_${name}_C' point='${pts}'/><Color DEF='OBS_${name}_K' color='${cols}'/></IndexedLineSet></Shape></Transform>` };
  };
  if (rotorSet) {
    const rot = drawn.filter((k) => rotorSet.has(model.members[k].i) && rotorSet.has(model.members[k].j));
    const rs = new Set(rot);
    layers.push(mkLayer("static", drawn.filter((k) => !rs.has(k)), [0, 0, 0]));
    layers.push(mkLayer("rotor", rot, cfg.rotor.offset, cfg.rotor.route));
  } else layers.push(mkLayer("static", drawn, [0, 0, 0]));
  const ov = await browser.createX3DFromString(`<X3D profile='Full' version='4.0'><Scene><Group DEF='OBS_ROOT'>${layers.map((l) => l.xml).join("")}</Group></Scene></X3D>`);
  const ovRoot = ov.getNamedNode("OBS_ROOT");
  for (const l of layers) { l.coord = ov.getNamedNode(`OBS_${l.name}_C`); l.color = ov.getNamedNode(`OBS_${l.name}_K`); l.T = ov.getNamedNode(`OBS_${l.name}_T`); }
  scene.rootNodes = new X3D.MFNode(original, ovRoot);
  for (const l of layers) if (l.route) scene.addRoute(scene.getNamedNode(l.route[0]), l.route[1], l.T, "set_rotation");

  // ---- overlay API
  const memberIndex = new Map(); layers.forEach((l) => l.members.forEach((k, i) => memberIndex.set(k, [l, i])));
  const setColors = (fn) => {   // fn(memberIndex) -> [r, g, b]
    for (const l of layers) l.color.color = new X3D.MFColor(...l.members.map((k) => new X3D.SFColor(...fn(k))));
  };
  let disp = null, dispScale = 0;
  const setShape = (u3, scale) => {   // u3: Float32Array / array of node displacements (3 per node), in metres
    disp = u3; dispScale = scale;
    for (const l of layers) l.coord.point = new X3D.MFVec3f(...l.nodeIds.map((n) => new X3D.SFVec3f(
      model.nodes[3 * n] - l.offset[0] + (u3 ? scale * u3[3 * n] : 0), model.nodes[3 * n + 1] - l.offset[1] + (u3 ? scale * u3[3 * n + 1] : 0), model.nodes[3 * n + 2] - l.offset[2] + (u3 ? scale * u3[3 * n + 2] : 0))));
  };
  let anim = null;
  const playMode = (phi3, amp, period = 2.4) => {
    stopMode();
    const t0 = performance.now();
    const tick = () => { const s = Math.sin(2 * Math.PI * (performance.now() - t0) / 1000 / period); setShape(phi3, amp * s); anim = requestAnimationFrame(tick); };
    tick();
  };
  const stopMode = () => { if (anim) cancelAnimationFrame(anim); anim = null; };
  const legend = root.querySelector(".legend");
  const setLegend = (map, title, ticks) => {
    if (!map) { legend.hidden = true; return; }
    legend.hidden = false; legend.querySelector(".lt").textContent = title;
    legend.querySelector(".bar").style.background = MAPS[map].css;
    legend.querySelector(".ticks").replaceChildren(...(ticks || MAPS[map].ticks).map((t) => Object.assign(document.createElement("span"), { textContent: t })));
  };
  const chip = (label, pressed, onClick, group) => {
    const b = Object.assign(document.createElement("button"), { className: "chip", textContent: label, type: "button" });
    b.setAttribute("aria-pressed", String(!!pressed));
    if (group) b.dataset.group = group;
    b.addEventListener("click", () => {
      if (group) toolbar.querySelectorAll(`[data-group="${group}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      else b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
      onClick(b.getAttribute("aria-pressed") === "true");
    });
    toolbar.append(b); return b;
  };
  chip("Masterclass scene", true, (on) => { original.visible = on; });
  chip("Analysis model", true, (on) => { ovRoot.visible = on; });

  // ---- panel helpers
  const el = (tag, props = {}, kids = []) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const section = (title, lead) => { panel.append(el("h2", { textContent: title })); if (lead) panel.append(el("p", { className: "lead", textContent: lead })); };
  const cards = (items) => {
    const box = el("div", { className: "cards" });
    for (const it of items) {
      const v = el("div", { className: "v", textContent: it.v }); if (it.u) v.append(el("small", { textContent: it.u }));
      box.append(el("div", { className: `card ${it.cls || ""}` }, [v, el("div", { className: "k", textContent: it.k })]));
    }
    panel.append(box); return box;
  };
  const findings = (items) => { panel.append(el("ul", { className: "find" }, items.map((f) => el("li", { className: f.cls || "" }, [el("b", { textContent: f.t }), document.createTextNode(f.d)])))); };
  const chartBox = (h = 190) => { const c = el("canvas", { className: "chart" }); c.style.height = h + "px"; panel.append(c); return c; };
  const slider = (label, min, max, step, value, unit, onInput) => {
    const out = el("output", { textContent: `${value} ${unit}` }), inp = el("input", { type: "range", min, max, step, value });
    inp.setAttribute("aria-label", label);
    inp.addEventListener("input", () => { out.textContent = `${inp.value} ${unit}`; onInput(+inp.value, false); });
    inp.addEventListener("change", () => onInput(+inp.value, true));
    panel.append(el("div", { className: "ctl" }, [el("label", { textContent: label }), inp, out])); return inp;
  };
  const assumptions = () => {
    const d = el("details", {}, [el("summary", { textContent: "Model, assumptions and provenance" }),
      el("ul", {}, [...modelJson.assumptions, ...modelJson.notes].map((t) => el("li", { textContent: t })))]);
    panel.append(d);
    const meta = modelJson.meta;
    panel.append(el("p", { className: "note", textContent: `${modelJson.nodes.length} nodes, ${modelJson.members.length} members (${meta.connectors || 0} connectors, ${meta.merged || 0} merged gaps). Geometry: the masterclass generator's own member lines, recorded and walked through its X3D DEF/USE graph. Solver: x3d-struct (skyline LDL^T, subspace iteration, Sturm bisection), the same code in Node receipts and in this page. Educational reconstruction, not for construction.` }));
  };

  // ---- live solver in a worker
  let worker = null, wid = 0;
  const pending = new Map();
  const solve = (fn, params) => {
    if (!worker) {
      worker = new Worker(new URL("./worker.mjs", import.meta.url), { type: "module" });
      worker.onmessage = (e) => { const p = pending.get(e.data.id); pending.delete(e.data.id); e.data.error ? p.fail(new Error(e.data.error)) : p.ok(e.data.result); };
      worker.postMessage({ init: modelJson });
    }
    return new Promise((ok, fail) => { const id = ++wid; pending.set(id, { ok, fail }); worker.postMessage({ id, fn, params }); });
  };

  setBusy("");
  return { X3D, browser, scene, original, overlay: ovRoot, layers, model, modelJson, results, panel, toolbar, setColors, setShape, playMode, stopMode, setLegend,
    chip, section, cards, findings, chartBox, slider, assumptions, el, solve, setBusy, memberIndex, get dispScale() { return dispScale; }, get disp() { return disp; } };
}

// colour every drawn member by a per-member value array through a map
export function paint(ctx, values, map, { scale = 1 } = {}) {
  ctx.setColors((k) => colorOf(map, (values[k] ?? 0) / scale));
}
