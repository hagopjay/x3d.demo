#!/usr/bin/env python3
"""Write data/week.json (what was built lately, and the models of the showcase) and data/next.json (directions that are still only ideas).

    python3 -I source/build_week.py --repos <folder of clones> --files <the project's own files> --out data

Every sentence here was written by hand from the file named beside it. The build stops if a quoted figure is no longer in that file.
A source that starts with a repository name is public on GitHub. One that starts with "files:" is in the project's own files and is not on GitHub."""
import argparse, html, json, pathlib, re, subprocess
ap = argparse.ArgumentParser(); ap.add_argument('--repos', required=True); ap.add_argument('--files', required=True); ap.add_argument('--out', required=True); a = ap.parse_args(); bad = []
def text(src):
    where, path = src.split(':', 1)
    s = (pathlib.Path(a.files) / path).read_text() if where == 'files' else subprocess.run(['git', '-C', f'{a.repos}/{where}.git', 'show', f'HEAD:{path}'], capture_output=True, text=True, check=True).stdout
    return html.unescape(re.sub(r'<[^>]+>', '', s)) if path.endswith('.html') else s
def check(name, src, quotes):
    flat = re.sub(r'\s+', ' ', text(src))
    for q in quotes:
        if q not in flat: bad.append(f'{name}: {src} does not say {q!r}')

