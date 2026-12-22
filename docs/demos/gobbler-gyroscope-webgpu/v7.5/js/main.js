/* Page logic: the replay clock, the panels, and the live check against GitHub. */
import { loadRecord, fmt, when, median } from './record.js';
import { makeScene } from './scene.js';
import { makePlayer } from './sound.js';
import { LENGTH, shotAt, aim } from './film.js';

const $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const qs = new URLSearchParams(location.search), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V6 = Date.UTC(2026, 10, 25) / 1000, REPLAY = 80;          // v6's snapshot date; seconds for one pass at 1x
const NOTE = {
  3: 'Heavier wheels hold more commits. A busy wheel spins fast and stands steady; each merge strikes its wheel and sets the axle nodding.',
  4: 'The same wheels as circles in four-dimensional space, projected here. Any two are linked exactly once. The faint circles are hours of the day.',
  8: 'The 240 roots of E8, projected from eight dimensions. In time order, each point is one 240th of the record.',
  24: 'The 196,560 shortest vectors of the Leech lattice, the best packing in 24 dimensions. Each is 33 seconds of the record; a lit one holds a commit or a merge.',
  25: 'Each tier is a wheel. Glass balls are the Loom\'s laws, candles are theorems checked by Lean, snowflakes are failure modes.' };
const MODES = { 3: 3, 4: 4, 8: 8, 24: 24, 25: 25, tree: 25 };

let player, film = null, hover = -1, ptr = null;
let rec, sc, t, playing = !calm, speed = 1, tab = 'proof', live = null, lastUI = 0;
const say = (m) => { $('#status').textContent = m; };
const repoUrl = (r) => `https://github.com/hagopjay/${r}`;

