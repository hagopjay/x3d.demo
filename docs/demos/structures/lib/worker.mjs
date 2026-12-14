// Runs x3d-struct analyses off the main thread so sliders stay responsive.
import { expand } from "./model.mjs";
import * as A from "./analyses.mjs";

let json = null;
self.onmessage = (e) => {
  if (e.data.init) { json = e.data.init; return; }
  const { id, fn, params } = e.data;
  try {
    const model = expand(json);   // fresh copy each time: analyses mutate prestress and sections
    const result = A[fn](model, params || {});
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