G = 'physics/super-cad/super-cad-guide.md'; O = 'files:physics/omniverse/OMNIVERSE-GUIDE.md'; P = 'x3d.loom:x3d.engineering/proving-ground/GUIDE.md'; SH = 'x3d.demo:docs/index.html'; X = 'x3d.demo:docs/demos/'; L = 'files:blender-arsenal/bonsai/loom-foldback/LEARNINGS-bonsai-loomhall.md'
# key, model, name, wheel, day, line, [facts], limit, source, quotes
WORKS = [
 ('gearbox', 'Super-CAD gearbox', 'aec', '2026-12-24', 'Fourteen exact parts from three CAD kernels in one X3D file.',
  ['STEP to X3D and back to a solid: 39 of 39 solids and all 1,666 faces', '643 of 643 tolerance rules on 15 public NIST parts survive the trip', 'At the worst of ±0.3 mm it still goes together, with 0.029 mm to spare'], 'Not reviewed by an engineer, and nobody has printed one.', 'files:' + G,
  ['39 closed and valid, all 1,666 faces', '643 of 643 rules', 'with 0.029 mm to spare', '14 parts from three kernels']),
 ('loomhall', 'The Loomhall', 'aec', '2026-12-23', 'An IFC building of 799 elements, grown by rule in Bonsai and shaped like the Gobbler.',
  ['IFC to X3D and back to a new IFC: 799 of 799 shapes match', 'As first drawn it would fall down, overloaded more than 100 times', 'A stronger version stands in wind from eight directions, its worst timber at 97%'], 'A design study. The growth you see is the building programme, not a simulation.', L,
  ['799 of 799 match', '799 elements']),
 ('lab', 'Robotics lab', 'usd', '2026-12-24', 'An IFC building that reached Omniverse\'s physics engine and failed a gravity test.',
  ['All 62 parts keep their IFC id, class and material, and their weights within 0.05%', 'With gravity on, 12 glass panels fell: they touched nothing', 'With 48 fitted aluminium clips, nothing falls'], 'Physics only: Omniverse\'s own renderer needs an RTX card, which this machine lacks.', O,
  ['12 glass panels fall', 'weights within 0.05 %', 'With 48 fitted, **nothing falls**', 'robotics lab, 62 parts']),
 ('panda', 'Robot arm in USD Physics', 'usd', '2026-12-24', 'A Franka Panda, carried from X3D through Blender and OpenUSD into Omniverse\'s physics engine.',
  ['It lifts a cube by friction alone and sets it down 0.32 mm from the target', 'Nine of nine exact physics tests pass along the same road', 'Newton 1.9.0 reads the same file with the same nine joints'], 'Simulated. The Isaac Sim application itself has not been run.', O,
  ['sets it down 0.32 mm from the target', 'nine of nine exact physics tests pass', 'Newton 1.9.0 reads the robot (16.895 kg, 9 joints']),
 ('tower', 'Tensegrity tower', 'physics', '2026-12-24', 'Nine struts that never touch, held up by 39 ropes, solved by seven engine setups.',
  ['70 runs, and all 70 repeat to the last bit', 'With 75 kg on the crown the hardest-pressed strut takes 4.8 kN; it would buckle at 33.6', 'Finite elements on its joint: 14.5 MPa, where the metal yields near 240'], 'One material, small bends, no fatigue.', 'files:physics/PHYSICS-GUIDE.md',
  ['All 70 repeated to the last bit', 'the hardest-pressed strut takes 4.8 kN', 'Peak stress 14.5 MPa', 'Nine aluminium struts that never touch, 39 ropes']),
 ('bridge', 'A bridge grown by its solver', 'physics', '2026-12-25', 'The computer removed the steel that carried nothing.',
  ['29% stiffer than the best plain girder tried, with the same steel', 'The derivative that steers the design is right to 3 parts in 100 million'], 'One load, linear steel, no buckling and no fatigue.', P,
  ['29 % stiffer than the best plain girder tried', '3 parts in 10⁸', 'no buckling and no fatigue']),
 ('dominoes', 'The proving ground', 'physics', '2026-12-25', 'Nine ways to know that a simulation is right. Here: dominoes four times larger must fall at twice the speed.',
  ['Measured 1.99 where symmetry says 2', 'Eighteen questions put to five engines; only MuJoCo answered all of them', 'Nine planted faults, nine caught. The exam travels inside the X3D file'], 'It checks sums against sums. Nothing here was measured on a real object.', P,
  ['| 1.99 |', 'now all nine are caught', 'All 18 right here']),
 ('climber', 'Climbing printer', 'physics', '2026-12-26', 'A robot that stands on the concrete column it prints, taking one step.',
  ['One step loads a printed lug with 514 N, 2.2 times below what it could carry', 'If a lug breaks in mid-step it still holds, and sways 2.1 mm', 'Three legs stepping at once and a broken lug: it falls'], 'Simulated in MuJoCo. The setting curve of the concrete is assumed.', 'files:climbing-column/README.md',
  ['514 N, 2.2 times below what it could carry', 'still holds, sways 2.1 mm', '| falls |']),
 ('humanoids', 'Two humanoids', 'physics', '2026-12-27', 'ROBOTIS K1 and Unitree G1, moved by their makers\' own trained networks.',
  ['All 11 published skills work in physics', '16 of 16 planted faults noticed, with no false alarm in 48 runs', 'NVIDIA\'s SimReady profile Robot-Body 4.0.0 passes for both'], 'No recording of a real K1 or G1 was compared.', 'files:two-humanoids/README.md',
  ['8 of 8 skills', '3 of 3', 'all 16 noticed, 0 false alarms in 48 runs', 'NVIDIA SimReady profile Robot-Body 4.0.0 | passes']),
 ('car', 'Gobbler GT', 'physics', '2026-12-28', 'A self-driving electric car drawn in code, down to its 4,224 battery cells.',
  ['56 of 56 planted faults caught, and 49 of them survived on the road', 'Sudden loss of half the grip: 7 of 8 left the road at 88% of the tyre limit, none at 62% pace'], 'Its wind tunnel reads a known shape twice too high. Good for comparing shapes, not for the real figure.', 'files:gobbler-gt/README.md',
  ['56 of 56 caught, 49 of 56 stayed on the road', '7 of 8 left the road at 88% of the tyre limit, none at 62% pace', 'came out twice too high', '4,224 cells']),
 ('drone', 'Gobbler GT-D', 'physics', '2026-12-28', 'The car\'s body with eight rotors and one pilot, packed as SimReady USD.',
  ['With rotor 1 stopped in flight it finishes and lands', 'With battery pack 3 cut it also lands, its hardest rotor at its limit', 'NVIDIA\'s validator passes Robotics-Prop 3.1.0, 4.0.0 and 5.0.0'], 'A paper design, not approved to carry anyone.', 'files:gobbler-gt-drone/usd/README.md',
  ['rotor 1 stopped at 10 s | Finished the flight and landed', 'battery pack 3 cut at 10 s | Finished the flight and landed, hardest rotor 93 kgf, at its limit', 'Robotics-Prop 3.1.0, 4.0.0 and 5.0.0 | Passed']),
 ('town', 'The Gobbler\'s town', 'aec', '2026-12-26', 'A builder proposes and laws answer. Only what they accept is built: 24 homes, then 180, then 24,035.',
  ['457 proposals, 101 refused, 42 of them for winter sun', 'The finished city was spoiled in ten ways, and all ten were refused'], 'The builder is a small script, not a language model. Weather and fires are the demo\'s own round numbers. Shown here: the 180-home town.', 'files:gobbler-village/README.md',
  ['457 proposals, 101 refused: winter sun 42', 'all ten are refused for the intended reason', '24,035 homes']),
 # new in 8.5
 ('glasshead', 'The glass head', 'play', '2026-12-31', 'Type a sentence and a glass HAnim head says it. Its voice comes from simulated air in a simulated throat.',
  ['117 named parts: 81 muscles, the vocal folds, tongue, teeth and bones', '24 displacers carry the speech, 0.11 to 0.14 mm off on average over six sentences it had not seen', 'An agent can call it: the tool is speak_x3d in x3d_mcp'], 'The head nods and the moving eyes are added for life; they are not simulated. The worst single point was 4.6 mm off.', 'x3d_mcp:docs/speech.md', ['24 `HAnimDisplacer` nodes', 'simulates the breath, the vocal folds, the tongue and the lips']),
 ('topple', 'Topple: Wet paint', 'play', '2026-12-24', 'A stone and brick hall, one iron ball and one bomb. Every one of these pieces fell where Box3D put it.',
  ['506 pieces at the end. None was animated by hand: this is a winning game, played by the game\'s own robot and recorded', 'Before a shot, the blueprint works out which way it will fall: within 30 degrees in 52 of 60 real falls', 'Random shooting wins this puzzle 3 times in 100'], 'The blueprint judges one bite, not a chain of collapses.', 'x3d.gamedev:topple/source/README.md', ['52 within 30 degrees', 'solved by Box3D at 60 ticks a second', 'judges one bite, not a chain of collapses']),
 ('dancers', 'Ada and Rex, salsa', 'play', '2026-12-23', 'Two HAnim 2.0 bodies of 146 joints each dance sixteen captured beats together.',
  ['Four joints pull on every point of skin, computed on your graphics card', 'In x3d.dance they also listen to your music and learn from your thumbs', 'New faces, new topology and soft tissue since 23 December'], 'The soft tissue is left out here. The dance was captured by Carnegie Mellon (mocap.cs.cmu.edu), not made by us.', 'x3d.dance:README.md', ['146 joints', 'from your 👍/👎 by evolution']),
 ('brain', 'Neural Canvas', 'stem', '2026-11-07', 'A brain with a glass cortex, ten deep structures and bundles of fibres.',
  ['Both halves of the cortex, 10,242 points each', 'Thalamus, hippocampus, amygdala and seven more sit inside. Use X-ray or Explode to see them'], 'A template average, not a person, and not a medical device. The fibres are synthetic: arcs drawn between regions.', 'x3d.demo:docs/demos/brain-torso/v1/NOTICE.md', ['10,242', 'SYNTHETIC', 'Not tractography of any subject']),
 ('market', 'The Winter Market', 'loom', '2026-12-22', 'One X3D village drawn in three engines: three.js, Babylon.js and our own x3d.wgpu.',
  ['Fox, badger, hedgehog, owl and five more stallholders, each a glTF model called by X3D\'s Inline', 'The same files showed which engine could not yet load glTF, and the fixes went home to the loom'], 'The models are far heavier than they need to be: 606,762 triangles for this square, thinned here to a third.', 'files:winter-market/docs/SYNC-PLAN.md', ['loads .glb Inlines', 'loom first (source of truth)']),
 ('onerobot', 'One robot, three falls', 'physics', '2026-12-31', 'The same robot file, read by twelve simulators and let go. Nine fall alike, and these two do not.',
  ['Middle: nine readers that agree. Orange: PyBullet. Blue: urdf2mjcf', '29 laws, 6,960 pairs and 71 real robots stand behind it', 'The cause is found, and the repair was tested in a copy'], 'One common integrator moves all arms, so only the reading differs. Contacts, meshes and motors are not compared.', X + 'one-robot/v1/README.md', ['Nine readings fall alike, and three do not', '29 laws, 6,960 pairs, 71 real robots', 'only the reading differs']),
 ('sixhouses', 'One house, six readers', 'aec', '2026-12-31', 'The same small IFC house, built by six geometry engines and written in ten ways that must mean the same.',
  ['They get between 26.7 and 60.7 cubic metres from one house', 'Blue parts are wrong. A new way of writing comes every two seconds', 'A tool on the live page rewrites your own IFC file so that engines read it alike'], 'The tool knows five causes and no others.', X + 'six-houses/v1/README.md', ['between 26.7 and 60.7 m³', 'The tool knows five causes and no others', 'rewrites your own IFC file']),
 ('drill', 'The wrong drill', 'proof', '2026-12-29', 'A public scan that passes every check on its words and its numbers. Photographs show that it is another edition of the drill.',
  ['300 photographs of the real object became a splat with an error bar on every pixel', 'A rule proved in Lean 4 gives the verdict, and it may say "unknown"', '15 of 16 planted faults were caught, 5 of them by light alone'], 'Two objects measured. Shown here: the mended drill, which passes on 9 of 11 parts. Scan: YCB, CC BY 4.0, changed.', SH, ['15 were caught, 5 of them by light alone', 'passes on 9 of 11 parts', '300 photographs of the real object']),
 ('factory', 'The battery factory', 'physics', '2026-12-28', 'A whole cell plant in one X3D file, 292 metres long, from mixing to the final test.',
  ['Eleven steps and 268 machine places', 'The live page tries over 1,600 factories and rebuilds the plant as it finds better ones'], 'Use it to compare factories, not to budget one. Breakdown times and some prices are assumptions.', 'files:battery-factory/page/layout.json', ['mix', 'coat', 'form']),
 ('colossus', 'Topple: the Colossus', 'play', '2026-12-24', 'A plaster boxer, one iron ball low on one leg.',
  ['33 pieces, each a rigid body in Box3D', 'The ball takes one clean bite. Then the footing crumbles until the weight is outside it, and the top simply falls'], 'Tried in software graphics only, not on a real graphics card or phone.', 'x3d.gamedev:topple/source/README.md', ['An iron ball takes one clean bite', 'the footing under the lean crumbles', 'not on a real graphics card, phone or gamepad']),
 ('eiffel', 'The Eiffel Tower, solved', 'aec', '2026-12-13', 'The tower at real size, with 5,500 members that carry wind.',
  ['The live page solves the whole frame again while you drag the wind', 'Wind follows the European code, EN 1991-1-4'], 'An educational reconstruction, not a design. Sections are calibrated assumptions.', X + 'structures/README.md', ['5,500 members; EN 1991-1-4 wind (any speed, any direction) re-solved live']),
 ('ferris', 'A wheel of 250 metres', 'aec', '2026-12-13', 'An observation wheel whose spokes were tightened by calculation, so that none goes slack at any angle.',
  ['A wheel held at its hub hangs its rim from the lower spokes, not the upper', '36-fold symmetry: one sector is solved, and the turn does the rest'], 'An educational reconstruction, not a design.', X + 'structures/README.md', ['no spoke slackens at any angle', '36-fold symmetry']),
 ('canyon', 'The canyon of the Wind Lab', 'play', '2026-12-25', 'Six Adas learned to hang glide here from nothing, in a hundred simulated days.',
  ['The glider you see is one real simulated flight of day 100', 'Twelve strips of wing, each with its own lift, drag and stall, 120 times a second', 'Fourteen numbers link what she feels to how far she leans. They started at zero'], 'The station, the league and the world ranking are made up. Real hang gliders are not certified for loops.', 'x3d.gamedev:wind-lab/README.md', ['twelve strips of wing', 'They start at zero', 'one real simulated flight of day 100']),
 ('orbital', 'Sixteen orbitals', 'stem', '2026-11-07', 'Where an electron may be in hydrogen, from 1s to 4f. The formula is exact; only the drawing is ours.',
  ['Warm is where the wave is above zero, cool where it is below', 'Each surface holds the electron 80 times in 100', 'Norms checked while building: 0.999 to 1.000'], 'Each orbital is scaled to a like size. On average a 4f electron is twelve times as far out as a 1s one.', 'x3d.STEM:docs/studies/electron-cloud/README.md', []),
 ('orrery', 'The flywheel\'s first orrery', 'blender', '2026-11-19', 'An agent wrote it as a Blender script. Eight checks sent it back until it was right.',
  ['Checks passed by generation: 4, 5, 7, 8, 7, 7, 7, 8 of 8', 'Generation 4 made it prettier and broke a check. Seeing that is what the gate is for'], 'Its likeness to the reference render ended at 0.933, below the best generation at 0.954.', SH, ['passed 4, 5, 7, 8, 7, 7, 7 and 8 of 8 checks', '0.687, 0.736, 0.871, 0.954, 0.901, 0.919, 0.919 and 0.933'])]
