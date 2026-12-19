#!/usr/bin/env python3
"""Write v4/index.html from v3/index.html: v3's page with v4's site list, a revision slider and two colour modes.

  python3 tools/make_page.py ../v3/index.html index.html

Every replacement must match exactly once (or the stated count), so a change to v3 fails loudly here.
"""
import sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src).read()
def rep(a, b, n=1):
    global s
    c = s.count(a)
    assert c == n, (c, a[:80])
    s = s.replace(a, b)
rep('<title>Geo-BIM v3: three IFC sites on the Cesium globe, with enriched IFC data, a 4D programme and a three.js / xgpu / X3D studio</title>',
    '<title>Geo-BIM v4: a tower on the Drillfield through seven IFC revisions, with the v3 sites, on the Cesium globe</title>')
rep('<h1>Geo-BIM v3</h1>', '<h1>Geo-BIM v4</h1>')
# v4 keeps only its own site data; everything else is v3's, reused in place
rep("'data/ground/", "'../v3/data/ground/", s.count("'data/ground/"))
rep("'data/receipts/", "'../v3/data/receipts/", s.count("'data/receipts/"))
rep("from './app/three-studio.js'", "from '../v3/app/three-studio.js'")
rep("import('./app/xgpu-studio.js')", "import('../v3/app/xgpu-studio.js')")
rep("const base = `data/sites/${s.id}/`;", "const base = s.base;  // v4: the tower here, the v3 sites from ../v3")
rep('href="data/sites/${s.id}/${s.id}-', 'href="${s.base}${s.id}-')
rep("const SITE_PIN = { confluence: '#ff5a5a', house: '#58d6ff', bridge: '#b78bff' };",
    "const SITE_PIN = { tower: '#ffd166', confluence: '#ff5a5a', house: '#58d6ff', bridge: '#b78bff' };")
# ---- markup: the revision row and two colour modes
rep('<button data-m="carbon">Carbon</button><button data-m="cost">Cost</button></div>\n  <div id="legend"></div><div id="legendL"></div>',
    '<button data-m="carbon">Carbon</button><button data-m="cost">Cost</button><button data-m="change" title="What the revision on the slider changed, from the IFC diff">Change</button><button data-m="built" title="DT_Status at the revision on the slider">Built</button></div>\n  <div id="legend"></div><div id="legendL"></div>\n'
    '  <div id="revBox" style="display:none;margin-top:8px">\n'
    '    <div class="row" style="display:flex;gap:6px;align-items:center"><button id="revPlay">▶ Revisions</button><input type="range" id="revT" min="0" max="6" step="1" value="6" style="flex:1"><small id="revL" style="font:11px var(--mono);color:var(--acc)"></small></div>\n'
    '    <div id="revInfo" class="note" style="margin:2px 0 4px"></div>\n'
    '    <div id="revClash" style="font:11px var(--mono)"></div>\n'
    '  </div>')
# ---- colours for the two new modes
rep("const PROG = { built: '#5fd39a', going: '#ffb547', planned: '#46506a' };",
    "const PROG = { built: '#5fd39a', going: '#ffb547', planned: '#46506a' };\n"
    "// v4: change at the revision on the slider (the same classes as x3d.loom's change-detection masks)\n"
    "const CHG = { 1: '#3cc85a', 3: '#f0b428', 4: '#3c82f0', same: '#59606e', other: '#59606e' };\n"
    "const isRevSite = site => !!site?.sum?.revisions;\n"
    "const inRev = (e, k) => e.revFrom <= k && e.revTo >= k;")
rep("  if (mode === 'progress') return e.endDay <= state.day ? PROG.built : e.startDay <= state.day ? PROG.going : PROG.planned;\n",
    "  if (mode === 'progress') return e.endDay <= state.day ? PROG.built : e.startDay <= state.day ? PROG.going : PROG.planned;\n"
    "  if (mode === 'change') return !isRevSite(site) ? CHG.other : e.revFrom === state.rev && e.change > 0 ? CHG[e.change] : CHG.same;\n"
    "  if (mode === 'built') return !isRevSite(site) ? CHG.other : e.installedFrom <= state.rev ? PROG.built\n"
    "    : e.buildingFrom <= state.rev ? PROG.going : PROG.planned;\n")
rep("""  if (mode !== 'natural') cond.push(['true', "color('#ffffff')"]);
  const parts = mode === 'progress' ? [] : [`\\${startDay} <= ${day}`];""",
"""  else if (mode === 'change' || mode === 'built') {
    const k = state.rev;
    if (!isRevSite(site)) cond.push(['true', `color('${CHG.other}')`]);
    else if (mode === 'change') for (const c of [1, 3, 4]) cond.push([`\\${revFrom} === ${k} && \\${change} === ${c}`, `color('${CHG[c]}')`]);
    else cond.push([`\\${installedFrom} <= ${k}`, `color('${PROG.built}')`],
                   [`\\${buildingFrom} <= ${k}`, `color('${PROG.going}')`], ['true', `color('${PROG.planned}')`]);
    cond.push(['true', `color('${CHG.same}')`]);
  }
  if (mode !== 'natural') cond.push(['true', "color('#ffffff')"]);
  // v4: a site with revisions shows the element versions standing in the revision on the slider, not a date
  const parts = isRevSite(site) ? [`\\${revFrom} <= ${state.rev}`, `\\${revTo} >= ${state.rev}`, ...(mode === 'built' ? [`\\${buildingFrom} <= ${state.rev}`] : [])]
    : mode === 'progress' ? [] : [`\\${startDay} <= ${day}`];""")
