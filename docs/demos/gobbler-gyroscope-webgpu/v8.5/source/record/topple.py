"""From a winning game of Topple, recorded by topple_record.mjs (Box3D, 60 ticks a second), to a rig: one bone per final piece.
A piece that is cut from a bigger one follows that bigger one until the cut, so the whole stands first and falls apart when it did.
    python3 topple.py recording.json out.json"""
import json, sys, numpy as np
r = json.load(open(sys.argv[1])); C = r['cells']; n = r['frames']; poses, parts = [], []; name = dict(wood='Wood', stone='Stone', brick='Brick', tin='Tin', plaster='Plaster')
at = [{h[0]: h[1:] for h in c['h']} for c in C]
for i, c in enumerate(C):
    if not c['leaf']: continue
    line = [i]
    while C[line[-1]]['up'] >= 0: line.append(C[line[-1]]['up'])
    H, last = [], None
    for f in range(n):
        p = next((at[k][f] for k in line if f in at[k]), None); last = p or last; H.append(last)
    first = next(x for x in H if x); H = [x or first for x in H]; P, F = [], []
    for poly in c['P']: b = len(P); P += poly; F += [[b, b + j, b + j + 1] for j in range(1, len(poly) - 1)]
    h = c['tint'].lstrip('#'); col = [(int(h[j:j + 2], 16) / 255) ** 2.2 for j in (0, 2, 4)]
    parts.append(dict(name=f'{name[c["mat"]]} piece {len(parts) + 1}', bone=len(poses), P=np.array(P).round(4).ravel().tolist(), F=np.array(F).ravel().tolist(), col=col, kind=1 if c['mat'] == 'tin' else 0)); poses.append([[*p[3:7], *p[:3], 1] for p in H])
for k, (rad, _) in enumerate(r['ballR']):
    T = [b[k] if len(b) > k else None for b in r['balls']]
    if not any(T): continue
    first = next(x for x in T if x); last = first; H = []
    for f, x in enumerate(T): on = x is not None; last = x or last; H.append([0, 0, 0, 1, *last, 1 if on else 1e-3])
    a, b = np.linspace(0, np.pi, 17), np.linspace(0, 2 * np.pi, 33)[:-1]; P = np.array([[rad * np.sin(u) * np.cos(v), rad * np.cos(u), rad * np.sin(u) * np.sin(v)] for u in a for v in b]); F = [q for i in range(16) for j in range(32) for q in ([i * 32 + j, i * 32 + (j + 1) % 32, (i + 1) * 32 + j], [i * 32 + (j + 1) % 32, (i + 1) * 32 + (j + 1) % 32, (i + 1) * 32 + j])]
    parts.append(dict(name=f'Cannon ball {k + 1}', bone=len(poses), P=P.round(4).ravel().tolist(), F=np.array(F).ravel().tolist(), col=[.05, .05, .06], kind=1)); poses.append(H)
json.dump(dict(fps=int(r['fps']), parts=parts, poses=poses), open(sys.argv[2], 'w')); print(len(parts), 'pieces', n, 'frames', sum(len(p['F']) // 3 for p in parts), 'triangles')