# order on the shelf, hall, real size of one unit of the model in metres (None: it has no real size), page where it runs, its code
SITE, GAME, TREE = 'https://hagopjay.github.io/x3d.demo/demos/', 'https://hagopjay.github.io/x3d.gamedev/', 'https://github.com/hagopjay/'
SHELF = [('glasshead', 'life', .001, None, TREE + 'x3d_mcp/blob/HEAD/docs/speech.md'), ('topple', 'play', 1, GAME + 'topple/', TREE + 'x3d.gamedev/tree/HEAD/topple'), ('car', 'machines', 1, None, None), ('dancers', 'life', 1, SITE + 'dance/v1/', TREE + 'x3d.dance'), ('loomhall', 'places', 1, None, None),
 ('brain', 'science', .001, SITE + 'brain-torso/v1/', TREE + 'x3d.demo/tree/HEAD/docs/demos/brain-torso/v1'), ('onerobot', 'evidence', 1, SITE + 'one-robot/v1/', TREE + 'x3dlaws/blob/HEAD/ROS2.md'), ('market', 'places', None, None, None), ('humanoids', 'life', 1, None, None), ('eiffel', 'places', 1, SITE + 'structures/eiffel/', TREE + 'x3d.demo/tree/HEAD/docs/demos/structures'),
 ('sixhouses', 'evidence', 1, SITE + 'six-houses/v1/', TREE + 'x3dlaws/blob/HEAD/IFC.md'), ('climber', 'machines', 1, None, None), ('colossus', 'play', 1, GAME + 'topple/', TREE + 'x3d.gamedev/tree/HEAD/topple'), ('factory', 'machines', 1, None, None), ('orbital', 'science', None, SITE + 'electron-cloud-webgpu/v1/', TREE + 'x3d.STEM/tree/HEAD/docs/studies/electron-cloud'),
 ('canyon', 'play', 1, GAME + 'wind-lab/', TREE + 'x3d.gamedev/tree/HEAD/wind-lab'), ('ferris', 'places', 1, SITE + 'structures/ferris/', TREE + 'x3d.demo/tree/HEAD/docs/demos/structures'), ('drone', 'machines', 1, None, None), ('drill', 'evidence', 1, SITE + 'three-witnesses/v1/', TREE + 'x3dsure/blob/HEAD/COURT.md'), ('gearbox', 'machines', 1, None, TREE + 'x3d.loom/tree/HEAD/x3d.engineering/super-cad'),
 ('tower', 'evidence', 1, None, TREE + 'x3d.loom/tree/HEAD/x3d.physics/forge'), ('lab', 'places', 1, None, None), ('panda', 'machines', 1, None, None), ('bridge', 'evidence', 1, None, TREE + 'x3d.loom/tree/HEAD/x3d.engineering/proving-ground'), ('dominoes', 'evidence', 1, None, TREE + 'x3d.loom/tree/HEAD/x3d.engineering/proving-ground'), ('town', 'places', 1, None, None), ('orrery', 'evidence', None, SITE + 'blender-flywheel-forge/v1/', TREE + 'x3d.demo/tree/HEAD/docs/demos/blender-flywheel-forge/v1')]