function setMode(m) { sc.setMode(m); document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.m === m)); $('#modenote').textContent = NOTE[m]; }
function setPlay(p) { playing = p; $('#play').textContent = p ? 'Pause' : 'Play'; $('#play').setAttribute('aria-label', p ? 'Pause the replay' : 'Play the replay'); }
function focus(d) { sc.st.focus = sc.st.focus === d ? -1 : d; document.querySelectorAll('#wheels button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.d === sc.st.focus)); wheelInfo(); drawHist(); if (sc.st.focus >= 0) $('#wheelinfo').scrollIntoView({ block: 'nearest' }); }

// ---- left: the wheels
let rows = [];
function mountWheels() {
  const ord = [...Array(rec.D).keys()].sort((a, b) => rec.byDomain[b].commits - rec.byDomain[a].commits);
  $('#wheels').innerHTML = ord.map((d) => { const x = rec.meta.domains[d]; return `<button data-d="${d}" aria-pressed="false" style="--c:${x.color}"><u></u><em>${esc(x.name)}</em><span title="Commits in the last 7 days"><i></i></span><b></b></button>`; }).join('');
  rows = ord.map((d) => { const el = $(`#wheels [data-d="${d}"]`); el.onclick = () => focus(d); return { d, i: el.querySelector('i'), b: el.querySelector('b') }; });
}
function wheelInfo() {
  const d = sc.st.focus, box = $('#wheelinfo');
  if (d < 0) {
    const since = rec.commits.length - rec.at(V6).i;
    box.innerHTML = `<h3>Since version 6</h3><p class="note">${fmt(since)} of the ${fmt(rec.commits.length)} commits on these wheels landed on or after 25 November, the day v6 was drawn. v6 filled its hoops with 30,000 simulated replicas; here nothing is simulated.</p>`; return;
  }
  const b = rec.byDomain[d], x = rec.meta.domains[d], lead = median(b.leads), rs = Object.entries(b.repos).sort((p, q) => q[1] - p[1]);
  box.innerHTML = `<h3>${esc(x.name)}</h3><dl><dt>Commits</dt><dd>${fmt(b.commits)}</dd><dt>File changes</dt><dd>${fmt(b.files)}</dd><dt>Merged pull requests</dt><dd>${fmt(b.merges)}</dd><dt>Commits that name a fix</dt><dd>${fmt(b.fixes)}</dd>${lead === null ? '' : `<dt>First commit to merge, median of ${b.leads.length}</dt><dd>${lead < 1 ? Math.round(lead * 60) + ' min' : lead.toFixed(1) + ' h'}</dd>`}</dl>
<p class="note" style="margin-top:7px">${rs.slice(0, 6).map(([r, n]) => `<a href="${repoUrl(rec.meta.repos[r])}" target="_blank" rel="noopener">${esc(rec.meta.repos[r])}</a> ${n}`).join(', ')}</p>`;
}

// ---- right: the evidence
const bar = (l, v, of, c, was) => `<div class="bar" style="--c:${c || 'var(--gold)'}"><span>${l}</span><div><i style="width:${v / of * 100}%"></i>${was === undefined ? '' : `<i class="b" style="width:${was / of * 100}%"></i>`}</div><b>${v} / ${of}</b></div>`;
const src = (f, r = 'x3d.loom') => `<a href="${repoUrl(r)}/blob/HEAD/${f}" target="_blank" rel="noopener">source</a>`;
const TABS = {
  proof() {
    const m = rec.meta, a = m.turns[0], z = m.turns[m.turns.length - 1], i = m.intent;
    return `<h3>Blind courts</h3><p class="note">Mistakes caught on sets sealed before the validator was frozen. Grey is the old validator, gold the gain. Court 5 gained nothing. ${src('flywheel/README.md')}</p>${m.courts.map((c) => bar(c.name, c.after, c.of, null, c.before)).join('')}
<h3>Stated intent</h3><p class="note">Of the 45 new mistakes the validator missed in court 5, how many each test caught. The writers saw the corrected scene, so this measures regression testing. False alarms: ${i.false_alarms} of ${i.legal_files} legal files. ${src(i.file)}</p>${bar('Blind intent', i.caught, i.of, 'var(--green)')}${bar('Golden picture', i.golden_picture, i.of, '#7fd0f0')}${bar('Author intent', i.author_written, i.of, '#c9b0ff')}
<h3>Known benchmarks</h3><p class="note">First turn in grey, turn ${m.turns.length} in gold. The rule writer had seen these, so they confirm fixes and predict nothing. ${src('flywheel/LEDGER.md')}</p>${bar('Fault Court', z.fault_court[0], z.fault_court[1], null, a.fault_court[0])}${bar('glTF codes', z.gltf[0], z.gltf[1], null, a.gltf[0])}${bar('USD rules', z.usd[0], z.usd[1])}
<h3>Real files through Blender</h3><p class="note">Weekly run of 28 November, add-on 2.9.0. ${src(m.r2r.file)}</p>${bar('Imported', m.r2r.import_pass, m.r2r.files, '#ff8a3c')}${bar('And exported', m.r2r.export_pass, m.r2r.files, '#ff8a3c')}${bar('Rules closed', m.r2r.closed, m.r2r.rules, '#ff8a3c')}
<h3>Proved</h3><p class="note">${m.lean.theorems} theorems about X3D, checked by Lean with no gaps. ${src('README.md', 'x3d.lean')}</p>`;
  },
  lanes() {
    const G = ['live', 'built', 'touched', 'planned', 'envisioned'], N = { bridge: 'Bridges and data', structure: 'Structure', gate: 'The gate', memory: 'Memory', eyes: 'Eyes', hands: 'Hands' }, L = rec.meta.lanes, n = (k, g) => L.filter((l) => l[k] === g).length;
    const link = (e) => { const [r, p] = e.split(/:(.*)/); return `<a href="${repoUrl(r)}/blob/HEAD/${p}" target="_blank" rel="noopener">${esc(p.split('/').slice(-2).join('/'))}</a>`; };
    return `<p class="note">${L.length} lanes, regraded on 22 December. ${L.filter((l) => l.was && G.indexOf(l.now) < G.indexOf(l.was)).length} moved up since v6, ${L.filter((l) => l.was && G.indexOf(l.now) > G.indexOf(l.was)).length} moved down, ${L.filter((l) => !l.was).length} are new. A grade is a judgement; the build checks that each evidence file exists.</p>
${bar('Live', n('now', 'live'), L.length, 'var(--green)')}${bar('Built', n('now', 'built'), L.length, '#7fd0f0')}${bar('Touched', n('now', 'touched'), L.length)}${bar('Planned', n('now', 'planned'), L.length, '#c9b0ff')}${bar('Envisioned', n('now', 'envisioned'), L.length, '#8b9694')}
${Object.keys(N).map((k) => `<h3>${N[k]}</h3>` + L.filter((l) => l.group === k).map((l) => `<div class="lane"><div><b>${esc(l.name)}</b><span class="g g-${l.now}">${l.was === l.now ? '' : `<s>${l.was || 'new'} → </s>`}${l.now}</span></div><p>${esc(l.fact)}. ${l.evidence.map(link).join(', ')}</p></div>`).join('')).join('')}`;
  },
  loom() {
    const g = rec.growth[rec.growth.length - 1], v = rec.at(V6);
    return `<h3>${fmt(g[2])} failure modes, ${g[1]} laws</h3><p class="note">Rows in the Loom's two tables at the last commit of each day that changed them. Version 6 showed ${v.modes} failure modes. ${src('LOOM-v1.md')}</p><canvas class="chart" id="c-loom" role="img" aria-label="Failure modes rise from ${rec.growth[0][2]} to ${g[2]}"></canvas>
<h3>Hours of the day</h3><p class="note">Commits by hour, UTC. The star at the centre is a 24-cell, a solid that exists only in four dimensions: it has 24 corners, one for each hour, and each is as bright as its bar.</p><canvas class="chart" id="c-hours" role="img" aria-label="Commits by hour of day in UTC"></canvas>
<h3>First commit to merge</h3><p class="note">Hours, for the ${fmt(rec.merges.filter((m) => m[4] >= 0).length)} pull requests merged with a merge commit. Squashed ones do not keep their first commit's time.</p><canvas class="chart" id="c-lead" role="img" aria-label="Distribution of hours from first commit to merge"></canvas>`;
  },
  threads() {
    const L = rec.links.filter((l) => l[1] !== l[2]), D = rec.meta.domains, by = {}; for (const l of rec.links) { const k = l[3] + '>' + l[4]; (by[k] ||= [l[3], l[4], 0, l[5], l[0]]); by[k][2]++; by[k][3] = l[5]; }
    const R = rec.meta.repos, top = Object.values(by).sort((a, b) => b[2] - a[2]).slice(0, 14), mx = top[0][2];
    return `<p class="note">${L.length} commits on one wheel name a repository that lives on another: the threads in the picture. Hover an arc to read it.</p><canvas class="chart" id="c-chord" style="height:300px" role="img" aria-label="Chord diagram of commits that name another wheel's repository"></canvas><p class="note" id="chordnote">&nbsp;</p>
<h3>Which repositories cite which</h3>${top.map(([a, b, n, sha]) => `<div class="cite"><a href="${repoUrl(R[a])}/commit/${sha}" target="_blank" rel="noopener" title="Newest such commit">${esc(R[a])} <span>names</span> ${esc(R[b])}</a><div><i style="width:${n / mx * 100}%"></i></div><b>${n}</b></div>`).join('')}
<p class="note" style="margin-top:8px">Read from full commit messages. ${rec.meta.left_out.names_that_are_folders} names are left out because the same word is also a file or folder in the commit's own repository.</p>`;
  },
  latest() {
    const c = [...rec.commits].reverse().slice(0, 40), D = rec.meta.domains;
    const l = live === null ? '<p class="note">Asking GitHub for newer events…</p>' : live.error ? `<p class="note">Showing the snapshot. GitHub could not be asked for newer events from here (${esc(live.error)}).</p>` :
      `<h3>Live from GitHub</h3><p class="note">${live.newer.length ? `${live.newer.length} public events since this snapshot was taken.` : 'No public events since this snapshot was taken.'}</p>${live.newer.slice(0, 12).map((e) => `<div class="ev"><a href="${repoUrl(e.repo)}" target="_blank" rel="noopener">${esc(e.what)} in ${esc(e.repo)}</a><small>${esc(new Date(e.t * 1000).toLocaleString())}</small></div>`).join('')}`;
    return `${l}<h3>Newest commits in the record</h3>${c.map((x) => `<div class="ev" style="--c:${D[x[1]].color}"><u></u><a href="${repoUrl(rec.meta.repos[x[4]])}/commit/${x[5]}" target="_blank" rel="noopener">${esc(x[6] || 'commit ' + x[5])}</a><small>${esc(rec.meta.repos[x[4]])}, ${when(x[0])}, ${x[2]} file${x[2] === 1 ? '' : 's'}</small></div>`).join('')}`;
  },
  about() {
    const m = rec.meta;
    return `<h3>What you are looking at</h3><p>One turn of each wheel is the whole record, ${when(rec.t0)} to ${when(m.to)}. A plume is a commit, and each spark in it is one file it changed. Red plumes are commits whose message names a fix. Bars on the rim are commits per day. A comet falling into the star is a merged pull request. A thread between two wheels is a commit that names a repository on the other. Point at a plume to read its commit; click to open it on GitHub.</p>
<h3>What is computed</h3><p>Each wheel is a symmetric top in soft gimbals: the page integrates its axle and angular momentum, so precession and nutation come out of the equations and are not drawn by hand. The spin is the record's; the masses and the strength of a merge's blow are chosen for the eye. Every spark has its own position and velocity on the GPU.</p>
<h3>The sound</h3><p>A day is a bar of eight steps of three hours. A wheel rings when it had commits in them. Under the finished tree the bells play "Joy to the World".</p>
<p>${fmt(sc.st.sparks)} of ${fmt(sc.total)} sparks are drawn${sc.st.sparks < sc.total ? '; the picture was thinned to keep it moving' : ''}. Renderer: three.js r188 on ${sc.backend}.</p>
<h3>What was removed</h3><p>The 30,000 replicas, their random draws, the simulated Haiku calls and prices, and the counters projected from one simulated day. No run of the Gobbler graph with a real model is recorded in its repository, so this page claims none.</p>
<h3>What is counted</h3><p>${m.repos.length} public repositories, default branches, by commit date. ${fmt(m.left_out.outside_commits_or_merges)} commits and merges by outside contributors are left out. A commit goes to its repository's wheel; commits in the four shared repositories are sorted by words in their subject and paths, so a few will sit on a neighbouring wheel. Copied-in libraries count as file changes too.</p>
<h3>The shapes</h3><p>In 4D each wheel is a fibre of the Hopf fibration, shown by stereographic projection, which keeps the links true. The 8D star is the Coxeter projection of the E8 root system: 240 points in 8 rings of 30, with 6,720 edges. The 24D cloud is built here from the binary Golay code and drawn where a 12-fold symmetry shows${sc.st.leechDrawn && sc.st.leechDrawn < 196560 ? `; ${fmt(sc.st.leechDrawn)} of its points are drawn on this screen` : ''}.</p>
<h3>Keys</h3><p>3, 4, 8, 2 (24D) and T (the tree) change the picture. Space plays or pauses, M is sound, F the film, S strikes the star, H hides the panels.</p>
<p><a href="https://hagopjay.github.io/x3d.demo/demos/gobbler-gyroscope-webgpu/v7/" target="_blank" rel="noopener">Version 7</a>, <a href="https://hagopjay.github.io/x3d.demo/demos/gobbler-gyroscope-webgpu/v7.5/twin.html" target="_blank" rel="noopener">the same wheels as an X3D file</a>, <a href="data/meta.json">the data</a></p>`;
  } };
TABS.wheels = () => '';
function showTab(k) {
  tab = k; document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.t === k)); $('#tab').innerHTML = TABS[k](); $('#tab').scrollTop = 0;
  if (k === 'loom') { chartLoom(); chartHours(); chartLead(); }
  if (k === 'threads') chartChord();
}

