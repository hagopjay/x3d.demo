#!/usr/bin/env python3
"""Write data/world.json and works/world.webp: every demo on the public shelf of x3d.demo, with its own picture and the day its picture was first committed.

    python3 source/build_world.py --repo <x3d.demo clone> --out .          needs Pillow"""
import argparse, html, io, json, pathlib, re, subprocess
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('--repo', required=True); ap.add_argument('--files', help='a checkout of x3d.demo, for the pictures'); ap.add_argument('--out', required=True); a = ap.parse_args(); out = pathlib.Path(a.out)
git = lambda *x: subprocess.run(['git', '-C', a.repo, *x], capture_output=True, text=True, check=True).stdout
page = git('show', 'HEAD:docs/index.html'); strip = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', ' ', s))).strip(); SITE = 'https://hagopjay.github.io/x3d.demo/'
first = {}; day = ''
for line in git('log', '--reverse', '--diff-filter=A', '--name-only', '--no-renames', '--format=@%at', '--', 'docs/assets').splitlines():
    if line.startswith('@'): day = int(line[1:])
    elif line: first.setdefault(line.removeprefix('docs/'), day)
HALL = [('play', r'chess|dance|flop|chasm|accretion|arcade|playcanvas|kansei|loomsong|harp|resonance|spring-bone|salon|meme|giza-fall|giza-crawl|style|theatre|tether'), ('places', r'giza|ifc|geo|heritage|facade|lodge|cesium|town-square|struct|library|walking|dynasty|odyssey|hall|segment'), ('evidence', r'witness|fault|law|robot|houses|stack|equal|meeting|over-time|coverage|ontology|semantic|typed|evidence|graph|provenance|one-behaviour|every-engine|forge|checkable|blender-x3d-io'), ('science', r'brain|stem|chirp|electron|math|collider|dijet|manifold|consciousness|enso|hypergraph|scivis|open3d|medical'), ('data', r'trace|order|futures|capture|drone|wire|xray|d3|dis\b|live-dis|yjs|blenderizer-live'), ('engines', r'.')]
L = []
for s in re.split(r'(?=<section\b)', page)[1:]:
    hd = re.search(r'<h[12][^>]*>(.*?)</h[12]>', s, re.S); img = re.findall(r'<img[^>]*src="(assets/[^"]+\.(?:jpg|png|webp))"', s); link = re.findall(r'<a[^>]*href="((?:demos/|https://hagopjay\.github\.io/)[^"]+)"', s)
    if not (hd and img) or 'meme' in img[0]: continue
    name = strip(hd.group(1)); text = strip(s); body = [strip(p) for p in re.findall(r'<p[^>]*>(.*?)</p>', s, re.S)]; line = next((p for p in body if len(p) > 60), text); line = re.split(r'(?<=[a-z0-9)][.!?]) ', line)[0][:220]
    u = link[0] if link else ''; u = u if u.startswith('http') else SITE + re.sub(r'index\.html(?=$|[#?])', '', u) if u else SITE; slug = img[0] + ' ' + u
    L.append(dict(name=re.sub(r'\s*\(v[^)]*\)', '', name), line=line, url=u, hall=next(h for h, r in HALL if re.search(r, slug)), t=first.get(img[0], 0), img=img[0]))
L.sort(key=lambda d: d['t']); W, H, N = 384, 240, 10; rows = -(-len(L) // N); sheet = Image.new('RGB', (W * N, H * rows), (4, 9, 12))
for i, d in enumerate(L):
    b = (pathlib.Path(a.files) / 'docs' / d.pop('img')).read_bytes(); im = Image.open(io.BytesIO(b)).convert('RGB'); k = max(W / im.width, H / im.height); im = im.resize((max(W, round(im.width * k)), max(H, round(im.height * k))), Image.LANCZOS); x, y = (im.width - W) // 2, (im.height - H) // 3; sheet.paste(im.crop((x, y, x + W, y + H)), (i % N * W, i // N * H))
sheet.save(out / 'works' / 'world.webp', quality=80, method=6); (out / 'data' / 'world.json').write_text(json.dumps(dict(cols=N, rows=rows, demos=L), ensure_ascii=False, indent=0) + '\n')
import collections; print(len(L), 'demos', sheet.size, (out / 'works' / 'world.webp').stat().st_size // 1024, 'KB', collections.Counter(d['hall'] for d in L), 'no date:', [d['name'] for d in L if not d['t']])