# faults planted on purpose, and how many were caught. blind = the checker was finished before its author could tune it on these faults
FAULTS = [
 ('Gobbler GT, in simulation', 56, 56, False, 'files:gobbler-gt/README.md', ['56 of 56 caught']), ('Two humanoids', 16, 16, False, 'files:two-humanoids/README.md', ['all 16 noticed']),
 ('Gobbler\'s town', 10, 10, False, 'files:gobbler-village/README.md', ['all ten are refused']), ('Gearbox', 9, 9, False, 'files:' + G, ['9 of 9 planted faults caught']), ('Proving ground', 9, 9, False, P, ['now all nine are caught']),
 ('Forge engines', 5, 5, False, 'files:physics/PHYSICS-GUIDE.md', ['all five were caught']), ('Climbing printer twin', 14, 16, False, 'files:climbing-twin/README.md', ['Ours name 14']),
 ('Rumi, against a real robot', 7, 12, False, 'files:real-robot/README.md', ['How many of 12 planted faults do joint angles expose? | 4', '**7**']),
 ('Three witnesses, a drill and a bottle', 15, 16, False, SH, ['15 were caught, 5 of them by light alone']), ('glTF loader of three.js, faults that show', 69, 72, False, X + 'proved-equal/v2/README.md', ['69 of the 72 that change a picture were noticed']),
 ('Behaviour, held-out half', 46, 87, True, 'files:behaviour-court/README.md', ['| **46** |', 'held-out half (87 faults']), ('Loom court, two sets held back', 18, 36, True, 'files:x3dsure/README.md', ['**18 of 36, where'])]
