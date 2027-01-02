#!/usr/bin/env python3
"""The node coverage board: one script from the measurements to the page.

  python atlas.py collect [--local DIR]   read the measurements from GitHub (or from clones in DIR) and write ../data.json
  python atlas.py sheet RUN               put the pictures of a scenes-260 run together as ../img/sheet.jpg (needs Pillow)
  python atlas.py build [--check]         write ../index.html from ../data.json; --check only says whether it is up to date
  python atlas.py fresh [--local DIR]     exit 1 when the measurements on GitHub are newer than ../data.json, and name the nodes that moved

Standard library only, except `sheet`. Nothing is typed in by hand: every number on the page is counted from data.json, and data.json
holds the address and the SHA-256 of each file that it was read from. To measure again, run x3d.render-oracle/tools/scenes260_all.sh in x3d.loom."""
import collections, hashlib, html, json, os, re, sys, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); V = os.path.dirname(HERE); DATA, PAGE = V + '/data.json', V + '/index.html'
RAW, O = 'https://raw.githubusercontent.com/hagopjay/{}/main/{}', 'x3d.render-oracle/'
ENGINES = [('three', 'three.js'), ('babylon', 'Babylon.js'), ('wgpu', 'x3d.wgpu'), ('x3dcpp', 'x3d-cpp')]
GRADES = {'AGREE': 'match', 'NEAR': 'close', 'FAR': 'differs', 'BLANK': 'empty', 'no render': 'none'}

class Source:
    def __init__(s, local=None): s.local, s.seen = local, {}
    def text(s, repo, path):
        url = RAW.format(repo, path)
        b = open(f'{s.local}/{repo}/{path}', 'rb').read() if s.local else urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'coverage-board'}), timeout=30).read()
        s.seen[f'{repo}/{path}'] = hashlib.sha256(b).hexdigest(); return b.decode('utf8')
    def json(s, repo, path): return json.loads(s.text(repo, path))

def collect(src):
    idx = src.json('x3d.loom', O + 'scenes-260/index.json'); run = O + 'results/' + src.text('x3d.loom', O + 'results/scenes260-latest.txt').strip() + '/'
    G = src.json('x3d.loom', run + 'grades.json'); W = src.json('x3d.loom', run + 'wgpu-coverage.json')['nodes']; ver = src.json('x3d.loom', run + 'versions.json')
    T = src.json('x3d.loom', 'x3d.threejs/bridge/NODES.json')['nodes']; B = src.json('x3d.loom', 'x3d.webgpu/bridge/NODES.json')['nodes']
    M = src.json('x3d-blender-io', 'tools/node_board_measured.json')['nodes']; F = src.json('x3d-blender-io', 'tools/node_board_frequency.json')['files_with']
    cpp = {}   # x3d-cpp has its own, older run: the last column of its table
    for l in src.text('x3d.loom', O + 'results/2026-12-22-x3dcpp/table-nodes.md').split('\n'):
        c = [x.strip(' *') for x in l.strip('| ').split('|')]
        if len(c) == 6 and c[0] in idx and re.match('AGREE|NEAR|FAR|BLANK', c[5]): g = c[5].split(); cpp[c[0]] = [GRADES[g[0]], float(g[1])]
    N = []
    for n in sorted(idx, key=lambda n: (idx[n]['component'], idx[n]['level'], n)):
        i, see = idx[n], idx[n]['kind'] == 'visible'; r = dict(n=n, c=i['component'], l=i['level'], files=F.get(n, 0), see=see)
        if see:
            g = G[n]; r['g'] = {e: [GRADES[g[e]['grade']]] + ([g[e]['mae_obj']] if 'mae_obj' in g[e] else []) for e in ('three', 'babylon', 'wgpu') if e in g}
            if n in cpp: r['g']['x3dcpp'] = cpp[n]
        r |= dict(t=T[n]['three'], b=B[n]['status'], w=[W[n]['static'], W[n]['observed']], br=M[n]['read'], bw=M[n]['written']); N.append(r)
    return dict(versions=ver, sources=src.seen, nodes=N)