// ---- small charts
function ctx2d(c) { const r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; c.width = Math.max(1, w * r); c.height = Math.max(1, h * r); const g = c.getContext('2d'); g.scale(r, r); g.font = '13px Plex, sans-serif'; return [g, w, h]; }
function chartLoom() {
  const [g, w, h] = ctx2d($('#c-loom')), G = rec.growth, mx = G[G.length - 1][2], L = 6, B = h - 20, X = (s) => L + (s - rec.t0) / (rec.t1 - rec.t0) * (w - L - 40), Y = (v) => B - v / mx * (B - 16);
  g.beginPath(); G.forEach((p, i) => { if (i) g.lineTo(X(p[0]), Y(G[i - 1][2])); g.lineTo(X(p[0]), Y(p[2])); }); g.lineTo(X(rec.t1), Y(mx)); g.strokeStyle = '#ffcf6b'; g.lineWidth = 2; g.stroke(); g.lineTo(X(rec.t1), B); g.lineTo(X(G[0][0]), B); g.fillStyle = 'rgba(255,207,107,.16)'; g.fill();
  g.fillStyle = '#f3ead8'; g.fillText(fmt(mx), X(rec.t1) + 5, Y(mx) + 4); g.strokeStyle = 'rgba(243,234,216,.45)'; g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(X(V6), 14); g.lineTo(X(V6), B); g.stroke(); g.textAlign = 'right'; g.fillText('v6', X(V6) - 5, 24);
  g.fillStyle = '#a9b1ae'; g.textAlign = 'left'; g.fillText(when(rec.t0), L, h - 4); g.textAlign = 'right'; g.fillText(when(rec.meta.to), X(rec.t1), h - 4);
}
function bars(id, vals, labels, color) {
  const [g, w, h] = ctx2d($(id)), mx = Math.max(...vals), B = h - 20, bw = w / vals.length;
  vals.forEach((v, i) => { const y = v / mx * (B - 18); g.fillStyle = color; g.fillRect(i * bw + 1, B - y, bw - 2, y); if (v === mx) { g.fillStyle = '#f3ead8'; g.textAlign = 'center'; g.fillText(fmt(v), Math.max(12, i * bw + bw / 2), B - y - 5); } });
  g.fillStyle = '#a9b1ae'; for (const [i, l] of labels) { g.textAlign = i === 0 ? 'left' : 'center'; g.fillText(l, i === 0 ? 0 : (i + 0.5) * bw, h - 4); }
}
const chartHours = () => bars('#c-hours', [...rec.hours], [[0, '00'], [6, '06'], [12, '12'], [18, '18']], '#ffb45a');
function chartLead() { const e = [0.1, 0.25, 0.5, 1, 2, 4, 8, 24, 72, 1e9], v = e.map(() => 0); for (const m of rec.merges) if (m[4] >= 0) v[e.findIndex((x) => m[4] < x)]++; bars('#c-lead', v, [[0, '<0.1'], [3, '<1'], [5, '<4'], [7, '<24'], [9, '72+']], '#7fd0f0'); }