ALSO = [
 ('Laws instead of pictures', 'Two files that must mean the same are drawn by one engine. 106 laws for X3D and 131 for glTF found 45 causes in ten engines.', 'x3dlaws:README.md', ['There are 106 laws for X3D', 'with 131 laws']),
 ('Laws of time', 'Six engines play 58 laws of clocks and events. No engine kept them all; after repairs ours keep every one that could be recorded.', X + 'over-time/v1/README.md', ['No engine kept all 58 laws', 'broke 8, 9 and 3 of them']),
 ('The meeting place', 'One X3D scene carries USD, glTF, ROS and IFC files and gives all 68 back, byte for byte.', X + 'meeting-place/v1/README.md', ['All 68 files come back byte for byte', '2,655 public files']),
 ('Stack it another way', '48 laws for layers in OpenUSD. A repair brings a Rust library from four broken laws to none.', X + 'same-stack/v1/README.md', ['from 4 broken laws to none']),
 ('The Third Witness', 'Blender looks at what a graph states. Of 65 facts with a physical reading, 63 were seen to be true.', SH, ['Of 65 facts with a physical reading, 63 were seen and 2 contradicted']),
 ('x3dsure', 'One court for a whole scene: its words, its numbers, and light. It may answer "unknown".', 'x3dsure:README.md', ['into one verdict']),
 ('Real robot, real recordings', 'A tuned simulation of the open quadruped Rumi misses 16 recordings kept back by 0.85 degrees on average. The published model misses by 4.91.', 'files:real-robot/README.md', ['4.91 degrees on average', '0.85 degrees on average']),
 ('SciVis bench', 'Nine scientific scenes from Blender to X3D and back. A whole human cell returned with all 12,281,055 voxels unchanged.', 'x3d.STEM:docs/SCIVIS-STATE-AND-VISION.md', ['all 12,281,055 of its voxels came back unchanged']),
 ('Town Square Wonders', 'The Eiffel Tower, a 250 m wheel, the Pantheon and Giza at real size, in your own town square through a phone.', SH, ['all at real size']),
 ('The games have a home', 'Seven of Ada and Rex\'s rooms and films are public, each with its source.', 'x3d.gamedev:README.md', ['Play them all']),
 ('Arsenal', 'A library that carries new Blender features into X3D 4, with an MCP server.', 'x3d-blender-io:arsenal/README.md', []),
 ('Forge', 'One X3D scene for seven engine setups, held to cases with exact answers.', 'x3d.loom:x3d.physics/forge/README.md', []),
 ('USD SimReady', 'X3D to OpenUSD SimReady and back is a core path of x3d_mcp, with five tools.', 'x3d_mcp:README.md', ['SimReady']),
 ('A climbing printer\'s twin', 'Two engines agree on its step: 336.9 N m in MuJoCo and 336.8 in Newton.', 'files:climbing-twin/README.md', ['peak motor torque 336.9 N m in MuJoCo and 336.8 in Newton'])]