def counts(N): return {e: collections.Counter(r['g'][e][0] for r in N if r['see'] and e in r['g']) for e, _ in ENGINES}
def work(N):
    """Nodes to look at next. ours: one of our engines differs while another engine draws what X_ITE draws, so the scene is readable and the fault is likely ours.
    open: no engine draws what X_ITE draws, so read the standard first."""
    ours, open_ = [], []
    for r in N:
        if not r['see']: continue
        g = {e: v[0] for e, v in r['g'].items()}; bad = [e for e in ('three', 'babylon', 'wgpu') if g.get(e) in ('differs', 'none')]
        if not bad or 'empty' in g.values(): continue
        (ours if 'match' in g.values() or 'close' in g.values() else open_).append((r, bad))
    k = lambda x: (-len(x[1]), -x[0]['files'], x[0]['n']); return sorted(ours, key=k), sorted(open_, key=k)

E_ = html.escape
def page(D):
    N = D['nodes']; C = counts(N); see = [r for r in N if r['see']]; v = D['versions']; ours, open_ = work(N); rest = [r for r in N if not r['see']]; X = {r['n']: i for i, r in enumerate(see)}
    tip = lambda r, e: f"{r['n']}: {r['g'][e][0]}" + (f", {r['g'][e][1]:g}" if len(r['g'][e]) > 1 else '')
    order = {'match': 0, 'empty': 1, 'close': 2, 'differs': 3, 'none': 4}
    wall = ''
    for e, name in ENGINES:
        rs = sorted((r for r in see if e in r['g']), key=lambda r: (order[r['g'][e][0]], r['g'][e][1] if len(r['g'][e]) > 1 else 999, r['n']))
        wall += f'<div class="eng"><h3>{name}</h3><p><b>{C[e]["match"]}</b> match · {C[e]["close"]} close · {C[e]["differs"]} differ' + (f' · {C[e]["none"]} no picture' if C[e]['none'] else '') + '</p><div class="cells">' + ''.join(f'<a href="#n-{r["n"]}" class="{r["g"][e][0]}" title="{E_(tip(r, e))}"></a>' for r in rs) + '</div></div>'
    nm = dict(ENGINES)
    def li(L): return ''.join(f'<li><a href="#n-{r["n"]}">{r["n"]}</a> <span>{", ".join(nm[e] for e in bad)}</span></li>' for r, bad in L)
    def cell(r, e):
        if not r['see']: return ''
        g = r['g'].get(e)
        if not g: return '<td></td>'
        return f'<td class="{g[0]}"><i></i>{g[0]}' + (f' <small>{g[1]:.1f}</small>' if len(g) > 1 and g[0] in ('close', 'differs') else '') + '</td>'
    TT = {'drawn': 'pictures in step with X_ITE', 'reader-checked': 'read and checked', 'reader': 'read', 'upstream': 'waits for X_ITE'}; BT = {'bridged': 'done', 'gap': 'done, part missing', 'base': 'from the base'}
    WT = {'loaded': 'loaded', 'approximated': 'simplified', 'ignored': 'only in a live window', 'skipped': 'skipped'}
    rows = ''; comp = None; byc = collections.OrderedDict()
    for r in N: byc.setdefault(r['c'], []).append(r)
    for c, rs in byc.items():
        rows += f'<tbody><tr class="comp"><th colspan="6" scope="rowgroup">{E_(c)} <span>{len(rs)}</span></th></tr>'
        for r in rs:
            w = r['w'][1]; f = ' '.join(f'{e}-{g[0]}' for e, g in r.get('g', {}).items()); bl = {True: 'writes', False: ''}[r['bw'] != 'no']; rd = {'none': '', 'unprobed': '', 'reported': 'reports it'}.get(r['br'], 'reads')
            rows += f'<tr id="n-{r["n"]}" data-n="{r["n"].lower()}" data-f="{f}"' + (f' data-i="{X[r["n"]]}"' if r['see'] else '') + '><th scope="row">' + (f'<button type="button">{r["n"]}</button>' if r['see'] else r['n']) + '</th>'
            rows += ''.join(cell(r, e) for e, _ in ENGINES) if r['see'] else f'<td class="q">{TT[r["t"]]}</td><td class="q">{BT[r["b"]]}</td><td class="q">{WT[w] if w else "no answer"}</td><td></td>'
            rows += f'<td class="q">{" and ".join(x for x in (rd, bl) if x)}</td></tr>'
        rows += '</tbody>'
    wr = sum(r['bw'] != 'no' for r in N); three_ok = sum(r['t'] in ('drawn', 'reader-checked') for r in N)
    best = max(('three', 'babylon', 'wgpu'), key=lambda e: C[e]['match'])
    S = {'DATE': v['date_text'], 'NAME': nm[best], 'BEST': C[best]['match'], 'SEE': len(see), 'REST': len(rest), 'ALL': len(N), 'WALL': wall, 'OURS': li(ours), 'NOURS': len(ours), 'OPEN': li(open_), 'NOPEN': len(open_), 'ROWS': rows,
         'VERS': ''.join(f'<li>{E_(k)} {E_(x)}</li>' for k, x in v['engines'].items()), 'RIG': E_(v['rig']), 'NOTES': ''.join(f'<li>{E_(x)}</li>' for x in v['notes']), 'WRITES': wr, 'THREEOK': three_ok,
         'SRC': ''.join(f'<li><a href="https://github.com/hagopjay/{k.split("/", 1)[0]}/blob/main/{k.split("/", 1)[1]}">{E_(k)}</a></li>' for k in D['sources']), 'COLS': 8}
    t = open(HERE + '/template.html', encoding='utf8').read(); t = re.sub(r'%%([A-Z]+)%%', lambda m: str(S[m[1]]), t); return t

