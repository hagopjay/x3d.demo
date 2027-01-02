#!/usr/bin/env python3
"""Build data/*.json for Gobbler Gyroscope v8.5 from git history and committed result files. No model call, no simulation.

    python3 -I source/build_data.py --repos <folder of bare or normal clones> --out data

<folder> holds one clone per repo in REPOS (`git clone --bare --filter=blob:none https://github.com/hagopjay/<repo> <repo>.git`).
Every number written here is a count of commits, file changes, merges or table rows, or is typed in COURTS below with the
file it was read from (the build checks that the quoted figure is still in that file). Author names are used only to leave
outside contributors out; no name or address is written."""
import argparse, collections, hashlib, json, pathlib, re, subprocess

REPOS = ['x3d.gobbler', 'x3d.loom', 'x3d.demo', 'x3d.docs', 'x3d-blender-io', 'x3d_mcp', 'x3d.wgpu', 'x3d.ML', 'x3d.blenderizer', 'x3d.nVidia',
         'x3d.director', 'x3d.xray', 'x3d.unity_io', 'x3d.STEM', 'x3d.dance', 'x3d.accrete', 'x3d.lab', 'x3d.onto', 'x3d.chess', 'x3d.mathslab',
         'x3d.gamelab', 'x3d.music', 'x3d.Mashtots', 'x3d.castle', 'x3d.physics', 'x3d.poc', 'x3d.threejs', 'x3d.babylonjs', 'winter-market',
         'x3d.go', 'x3d.jepa', 'x3d.lean', 'x3dlaws', 'x3dsure', 'x3d.gamedev']
PROJECT = re.compile(r'^(hagopjay|hagsmac|hagop jay tumayan|claude|x3d-xfer|url fetcher|import|x3d\.\w+( kit)?)$', re.I)

# The thirteen flywheels: id, label, ring colour. A commit goes to its repo's wheel; the four shared repos (loom, demo, docs, lab)
# are split by the words in the commit's subject and paths, first match in RULES wins, else the repo's own default.
DOMAINS = [
 ('loom',    'The Loom and its laws',       '#ffcf5a'), ('kernel',  'Validator and blind courts',  '#fff1cf'), ('blender', 'Blender bridge',            '#ff8a3c'),
 ('gpu',     'WebGPU renderers',            '#46d9ff'), ('physics', 'Physics and robotics',        '#ff5d5d'), ('ml',      'World models and ML',       '#b88cff'),
 ('usd',     'OpenUSD and NVIDIA',          '#8fe04a'), ('aec',     'Buildings, globe, heritage',  '#e0a878'), ('proof',   'Ontology, proof, x-ray',    '#7aa2ff'),
 ('net',     'Live networks',               '#2fe0b0'), ('stem',    'Science and mathematics',     '#ff79c8'), ('play',    'Games, music, dance',       '#ff4f9a'),
 ('show',    'Showcase and docs',           '#cfd8e6')]
HOME = {'x3d.gobbler': 'loom', 'x3d.loom': 'loom', 'x3d.demo': 'show', 'x3d.docs': 'show', 'x3d-blender-io': 'blender', 'x3d.blenderizer': 'blender', 'x3d_mcp': 'kernel',
        'x3d.wgpu': 'gpu', 'x3d.threejs': 'gpu', 'x3d.babylonjs': 'gpu', 'x3d.ML': 'ml', 'x3d.lab': 'ml', 'x3d.jepa': 'ml', 'x3d.nVidia': 'usd', 'x3d.xray': 'proof',
        'x3d.onto': 'proof', 'x3d.lean': 'proof', 'x3d.go': 'net', 'x3d.STEM': 'stem', 'x3d.mathslab': 'stem', 'x3d.accrete': 'stem', 'x3d.physics': 'physics',
        'x3d.unity_io': 'play', 'x3d.dance': 'play', 'x3d.chess': 'play', 'x3d.gamelab': 'play', 'x3d.music': 'play', 'x3d.Mashtots': 'play', 'x3d.castle': 'play',
        'x3d.director': 'show', 'x3d.poc': 'show', 'winter-market': 'show', 'x3dlaws': 'kernel', 'x3dsure': 'proof', 'x3d.gamedev': 'play'}