# ---- what comes next. All of it is proposed. now = what exists already, with its source
A2, FP = 'x3d.docs:docs/atlas-bridge.md', 'files:physics/flight-path/FLIGHT-PATH.md'
HUB = dict(name='World Labs Atlas', line='The unit of Atlas is a posed frame: a camera, a picture and a depth map. X3D already has a node for each of those, so every world it makes can be asked questions. The ten cameras here are ten questions.',
  now=['Real calls were made in November: 36 of 36 cameras came back unchanged, and splats sat a median 37.8 mm from the nearest X3D solid', 'The API today: generate, chisel, text to image, photos to posed depth, posed images to splats, splats to mesh', 'World Labs says it will release Atlas\'s code and weights in early 2027, with no licence named yet', 'Its older Marble service and World API are to be switched off on 8 January 2027'], rights='Pictures made on free credits belong to World Labs and are for personal, non-commercial use. The world on show here is our own Loomhall, cut into splats by a script of ours. Nothing in it was captured or trained.', source=A2,
  links=[['Atlas in our Loom', 'https://github.com/hagopjay/x3d.docs/blob/HEAD/docs/atlas-bridge.md'], ['Atlas endpoints', 'https://vr.org/articles/world-labs-atlas-six-api-endpoints-splats-to-mesh-open-access-2026'], ['Weights in 2027', 'https://radiancefields.com/world-labs-plans-to-release-atlas-code-and-weights-in-2027'], ['World API docs', 'https://docs.worldlabs.ai/llms.txt']])