def sheet(run, N):
    from PIL import Image
    see = [r['n'] for r in N if r['see']]; P = 96; cols = 8; im = Image.new('RGB', (cols * 4 * P, -(-len(see) // cols) * P), (17, 27, 43))
    for i, n in enumerate(see):
        for j, e in enumerate(('xite', 'three', 'babylon', 'wgpu')):
            f = f'{run}/{e}/{n}.png'
            if os.path.exists(f): im.paste(Image.open(f).convert('RGB').resize((P, P), Image.LANCZOS), ((i % cols * 4 + j) * P, i // cols * P))
    os.makedirs(V + '/img', exist_ok=True); im.save(V + '/img/sheet.jpg', quality=82, optimize=True, progressive=True); print(im.size, os.path.getsize(V + '/img/sheet.jpg'))

def moved(a, b):
    a, b = ({r['n']: r for r in d['nodes']} for d in (a, b)); return sorted(n for n in a.keys() | b.keys() if a.get(n) != b.get(n))

if __name__ == '__main__':
    a = sys.argv[1:] or ['']; read = lambda: json.load(open(DATA, encoding='utf8'))
    if a[0] == 'collect':
        D = collect(Source(a[2] if a[1:2] == ['--local'] else None))
        open(DATA, 'w', encoding='utf8').write('{\n "versions": ' + json.dumps(D['versions'], ensure_ascii=False) + ',\n "sources": ' + json.dumps(D['sources'], indent=1) + ',\n "nodes": [\n' + ',\n'.join('  ' + json.dumps(r) for r in D['nodes']) + '\n ]\n}\n'); print(len(D['nodes']), 'nodes', {e: dict(c) for e, c in counts(D['nodes']).items()})
    elif a[0] == 'sheet': sheet(a[1], read()['nodes'])
    elif a == ['build']: open(PAGE, 'w', encoding='utf8').write(page(read()))
    elif a == ['build', '--check']:
        if open(PAGE, encoding='utf8').read() != page(read()): sys.exit('index.html is not what data.json gives: run python atlas.py build')
        print('index.html is up to date with data.json')
    elif a[0] == 'fresh':
        old, new = read(), collect(Source(a[2] if a[1:2] == ['--local'] else None)); files = [k for k, h in new['sources'].items() if old['sources'].get(k) != h]
        if not files: print('nothing has changed in the', len(new['sources']), 'sources'); sys.exit(0)
        m = moved(old, new); print('changed since the board was made:', *files, sep='\n  '); print(len(m), 'nodes moved:', ', '.join(m) or 'none'); sys.exit(1 if m else 0)
    else: sys.exit(__doc__)