SPLIT = {'x3d.loom', 'x3d.demo', 'x3d.docs', 'x3d.lab'}
RULES = [
 ('usd',     r'\busd|omniverse|simready|nvidia|newton'),
 ('aec',     r'ifc|\bbim\b|geo-?bim|geotil|cesium|heritage|giza|downey|footbridge|truss|tensegrity|structures|engineering|facade|x3d\.geo'),
 ('net',     r'\byjs|x3d\.yjs|\bdis\b|live-dis|wire-lab|relay|collab|tether|capture-3d'),
 ('physics', r'physics|physx|mujoco|rapier|jolt|rigid|urdf|ragdoll|drone|spring-?bone|playcanvas'),
 ('blender', r'blender|cycles|geometry.nodes'),
 ('kernel',  r'fault-court|fault-lab|court-|flywheel|r2r|receipt-to-rule|validator|x3d_mcp|kernel|intent-1|chaos'),
 ('proof',   r'ontolog|shacl|\blean\b|xray|x-ray|hypergraph|provenance|semantic-twin|style-loom|x3d\.style|concept-graph'),
 ('ml',      r'jepa|splat|marble|atlas-bridge|open3d|segment|x3d\.s1|x3d\.brain|brain|dspy|llm|world model|depth'),
 ('gpu',     r'webgpu|wgpu|babylon|three(js|\.js)|\bwgsl|shader|render-oracle|xgpu|pathtrac|viewer-sync|viewer'),
 ('stem',    r'stem|chirp|kerr|photon|collider|\bhep\b|math|manifold|turing|vortex|electron|heart|obrian|consciousness|yantra|mandala|accret|orderbook|futures|x3d\.mol'),
 ('play',    r'chess|dance|platformer|drift|kansei|music|loomsong|mashtots|castle|salon|dynasty|lodge|flop|arcade|winter|gamelab|unity|unreal')]
RULES = [(d, re.compile(p, re.I)) for d, p in RULES]
FIX = re.compile(r'^(merge\b.*\b)?(fix|bugfix|hotfix|repair|correct|harden)|\bfix(es|ed)?\b', re.I)
PRIVATE = re.compile(r'claude\.ai|session_|@[\w.-]+\.\w|/users/|/home/|api[_-]?key|\$\s?\d', re.I)

# Blind courts: planted mistakes caught on a set sealed before the validator was frozen. [name, date, before, after, of, file, text that must be in it]
COURTS = [
 ('Court 3', '2026-11-27', 19, 25, 40, 'flywheel/README.md', ['19 of\n40 and the new one', 'catches 25']),
 ('Court 4', '2026-11-28', 19, 23, 40, 'flywheel/README.md', ['catches 19 of 40 and the\nnew one', 'catches 23']),
 ('Court 5', '2026-11-28', 20, 20, 56, 'flywheel/court-5/RESULTS.md', ['20 of 56 new mistakes. So did the old one'])]
INTENT = {'caught': 43, 'of': 45, 'author_written': 13, 'golden_picture': 24, 'false_alarms': 0, 'legal_files': 96, 'file': 'flywheel/intent-1/RESULTS.md',
          'text': ['| **43** |', '| 24 |', '| 13 |', '0 of 96 legal files']}
R2R = {'files': 2300, 'import_pass': 2264, 'export_pass': 2256, 'rules': 28, 'closed': 27, 'file': 'runs/r2r-weekly-20261128/README.md',
       'text': ['2,264 pass, 36 fail', '2,256 pass, 8 fail', '27 closed, 1 partly closed']}
LEAN = {'theorems': 72, 'list': 'theorems.json', 'file': 'README.md', 'repo': 'x3d.lean', 'text': ['72 theorems, 0 sorry']}