check('hub', A2, ['36 of 36', 'median 37.8 mm'])
NEXT = [
 ('valid', 'Validation', 'kernel', 'Give a made-up world an exam', 'Atlas kept 84.1% of the outlines in our room, and nobody had to like the picture to know it.', 'Send nine scenes with known answers through Atlas and mark what comes back.', 'the marks do not tell a good world from one with a planted fault.', 'x3d.docs:docs/atlas-bridge.md', ['84.1%']),
 ('usd', 'More OpenUSD', 'usd', 'One splat cloud and one exam in every format', 'One cloud went through PLY, X3D, USD and glTF and came back within 1 of 255 in every pixel. Physics exams do not cross into USD yet.', 'Write the exam as USD attributes and let Newton and PhysX sit it.', 'the coming USD physics standard brings its own expected answers. Then we use those.', 'x3d.nVidia:ATLAS.md', ['max Δ **1/255**', 'ratified 3 Sep 2026']),
 ('phys', 'Physics', 'physics', 'Splats that fall, knock and break', 'Balls dropped on Atlas\'s own collision boxes: 61 of 323 came to rest 100 mm or more too high.', 'Keep X3D\'s solids for contact and bind the splats to them as skin.', 'the seam between skin and solid shows at play speed.', 'x3d.docs:docs/atlas-bridge.md', ['61 of 323 land 100 mm or more too high']),
 ('blend', 'Blenderizer', 'blender', 'Bring home only the paint', 'Atlas\'s pictures, baked onto our exact geometry, gave straight shelves and a flat floor, 22.9 dB from what Atlas painted.', 'Make it one button: a room goes out, its paint comes back, a clean X3D file is saved.', 'cleaning up by hand still takes longer than modelling the room.', 'x3d.docs:docs/atlas-bridge.md', ['22.9 dB']),
 ('xgpu', 'xgpu', 'gpu', 'Walk through a captured world', 'x3d.wgpu already draws splat clouds within 0.017 grey levels of X_ITE on average.', 'Two million splats with collision boxes, on one named graphics card, at 60 pictures a second.', 'sorting takes more than a third of the frame.', 'x3d.wgpu:docs/SPLATS-3DGS.md', ['**0.015–0.017**']),
 ('jepa', 'JEPA', 'ml', 'A model that is surprised by the impossible', 'Trained on an X3D scene, ours needed about 90 labels where direct training needed 900. It has never seen a splat.', 'Train on Atlas views of the same corridor and test it on vanishing and time-reversed walkers.', 'surprise is no better than on plain renders, a score of 0.80.', 'x3d.jepa:README.md', ['with 90 labels', 'mean AUC about 0.80']),
 ('lean', 'Lean', 'proof', 'Prove the mathematics of a splat', '72 theorems about X3D are checked, quaternions and transforms among them. None is about splats.', 'Prove that a splat\'s covariance survives a turn, a scale and a change of file format.', 'one theorem takes more than a week without a larger library.', 'x3d.lean:README.md', ['72 theorems, 0 sorry']),
 ('dspy', 'DSPy', 'loom', 'Let the score write the prompt', 'A learned prompt lifted scenes that are valid at the first try from 33.6% to 73.0%.', 'Tune Atlas prompts against measured depth and outlines, never against taste.', 'the gain vanishes on rooms the optimiser has not seen.', 'x3d.onto:dspy/README.md', ['33.6% to 73.0%']),
 ('onto', 'Ontology', 'proof', 'Every splat knows what it is part of', 'From shapes and places alone, a program drafted 77 of 95 links that people had written by hand.', 'Give each splat the name of the X3D node it covers, then ask the world questions.', 'names bleed across edges more than one splat in twenty.', 'files:ontology-witness/opus/README.md', ['77 of the 95 links']),
 ('real', 'Reality', 'physics', 'Measure one real thing', 'Every check so far compares sums with sums. The first step outside is a phone and a row of dominoes.', 'Film real dominoes, rebuild them as splats and give them the same exam.', 'hand-held film is more than 10% off after a day of work.', FP, ['Nothing has been measured on a real object', 'more than 10% off after a day of work'])]