function chartChord() {
  const c = $('#c-chord'), D = rec.D, L = rec.links.filter((l) => l[1] !== l[2]), M = Array.from({ length: D }, () => new Uint16Array(D)); for (const l of L) M[l[1]][l[2]]++;
  const deg = M.map((r, i) => r.reduce((s, v, j) => s + v + M[j][i], 0)), tot = deg.reduce((a, b) => a + b, 0), gap = 0.045, live = deg.filter(Boolean).length, unit = (2 * Math.PI - gap * live) / tot, at = [], end = []; let a = -Math.PI / 2; for (let i = 0; i < D; i++) { at[i] = a; end[i] = a; if (deg[i]) a += deg[i] * unit + gap; }
  const ribs = []; for (let i = 0; i < D; i++) for (let j = 0; j < D; j++) if (M[i][j]) { const w = M[i][j] * unit; ribs.push({ i, j, n: M[i][j], a0: end[i], a1: end[i] + w }); end[i] += w; }
  for (const r of ribs) { const w = r.n * unit; r.b0 = end[r.j]; r.b1 = end[r.j] + w; end[r.j] += w; }
  const draw = (on) => { const [g, w, h] = ctx2d(c), R = Math.min(w, h) / 2 - 12, X = w / 2, Y = h / 2, P = (q, k = 1) => [X + Math.cos(q) * R * k, Y + Math.sin(q) * R * k];
    for (const r of ribs) { const f = on < 0 || r.i === on || r.j === on; g.globalAlpha = f ? 0.5 : 0.05; g.fillStyle = rec.meta.domains[r.i].color; g.beginPath(); g.moveTo(...P(r.a0, 0.95)); g.arc(X, Y, R * 0.95, r.a0, r.a1); g.quadraticCurveTo(X, Y, ...P(r.b0, 0.95)); g.arc(X, Y, R * 0.95, r.b0, r.b1); g.quadraticCurveTo(X, Y, ...P(r.a0, 0.95)); g.fill(); }
    g.globalAlpha = 1; for (let i = 0; i < D; i++) if (deg[i]) { g.strokeStyle = rec.meta.domains[i].color; g.lineWidth = 8; g.globalAlpha = on < 0 || on === i ? 1 : 0.35; g.beginPath(); g.arc(X, Y, R, at[i], at[i] + deg[i] * unit); g.stroke(); } g.globalAlpha = 1; };
  const note = (i) => { $('#chordnote').innerHTML = i < 0 ? 'A ribbon has the colour of the wheel the commit is on.' : `<b style="color:${rec.meta.domains[i].color}">${esc(rec.meta.domains[i].name)}</b>: names others ${M[i].reduce((x, y) => x + y, 0)} times, is named ${M.reduce((x, r) => x + r[i], 0)} times.`; }; let was = -1; draw(-1); note(-1);
  c.onpointermove = (e) => { const b = c.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, R = Math.min(b.width, b.height) / 2 - 12, r = Math.hypot(x, y); let q = Math.atan2(y, x); if (q < -Math.PI / 2) q += 2 * Math.PI; let i = r > R * 0.8 && r < R + 14 ? at.findIndex((v, k) => deg[k] && q >= v && q <= v + deg[k] * unit) : -1; if (i !== was) { was = i; draw(i); note(i); } };
  c.onpointerleave = () => { was = -1; draw(-1); note(-1); };
}

