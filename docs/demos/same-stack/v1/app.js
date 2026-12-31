// The page: which writing is shown, what each library says about it, its files, and the laws.
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LIBS = [['pixar', 'Pixar OpenUSD', '26.11'], ['rust', 'Rust openusd', '0.9.0'], ['lightusd', 'LightUSD', '1.1'], ['rustfix', 'Rust, repaired', 'our copy']];
const NAMES = { place: ['Lamp', { 'on the desk': 'in a tray', 'on its own': 'on its own' }], way: ['Comes', { straight: 'straight', 'through a file': 'through a file' }], arc: ['Arc', { references: 'reference', payload: 'payload' }], clock: ['Motion', { 'written here': 'in place', 'class next door': 'next door', 'other file': 'other file' }], dress: ['Samples', { plain: 'plain', 'in a variant': 'in a variant' }], shot: ['Colour', { 'shot has a say': 'set by the shot', 'asset only': 'of the asset' }], finish: ['Stem', { brass: 'brass', enamel: 'enamel' }] };
const D = await (await fetch('desk.json')).json(), WK = Object.keys(D.ways), CK = Object.keys(D.content);
let now = { place: 'on the desk', way: 'through a file', arc: 'references', clock: 'class next door', dress: 'plain', shot: 'shot has a say', finish: 'brass' }, t = 36, draw = null;
const plain = c => ({ ...c, ...Object.fromEntries(WK.map(k => [k, D.ways[k][0]])), place: 'on its own' });
const at = c => D.cases.findIndex(x => Object.keys(c).every(k => x[k] === c[k])), want = c => D.says.rustfix[at(plain(c))];
const lampOk = (a, w) => a && a[0] === w[0] && a[1] === w[1], clockOk = (a, w) => a && String(a[2]) === String(w[2]);
const turn = (h, f) => -360 * Math.min(1, Math.max(0, (f - h[0]) / (h[1] - h[0]))), clockAt = (h, f) => { const m = Math.round(-turn(h, f) / 30 * 5) % 60; return m === 0 ? 'on 12' : 'on ' + (m / 5).toFixed(m % 5 ? 1 : 0); };
// controls
$('#ctl').innerHTML = [['The writing, which must not matter', WK], ['What the scene says', CK]].map(([h, ks]) => `<h3>${h}</h3>` + ks.map(k => `<fieldset><legend>${NAMES[k][0]}</legend><div class="seg" data-k="${k}">${({ ...D.ways, ...D.content })[k].map(v => `<button data-v="${esc(v)}">${NAMES[k][1][v]}</button>`).join('')}</div></fieldset>`).join('')).join('');
$('#ctl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; now = { ...now, [b.parentNode.dataset.k]: b.dataset.v }; update(); });
$('#cells').innerHTML = LIBS.map(([k, n, v]) => `<div class="cell" id="c-${k}"><b>${n}<span>${v}</span></b><div></div></div>`).join('');
// all writings
const writings = D.cases.filter(c => CK.every(k => c[k] === D.content[k][0])).sort((a, b) => WK.reduce((r, k) => r || D.ways[k].indexOf(a[k]) - D.ways[k].indexOf(b[k]), 0));
$('#all').innerHTML = LIBS.map(([k, n]) => `<div class="lib"><b>${n}</b><div class="grid" data-l="${k}">${writings.map((_, i) => `<button data-i="${i}"><u></u><u></u></button>`).join('')}</div><em></em></div>`).join('');
$('#all').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const w = writings[b.dataset.i]; now = { ...now, ...Object.fromEntries(WK.map(k => [k, w[k]])) }; update(); });
function pose(moving) {
  const i = at(now), w = want(now); if (draw) draw.set(LIBS.map(([k]) => { const a = D.says[k][i]; return { shade: a[0], stem: a[1], turn: turn(a[2], t), tray: now.place === 'on the desk' }; }), moving);
  for (const [k] of LIBS) { const a = D.says[k][i], l = lampOk(a, w), c = clockOk(a, w), col = a[0] === 's' ? 'red' : 'green'; $(`#c-${k} div`).innerHTML = `<i class="${l ? '' : 'no'}">${l ? 'lamp ' + col : 'lamp ' + col + ', should be ' + (w[0] === 's' ? 'red' : 'green')}</i><i class="${c ? '' : 'no'}">clock ${clockAt(a[2], t)}${c ? '' : ', should be ' + clockAt(w[2], t)}</i>`; }
  $('#to').textContent = 'frame ' + Math.round(t);
}
function update() {
  document.querySelectorAll('#ctl button').forEach(b => b.setAttribute('aria-pressed', now[b.parentNode.dataset.k] === b.dataset.v)); const w = want(now);
  for (const g of document.querySelectorAll('.grid')) { let bad = 0; const lib = g.dataset.l; [...g.children].forEach((b, i) => { const c = { ...now, ...Object.fromEntries(WK.map(k => [k, writings[i][k]])) }, a = D.says[lib][at(c)], l = lampOk(a, w), k = clockOk(a, w), me = WK.every(x => now[x] === writings[i][x]); bad += !(l && k); b.children[0].className = l ? '' : 'no'; b.children[1].className = k ? '' : 'no'; b.setAttribute('aria-current', me); b.setAttribute('aria-label', `writing ${i + 1}: ${WK.map(x => NAMES[x][0] + ' ' + NAMES[x][1][writings[i][x]]).join(', ')}. ${l && k ? 'right' : 'different'}`); }); g.nextElementSibling.textContent = bad ? `${bad} of 48 look different` : 'all 48 look the same'; }
  files(); pose(false);
}
function files() {
  const F = D.files[at(now)], P = D.files[at(plain(now))], order = ['shot.usda', 'pass.usda', 'lamp.usda', 'motion.usda', 'pace.usda'].filter(f => f in F);
  $('#fsay').textContent = `This writing takes ${order.length} files. Marked lines are not in the plainest writing, which takes ${Object.keys(P).length}.`;
  $('#files').innerHTML = order.map(f => { const base = P[f] === undefined ? [] : D.texts[P[f]].split('\n').map(s => s.trim()); return `<figure><figcaption>${f}</figcaption><pre>${D.texts[F[f]].trimEnd().split('\n').slice(1).map(l => { const s = l.trim(), j = base.indexOf(s), d = j < 0 && !/^[{}()\]\s]*$/.test(s); if (j >= 0) base[j] = null; return `<div${d ? ' class="d"' : ''}>${esc(l) || ' '}</div>`; }).join('')}</pre></figure>`; }).join('');
}
// time
let playing = false, last = 0; const step = q => { if (!playing) return; t = (t + Math.min(.1, (q - last) / 1000) * 16) % 96; last = q; $('#t').value = t; pose(true); requestAnimationFrame(step); };
$('#play').onclick = () => { playing = !playing; $('#play').textContent = playing ? 'Pause' : 'Play'; $('#play').setAttribute('aria-pressed', playing); if (playing) { last = performance.now(); requestAnimationFrame(step); } else { t = Math.round(t); pose(false); } }; $('#t').oninput = e => { t = +e.target.value; pose(playing); };
// laws
const FAM = { layers: 'Layers', time: 'Time', lists: 'Lists', arcs: 'Arcs', 'by hand': 'Worked in by hand', variants: 'Variants', values: 'Values', writing: 'Spelling' }; let fam = 'broken'; const KIND = { D: 'true by how the model is written', F: 'a rule of the file format', O: 'not proved yet' }, isBad = l => LIBS.some(([k]) => l.got[k][1]);
function laws() {
  $('#fam').innerHTML = [['broken', 'Broken somewhere'], ['', 'All 48'], ...Object.entries(FAM)].map(([k, n]) => `<button data-f="${k}" aria-pressed="${fam === k}">${n}</button>`).join('');
  $('#laws').innerHTML = D.laws.filter(l => fam === '' || (fam === 'broken' ? isBad(l) : l.fam === fam)).map(l => `<div class="law"><div><b>${esc(l.name)}</b><p>${esc(l.says)}</p></div><div class="m">${['pixar', 'rust', 'rustfix', 'lightusd'].map(k => { const [n, b, r] = l.got[k]; return `<i class="${b ? 'no' : r ? 'rf' : ''}" title="${k}: ${n} pairs, ${b} differ, ${r} not read">${b || r || ''}</i>`; }).join('')}</div><small>${esc(l.clause)}, ${l.proof in KIND ? KIND[l.proof] : 'Lean: Usd.' + esc(l.proof)}</small></div>`).join('');
}
$('#fam').onclick = e => { const b = e.target.closest('button'); if (b) { fam = b.dataset.f; laws(); } };
laws(); update();
try {
  await Promise.race([document.fonts.load('700 40px Familjen'), new Promise(r => setTimeout(r, 1500))]); const { makeDesk } = await import('./desk.js'); draw = makeDesk($('#gl'));
  const fit = () => { const r = $('#views').getBoundingClientRect(); draw.size(r.width, r.height, 2, 2); }; new ResizeObserver(fit).observe($('#views'));
  const dark = matchMedia('(prefers-color-scheme:dark)'), theme = () => { const a = document.documentElement.dataset.theme; draw.night(a ? a === 'dark' : dark.matches); }; theme(); dark.onchange = theme; new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  let g = null, o = [0, 0]; const c = $('#gl'); c.onpointerdown = e => { g = [e.clientX, e.clientY, ...o]; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (!g) return; o = [Math.max(-.9, Math.min(.9, g[2] - (e.clientX - g[0]) / 260)), Math.max(-.6, Math.min(1.1, g[3] + (e.pointerType === 'touch' ? 0 : (e.clientY - g[1]) / 220)))]; draw.look(...o); }; c.onpointerup = c.onpointercancel = () => g = null;
  self.deskReady = () => draw.passes; pose(false);
} catch (e) { $('#views').style.background = '#e79aa9'; console.error(e); }