rep("    if (mode !== 'progress' && e.startDay > state.day) st.hide = true;",
    "    if (isRevSite(site) ? !inRev(e, state.rev) || (mode === 'built' && e.buildingFrom > state.rev) : mode !== 'progress' && e.startDay > state.day) st.hide = true;")
rep("t.setElementStates(m, { data: ['phase', 'progress', 'carbon', 'cost'].includes(mode) });",
    "t.setElementStates(m, { data: ['phase', 'progress', 'carbon', 'cost', 'change', 'built'].includes(mode) });")
rep("  else if (mode === 'progress') { cols = [PROG.planned, PROG.going, PROG.built]; lo = 'planned'; hi = 'built'; }\n",
    "  else if (mode === 'progress') { cols = [PROG.planned, PROG.going, PROG.built]; lo = 'planned'; hi = 'built'; }\n"
    "  else if (mode === 'built') { cols = [PROG.going, PROG.built]; lo = 'under construction'; hi = 'installed (the rest not yet on site)'; }\n"
    "  else if (mode === 'change') { cols = [CHG.same, CHG[1], CHG[3], CHG[4]]; lo = 'unchanged'; hi = 'added · geometry · appearance'; }\n")
# ---- the revision slider
rep("// ------------------------------------------------------------------ 4D: the date slider drives both engines",
"""// ------------------------------------------------------------------ v4: the revision slider (sites that carry revisions)
state.rev = 6;
function setRev(k) {
  const site = activeSite(); if (!isRevSite(site)) return;
  const revs = site.sum.revisions; k = Math.max(0, Math.min(revs.length - 1, k));
  state.rev = k; $('#revT').max = revs.length - 1; $('#revT').value = k;
  const r = revs[k], n = site.index.elements.filter(e => inRev(e, k) && e.ifcClass !== 'IfcSpace').length;
  $('#revL').textContent = `${r.id} · ${r.date}`;
  const counts = Object.entries(r.counts || {}).map(([a, b]) => `${a} ${b}`).join(', ') || 'first issue';
  $('#revInfo').innerHTML = `<b>${esc(r.title)}</b> · ${n} elements shown<br>` +
    (r.orders.length ? r.orders.map(o => `<span class="dim">${esc(o.id)}</span> ${esc(o.summary)}`).join('<br>') : '<span class="dim">no change orders</span>') +
    `<br><span class="dim">IFC diff</span> ${esc(counts)}`;
  const cl = site.graph.clashes.filter(c => c.revFrom <= k && c.revTo >= k);
  $('#revClash').innerHTML = cl.length
    ? `<div style="color:#ff7a7a;margin-bottom:2px">${cl.length} clashes in ${r.id} (ifcclash, 2 mm)</div>` +
      cl.slice(0, 12).map(c => `<div><a href="#" data-g="${esc(c.a)}">${esc(c.aName)}</a> × <a href="#" data-g="${esc(c.b)}">${esc(c.bName)}</a></div>`).join('') +
      (cl.length > 12 ? `<div class="dim">and ${cl.length - 12} more</div>` : '')
    : `<span class="dim">no clashes in ${r.id}</span>`;
  for (const a of document.querySelectorAll('#revClash a')) a.onclick = ev => { ev.preventDefault(); select(a.dataset.g); };
  if (state.sel && !inRev(state.byGid.get(state.sel) || { revFrom: -1, revTo: -1 }, k)) state.sel = null;
  restyle();
}
let revTimer = null;
function playRevs() {
  if (revTimer) { clearInterval(revTimer); revTimer = null; $('#revPlay').textContent = '▶ Revisions'; return; }
  $('#revPlay').textContent = '■ Stop';
  if (state.rev >= +$('#revT').max) setRev(0);
  revTimer = setInterval(() => { if (state.rev >= +$('#revT').max) return playRevs(); setRev(state.rev + 1); }, 1400);
}

// ------------------------------------------------------------------ 4D: the date slider drives both engines""")
rep("""  $('#inspector').textContent = 'Click the building in either view.';
  restyle();""",
"""  $('#inspector').textContent = 'Click the building in either view.';
  $('#revBox').style.display = isRevSite(site) ? '' : 'none';
  if (isRevSite(site)) setRev(state.rev);
  restyle();""")
rep("$('#dayPlay').onclick = playDays;",
    "$('#dayPlay').onclick = playDays;\n$('#revT').oninput = e => setRev(+e.target.value);\n$('#revPlay').onclick = playRevs;")
rep("activeSite, setOpenGround, applyStates, showRun, colorOf, heatBins };",
    "activeSite, setOpenGround, applyStates, showRun, colorOf, heatBins, setRev };")
rep("get('site') || 'confluence'))", "get('site') || 'tower'))")
rep("    frame(state.ifc, 70);\n", "    frame(state.ifc, Math.max(70, state.ifc.boundingSphere.radius * 3.2));\n")
open(dst, 'w').write(s)
print('ok', len(s))