let histBase = null;
function drawHist() {
  const c = $('#hist'), [g, w, h] = ctx2d(c), B = h - 16, tot = Array.from({ length: rec.days }, (_, k) => rec.perDay.reduce((s, a) => s + a[k], 0)), mx = Math.max(...tot), bw = w / rec.days, f = sc.st.focus;
  for (let k = 0; k < rec.days; k++) { let y = B; for (let d = 0; d < rec.D; d++) { const v = rec.perDay[d][k]; if (!v) continue; const q = v / mx * (B - 3); g.fillStyle = rec.meta.domains[d].color; g.globalAlpha = f < 0 || f === d ? 0.92 : 0.13; g.fillRect(k * bw + 0.5, y - q, bw - 1, q); y -= q; } }
  g.globalAlpha = 1; g.fillStyle = '#a9b1ae'; g.textAlign = 'center';
  for (let k = 0; k < rec.days; k += w < 300 ? 35 : w < 500 ? 21 : 7) g.fillText(when(rec.t0 + k * 86400), Math.min(w - 20, Math.max(20, k * bw + bw / 2)), h - 2);
  histBase = document.createElement('canvas'); histBase.width = c.width; histBase.height = c.height; histBase.getContext('2d').drawImage(c, 0, 0);
}
function drawPlayhead() { const c = $("#hist"); if (!histBase || !c.clientWidth) return; const g = c.getContext('2d'), r = c.width / c.clientWidth, x = (t - rec.t0) / (rec.t1 - rec.t0) * c.width; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.drawImage(histBase, 0, 0); g.fillStyle = 'rgba(4,9,12,.62)'; g.fillRect(x, 0, c.width - x, c.height - 16 * r); g.fillStyle = '#fff6e2'; g.fillRect(x - r, 0, 2 * r, c.height - 15 * r); }

