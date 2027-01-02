#!/usr/bin/env python3
"""Write data/turns.json: lessons followed from repository to repository, commit by commit. A turn is closed when somebody else has used the lesson.

    python3 -I source/build_turns.py --repos <folder of clones> --out data

The chains were read by hand from commit messages and files. This script checks that every commit named here is on its repository's default branch, takes the
date and the subject from it, and stops if a quoted sentence is not where it is said to be. Only commits prove a station here; a page or a film never does."""
import argparse, json, pathlib, re, subprocess
ap = argparse.ArgumentParser(); ap.add_argument('--repos', required=True); ap.add_argument('--out', required=True); a = ap.parse_args(); bad = []
git = lambda r, *x: subprocess.run(['git', '-C', f'{a.repos}/{r}.git', *x], capture_output=True, text=True)
STATIONS = ['Signal', 'Reproduced', 'Guarded', 'Merged', 'Reused']
# name, what was learned, [(station 0 to 4, repository, commit, what happened there)], why it is open or what closed it, [(repository, path, quote)]
CHAINS = [
 ('Laws of the picture', 'A file rewritten without changing its meaning must give the same picture.', [(0, 'x3dlaws', '8be83c2', '106 laws, 20 causes in four engines'), (1, 'x3dlaws', '8be83c2', 'the smallest pair of files for each cause'), (2, 'x3d.threejs', '3f31e8b', 'kept as tests'), (3, 'x3d.babylonjs', '245694b', 'seven laws kept again'), (4, 'x3d.wgpu', 'd4d9b47', 'a third engine, in another language')], 'Three engines took the laws up, and each keeps them as its own tests.', []),
 ('Laws of time', 'A clock must start, an event must arrive once.', [(0, 'x3dlaws', 'f354e5a', '58 laws played on a clock the test holds'), (1, 'x3dlaws', 'f354e5a', '522 recordings'), (2, 'x3d.threejs', 'b6eedfe', 'kept as tests'), (3, 'x3d.babylonjs', 'f77f9ef', 'nine broken laws mended'), (4, 'x3d.wgpu', '4aaf570', 'a clock now ends at exactly 1')], 'The same laws now guard three engines.', []),
 ('Viewers from one source', 'Mend the loom, and both viewers should get it.', [(0, 'x3d.loom', 'f55a59e', 'the winter market would not load glTF'), (1, 'x3d.loom', 'f55a59e', 'mended at the source'), (2, 'x3d.loom', '39195a0', 'a check that the viewers still match'), (3, 'x3d.threejs', '209448b', 'synced'), (4, 'x3d.babylonjs', '54e71f7', 'synced')], 'One fix, two consumers, and a check that they stay alike.', []),
 ('Receipts for what is lost', 'A bridge should say what it drops.', [(0, 'x3d-blender-io', '32251fc', 'the first loss receipt'), (1, 'x3d-blender-io', '32251fc', 'mapping table and oracles'), (2, 'x3d.loom', 'fa43f7f', 'one schema for every bridge'), (3, 'x3d.loom', 'fa43f7f', 'moved into the kit'), (4, 'x3d.loom', '2ab2cf8', 'it caught collision boxes the robot bridge had skipped')], 'Used on a second bridge, the receipt found a real fault there.', []),
 ('Say which parts you use', 'A file must declare the components its nodes come from.', [(0, 'x3d_mcp', '3a5815e', 'a rule in the validator'), (1, 'x3d_mcp', '3a5815e', 'checked against the standard'), (2, 'x3d_mcp', '3a5815e', 'in its test suite'), (3, 'x3d_mcp', '3a5815e', 'part of every check'), (4, 'x3d.dance', '0937b78', 'the dancers\' stage went from one error to none')], 'Fifty days later it helped a project that had never met the rule.', []),
 ('Wait for the picture', 'A test that waits a fixed time fails on a slow day.', [(0, 'x3d.threejs', 'ef85ae4', 'a test that failed now and then'), (1, 'x3d.threejs', 'ef85ae4', 'the cause was the clock'), (2, 'x3d.threejs', 'ef85ae4', 'the test waits for the picture'), (3, 'x3d.threejs', 'ef85ae4', 'first commit of the year here'), (4, 'x3d.babylonjs', 'bf84712', 'the same cure next door')], 'The first turn of 2027.', []),
 ('Two meshes in one place', 'NVIDIA\'s rulebook saw doubled meshes that ours missed.', [(0, 'x3d.nVidia', 'd8b2d9d', '141 real files, three USD rulebooks'), (1, 'x3d_mcp', '5543a7b', '495 of 619 spheres in one chart'), (2, 'x3d_mcp', '5543a7b', 'a good and a bad scene kept'), (3, 'x3d.loom', '7c9b4a6', 'folded back into the loom')], 'Merged and written down. Nobody has used it for something new yet.', [('x3d_mcp', None, '495 of')]),
 ('Laws of glTF', 'The same idea, spoken in a second language.', [(0, 'x3dlaws', '46e6d8c', '131 laws, eight engines'), (1, 'x3dlaws', '46e6d8c', 'the smallest model for each cause'), (2, 'x3d.wgpu', '0875fca', 'kept as tests'), (3, 'x3d.wgpu', '0875fca', '25 broken laws, now none')], 'One consumer so far. A second would close it.', []),
 ('An engine without a GPU', 'A third drawing settles which of two is wrong.', [(0, 'x3d.loom', '283297b', 'x3d-cpp joins the render oracle'), (1, 'x3d.wgpu', '6a36c61', 'a texture was not multiplied by its colour'), (2, 'x3d.wgpu', '6a36c61', 'kept as a test'), (3, 'x3d.wgpu', '6a36c61', 'mended')], 'One finding in one engine.', []),
 ('A model of the standard', 'Let the written rules play against the code.', [(0, 'x3d.wgpu', '868c9ac', 'an oracle for events'), (1, 'x3d.wgpu', '868c9ac', 'faults it found'), (2, 'x3d.wgpu', '868c9ac', 'in the test suite'), (3, 'x3d.wgpu', '868c9ac', 'mended')], 'It lives in one repository. No other engine is asked these questions yet.', []),
 ('A lamp with a legal beam', 'A spotlight came back from Blender with a beam wider than its cone.', [(0, 'x3d-blender-io', 'a4302cd', 'found on a round trip'), (1, 'x3d-blender-io', 'a4302cd', 'reproduced'), (2, 'x3d-blender-io', 'a4302cd', 'kept as a test'), (3, 'x3d-blender-io', 'a4302cd', 'mended on 1 January')], 'Fresh. Others write beams too.', []),
 ('A proof found a fault', 'Lean asked a question about viewpoints, and our own engine answered it wrongly.', [(0, 'x3d.lean', None, '632 of 5,000 random sequences'), (1, 'x3d.lean', None, 'three steps are enough')], 'A patch is written. It has not been merged.', [('x3d.lean', 'findings/README.md', '632 of 5,000 random bind sequences disagree')]),
 ('A name that moved', 'The validator\'s package moved, and the loom\'s grammar still asks for it at the old address.', [(0, 'x3d.loom', None, 'seen on 1 January'), (1, 'x3d.loom', None, 'still in the file')], 'Open on the day this page was made. A patch is waiting.', [('x3d.loom', 'kit/loomkit/grammar.py', 'from src.validation.validate import validate_xml')]),
 ('The loop that runs itself', 'The Gobbler\'s own machine, without people.', [(0, 'x3d.gobbler', None, '35 signals in a simulated day'), (1, 'x3d.gobbler', None, '35 of 35 admitted')], 'It drafted 35 lessons, and not one has been reused. That counter says 0, and so do we.', [('x3d.gobbler', 'flyte/DESIGN.md', '| Foldback drafts / reused | 35 / 0 (reuse needs a merged PR) |')])]