works = []
for k, name, wheel, day, line, facts, limit, src, q in WORKS:
    at, hall, metre, live, code = next((i, *r[1:]) for i, r in enumerate(SHELF) if r[0] == k); check(name, src, q); info = json.loads((pathlib.Path(a.out).parent / 'works' / f'{k}.json').read_text()); works.append(dict(at=at, k=k, hall=hall, metre=metre, live=live, code=code, size=[round(x * info['unit'] * metre, 4) for x in info['box']] if metre else None, name=name, wheel=wheel, day=day, line=line, facts=facts, limit=limit, source=src, tris=info['tris'], whole=info['whole'], parts=info['parts'], seconds=round(info['frames'] / info['fps'], 1) if info['frames'] > 1 else 0))
works.sort(key=lambda w: w.pop('at')); check('The Loomhall', O, ['worst timber at 97 %', 'overloaded more than 100 times'])
wheels = {d['id'] for d in json.loads((pathlib.Path(a.out) / 'meta.json').read_text())['domains']}; bad += [f'{w["k"]}: no wheel {w["wheel"]}' for w in works if w['wheel'] not in wheels]
for n, c, o, b, s, q in FAULTS: check(n, s, q)
for n, l, s, q in ALSO: check(n, s, q)
for r in NEXT: check(r[1], r[7], r[8])
check('usd', FP, ['No exam has crossed into USD yet'])
if bad: raise SystemExit('\n'.join(bad))
out = pathlib.Path(a.out); dump = lambda d: json.dumps(d, indent=1, ensure_ascii=False) + '\n'
(out / 'week.json').write_text(dump({'from': '2026-12-22', 'to': '2027-01-02', 'works': works, 'faults': [dict(name=n, caught=c, of=o, blind=b, source=s) for n, c, o, b, s, _ in FAULTS], 'also': [dict(name=n, line=l, source=s) for n, l, s, _ in ALSO]}))
(out / 'next.json').write_text(dump({'hub': HUB, 'cameras': [dict(k=k, name=n, wheel=w, idea=i, now=now, first=f, wrong=x, source=s) for k, n, w, i, now, f, x, s, _ in NEXT]}))
print(len(works), 'works,', len(FAULTS), 'fault sets,', len(ALSO), 'more,', len(NEXT), 'directions; every quote found')
