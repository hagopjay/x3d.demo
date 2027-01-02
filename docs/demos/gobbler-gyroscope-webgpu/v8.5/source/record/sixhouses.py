"""One small house, written ten ways in IFC, built by six engines (x3d.demo, six-houses). Every triangle is the engine's own. Each way is shown for two seconds;
a part an engine gets wrong is blue, a part it leaves out is absent.    python3 sixhouses.py house.json out.json"""
import json, sys, numpy as np
D = json.load(open(sys.argv[1])); NAME = dict(occ='IfcOpenShell with OpenCASCADE', cgal='IfcOpenShell with CGAL', webifc='web-ifc', ifclite='IFClite', ifcfast='ifcfast', ifcpp='IFC++'); lin = lambda h: [(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5)]; PAINT = dict(wall='#f3eee8', floor='#b9b0ad', roof='#f0b21f', brick='#b23a26', steel='#57505f')
parts, poses, seen = [], [], {}; HOLD = 8
for i, e in enumerate(D['engines']):
    at = np.array([(i % 3 - 1) * 13., (.5 - i // 3) * 12., 0]); b = len(poses); poses.append([[0, 0, 0, 1, *at, 1]] * (HOLD * len(D['writings']))); parts.append(dict(name=f'{NAME[e]}: plot', bone=b, P=[x for p in [(-1.6, -1.6, -.5), (9.6, -1.6, -.5), (9.6, 7.6, -.5), (-1.6, 7.6, -.5), (-1.6, -1.6, -.3), (9.6, -1.6, -.3), (9.6, 7.6, -.3), (-1.6, 7.6, -.3)] for x in p], F=[0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], col=[.07, .085, .11]))
    for w, W in enumerate(D['writings']):
        for p, r in enumerate(W['got'][e]):
            if r: seen.setdefault((i, p, r[0], bool(r[3])), set()).add(w)
for (i, p, m, bad), ws in seen.items():
    P, F = D['meshes'][m]; at = np.array([(i % 3 - 1) * 13., (.5 - i // 3) * 12., 0]); c = np.array(P).reshape(-1, 3).mean(0); H = []
    for w in range(len(D['writings'])): s = 1 if w in ws else 1e-3; H += [[0, 0, 0, 1, *(at + c * (1 - s)), s]] * HOLD
    what, kind = D['parts'][p][:2]; parts.append(dict(name=f'{NAME[D["engines"][i]]}: {what}' + (', wrong' if bad else ''), bone=len(poses), P=P, F=F, col=lin('#1c4fff') if bad else lin(PAINT[kind]))); poses.append(H)
json.dump(dict(fps=4, parts=parts, poses=poses), open(sys.argv[2], 'w')); print(len(parts), 'meshes', HOLD * len(D['writings']), 'frames')