meta = json.loads((pathlib.Path(a.out) / 'meta.json').read_text()); home = meta.get('home') or {}
out = []
for name, what, steps, end, quotes in CHAINS:
    L = []
    for s, r, c, did in steps:
        t = sub = full = None
        if c:
            x = git(r, 'log', '-1', '--format=%H%x1f%ct%x1f%s', c)
            if x.returncode or git(r, 'merge-base', '--is-ancestor', c, 'HEAD').returncode: bad.append(f'{name}: {r} {c} is not on the default branch'); continue
            full, t, sub = x.stdout.strip().split('\x1f'); t = int(t)
        L.append(dict(s=s, repo=r, sha=full and full[:7], t=t, did=did, subject=sub))
    for r, p, q in quotes:
        body = git(r, 'show', f'HEAD:{p}').stdout if p else git(r, 'log', '-1', '--format=%B', next(x[2] for x in steps if x[1] == r)).stdout
        if re.sub(r'\s+', ' ', q) not in re.sub(r'\s+', ' ', body): bad.append(f'{name}: {r}:{p} does not say {q!r}')
    if [x['s'] for x in L] != list(range(len(L))): bad.append(f'{name}: stations out of order')
    out.append(dict(name=name, what=what, steps=L, end=end, closed=len(L) == 5, proof=[dict(repo=r, path=p) for r, p, _ in quotes if p]))
if bad: raise SystemExit('\n'.join(bad))
HOLDS = [['A heavy wheel keeps turning', 'A lesson kept as a test works on, with nobody pushing.'], ['Spin stands the axle up', 'Wheels with many recent commits hold steady on this page because the same equations say so.'], ['Energy goes in at one place and comes out at another', 'A law written for pictures ended up mending a clock in Rust.']]
BREAKS = [['Commits are not turns', 'The spin you see counts work, not learning. Only a closed ring here is a turn.'], ['A flywheel stores and never creates', 'This one is meant to gain with each turn. That gain has not been measured.'], ['Friction is not in the picture', 'Lessons rot: names move, engines change. Two open rings on this page are that rust.']]
(pathlib.Path(a.out) / 'turns.json').write_text(json.dumps(dict(stations=STATIONS, chains=out, holds=HOLDS, breaks=BREAKS, loop=dict(admitted=35, drafted=35, reused=0)), indent=1, ensure_ascii=False) + '\n')
print(len(out), 'lessons,', sum(c['closed'] for c in out), 'closed; every commit found')