# Lanes: key, name, group, grade on 25 Nov (v6; None = new), grade now, fact, evidence paths (checked)
LANES = [
 ('LAWS', 'Laws of the picture', 'gate', None, 'built', '106 X3D laws, 69 of them resting on a Lean theorem; the breaks they found in three of our engines are mended', ['x3dlaws:README.md', 'x3dlaws:FINDINGS.md']),
 ('BEAT', 'Laws of behaviour', 'gate', None, 'built', '58 laws of what happens over time, played on a clock the test holds', ['x3dlaws:BEHAVIOUR.md']),
 ('COURT', 'One court for every scene', 'gate', None, 'built', 'words, numbers and photographs give one verdict; a missing witness counts as unknown', ['x3dsure:COURT.md', 'x3dsure:README.md']),
 ('MEET', 'The meeting place', 'bridge', None, 'built', 'USD, glTF, ROS and IFC files in one X3D scene; all 68 come back byte for byte', ['x3dlaws:MEETING.md']),
 ('DANCE', 'Dancers that listen', 'hands', None, 'built', 'two HAnim bodies that hear music, keep time with each other and are written back as X3D', ['x3d.dance:README.md']),
 ('GAMES', 'Game rooms', 'hands', None, 'live', 'seven playable projects with their sources, on a public page', ['x3d.gamedev:README.md']),
 ('LOOP', 'The loop that runs itself', 'memory', None, 'touched', 'in a simulated day it admitted 35 of 35 signals and drafted 35 lessons; none has been reused', ['x3d.gobbler:flyte/DESIGN.md']),
 ('URDF', 'Robotics: URDF, MJCF, ROS 2', 'bridge', 'touched', 'built', 'URDF to X3D, held to MuJoCo forward kinematics; ROS 2 recordings replayed', ['x3d.loom:x3d.physics/urdf-bridge/README.md']),
 ('PHYS', 'Physics engines', 'bridge', 'built', 'built', 'one scene for seven engine setups, held to five cases with exact answers; 70 runs, all repeated to the last bit', ['x3d.loom:x3d.physics/forge/README.md', 'x3d.loom:PHYSICS-PLAYBOOK.md', 'x3d.nVidia:newton/README.md']),
 ('AEC', 'Buildings through IFC', 'bridge', 'planned', 'built', 'IFC sites on the Cesium globe, and a tower whose revisions carry exact change masks', ['x3d.demo:docs/demos/geo-bim/v4/README.md', 'x3d.loom:x3d.engineering/ifc-revisions/README.md']),
 ('SCIVIS', 'Scientific pictures', 'bridge', None, 'built', 'nine pieces of science from Blender to X3D and back, each with its checks', ['x3d.STEM:scivis/README.md']),
 ('ARSENAL', 'Blender arsenal', 'hands', None, 'built', 'a library, a studio and an MCP server that carry new Blender features into X3D 4', ['x3d-blender-io:arsenal/README.md']),
 ('GLOBE', 'Cesium and 3D Tiles', 'bridge', None, 'built', 'one IFC studio placed by X3D GeoLocation and by 3D Tiles', ['x3d.loom:x3d.geo/cesium-leg/README.md', 'x3d.demo:docs/demos/geotiling/v1/tiles3d_to_x3d.py']),
 ('USD', 'OpenUSD', 'bridge', 'touched', 'built', 'a measured X3D to USD mapping with a conformance pack', ['x3d.nVidia:docs/X3D-USD-MAPPING.md', 'x3d.nVidia:conformance/cases.json']),
 ('OMNI', 'Omniverse and SimReady', 'bridge', 'envisioned', 'touched', 'the Asset Validator and SimReady rules were run on real exports; no Omniverse app frame yet', ['x3d.nVidia:q12/receipts/physics-usdcore-omniverse-20261126.json']),
 ('glTF', 'Loom for glTF', 'bridge', 'built', 'built', 'X3D semantics carried in glTF, and behaviour exported to KHR_interactivity', ['x3d.loom:formats/gltf/SPEC.md', 'x3d.loom:x3d.export/README.md']),
 ('SPLAT', 'Gaussian splats, four standards', 'bridge', None, 'built', 'one cloud through PLY, X3D 4.1, USD and glTF; X_ITE frames within 1 of 255', ['x3d.nVidia:src/x3dnv/splats.py', 'x3d.wgpu:crates/x3d-render/src/splats.rs']),
 ('DIS', 'Live DIS over WebSocket', 'bridge', None, 'built', 'a Go gateway feeds IEEE 1278.1 traffic to the Rust renderer in a browser', ['x3d.go:dis/codec.go', 'x3d.wgpu:crates/x3d-render/src/disnet.rs']),
 ('YJS', 'Many hands, one scene', 'bridge', None, 'built', 'shared X3D editing over Yjs with a durable relay', ['x3d.loom:x3d.yjs/README.md', 'x3d.go:README.md']),
 ('BONSAI', 'Bonsai (Blender BIM)', 'bridge', 'envisioned', 'touched', 'named in the IFC loop notes; no receipt of a Bonsai run on this board', ['x3d.loom:x3d.engineering/ifc-loop/README.md']),
 ('XRAY', 'Binaries as cities', 'structure', 'built', 'built', 'binaries, code and captures as scenes, traceable to bytes', ['x3d.loom:LEARNINGS-xray-binary.md']),
 ('ONTO', 'Ontology', 'structure', 'built', 'built', 'ontology cross-validation in the validator; SHACL shapes for style', ['x3d_mcp:evaluation/cross_validate_ontology.py', 'x3d.loom:x3d.style/vocab/xst.shapes.ttl']),
 ('BLENDER', 'Blender X3D I/O', 'structure', 'built', 'built', '2,264 of 2,300 real files import cleanly on add-on 2.9.0', ['x3d-blender-io:source/blender_manifest.toml', 'x3d.loom:runs/r2r-weekly-20261128/README.md']),
 ('LOSS', 'Loss tables', 'structure', None, 'built', 'one schema for what each bridge carries, approximates, clamps or drops', ['x3d.loom:loss-tables/README.md']),
 ('VALID', 'Validator (x3d_mcp)', 'gate', 'built', 'built', 'data, USD and plays-wrong checks added since v6', ['x3d_mcp:src/x3d_mcp/validation/plays_checks.py', 'x3d_mcp:src/x3d_mcp/validation/usd_checks.py']),
 ('COURT', 'Blind courts', 'gate', None, 'built', 'sealed fault sets by blind authors; three held-out scores published, one of them no gain', ['x3d.loom:flywheel/court-5/RESULTS.md']),
 ('LEAN', 'Lean proofs', 'gate', None, 'built', '72 machine-checked theorems about X3D', ['x3d.lean:theorems.json']),
 ('CHAOS', 'Hostile files', 'gate', 'built', 'built', 'four chaos rounds, and fuzzers in the Rust renderer', ['x3d.loom:LEARNINGS-chaos-round-4-20261128.md', 'x3d-blender-io:tools/chaos/hostile.py']),
 ('INJECT', 'Injection through 3D files', 'gate', 'planned', 'touched', 'a scene description that carries none of the scene\'s own text, with one injection fixture', ['x3d_mcp:tests/fixtures/scene_brief/injection_scene.x3d']),
 ('ASSAY', 'The Assayer', 'gate', 'live', 'touched', 'ran only in the recorded simulation days, so its v6 grade "live" is withdrawn', ['x3d.gobbler:flyte/gobbler_flyte/organs/assayer.py']),
 ('DSPy', 'DSPy and GEPA', 'gate', 'touched', 'touched', 'sweep and pilots done; the rule proposer is not switched on', ['x3d.loom:DSPY-SWEEP-2026-11-18.md']),
 ('LOOM', 'x3d.loom, the memory', 'memory', 'live', 'live', 'every lane folds its lessons back here; counted on this page', ['x3d.loom:LOOM-v1.md']),
 ('R2R', 'Receipt to rule', 'memory', 'built', 'built', '27 of 28 rules closed when asked again of add-on 2.9.0', ['x3d.loom:runs/r2r-weekly-20261128/README.md']),
 ('MCP', 'MCP servers', 'memory', 'touched', 'built', 'the validator, the Go linter and the DIS gateway answer over MCP; the Loom itself does not yet', ['x3d_mcp:src/server.py', 'x3d.go:README.md']),
 ('RAG', 'Graph RAG over the Loom', 'memory', 'planned', 'planned', 'agent memory module exists; retrieval over the Loom is not built', ['x3d.gobbler:flyte/gobbler_flyte/memory.py']),
 ('JEPA', 'World models', 'eyes', None, 'built', 'an X3D scene trains and grades an action-conditioned JEPA', ['x3d.jepa:poc/crossing/results.json']),
 ('VISION', 'Vision and picture judges', 'eyes', 'touched', 'built', 'change masks from IFC revisions and render passes for vision models', ['x3d.loom:x3d.engineering/ifc-revisions/change_dataset.py']),
 ('RENDER', 'Render oracle', 'eyes', 'built', 'built', 'one scene, many engines, compared; a CPU-only C++ engine joined on 22 Dec', ['x3d.loom:LEARNINGS-render-oracle.md', 'x3d.loom:.github/workflows/viewer-drift.yml']),
 ('VIEWERS', 'Three viewers, one source', 'eyes', None, 'live', 'three.js and Babylon.js viewers extracted from the Loom, with a scheduled drift check', ['x3d.loom:.github/workflows/viewer-drift.yml', 'x3d.loom:viewer-sync/README.md']),
 ('XR', 'XR and headsets', 'eyes', 'touched', 'touched', 'the lodge scene; no headset frame time recorded', ['x3d.loom:LEARNINGS-masonic-lodge-xr.md']),
 ('GRAPH', 'The Gobbler graph', 'hands', 'live', 'built', 'code and tests are public; its only recorded runs are simulated days, so "live" is withdrawn', ['x3d.gobbler:flyte/gobbler_flyte/gobbler.py']),
 ('HAIKU', 'Haiku weaver', 'hands', 'touched', 'touched', 'simulated in every recorded run', ['x3d.gobbler:flyte/gobbler_flyte/gobbler.py']),
 ('NVIDIA', 'NVIDIA build APIs', 'hands', 'envisioned', 'touched', 'a key-safe client and a probe notebook', ['x3d.nVidia:src/x3dnv/nim.py']),
 ('SKILLS', 'Agent skills', 'hands', 'envisioned', 'envisioned', 'no skill files in the public repos', []),
 ('DEVTOOLS', 'Chrome DevTools MCP', 'hands', 'envisioned', 'envisioned', 'pages are checked by scripted Chromium; the MCP is not wired', []),
]
GRADES = ['envisioned', 'planned', 'touched', 'built', 'live']