// ---- labels on the wheels
let labs = [];
function mountLabels() { const V = new sc.THREE.Vector3(); $('#labels').innerHTML = rec.meta.domains.map((d) => `<div style="color:${d.color}">${esc(d.name)}<i></i></div>`).join(''); labs = [...document.querySelectorAll('#labels div')].map((el, d) => ({ el, i: el.querySelector('i'), d, V, w: el.offsetWidth + 30 })); }
function drawLabels() {
  const w = $('#view').clientWidth, h = $('#view').clientHeight, wide = innerWidth > 860, folded = (s) => $(s).classList.contains('folded'), clean = document.body.classList.contains('clean');
  const lo = wide && !clean && !folded('#left') ? $('#left').offsetWidth + 28 : 6, hi = w - (wide && !clean && !folded('#right') ? $('#right').offsetWidth + 28 : 6), c0 = 1.35 / Math.tan(sc.camera.fov * Math.PI / 360) / sc.camera.position.length() * h / 2, sy = sc.st.k.w, cy = h / 2 - sy * c0 * 3, put = [[w / 2 - c0, cy - c0, w / 2 + c0, cy + c0]], u = (t - rec.t0) / (rec.t1 - rec.t0);
  for (const l of [...labs].sort((a, b) => sc.W[b.d].mom - sc.W[a.d].mom)) {
    const on = sc.st.focus < 0 ? sc.st.mode !== 25 : sc.st.focus === l.d; sc.wheelPoint(l.d, u, l.V).multiplyScalar(1.09).project(sc.camera);
    let x = (l.V.x * 0.5 + 0.5) * w, y = (0.5 - l.V.y * 0.5) * h; const right = x + l.w > hi; if (right) x -= l.w; const box = [x, y - 9, x + l.w, y + 9];
    const ok = on && x > lo && box[2] < hi && y > (wide ? 100 : 125) && y < h - (wide ? 125 : 60) && !put.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
    l.el.style.opacity = ok ? 1 : 0; if (ok) { put.push(box); l.el.style.transform = `translate(${x.toFixed(1)}px,${(y - 9).toFixed(1)}px)`; l.i.textContent = Math.round(rec.spin(l.d, t)); }
  }
}

function ui() {
  const a = rec.at(t);
  $('#counts').innerHTML = [[a.commits, 'commits'], [a.files, 'file changes'], [a.merges, 'merges'], [a.modes, 'failure modes']].map(([n, l]) => `<div><b>${fmt(n)}</b><span>${l}</span></div>`).join('');
  for (const r of rows) { const m = rec.spin(r.d, t); r.i.style.width = (m / rec.maxSpin * 100).toFixed(1) + '%'; r.b.textContent = Math.round(m); }
  const c = a.last; if (c) { $('#ticker').href = `${repoUrl(rec.meta.repos[c[4]])}/commit/${c[5]}`; $('#ticker').innerHTML = `<b>${when(c[0])}</b> <span>${esc(rec.meta.repos[c[4]])}</span> ${esc(c[6] || c[5])}`; }
  $('#scrub').value = Math.round((t - rec.t0) / (rec.t1 - rec.t0) * 10000); $('#scrub').setAttribute('aria-valuetext', when(t)); drawPlayhead();
}

async function askGitHub() {      // one unauthenticated call; the snapshot stands if it fails
  try {
    const r = await fetch('https://api.github.com/users/hagopjay/events/public?per_page=100', { headers: { Accept: 'application/vnd.github+json' } }); if (!r.ok) throw Error('HTTP ' + r.status);
    const N = { PushEvent: 'Push', PullRequestEvent: 'Pull request activity', CreateEvent: 'New branch or tag', ReleaseEvent: 'Release', IssuesEvent: 'Issue activity', IssueCommentEvent: 'Comment', DeleteEvent: 'Branch deleted' };
    live = { newer: (await r.json()).map((e) => ({ t: Date.parse(e.created_at) / 1000, repo: String(e.repo.name).split('/').pop(), type: e.type, what: N[e.type] || e.type })).filter((e) => e.t > rec.meta.to && N[e.type]) };
  } catch (e) { live = { error: e.message || 'network' }; }
  if (tab === 'latest') showTab('latest');
}

