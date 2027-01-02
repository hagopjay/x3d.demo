#!/usr/bin/env python3
"""Write gobbler-wheels.x3d: the 3D gyroscope of this page as one X3D 4.0 file, from the same data/*.json.

    python3 -I source/build_twin.py

One turn of a wheel is the whole record. A line standing on a rim is a commit, as long as the number of files it changed; a box is a day's commits.
Each wheel turns by its own clock at the rate of its last seven days; picking a wheel opens its busiest repository."""
import collections, json, math, pathlib
from xml.sax.saxutils import quoteattr
HERE = pathlib.Path(__file__).resolve().parent.parent
meta, commits, merges = (json.loads((HERE / 'data' / f'{n}.json').read_text()) for n in ('meta', 'commits', 'merges'))
DAY, D, TAU = 86400, len(meta['domains']), 2 * math.pi
t0 = meta['from'] // DAY * DAY; t1 = -(-(max(meta['to'], merges[-1][0]) + 1) // DAY) * DAY; days = (t1 - t0) // DAY
n = lambda *v: ' '.join(f'{x:.4f}'.rstrip('0').rstrip('.') if abs(x) > 5e-5 else '0' for x in v)
rgb = lambda h: [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
count = [sum(c[1] == d for c in commits) for d in range(D)]
rank = {d: i for i, d in enumerate(sorted(range(D), key=lambda d: count[d]))}
recent = [sum(c[1] == d and c[0] > meta['to'] - 7 * DAY for c in commits) for d in range(D)]
out = []; w = out.append
def title(d): return f"{meta['domains'][d]['name']}: {count[d]} commits"
w('<?xml version="1.0" encoding="UTF-8"?>')
w('<!DOCTYPE X3D PUBLIC "ISO//Web3D//DTD X3D 4.0//EN" "https://www.web3d.org/specifications/x3d-4.0.dtd">')
w('<X3D profile="Immersive" version="4.0" xmlns:xsd="http://www.w3.org/2001/XMLSchema-instance" xsd:noNamespaceSchemaLocation="https://www.web3d.org/specifications/x3d-4.0.xsd">')
w(' <head>')
for k, v in (('title', 'gobbler-wheels.x3d'), ('description', f'Thirteen flywheels carrying {len(commits)} commits of {len(meta["repos"])} public x3d repositories.'),
             ('generator', 'source/build_twin.py, Gobbler Gyroscope v8.5'), ('identifier', 'https://hagopjay.github.io/x3d.demo/demos/gobbler-gyroscope-webgpu/v8.5/gobbler-wheels.x3d')): w(f'  <meta name={quoteattr(k)} content={quoteattr(v)}/>')
w(' </head>\n <Scene>')
w('  <WorldInfo title="Gobbler Gyroscope v8.5, X3D twin"/>')
w('  <NavigationInfo type=\'"EXAMINE" "ANY"\' headlight="true"/>')
w('  <Background skyColor="0.004 0.012 0.018 0.016 0.045 0.06" skyAngle="1.5708" groundColor="0.002 0.006 0.009 0.004 0.012 0.018" groundAngle="1.5708"/>')
w('  <Viewpoint DEF="Front" description="Gyroscope" position="5.1 4.9 17.1" orientation="-0.686 0.722 0.09 0.4" fieldOfView="0.66"/>')
w('  <Viewpoint DEF="Above" description="From above" position="0 19 0.01" orientation="1 0 0 -1.5703" fieldOfView="0.66"/>')
w('  <PointLight DEF="Star" color="1 0.78 0.48" intensity="0.9" location="0 0 0" radius="40"/>')
w('  <Group DEF="Centre">')
v24 = [[s if k == i else 0 for k in range(4)] for i in range(4) for s in (1, -1)] + [[.5 if b >> k & 1 else -.5 for k in range(4)] for b in range(16)]
e24 = [(i, j) for i in range(24) for j in range(i + 1, 24) if abs(sum(a * b for a, b in zip(v24[i], v24[j])) - .5) < 1e-6]
pts = [[x * 1.5 / (2.1 - q) for x in (a, b, c)] for a, b, c, q in v24]
w('   <Shape DEF="Cell24">\n    <Appearance><Material emissiveColor="1 0.72 0.3" diffuseColor="0 0 0"/><LineProperties linewidthScaleFactor="2"/></Appearance>')
w(f'    <IndexedLineSet coordIndex="{" ".join(f"{i} {j} -1" for i, j in e24)}"><Coordinate point="{" ".join(n(*p) for p in pts)}"/></IndexedLineSet>\n   </Shape>')
w('   <Shape DEF="Heart">\n    <Appearance><Material emissiveColor="1 0.86 0.6" diffuseColor="1 0.86 0.6"/></Appearance>\n    <Sphere radius="0.16"/>\n   </Shape>\n  </Group>')
section = [(.032, .55), (.02, 1), (-.02, 1), (-.032, .55), (-.032, -.55), (-.02, -1), (.02, -1), (.032, -.55), (.032, .55)]
for d in range(D):
    r, col, name = rank[d], rgb(meta['domains'][d]['color']), 'Wheel_' + meta['domains'][d]['id']
    R, tilt, az = 2.15 + 3.05 * r / (D - 1), .35 + 1.05 * ((r * .618) % 1), r * 2.39996
    half = math.sqrt(count[d] / max(count)) * .1 + .028
    # one mesh for the rim: a bevelled section swept round the circle
    S = 120; P, I = [], []
    for s in range(S):
        a = TAU * s / S
        for x, y in section[:-1]: P.append(n((R + x) * math.cos(a), y * half, (R + x) * math.sin(a)))
    for s in range(S):
        for f in range(8): a, b, c, e = s * 8 + f, s * 8 + (f + 1) % 8, (s + 1) % S * 8 + (f + 1) % 8, (s + 1) % S * 8 + f; I.append(f'{a} {b} {c} {e} -1')
    # boxes: commits per day
    per = collections.Counter((c[0] - t0) // DAY for c in commits if c[1] == d); BP, BI = [], []
    for day, k in sorted(per.items()):
        a, h, b0 = TAU * (day + .5) / days, math.sqrt(k) * .082, len(BP)
        for y in (-half, half):
            for tx in (-.025, .025):
                for rr in (R + .03, R + .032 + h): BP.append(n(rr * math.cos(a) - tx * math.sin(a), y, rr * math.sin(a) + tx * math.cos(a)))
        BI += [' '.join(str(b0 + q) for q in f) + ' -1' for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4))]
    # lines: one per commit, red where the subject names a fix
    LP, LC, LN = [], [], 0
    for t, dd, files, fix, *_ in commits:
        if dd != d: continue
        a, h, c = TAU * (t - t0) / (t1 - t0), math.log2(files + 1) * .115 + .1, ([1, .16, .1] if fix else col); y = ((t * 7919) % 1000 / 1000 - .5) * half * 1.6
        LP += [n((R + .03) * math.cos(a), y, (R + .03) * math.sin(a)), n((R + h) * math.cos(a), y, (R + h) * math.sin(a))]; LC += [n(*c), n(*[.25 + .75 * q for q in c])]; LN += 1
    repo = meta['repos'][collections.Counter(c[4] for c in commits if c[1] == d).most_common(1)[0][0]]
    way = 1 if d % 2 else -1; secs = TAU / (.05 + 1.15 * math.sqrt(recent[d] / max(1, max(recent))) * .5)
    w(f'  <Transform DEF="{name}_Gimbal" rotation="{n(math.cos(az), 0, math.sin(az), tilt)}">')
    w(f'   <Transform DEF="{name}">')
    w(f'    <MetadataSet containerField="metadata" name="record" reference={quoteattr("data/commits.json")}>\n     <MetadataInteger containerField="value" name="commits" value="{count[d]}"/>\n     <MetadataInteger containerField="value" name="commits_last_7_days" value="{recent[d]}"/>\n     <MetadataInteger containerField="value" name="merges" value="{sum(m[1] == d for m in merges)}"/>\n    </MetadataSet>')
    w(f'    <Anchor description={quoteattr(title(d))} url=\'"https://github.com/hagopjay/{repo}"\'>')
    w(f'     <Shape>\n      <Appearance><PhysicalMaterial baseColor="{n(*[.62 * .4 + .6 * q for q in col])}" metallic="0.85" roughness="0.3" emissiveColor="{n(*[.1 * q for q in col])}"/></Appearance>')
    w(f'      <IndexedFaceSet solid="false" creaseAngle="0.6" coordIndex="{" ".join(I)}"><Coordinate point="{" ".join(P)}"/></IndexedFaceSet>\n     </Shape>')
    w(f'     <Shape>\n      <Appearance><Material diffuseColor="{n(*col)}" emissiveColor="{n(*[.35 * q for q in col])}"/></Appearance>')
    w(f'      <IndexedFaceSet solid="false" coordIndex="{" ".join(BI)}"><Coordinate point="{" ".join(BP)}"/></IndexedFaceSet>\n     </Shape>')
    w(f'    </Anchor>\n    <Shape>\n     <Appearance><Material diffuseColor="0 0 0" emissiveColor="1 1 1"/></Appearance>')
    w(f'     <LineSet vertexCount="{" ".join(["2"] * LN)}"><Coordinate point="{" ".join(LP)}"/><Color color="{" ".join(LC)}"/></LineSet>\n    </Shape>')
    w(f'   </Transform>\n  </Transform>')
    w(f'  <TimeSensor DEF="{name}_Clock" cycleInterval="{secs:.2f}" loop="true"/>')
    w(f'  <OrientationInterpolator DEF="{name}_Turn" key="0 0.25 0.5 0.75 1" keyValue="{" ".join(n(0, way, 0, TAU * k / 4) for k in range(5))}"/>')
    w(f'  <ROUTE fromNode="{name}_Clock" fromField="fraction_changed" toNode="{name}_Turn" toField="set_fraction"/>\n  <ROUTE fromNode="{name}_Turn" fromField="value_changed" toNode="{name}" toField="set_rotation"/>')
w(' </Scene>\n</X3D>')
(HERE / 'gobbler-wheels.x3d').write_text('\n'.join(out) + '\n')
print('gobbler-wheels.x3d', (HERE / 'gobbler-wheels.x3d').stat().st_size, 'bytes,', len(commits), 'commit lines')