def git(repo, *a): return subprocess.run(['git', '-C', str(repo), *a], capture_output=True, text=True, check=True).stdout
def where(root, n):
    for p in (root / f'{n}.git', root / n):
        if p.exists(): return p
    raise SystemExit(f'missing clone: {n}')
def show(root, repo, path): return git(where(root, repo), 'show', f'HEAD:{path}')
def need(root, repo, path, texts):
    body = show(root, repo, path)
    for t in texts:
        if t not in body: raise SystemExit(f'{repo}:{path} no longer says {t!r}')

def domain(repo, subject, paths):
    if repo not in SPLIT: return HOME[repo]
    for text in (subject, ' '.join(sorted({'/'.join(p.split('/')[:4]) for p in paths[:400]}))):
        for d, rx in RULES:
            if rx.search(text): return d
        if repo == 'x3d.loom' and re.search(r'LOOM-v1|kit/', text): return 'loom'
    return HOME[repo]

NAMED = re.compile(r'(?<![\w./-])(?:hagopjay/)?(x3d[._-][a-z0-9]+(?:[-_.][a-z0-9]+)*|winter-market|x3dlaws|x3dsure)', re.I)
def named(root, trees):
    """[time, wheel of the commit, wheel of the named repo, repo, named repo, sha]: a commit whose message names another repo of the record.
    A name that is also a file or folder inside the commit's own repo is not counted, because there it most likely means the folder."""
    low = {n.lower(): i for i, n in enumerate(REPOS)}; ids = [d[0] for d in DOMAINS]; rows, folders = [], 0
    for ri, repo in enumerate(REPOS):
        g = where(root, repo); parts = {c.lower() for p in trees(repo) for c in p.split('/')}
        raw = git(g, 'log', '--no-merges', '--name-only', '--format=%x01%h%x02%ct%x02%an%x02%s%x02%b%x03')
        for block in raw.split('\x01')[1:]:
            head, files = block.split('\x03', 1); sha, t, who, subj, body = head.split('\x02', 4)
            if not PROJECT.match(who): continue
            hit = set()
            for m in NAMED.findall(subj + '\n' + body):
                n = m.lower().rstrip('.')
                while n and n not in low and re.search(r'[-_.][^-_.]*$', n): n = re.sub(r'[-_.][^-_.]*$', '', n)      # "x3d.wgpu-based" names x3d.wgpu
                if n in low and low[n] != ri: hit.add(n)
            for n in sorted(hit):
                if n in parts: folders += 1; continue
                rows.append([int(t), ids.index(domain(repo, subj, [f for f in files.split('\n') if f])), ids.index(HOME[REPOS[low[n]]]), ri, low[n], sha[:7]])
    return sorted(rows), folders