// ---- reading a commit: the plume under the pointer
function readPlume() {
  const el = $('#view'), tip = $('#tip'); if (!ptr || film) { if (hover >= 0 || !tip.hidden) { hover = -1; tip.hidden = true; sc.hot(null); el.style.cursor = ''; } return; }
  const w = el.clientWidth, h = el.clientHeight, i = sc.st.mode === 25 ? -1 : sc.pick(ptr[0], ptr[1], w, h, t); if (i !== hover) { hover = i; sc.hot(i < 0 ? null : rec.commits[i]); el.style.cursor = i < 0 ? '' : 'pointer';
    if (i < 0) tip.hidden = true; else { const c = rec.commits[i], d = rec.meta.domains[c[1]]; tip.hidden = false; tip.style.setProperty('--c', d.color); tip.innerHTML = `<b>${esc(c[6] || 'commit ' + c[5])}</b><span>${esc(rec.meta.repos[c[4]])}, ${new Date(c[0] * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC</span><span><u></u>${esc(d.name)}, ${c[2]} file${c[2] === 1 ? '' : 's'}</span>`; } }
  if (i >= 0) { const W = tip.offsetWidth, H = tip.offsetHeight; tip.style.transform = `translate(${Math.min(w - W - 8, ptr[0] + 16)}px,${ptr[1] + H + 24 > h ? ptr[1] - H - 14 : ptr[1] + 18}px)`; }
}

// ---- the film
function startFilm(record) {
  film = { s: 0, i: -1, u: 0, rate: 0, was: { t, mode: sc.st.mode, playing } }; sc.st.film = true; sc.st.lastMerge = 0; sc.st.snap = true; sc.growLeech(); if (sc.st.focus >= 0) focus(sc.st.focus); sc.controls.enabled = false; document.body.classList.add('film'); $('#film').textContent = 'Stop'; sc.resize();
  if (record && $('#view').captureStream && window.MediaRecorder) { const v = $('#view').captureStream(30), a = player.on && player.tap(); if (a) a.getAudioTracks().forEach((x) => v.addTrack(x)); const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find((x) => MediaRecorder.isTypeSupported(x)), r = new MediaRecorder(v, { mimeType: type, videoBitsPerSecond: 16e6 }), parts = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data); r.onstop = () => { const b = new Blob(parts, { type }); film_last = b; const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = 'gobbler-gyroscope.' + (type.includes('mp4') ? 'mp4' : 'webm'); l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 60000); }; r.start(1000); film.rec = r; }
}
let film_last = null;
function stopFilm() {
  if (!film) return; const f = film; film = null; if (f.rec) f.rec.stop(); sc.st.film = false; sc.controls.enabled = true; sc.controls.target.set(0, 0, 0); document.body.classList.remove('film'); $('#film').textContent = 'Film'; $('#caption').classList.remove('on'); $('#modes').hidden = false; sc.resize();
  t = rec.t1; setMode(25); setPlay(false); sc.st.lastMerge = rec.merges.length; ui();
}
function filmStep(dt) {
  film.s += dt; if (film.s >= LENGTH) return stopFilm(); const { i, x, S, u } = shotAt(film.s); if (i !== film.i) { film.i = i; if (sc.st.mode !== S[1]) setMode(S[1]); sc.st.camTo = null; }
  t = rec.t0 + (rec.t1 - rec.t0) * u; film.rate = (S[3] - S[2]) / S[0] * (rec.t1 - rec.t0); aim(sc.camera, sc.controls.target, x, S);
  const el = $('#caption'), line = S[7](rec, t, sc); if (el.textContent !== line) el.textContent = line; el.classList.toggle('on', x * S[0] > 0.7 && (1 - x) * S[0] > 0.6);
}

