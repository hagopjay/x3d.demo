// The six wonders. Positions are the "World's Fair" layout: metres east (e) and north (n) of the fair's origin.
// Every model's front faces +Z; at placement it is turned to face the viewer (the Belvedere, or you).
// foot = [x, z, r] circles in model metres, used to keep over-scale wonders apart. plinth = [x, z, width, depth] or [x, z, radius].
// r = footprint radius (m) for spacing, the mini-map and the "too close" rule. glow = night-light recipe (see main.js).
export const BELVEDERE = { e: 0, n: -420 };       // where you stand in the fair: 420 m south of the tower

export const LANDMARKS = [
  { id: 'eiffel', name: 'Tour Eiffel', place: 'Paris, 1889', h: 330, r: 70, e: 0, n: 0, color: '#338ced', w: 184,
    foot: [[0, 0, 100]],
    plinth: [[0, 0, 188, 188]],
    line: '330 m of wrought iron, 5,500 members, from the repo’s X3D 4.0 engineering masterclass.',
    facts: ['18,038 iron parts, 2.5 million rivets', 'Leans up to 18 cm away from the sun on a hot day', 'Sparkles for five minutes every hour after dark'],
    glow: { kind: 'sparkle', mats: /^App_(Iron|Highlight)/, count: 4200, color: [1, 0.82, 0.5] } },
  { id: 'ferris', name: 'Observation Wheel', place: 'Aurelia Horizon 250', h: 270, r: 140, e: 480, n: 180, color: '#0aac23', w: 265,
    foot: [[-70, 0, 75], [70, 0, 75]],
    plinth: [[0, 0, 170, 114]],
    line: '250 m rim, 36 capsules that stay level as it turns once every 90 s. The repo’s wheel masterclass, animated.',
    facts: ['144 tension spokes, prestressed so none goes slack', 'Hub 137 m up', 'Taller than the London Eye (135 m) and the High Roller (167.6 m)'],
    glow: { kind: 'rim', radius: 125.6, hub: 137, count: 720 } },
  { id: 'geosphere', name: 'Geodesic Sphere', place: 'after Spaceship Earth, EPCOT 1982', h: 54.9, r: 32, e: -300, n: -120, color: '#00a888', w: 50.3,
    foot: [[0, 0, 32]],
    plinth: [[0, 0, 32]],
    line: 'A 50.3 m sphere of 15,360 facets on six legs, the proportions of EPCOT’s icon. Its skin turns to glass, so you can see the spiral ride inside.',
    facts: ['Fuller-style icosahedral geodesic, frequency 16', 'Each panel rises to a point: three facets per panel', '18 storeys tall'],
    glow: { kind: 'facets', mats: /^Geo_Skin/, count: 2600, color: [0.75, 0.85, 1] } },
  { id: 'pantheon', name: 'Pantheon', place: 'Rome, c. 126 AD', h: 43.3, r: 58, e: 260, n: -170, color: '#e24d8b', w: 57.2,
    foot: [[0, 4, 46]],
    plinth: [[0, 10, 66, 84]],
    line: 'Your Marble capture of the interior, 485,000 Gaussian splats, fused into one textured mesh and set inside a see-through drum, dome and portico at real size.',
    facts: ['43.3 m dome: the largest unreinforced concrete dome, still', 'The oculus, 8.2 m across, has no glass: rain falls in', 'The sun’s disc walks the coffers through the day'],
    glow: { kind: 'oculus' } },
  { id: 'giza', name: 'Pyramids of Giza', place: 'Khufu, Khafre, Menkaure', h: 138.5, r: 520, e: -700, n: 380, color: '#d28e05', w: 230.4,
    foot: [[0, 0, 150], [-354, -334, 145], [-739, -575, 70]],
    plinth: [[0, -54, 236, 126], [-354, -334, 221, 221], [-739, -575, 109, 109]],
    line: 'Khufu as it stands (138.5 m), cut on its passage plane so the chambers open, with Khafre and Menkaure at Petrie’s offsets. Cycles-baked light.',
    facts: ['Khufu: 230.3 m square, 2.3 million blocks', 'The King’s Chamber is lined in Aswan granite', 'Tallest structure on Earth for 3,800 years'],
    glow: { kind: 'sonlumiere' } },
  { id: 'bridge', name: 'Suspension Bridge', place: 'Golden Gate proportions', h: 230, r: 1560, e: 0, n: 1350, color: '#e76624', w: 3126,
    foot: Array.from({ length: 33 }, (_, i) => [-1536 + 96 * i, 0, 50]),
    plinth: [[-640, 0, 64, 64], [640, 0, 64, 64], [-983, 0, 60, 50], [983, 0, 60, 50]],
    line: '1,280 m main span between 227 m towers, the road 67 m over your street, 3.1 km end to end. International Orange.',
    facts: ['Two 0.92 m main cables of 27,572 wires each', 'Suspenders every 15.24 m (50 ft)', 'Its towers rise 227 m, about 65 storeys'],
    glow: { kind: 'necklace', count: 900 } },
];
export const byId = Object.fromEntries(LANDMARKS.map((l) => [l.id, l]));