def loom_rows(text):
    def rows(a, b):
        ls = text.splitlines()
        i = next((k for k, l in enumerate(ls) if l.startswith(a)), None)
        if i is None: return set()
        j = next((k for k in range(i + 1, len(ls)) if ls[k].startswith(b)), len(ls))
        return {int(m.group(1)) for l in ls[i:j] if (m := re.match(r'^\|\s*(\d+)\s*\|', l))}
    return len(rows('## 3. ', '## 4. ')), len(rows('## 8. ', '## 9. '))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--repos', required=True); ap.add_argument('--out', required=True); a = ap.parse_args()
    root, out = pathlib.Path(a.repos), pathlib.Path(a.out); out.mkdir(exist_ok=True, parents=True)
    ids = [d[0] for d in DOMAINS]; commits, merges, outside, heads, hidden = [], [], 0, {}, 0
    for ri, repo in enumerate(REPOS):
        g = where(root, repo); heads[repo] = git(g, 'rev-parse', '--short=7', 'HEAD').strip()
        raw = git(g, 'log', '--no-merges', '--name-only', '--format=%x01%h%x02%ct%x02%an%x02%s')
        paths_of = {}
        for block in raw.split('\x01')[1:]:
            head, *files = block.split('\n'); sha, t, who, subj = head.split('\x02', 3); files = [f for f in files if f]
            if not PROJECT.match(who): outside += 1; continue
            d = domain(repo, subj, files); paths_of[sha] = d
            if PRIVATE.search(subj): subj = ''; hidden += 1
            commits.append([int(t), ids.index(d), len(files), 1 if FIX.search(subj) else 0, ri, sha[:7], re.sub(r'\s+', ' ', subj)[:96]])
            m = re.search(r'\(#(\d+)\)\s*$', subj)
            if m: merges.append([int(t), ids.index(d), ri, int(m.group(1)), -1])
        for line in git(g, 'log', '--merges', '--format=%h%x02%ct%x02%P%x02%s').splitlines():
            sha, t, parents, subj = line.split('\x02', 3); m = re.match(r'Merge pull request #(\d+) from ([\w-]+)/', subj)
            if not m: continue
            ps = parents.split(); br = git(g, 'log', '--no-merges', '--format=%h %at %an', f'{ps[0]}..{ps[1]}').splitlines()[:200]
            br = [b.split(' ', 2) for b in br]; own = [b for b in br if PROJECT.match(b[2])]
            if not own: outside += 1; continue
            votes = collections.Counter(paths_of.get(b[0], HOME[repo]) for b in own); first = min(int(b[1]) for b in own)
            lead = round((int(t) - first) / 3600, 2)
            merges.append([int(t), ids.index(votes.most_common(1)[0][0]), ri, int(m.group(1)), lead if lead >= 0 else -1])
    commits.sort(); merges.sort()
    # the Loom's own growth: rows in the laws and failure-mode tables at the last commit of each day
    loom = where(root, 'x3d.loom'); days = {}
    for l in git(loom, 'log', '--first-parent', '--format=%h %cs', '--', 'LOOM-v1.md').splitlines():
        sha, day = l.split(); days.setdefault(day, sha)
    growth = [[d, *loom_rows(git(loom, 'show', f'{s}:LOOM-v1.md'))] for d, s in sorted(days.items())]
    ledger = [json.loads(l) for l in show(root, 'x3d.loom', 'flywheel/LEDGER.jsonl').splitlines() if l.strip()]
    turns = [{'date': r['date'], 'fault_court': [r['fault_court']['caught'], r['fault_court']['stateable']], 'gltf': [r['gltf_parity']['covered'], r['gltf_parity']['stateable']],
              'usd': [r['usd_parity']['covered'], r['usd_parity']['stateable']] if r.get('usd_parity') else None} for r in ledger]
    for c in COURTS: need(root, 'x3d.loom', c[5], c[6])
    need(root, 'x3d.loom', INTENT['file'], INTENT['text']); need(root, 'x3d.loom', R2R['file'], R2R['text']); need(root, LEAN['repo'], LEAN['file'], LEAN['text'])
    theorems = [x['name'] for x in json.loads(show(root, LEAN['repo'], LEAN['list'])) if x['status'] == 'proved']
    if len(theorems) != LEAN['theorems']: raise SystemExit(f'x3d.lean lists {len(theorems)} proved theorems')
    lean_day = int(git(where(root, LEAN['repo']), 'log', '-1', '--format=%ct', '--', LEAN['list']))
    lanes = []
    trees = {}
    def tree(r):
        if r not in trees: trees[r] = set(git(where(root, r), 'ls-tree', '-r', '--name-only', 'HEAD').splitlines())
        return trees[r]
    links, folders = named(root, tree)
    for k, name, group, was, now, fact, ev in LANES:
        for e in ev:
            r, p = e.split(':', 1)
            if p not in tree(r): raise SystemExit(f'lane {k}: evidence missing: {e}')
        if now not in ('envisioned',) and not ev: raise SystemExit(f'lane {k}: no evidence')
        lanes.append(dict(k=k, name=name, group=group, was=was, now=now, fact=fact, evidence=ev))
    strip = lambda d: {k: v for k, v in d.items() if k != 'text'}
    meta = {'schema': 'gobbler.gyroscope/8.5', 'from': commits[0][0], 'to': commits[-1][0], 'repos': REPOS, 'heads': heads,
            'domains': [dict(id=i, name=n, color=c) for i, n, c in DOMAINS], 'left_out': {'outside_commits_or_merges': outside, 'subjects_hidden': hidden, 'names_that_are_folders': folders},
            'growth': growth, 'turns': turns, 'courts': [dict(name=c[0], date=c[1], before=c[2], after=c[3], of=c[4], file=c[5]) for c in COURTS],
            'intent': strip(INTENT), 'r2r': strip(R2R), 'lean': {**strip(LEAN), 'since': lean_day, 'names': theorems}, 'lanes': lanes}
    rows = '[\n' + ',\n'.join(json.dumps(c, ensure_ascii=False, separators=(',', ':')) for c in commits) + '\n]\n'
    mrows = '[\n' + ',\n'.join(json.dumps(c, separators=(',', ':')) for c in merges) + '\n]\n'
    lrows = '[\n' + ',\n'.join(json.dumps(c, separators=(',', ':')) for c in links) + '\n]\n'; (out / 'links.json').write_text(lrows)
    meta['sha256'] = {'links.json': hashlib.sha256(lrows.encode()).hexdigest(), 'commits.json': hashlib.sha256(rows.encode()).hexdigest(), 'merges.json': hashlib.sha256(mrows.encode()).hexdigest()}
    (out / 'commits.json').write_text(rows); (out / 'merges.json').write_text(mrows); (out / 'meta.json').write_text(json.dumps(meta, indent=1, ensure_ascii=False) + '\n')
    by = collections.Counter(c[1] for c in commits); f = collections.Counter()
    for c in commits: f[c[1]] += c[2]
    mb = collections.Counter(m[1] for m in merges)
    for i, d in enumerate(ids): print(f'{d:8} commits {by[i]:5} files {f[i]:6} merges {mb[i]:4}')
    print('links', len(links), 'between wheels', sum(l[1] != l[2] for l in links), 'folder names skipped', folders)
    print('commits', len(commits), 'files', sum(f.values()), 'merges', len(merges), 'outside', outside, 'hidden', hidden, 'growth', growth[-1])

if __name__ == '__main__': main()