async function start() {
  rec = await loadRecord(); say('Lighting the wheels…');
  const el = $('#view'); sc = await makeScene(el, rec, { webgl: qs.get('gl') === '1', low: innerWidth < 860, calm });
  t = qs.has('t') ? rec.t0 + (rec.t1 - rec.t0) * +qs.get('t') : calm ? rec.t1 : rec.t0 + (rec.t1 - rec.t0) * 0.3;
  if (calm) sc.controls.autoRotate = false;
  $('#tabs').insertAdjacentHTML('afterbegin', '<button role="tab" data-t="wheels" aria-selected="false">Wheels</button>');
  mountWheels(); mountLabels(); wheelInfo(); showTab('proof'); setPlay(playing); player = makePlayer(rec); setMode(MODES[qs.get('mode')] || 3);
  const pickTab = (k) => { document.body.classList.toggle('wheels', k === 'wheels'); if (k !== 'wheels') showTab(k); };
  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => pickTab(b.dataset.t); });
  $('#left h2').insertAdjacentHTML('beforeend', ''); document.querySelectorAll('.fold').forEach((b) => { b.onclick = () => { const f = b.closest('.panel').classList.toggle('folded'); b.textContent = f ? '+' : '–'; }; });
  document.querySelectorAll('#modes button').forEach((b) => { b.onclick = () => setMode(+b.dataset.m); });
  $('#play').onclick = () => { if (!playing && t >= rec.t1) t = rec.t0; setPlay(!playing); };
  $('#scrub').oninput = (e) => { t = rec.t0 + e.target.value / 10000 * (rec.t1 - rec.t0); setPlay(false); sc.st.lastMerge = rec.at(t).merges; sc.st.snap = true; ui(); };
  $('#speed').onchange = (e) => { speed = +e.target.value; };
  $('#sound').onclick = async () => { const on = await player.toggle(); $('#sound').setAttribute('aria-pressed', on); };
  $('#film').onclick = (e) => { if (film) stopFilm(); else startFilm(e.shiftKey); };
  addEventListener('beforeunload', () => film?.rec?.stop());
  { let down = null; el.addEventListener('pointermove', (e) => { const b = el.getBoundingClientRect(); ptr = down ? null : [e.clientX - b.left, e.clientY - b.top]; if (e.pointerType === 'mouse' && !down) sc.pointer((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height); else sc.pointer(null); });
    el.addEventListener('pointerleave', () => { ptr = null; sc.pointer(null); }); el.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; if (film) stopFilm(); });
    addEventListener('pointerup', (e) => { if (!down) return; const still = Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5; down = null; if (e.target !== el || !still) return; const b = el.getBoundingClientRect(); ptr = [e.clientX - b.left, e.clientY - b.top];
      if (e.pointerType === 'mouse') { if (hover >= 0) window.open(`${repoUrl(rec.meta.repos[rec.commits[hover][4]])}/commit/${rec.commits[hover][5]}`, '_blank', 'noopener'); } }); el.addEventListener('dblclick', () => { if (hover < 0) sc.strikeStar(); }); }
  addEventListener('keydown', (e) => { if (/INPUT|SELECT|BUTTON/.test(e.target.tagName) && e.key === ' ') return; if (e.ctrlKey || e.metaKey || e.altKey) return; const K = { 3: 3, 4: 4, 8: 8, 2: 24, t: 25, T: 25 }[e.key]; if (film && (e.key === 'Escape' || K)) stopFilm(); if (K) setMode(K); else if (e.key === 'm' || e.key === 'M') $('#sound').click(); else if (e.key === 'f' || e.key === 'F') $('#film').click(); else if (e.key === 's' || e.key === 'S') sc.strikeStar(); else if (e.key === ' ') { e.preventDefault(); $('#play').click(); } else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('clean'); });
  new ResizeObserver(() => { sc.resize(); drawHist(); ui(); if (tab === 'loom') showTab('loom'); }).observe(el);
  if (document.fonts) document.fonts.ready.then(() => { drawHist(); mountLabels(); });
  sc.resize(); drawHist(); ui(); say(''); askGitHub();

  let last = performance.now(), hold = 0, slow = 0, q = 0, n = 0, mark = last;
  const STEPS = [() => sc.finish(false), () => { sc.parts.ice.visible = false; }, () => { sc.st.dpr = Math.min(sc.st.dpr, 1.25); sc.resize(); }, () => { sc.st.dpr = 1; sc.resize(); sc.setSparks(0.6); }, () => { sc.st.dpr = 0.75; sc.resize(); sc.setSparks(0.3); }];
  const step = (dt, still) => {
    if (playing && !film) { if (t < rec.t1) t = Math.min(rec.t1, t + dt * speed * (rec.t1 - rec.t0) / REPLAY); else if ((hold += dt) > 14) { hold = 0; t = rec.t0; sc.st.lastMerge = 0; } }
    if (film) filmStep(dt);
    sc.update(dt, t, still); if (!still && !film) sc.glide(dt); player.frame(t, film ? film.rate : playing && t < rec.t1 ? speed * (rec.t1 - rec.t0) / REPLAY : 0, sc.st.mode === 25);
  };
  window.__gobbler = { rec, sc, step, setMode, focus, showTab, set t(v) { t = v; }, get t() { return t; }, ui, drawLabels, still: false, player, startFilm, stopFilm, filmStep, get film() { return film; }, get hover() { return hover; }, get blob() { return film_last; } };
  if (qs.get('still') === '1') { window.__gobbler.still = true; window.__gobbler.ready = true; return; }      // for the test rig: frames on request only
  const loop = async (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; step(calm ? dt * 0.25 : dt); sc.render(); if (film) $('#labels').hidden = true; else { $('#labels').hidden = false; drawLabels(); } if (n % 2 === 0) readPlume();
    if (now - lastUI > 120) { lastUI = now; ui(); }
    n++; if (now - mark > 2500) { const fps = n * 1000 / (now - mark); n = 0; mark = now; slow = fps < 32 && !document.hidden ? slow + 1 : 0; if (slow > 1 && q < STEPS.length) { STEPS[q++](); slow = 0; } }
  };
  sc.renderer.setAnimationLoop(loop); window.__gobbler.ready = true;
}
start().catch((e) => { console.error(e); say('The picture could not start: ' + (e.message || e) + '. A browser with WebGL2 or WebGPU is needed.'); });
