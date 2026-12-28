#!/usr/bin/env python3
"""Build data/flame.json for the flame graph: repository, folder, subfolder, from every commit in data/commits.json.

    python3 -I source/build_flame.py --repos <folder of clones> --out data          (after build_data.py)

Width is commits. A commit that touched n files is shared equally between them, so copying in a library of 900 files weighs as much as fixing
one line, and the parts of a repository always add up to its number of commits. Names go DEPTH folders down; a folder that holds less than MIN
commits in the whole record is counted in its parent. Also written: for every commit, in the order of commits.json, the folders its files are in."""
import argparse, collections, importlib.util, json, pathlib
here = pathlib.Path(__file__).resolve().parent; sp = importlib.util.spec_from_file_location('bd', here / 'build_data.py'); bd = importlib.util.module_from_spec(sp); sp.loader.exec_module(bd)
DEPTH, MIN = 6, 0.9

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--repos', required=True); ap.add_argument('--out', required=True); a = ap.parse_args(); root, out = pathlib.Path(a.repos), pathlib.Path(a.out)
    commits = json.loads((out / 'commits.json').read_text()); at = {(c[4], c[5]): i for i, c in enumerate(commits)}; files = [None] * len(commits)
    for ri, repo in enumerate(bd.REPOS):
        for block in bd.git(bd.where(root, repo), 'log', '--no-merges', '--name-only', '--format=%x01%h%x02').split('\x01')[1:]:
            sha, fs = block.split('\x02', 1); i = at.get((ri, sha[:7]))
            if i is not None: files[i] = [f for f in fs.split('\n') if f]
    assert all(f is not None for f in files)
    w = collections.Counter()
    for c, fs in zip(commits, files):
        if not fs: w[(c[4],)] += 1
        for f in fs:
            p = f.split('/')[:-1][:DEPTH]
            for k in range(len(p) + 1): w[(c[4], *p[:k])] += 1 / len(fs)
    keep = {k for k, v in w.items() if len(k) == 1 or v >= MIN}
    order = sorted(range(len(bd.REPOS)), key=lambda r: -w[(r,)]); nodes, ids = [], {}
    def add(key, parent):
        i = len(nodes); ids[key] = i; nodes.append([parent, key[-1] if len(key) > 1 else bd.REPOS[key[0]], len(key) - 1])
        for k in sorted((k for k in keep if len(k) == len(key) + 1 and k[:-1] == key), key=lambda k: -w[k]): add(k, i)
    for r in order: add((r,), -1)
    # per commit: [node, files, node, files ...] at the deepest kept folder
    rows = []
    for c, fs in zip(commits, files):
        n = collections.Counter()
        for f in fs or ['']:
            k = (c[4], *f.split('/')[:-1][:DEPTH])
            while k not in ids: k = k[:-1]
            n[ids[k]] += 1
        rows.append([x for p in sorted(n.items()) for x in p] if fs else [ids[(c[4],)], 0])
    (out / 'flame.json').write_text('{"nodes":[\n' + ',\n'.join(json.dumps(n, ensure_ascii=False, separators=(',', ':')) for n in nodes) + '\n],"commits":[\n' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + '\n]}\n')
    deep = collections.Counter(n[2] for n in nodes); print('nodes', len(nodes), 'by level', dict(sorted(deep.items())), 'bytes', (out / 'flame.json').stat().st_size); print([(bd.REPOS[r], round(w[(r,)])) for r in order])
if __name__ == '__main__': main()
