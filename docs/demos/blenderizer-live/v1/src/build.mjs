// Build dist/blenderizer-live.html (the artifact's content) and serve it as the artifact is served: node live/build.mjs [--serve 8893]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { join, dirname, resolve } from 'node:path'; import { fileURLToPath } from 'node:url'; import { gzipSync } from 'node:zlib'; import http from 'node:http';
const L = dirname(fileURLToPath(import.meta.url)), R = resolve(L, '..'), rd = (p) => readFileSync(p, 'utf8'), noClose = (s) => s.replace(/<\/script/gi, '<\\/script');
export function build() {
  let h = rd(join(L, 'page.html')); const fill = (t, v) => { if (!h.includes(t)) throw new Error('slot missing: ' + t); h = h.split(t).join(v); };
  fill('/*@@XITE_CSS@@*/', rd(join(R, '../loomx/x3d.threejs/bridge/node_modules/x_ite/dist/x_ite.css')).replace(/url\([^)]*\)/g, 'none'));
  fill('@@WASM@@', gzipSync(readFileSync(join(L, 'wgpu/x3d_web_bg.wasm')), { level: 9 }).toString('base64')); fill('@@WGPUJS@@', noClose(rd(join(L, 'wgpu/x3d_web.js'))));
  for (const n of ['core', 'x3dui', 'paste', 'peers', 'workbench', 'app']) new Function(rd(join(L, n + '.js')));   // a file that does not parse stops the build
  for (const n of ['core', 'x3dui', 'paste', 'peers', 'workbench', 'app']) fill('/*@@' + n.toUpperCase() + '@@*/', noClose(rd(join(L, n + '.js'))));
  mkdirSync(join(R, 'dist'), { recursive: true }); writeFileSync(join(R, 'dist/blenderizer-live.html'), h); return h;
}
const i = process.argv.indexOf('--serve'), h = build(); console.log('dist/blenderizer-live.html ' + (Buffer.byteLength(h) / 1048576).toFixed(2) + ' MiB of 16');
if (i > 0) { // the publish skeleton and a content policy modelled on artifacts (documented rules, not a copy of them)
  const CDN = 'https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com', CSP = `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: ${CDN}; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; worker-src blob:`;
  http.createServer((q, r) => { if (q.url.split('?')[0] !== '/') { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CSP }); r.end('<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>' + build() + '</body></html>'); }).listen(Number(process.argv[i + 1]) || 8893, () => console.log('serving'));
}

// node live/build.mjs --pages DIR : a plain page with its libraries beside it (vendor/), for a static site
const pg = process.argv.indexOf('--pages');
if (pg > 0) { let x = h.replace('https://cdn.jsdelivr.net/npm/x_ite@16.6.0/dist/x_ite.min.js', 'vendor/x_ite/x_ite.min.js').replace('https://cdn.jsdelivr.net/npm/babylonjs@9.32.0/babylon.js', 'vendor/babylon/babylon.js').replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>\n?/, '');
  x = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<link rel="icon" href="data:,">\n<style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}[hidden]{display:none!important}</style>\n' + x.replace('<div class="wrap">', '</head>\n<body>\n<div class="wrap">') + '</body>\n</html>\n'; writeFileSync(join(process.argv[pg + 1], 'index.html'), x); console.log('pages index.html written'); }
