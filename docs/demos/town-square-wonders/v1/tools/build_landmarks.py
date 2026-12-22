#!/usr/bin/env python3
"""
build_landmarks.py - bake the six Town Square Wonders into real-size GLB (web, WebXR) and USDZ (iPhone Quick Look).

    python3 tools/build_landmarks.py [--only eiffel,ferris,...] [--repo path/to/x3d.demo/docs/demos]

Every model: metres, +Y up, ground at y = 0, footprint centred on the origin, its "front" facing +Z.

  eiffel     structures/eiffel/eiffel_engineering.x3d          the repo's engineering masterclass (5,500 members)
  ferris     structures/ferris/ferris_engineering.x3d          Aurelia Horizon 250 wheel; rotor + 36 level capsules ANIMATE
  giza       masonic-lodge/v4/giza-lodge.x3d                   Cycles-baked Khufu in section, Khafre, Menkaure (textures)
  pantheon   gobbler-worlds-within/.../pantheon.x3d            50,058 Gaussian splats -> surfel mesh, inside a procedural
                                                               drum, dome and portico, cut open so you can see in
  geosphere  procedural                                        a 50.3 m faceted geodesic sphere on six legs
                                                               (the proportions of Spaceship Earth, Epcot, 1982)
  bridge     procedural                                        a suspension bridge with Golden Gate proportions
                                                               (1,280 m main span, 227 m towers, 67 m deck)
Needs: numpy, Pillow, usd-core. Writes assets/<id>.glb, assets/<id>.usdz and assets/manifest.json.
Compress afterwards with tools/compress.sh (meshopt + quantisation, glTF-Transform).
"""
import argparse, json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakelib import (Bucket, X3DReader, node, write_glb, write_usdz, stats, clip_below, srgb_to_lin, axis_angle_quat,
                     quat_matrix, box, beam, tube, cylinder, orient_out, floats, uv_sphere)

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets")


def yrot(deg):
    m = np.eye(4); m[:3, :3] = quat_matrix(axis_angle_quat((0, 1, 0), math.radians(deg))); return m


def T(x=0, y=0, z=0):
    m = np.eye(4); m[:3, 3] = (x, y, z); return m


# ======================================================================================================= EIFFEL
def eiffel(repo):
    X = X3DReader(os.path.join(repo, "structures/eiffel/eiffel_engineering.x3d"))
    b = Bucket()
    for d in ("Eiffel_Tower_Monument", "Live_Engineering_Kinematics"):
        X.walk(X.defs[d], np.eye(4), b, skip={"Site_ChampDeMars_Context"})
    # ground datum y = -3 (WorldInfo) becomes 0; foundations below are clipped so it stands ON your street
    for m, lst in b.parts.items():
        b.parts[m] = [(v + [0, 3.0, 0], f, c, uv) for v, f, c, uv in lst]
    clip_below(b, 0.0)
    mats = X.mats
    for k, m in mats.items():         # wrought iron holds up in daylight AR with a faint self-illumination
        if k.startswith("App_Iron") or k in ("App_Highlight", "App_Deck", "App_Roof"):
            m["emissive"] = np.clip(m["base"], 0, 1) * 0.10
    # the base's corner faces +Z (a view of two legs and the arch between them reads best from the street)
    root = node("Eiffel", prims=b.prims())
    root["r"] = tuple(axis_angle_quat((0, 1, 0), math.pi / 4))
    return root, mats, dict(height=330.0, note="as authored: 334.5 m datum to antenna tip")


# ======================================================================================================= FERRIS
def ferris(repo):
    X = X3DReader(os.path.join(repo, "structures/ferris/ferris_engineering.x3d"))
    static, rotor, cap = Bucket(), Bucket(), Bucket()
    mon = X.defs["Aurelia_250_Wheel_Monument"]
    X.walk(mon, np.eye(4), static, skip={"Station_And_Waterfront_Context"}, stop={"Wheel_Rotor_Group"})
    rg = X.defs["Wheel_Rotor_Group"]
    hub = floats(rg.attrib.get("translation", "0 137 0"))
    carriers = []
    for c in rg:
        d = c.attrib.get("DEF", "")
        if d.startswith("Capsule_Carrier_"):
            carriers.append(floats(c.attrib["translation"]))
        elif d in ("Wheel_Sector_Canonical", "Capsule_Canonical"):
            continue                          # prototypes: drawn through their USEs
        else:
            X.walk(c, np.eye(4), rotor)
    X.walk(X.defs["Capsule_Canonical"], np.eye(4), cap, via_use=True)
    clip_below(static, 0.0)
    period = 90.0                             # Wheel_Cycle_Clock cycleInterval: one revolution in 90 s
    caps = []
    cap_prims = cap.prims()
    for i, p in enumerate(carriers):
        caps.append(node(f"Carrier_{i}", t=p, children=[node(f"Capsule_{i}", prims=cap_prims, spin=dict(axis="z", period=period, sign=-1))]))
    rot = node("Rotor", prims=rotor.prims(), children=caps, t=hub, spin=dict(axis="z", period=period, sign=1))
    root = node("Ferris", prims=static.prims(), children=[rot])
    return root, X.mats, dict(height=269.7, note="Aurelia Horizon 250: 250 m rim, hub 137 m, 36 capsules, 144 spokes; one turn in 90 s")


# ======================================================================================================== GIZA
def giza(repo):
    path = os.path.join(repo, "masonic-lodge/v4/giza-lodge.x3d")
    X = X3DReader(path)
    b = Bucket()
    skip = {"OB_Plateau_sand", "OB_Plateau_sand_round_Khufu", "OB_Excavation_pit", "OB_Capstone__symbolic_",
            "OB_Capstone_radiance", "OB_Bedrock_rock", "OB_Bedrock_section_face", "OB_Bedrock_passages_and_chambers"}
    for el in X.root.find("Scene"):
        X.walk(el, yrot(-90), b, skip=skip)       # Khufu's section face (+X in the source) turns to face +Z
    mats = {k: v for k, v in X.mats.items()}
    for m in mats.values():
        m["unlit"] = True; m["double"] = True        # baked Cycles light; the section has open voids
    root = node("Giza", prims=b.prims())
    return root, mats, dict(height=138.5, note="Khufu as it stands today (138.5 m), cut on its passage plane; Khafre and Menkaure at Petrie's offsets")


# =================================================================================================== GEOSPHERE
def icosphere(freq):
    t = (1 + 5 ** 0.5) / 2
    V = np.array([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
                  [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]], float)
    V /= np.linalg.norm(V, axis=1)[:, None]
    F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
         [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    tris = []
    for a, b_, c in F:
        A, B, C = V[a], V[b_], V[c]
        P = {}
        for i in range(freq + 1):
            for j in range(freq + 1 - i):
                p = A + (B - A) * i / freq + (C - A) * j / freq
                P[(i, j)] = p / np.linalg.norm(p)
        for i in range(freq):
            for j in range(freq - i):
                tris.append((P[(i, j)], P[(i + 1, j)], P[(i, j + 1)]))
                if j < freq - i - 1:
                    tris.append((P[(i + 1, j)], P[(i + 1, j + 1)], P[(i, j + 1)]))
    return np.array(tris)


def geosphere(repo):
    R, top = 25.15, 54.9                   # 165 ft diameter, 180 ft tall
    yc = top - R
    tris = icosphere(16) * R                # 5,120 panels
    # each panel becomes three facets meeting at a raised point (the sphere's famous pyramidal skin)
    P, F = [], []
    for a, b_, c in tris:
        m = (a + b_ + c) / 3
        apex = m / np.linalg.norm(m) * (np.linalg.norm(m) + 0.42)
        for p, q in ((a, b_), (b_, c), (c, a)):
            k = len(P); P += [p, q, apex]; F.append([k, k + 1, k + 2])
    P = np.array(P) + [0, yc, 0]; F = np.array(F)
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = np.einsum("ij,ij->i", n, P[F[:, 0]] - [0, yc, 0]) < 0
    F[bad] = F[bad][:, [0, 2, 1]]
    skin = Bucket(); skin.add("Geo_Skin", P, F, 0.0)
    # dark inner sphere, so the joints read as shadow lines and nothing shows through
    v, f = uv_sphere(R * 0.985, 48, 24); skin.add("Geo_Inner", v + [0, yc, 0], f, math.pi)
    # three pairs of legs to a ring beam under the equator, and a band at the base of the sphere
    ring_y, ring_r = yc - R * 0.74, R * 0.68
    for k in range(3):
        for s in (-1, 1):
            ang = math.radians(k * 120 + s * 11)
            footang = math.radians(k * 120 + s * 18)
            top_p = (ring_r * math.cos(ang), ring_y, ring_r * math.sin(ang))
            foot = (R * 0.86 * math.cos(footang), 0.0, R * 0.86 * math.sin(footang))
            v, f = beam(foot, top_p, 2.6, 3.4); skin.add("Geo_Concrete", v, f)
    for i in range(36):
        a0, a1 = 2 * math.pi * i / 36, 2 * math.pi * (i + 1) / 36
        v, f = beam((ring_r * math.cos(a0), ring_y, ring_r * math.sin(a0)), (ring_r * math.cos(a1), ring_y, ring_r * math.sin(a1)), 2.2, 2.6)
        skin.add("Geo_Concrete", v, f)
    v, f = cylinder(R * 0.9, 0.8, 72); skin.add("Geo_Concrete", v + [0, 0.4, 0], f, 0.6)      # plinth
    mats = {
        "Geo_Skin": dict(base=srgb_to_lin([0.90, 0.92, 0.95]), metallic=0.8, roughness=0.26, opacity=1, emissive=srgb_to_lin([0.05, 0.055, 0.06])),
        "Geo_Inner": dict(base=srgb_to_lin([0.12, 0.13, 0.15]), metallic=0.3, roughness=0.6, opacity=1, emissive=np.zeros(3)),
        "Geo_Concrete": dict(base=srgb_to_lin([0.78, 0.77, 0.74]), metallic=0.0, roughness=0.85, opacity=1, emissive=np.zeros(3)),
    }
    root = node("Geosphere", prims=skin.prims())
    return root, mats, dict(height=top, note="50.3 m geodesic sphere, 5,120 panels x 3 facets, 54.9 m tall: Spaceship Earth's proportions")


# ====================================================================================================== BRIDGE
def bridge(repo):
    main, side = 1280.0, 343.0
    xt = main / 2; xa = xt + side             # towers at +/-640 m, anchorages at +/-983 m
    deck, depth, half_w = 67.0, 7.6, 13.7      # road level, truss depth, half the cable spacing (27.4 m)
    tower_h, sag = 227.0, 143.0
    saddle = tower_h - 4.0
    panel = 15.24                              # 50 ft panels: suspender spacing
    orange, road, concrete, cablem = "GG_Orange", "GG_Road", "GG_Concrete", "GG_Cable"
    b = Bucket()

    def cable_y(x):
        ax = abs(x)
        if ax <= xt:                            # main span parabola: saddle at the towers, low point at mid-span
            return saddle - sag * (1 - (ax / xt) ** 2)
        u = (ax - xt) / side                    # side span: chord from saddle to the anchorage, 9 m sag
        y0, y1 = saddle, deck + 4.0
        return y0 + (y1 - y0) * u - 4 * 9.0 * u * (1 - u)

    # --- deck: road slab, stiffening truss (top and bottom chords, verticals, diagonals, lateral bracing), railings
    n_pan = int(round(2 * xa / panel)); xs = np.linspace(-xa, xa, n_pan + 1)
    v, f = box((2 * xa, 0.6, 2 * half_w + 1.2)); b.add(road, v + [0, deck - 0.3, 0], f)
    for z in (-half_w, half_w):
        for y, w, d in ((deck - 0.8, 1.0, 1.0), (deck - depth, 1.0, 1.0)):
            v, f = box((2 * xa, d, w)); b.add(orange, v + [0, y, z], f)
        for i, x in enumerate(xs):
            v, f = beam((x, deck - depth, z), (x, deck - 0.8, z), 0.6, 0.6); b.add(orange, v, f)
            if i < n_pan:
                x2 = xs[i + 1]
                a, c = ((x, deck - depth, z), (x2, deck - 0.8, z)) if i % 2 else ((x, deck - 0.8, z), (x2, deck - depth, z))
                v, f = beam(a, c, 0.5, 0.5); b.add(orange, v, f)
        v, f = box((2 * xa, 1.1, 0.25)); b.add(orange, v + [0, deck + 0.55, z * 1.04], f)       # railing
    for i in range(n_pan):
        x, x2 = xs[i], xs[i + 1]
        v, f = beam((x, deck - depth, -half_w), (x2, deck - depth, half_w), 0.4, 0.4); b.add(orange, v, f)
        if i % 2 == 0:
            v, f = beam((x, deck - depth, -half_w), (x, deck - depth, half_w), 0.5, 0.5); b.add(orange, v, f)

    # --- towers: two stepped legs (Art Deco setbacks), portal struts, piers
    leg_z = half_w + 2.5
    steps = [(0.0, 75.0, 10.0, 16.5), (75.0, 135.0, 9.0, 13.5), (135.0, 185.0, 8.0, 11.0), (185.0, tower_h, 7.0, 9.0)]
    for xtw in (-xt, xt):
        v, f = box((40, 12, 2 * leg_z + 22)); b.add(concrete, v + [xtw, 6, 0], f)          # pier / fender
        for s in (-1, 1):
            for y0, y1, wz, wx in steps:
                v, f = box((wx, y1 - y0, wz)); b.add(orange, v + [xtw, (y0 + y1) / 2, s * leg_z], f)
            # vertical fins on the outer face (the towers' famous fluting)
            for k in (-1, 0, 1):
                v, f = box((1.0, tower_h - 80, 0.8)); b.add(orange, v + [xtw + k * 3.0, 80 + (tower_h - 80) / 2, s * (leg_z + 4.6)], f)
            v, f = box((7.5, 3.0, 9.5)); b.add(orange, v + [xtw, tower_h + 1.5, s * leg_z], f)  # saddle housing
        for y, h in ((deck - depth - 6, 6.0), (130.0, 9.0), (172.0, 8.0), (205.0, 7.0), (tower_h - 4, 8.0)):
            v, f = box((6.0, h, 2 * leg_z)); b.add(orange, v + [xtw, y, 0], f)
            if y > deck:                        # portal panels with recessed slots
                for k in range(-3, 4):
                    v, f = box((6.4, h * 0.7, 0.9)); b.add(orange, v + [xtw, y, k * leg_z / 4.2], f)

    # --- main cables, suspenders, anchorages
    xc = np.linspace(-xa, xa, int(2 * xa / 12) + 1)
    for z in (-half_w, half_w):
        pts = [(x, cable_y(x), z) for x in xc]
        for a, c in zip(pts[:-1], pts[1:]):
            v, f = tube(a, c, 0.46, 10); b.add(cablem, v, f, 1.2)
        for x in np.arange(-xa + panel, xa - panel / 2, panel):
            if abs(abs(x) - xt) < panel * 0.6:
                continue
            y = cable_y(x)
            if y - deck > 2.5:
                v, f = tube((x, deck + 0.5, z), (x, y, z), 0.12, 4); b.add(orange, v, f)
    for s in (-1, 1):
        x0 = s * (xa + 30)
        v, f = box((60, deck + 12, 2 * half_w + 30)); b.add(concrete, v + [x0, (deck + 12) / 2, 0], f)       # anchorage block
        v, f = box((40, 14, 2 * half_w + 34)); b.add(concrete, v + [x0 + s * 10, deck + 12 + 7 - 12, 0], f)
        # approach viaduct ramps down to the ground over 520 m
        xr0, xr1 = s * (xa + 60), s * (xa + 580)
        L = abs(xr1 - xr0); slope_ang = math.atan2(deck, L)
        mid = ((xr0 + xr1) / 2, deck / 2, 0.0)
        v, f = box((math.hypot(L, deck), 1.2, 2 * half_w + 1.2))
        Rm = np.eye(4); Rm[:3, :3] = quat_matrix(axis_angle_quat((0, 0, 1), -s * slope_ang)); Rm[:3, 3] = mid
        b.add(road, v, f, M=Rm)
        for k in range(1, 9):
            x = xr0 + (xr1 - xr0) * k / 9; yy = deck * (1 - k / 9)
            if yy > 3:
                for zz in (-half_w + 3, half_w - 3):
                    v, f = box((3, yy - 1.2, 3)); b.add(concrete, v + [x, (yy - 1.2) / 2, zz], f)
    mats = {
        orange: dict(base=srgb_to_lin([0.753, 0.212, 0.173]), metallic=0.15, roughness=0.55, opacity=1, emissive=srgb_to_lin([0.06, 0.012, 0.008])),
        cablem: dict(base=srgb_to_lin([0.70, 0.20, 0.16]), metallic=0.3, roughness=0.45, opacity=1, emissive=srgb_to_lin([0.05, 0.01, 0.008])),
        road: dict(base=srgb_to_lin([0.20, 0.20, 0.21]), metallic=0.0, roughness=0.9, opacity=1, emissive=np.zeros(3)),
        concrete: dict(base=srgb_to_lin([0.70, 0.69, 0.66]), metallic=0.0, roughness=0.9, opacity=1, emissive=np.zeros(3)),
    }
    root = node("Bridge", prims=b.prims())
    return root, mats, dict(height=tower_h + 3, length=2 * (xa + 580), note="Golden Gate proportions: 1,280 m main span, 343 m side spans, towers 227 m, road 67 m above the ground, cables 0.92 m")


# ==================================================================================================== PANTHEON
R_INT = 21.65            # interior radius (diameter 43.3 m = height to the oculus)
def load_splats(path):
    import re
    s = open(path).read(); gs = s[s.find("<GaussianSplats"):]
    g = lambda k: np.array(re.search(r"\s" + k + r'="([^"]*)"', gs).group(1).split(), dtype=np.float64)
    P = g("positions").reshape(-1, 3); S = g("scales").reshape(-1, 3); Q = g("orientations").reshape(-1, 4)
    O = g("opacities"); C = g("sphericalHarmonicsDegree0Coef0").reshape(-1, 3)
    # the file's Transform rotates pi about X: apply it to positions and orientations
    P[:, 1] *= -1; P[:, 2] *= -1
    qx = np.array([1.0, 0, 0, 0])            # x y z w quaternion of a pi turn about X
    x1, y1, z1, w1 = qx; x2, y2, z2, w2 = Q.T
    Q = np.c_[w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
              w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2]
    return P, S, Q / np.linalg.norm(Q, axis=1)[:, None], O, C


def quat_mats(Q):
    x, y, z, w = Q.T
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
                     np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
                     np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], 1)


def pantheon(repo, report):
    path = os.path.join(repo, "gobbler-worlds-within/v1/data/worlds/pantheon/pantheon.x3d")
    P, S, Q, O, C = load_splats(path)
    n0 = len(P)
    # --- fit the capture to the real building. A generated world is not survey data, so one isotropic scale is used:
    # floor to the top of the dome = 43.3 m (the Pantheon's interior height, equal to its diameter).
    r = np.hypot(P[:, 0], P[:, 2])
    floor_y = np.percentile(P[r < 6, 1], 3)
    top_y = np.percentile(P[(r < 3) & (O > 0.3), 1], 99.9)
    k = 2 * R_INT / (top_y - floor_y)
    P = (P - [0, floor_y, 0]) * k; S = S * k
    report.update(splats_in=int(n0), scale_to_metres=round(float(k), 4), floor_capture=round(float(floor_y), 3), dome_top_capture=round(float(top_y), 3))
    # --- splat -> surfel: each Gaussian becomes a flat hexagon on its two widest axes, cut at its alpha = 0.25 contour
    # --- 1. a surface of revolution fitted to the splats: the wall by height, the dome by angle about its springing
    H = 2 * R_INT; oc_r = 4.1
    r = np.hypot(P[:, 0], P[:, 2]); y = P[:, 1]
    ok = (O > 0.3) & (r > 5) & (y > 0.8) & (r < 15 * k)
    r_wall = float(np.percentile(r[ok & (y > 3) & (y < 12)], 55))
    yc = H - r_wall
    def run_med(a):
        a = np.asarray(a, float); return np.array([np.median(a[max(0, i - 2):i + 3]) for i in range(len(a))])
    ys = np.arange(0.0, yc, 1.5)
    rw = [np.percentile(r[ok & (np.abs(y - y0) < 1.2)], 55) if (ok & (np.abs(y - y0) < 1.2)).sum() > 40 else r_wall for y0 in ys]
    rw = run_med(rw)
    rho = np.hypot(r, y - yc); phi = np.arctan2(y - yc, r)
    phis = np.linspace(0, math.radians(84), 22)
    md = (O > 0.3) & (y > yc - 1) & (rho > r_wall * 0.5) & (rho < r_wall * 1.5)
    rd = [np.percentile(rho[md & (np.abs(phi - p) < math.radians(3))], 55) if (md & (np.abs(phi - p) < math.radians(3))).sum() > 25 else r_wall for p in phis]
    rd = run_med(rd)
    prof_in = [(float(a), float(b_)) for a, b_ in zip(rw, ys)] + [(float(q * math.cos(p)), float(yc + q * math.sin(p))) for q, p in zip(rd, phis)]
    prof_in = [p for p in prof_in if p[0] > oc_r + 0.3] + [(oc_r, H)]
    seglen = [math.hypot(prof_in[i + 1][0] - prof_in[i][0], prof_in[i + 1][1] - prof_in[i][1]) for i in range(len(prof_in) - 1)]
    s_at = np.concatenate([[0], np.cumsum(seglen)]); Ls = float(s_at[-1])
    report.update(profile_points=len(prof_in), wall_radius_m=round(r_wall, 2), springing_m=round(yc, 2))

    # --- 2. bake every splat near that surface into a texture (Gaussian footprint, opacity-weighted), pull-push fill
    Rp = np.array(prof_in); A_ = Rp[:-1]; B_ = Rp[1:]; AB = B_ - A_
    q2 = np.c_[r, y]
    t = np.clip((((q2[:, None, :] - A_[None]) * AB[None]).sum(-1)) / (AB ** 2).sum(-1)[None], 0, 1)
    proj = A_[None] + t[..., None] * AB[None]
    dist = np.linalg.norm(q2[:, None, :] - proj, axis=-1); seg = dist.argmin(1); ii = np.arange(len(P))
    d_surf = dist[ii, seg]
    nin = np.c_[-AB[:, 1], AB[:, 0]] / np.linalg.norm(AB, axis=1)[:, None]          # inward normal of each profile segment
    inside = ((q2 - proj[ii, seg]) * nin[seg]).sum(1) > 0
    s_par = s_at[seg] + t[ii, seg] * np.array(seglen)[seg]
    theta = np.mod(np.arctan2(P[:, 0], P[:, 2]), 2 * np.pi)
    rgb_all = np.clip((0.5 + 0.28209479 * C) * 1.12 + 0.02, 0, 1)
    sig = np.sqrt(np.sort(S, 1)[:, 2] * np.sort(S, 1)[:, 1])
    TW, TH = 2048, 1024
    acc = np.zeros((TH, TW, 3), np.float32); wsum = np.zeros((TH, TW), np.float32)
    on_wall = (d_surf < 4.5) & (O > 0.08) & (y > 0.6)
    for j in np.flatnonzero(on_wall):
        rr0 = max(proj[j, seg[j], 0], 1.0)
        cu, cv = theta[j] / (2 * np.pi) * TW, s_par[j] / Ls * TH
        su, sv = max(0.7, sig[j] / (2 * np.pi * rr0) * TW), max(0.7, sig[j] / Ls * TH)
        ru, rv = int(min(28, 2.2 * su)) + 1, int(min(28, 2.2 * sv)) + 1
        us = np.arange(int(cu) - ru, int(cu) + ru + 1); vs = np.arange(max(0, int(cv) - rv), min(TH, int(cv) + rv + 1))
        if not len(vs):
            continue
        g = np.exp(-0.5 * (((us[None, :] + 0.5 - cu) / su) ** 2 + ((vs[:, None] + 0.5 - cv) / sv) ** 2)) * O[j] * math.exp(-0.5 * (d_surf[j] / 1.8) ** 2)
        uw = np.mod(us, TW)
        acc[vs[:, None], uw[None, :]] += g[..., None] * rgb_all[j]
        wsum[vs[:, None], uw[None, :]] += g
    from PIL import Image, ImageFilter
    def pull_push(acc, w):
        lv = [(acc, w)]
        while min(lv[-1][1].shape) > 2:
            a, ww = lv[-1]; h2, w2 = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
            a = a[:h2, :w2]; ww = ww[:h2, :w2]
            A2 = a.reshape(h2 // 2, 2, w2 // 2, 2, 3).sum((1, 3)); W2 = ww.reshape(h2 // 2, 2, w2 // 2, 2).sum((1, 3))
            lv.append((A2, W2))
        col = lv[-1][0] / np.maximum(lv[-1][1], 1e-6)[..., None]
        for a, ww in reversed(lv[:-1]):
            up = np.stack([np.array(Image.fromarray(col[..., c].astype(np.float32), "F").resize((a.shape[1], a.shape[0]), Image.BILINEAR)) for c in range(3)], -1)
            own = a / np.maximum(ww, 1e-6)[..., None]; al = np.clip(ww / 0.6, 0, 1)[..., None]
            col = own * al + up * (1 - al)
        return col
    from PIL import Image, ImageFilter
    # the capture saw part of the room; the rest is filled from the building's own symmetry: 8 bays in the drum,
    # 28 coffers to a ring in the dome (the real Pantheon's counts), then pull-push for whatever is still empty
    v_spring = int(np.interp(yc, [p_[1] for p_ in prof_in], s_at) / Ls * TH)
    sym_a = np.zeros_like(acc); sym_w = np.zeros_like(wsum)
    for lo, hi, per in ((0, v_spring, 8), (v_spring, TH, 28)):
        for kq in range(1, per):
            sh = int(round(kq * TW / per))
            sym_a[lo:hi] += np.roll(acc[lo:hi], sh, axis=1); sym_w[lo:hi] += np.roll(wsum[lo:hi], sh, axis=1)
    own_al = np.clip(wsum / 0.5, 0, 1)[..., None]
    acc2 = acc + sym_a * (1 - own_al) * 0.25; w2 = wsum + sym_w * (1 - own_al[..., 0]) * 0.25
    wall_rgb = pull_push(acc2, w2)
    cover = np.clip(w2 / 0.4, 0, 1)
    soft = np.array(Image.fromarray((np.clip(wall_rgb, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))) / 255.0
    wall_rgb = wall_rgb * cover[..., None] + soft * (1 - cover[..., None])
    report.update(texture_coverage_capture=round(float((wsum > 0.05).mean()), 3), texture_coverage_with_symmetry=round(float((w2 > 0.05).mean()), 3))
    img = Image.fromarray((np.clip(wall_rgb[::-1], 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    wall_tex = os.path.join(OUT, "_pantheon_interior.jpg"); img.save(wall_tex, quality=88)
    # floor: a top-down bake of the floor splats
    FT = 1024; R0 = prof_in[0][0] + 0.2
    accf = np.zeros((FT, FT, 3), np.float32); wf = np.zeros((FT, FT), np.float32)
    on_floor = (y < 0.9) & (r < R0) & (O > 0.08)
    for j in np.flatnonzero(on_floor):
        cu, cv = (P[j, 0] / R0 * 0.5 + 0.5) * FT, (P[j, 2] / R0 * 0.5 + 0.5) * FT
        sg = max(0.7, sig[j] / (2 * R0) * FT); rr_ = int(min(24, 2.2 * sg)) + 1
        us = np.arange(max(0, int(cu) - rr_), min(FT, int(cu) + rr_ + 1)); vs = np.arange(max(0, int(cv) - rr_), min(FT, int(cv) + rr_ + 1))
        if not len(us) or not len(vs):
            continue
        g = np.exp(-0.5 * (((us[None, :] + 0.5 - cu) ** 2 + (vs[:, None] + 0.5 - cv) ** 2) / sg ** 2)) * O[j]
        accf[vs[:, None], us[None, :]] += g[..., None] * rgb_all[j]; wf[vs[:, None], us[None, :]] += g
    floor_rgb = pull_push(accf, wf)
    floor_tex = os.path.join(OUT, "_pantheon_floor.jpg")
    Image.fromarray((np.clip(floor_rgb, 0, 1) * 255).astype(np.uint8)).save(floor_tex, quality=88)
    report.update(baked_wall_splats=int(on_wall.sum()), baked_floor_splats=int(on_floor.sum()))

    # --- 3. relief: splats standing clear of the surface (columns, aediculae, altars) stay as surfels
    az = np.degrees(np.arctan2(P[:, 0], P[:, 2]))
    wedge = (np.abs(az) < 52) & (r > 6)
    keep = (O > 0.3) & inside & (d_surf > 0.8) & (y > 0.9) & ~wedge & (S.max(1) < 1.6) & (r < r_wall * 1.6)
    report.update(wedge_removed=int(wedge.sum()))
    P, S, Q, O, C = P[keep], S[keep], Q[keep], O[keep], C[keep]
    R = quat_mats(Q)                                     # columns are the splat's local axes
    order = np.argsort(-S, axis=1)
    i = np.arange(len(P))
    a1 = R[i, :, order[:, 0]]; a2 = R[i, :, order[:, 1]]
    s1 = S[i, order[:, 0]]; s2 = S[i, order[:, 1]]
    kk = np.sqrt(2 * np.log(np.maximum(O, 0.155) / 0.15)).clip(1.15, 2.4)   # disc = the splat's alpha 0.15 contour
    r1 = np.clip(s1 * kk, 0.06, 1.2); r2 = np.clip(s2 * kk, 0.06, 1.2)
    ang = np.linspace(0, 2 * np.pi, 7)[:-1]
    V = P[:, None, :] + np.cos(ang)[None, :, None] * (r1[:, None, None] * a1[:, None, :]) + np.sin(ang)[None, :, None] * (r2[:, None, None] * a2[:, None, :])
    V = V.reshape(-1, 3)
    base = (np.arange(len(P)) * 6)[:, None, None]
    F = (base + np.array([[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]])[None]).reshape(-1, 3)
    nrm = np.cross(a1, a2); nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    toward = np.c_[-P[:, 0], np.zeros(len(P)), -P[:, 2]]
    flip = np.einsum("ij,ij->i", nrm, toward) < 0
    nrm[flip] *= -1
    N = np.repeat(nrm, 6, axis=0)
    Fr = F.reshape(len(P), 4, 3); Fr[flip] = Fr[flip][:, :, [0, 2, 1]]; F = Fr.reshape(-1, 3)
    rgb = np.clip((0.5 + 0.28209479 * C) * 1.12 + 0.02, 0, 1)
    L = 32; q = np.clip(np.round(rgb * (L - 1)).astype(int), 0, L - 1)
    cell = 4; cols, rows = L * 8, L * (L // 8)
    cx = q[:, 2] + L * (q[:, 0] % 8); cy = q[:, 1] + L * (q[:, 0] // 8)
    tex = np.zeros((rows * cell, cols * cell, 3), np.uint8)
    rr_, gg_, bb_ = [a.ravel() for a in np.meshgrid(np.arange(L), np.arange(L), np.arange(L), indexing="ij")]
    X_ = bb_ + L * (rr_ % 8); Y_ = gg_ + L * (rr_ // 8)
    colv = (np.c_[rr_, gg_, bb_] * 255 / (L - 1)).round().astype(np.uint8)
    for dy in range(cell):
        for dx in range(cell):
            tex[Y_ * cell + dy, X_ * cell + dx] = colv
    tex_path = os.path.join(OUT, "_pantheon_palette.png")
    Image.fromarray(tex).save(tex_path)
    u = (cx * cell + cell / 2) / (cols * cell); v_ = 1 - (cy * cell + cell / 2) / (rows * cell)
    UV = np.repeat(np.c_[u, v_], 6, axis=0)
    surf = dict(mat="Pantheon_Splats", P=V, N=N, UV=UV, F=F)
    report.update(relief_surfels=int(len(P)), surfel_triangles=int(len(F)))

    # --- 4. the building: fitted interior (textured), procedural drum, steps, dome and portico at real dimensions
    b = Bucket()
    r_in_max = max(p[0] for p in prof_in)
    Ro, drum_h = r_in_max + 5.6, 0.69 * H
    wedge_half = math.radians(52)
    a0, a1_ = wedge_half, 2 * math.pi - wedge_half
    def pt(rad, yy, th):
        return (rad * math.sin(th), yy, rad * math.cos(th))
    outer = [(Ro, 0.0), (Ro, drum_h), (Ro - 1.2, drum_h), (Ro - 1.2, drum_h + 1.4), (Ro - 2.6, drum_h + 1.4), (Ro - 2.6, drum_h + 2.8), (Ro - 4.0, drum_h + 2.8)]
    r_top0, y_top0 = Ro - 4.0, drum_h + 2.8
    for s in np.linspace(0, 1, 12)[1:]:
        th = s * math.pi / 2
        outer.append((oc_r + 0.9 + (r_top0 - oc_r - 0.9) * math.cos(th), y_top0 + (H + 0.4 - y_top0) * math.sin(th)))
    def resample(path, n):
        pa = np.array(path); sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pa, axis=0), axis=1))]
        tt = np.linspace(0, sl[-1], n); return np.c_[np.interp(tt, sl, pa[:, 0]), np.interp(tt, sl, pa[:, 1])]
    seg_n = 96
    ths = np.linspace(a0, a1_, seg_n + 1)
    def revolve(path, mat, flip=False, uv_s=None):
        P_, F_, UV_ = [], [], []
        for j, (rad, yy) in enumerate(path):
            for tq in ths:
                P_.append(pt(rad, yy, tq))
                if uv_s is not None:
                    UV_.append((tq / (2 * np.pi), uv_s[j]))
        w = len(ths)
        for j in range(len(path) - 1):
            for tq in range(w - 1):
                a, bq, c, d = j * w + tq, j * w + tq + 1, (j + 1) * w + tq, (j + 1) * w + tq + 1
                F_ += [[a, bq, c], [bq, d, c]] if not flip else [[a, c, bq], [bq, c, d]]
        b.add(mat, np.array(P_), np.array(F_), 0.5, np.array(UV_) if uv_s is not None else None)
    revolve(outer, "Pan_Brick")
    revolve(prof_in, "Pan_Interior", flip=True, uv_s=list(s_at / Ls))
    revolve([(oc_r + 0.9, H + 0.4), (oc_r, H)], "Pan_Lead")
    pin, pout = resample(prof_in, 60), resample(outer, 60)
    for tq in (a0, a1_):
        P_ = []; F_ = []
        for o, i_ in zip(pout, pin):
            P_ += [pt(o[0], o[1], tq), pt(i_[0], i_[1], tq)]
        for j in range(len(pin) - 1):
            a, bq, c, d = 2 * j, 2 * j + 1, 2 * j + 2, 2 * j + 3
            F_ += [[a, bq, c], [bq, d, c]]
        P_ = np.array(P_); F_ = np.array(F_)
        nrm_ = np.cross(P_[F_[:, 1]] - P_[F_[:, 0]], P_[F_[:, 2]] - P_[F_[:, 0]])
        want = np.array([math.cos(tq), 0, -math.sin(tq)]) * (1 if tq == a0 else -1)
        bad = nrm_ @ want < 0
        F_[bad] = F_[bad][:, [0, 2, 1]]
        b.add("Pan_Section", P_, F_)
    for yy in (0.42 * H, 0.55 * H):
        P_, F_ = [], []
        for rad, y2 in [(Ro + 0.5, yy), (Ro + 0.5, yy + 0.9)]:
            for tq in ths:
                P_.append(pt(rad, y2, tq))
        w = len(ths)
        for tq in range(w - 1):
            F_ += [[tq, tq + 1, w + tq], [tq + 1, w + tq + 1, w + tq]]
        b.add("Pan_Marble", np.array(P_), np.array(F_), 0.5)
    # floor disc with the baked floor texture (top-down)
    nf = 96; Pf = [(0.0, 0.02, 0.0)]; UVf = [(0.5, 0.5)]
    for jj in range(nf):
        a = 2 * np.pi * jj / nf; x, z = R0 * math.sin(a), R0 * math.cos(a)
        Pf.append((x, 0.02, z)); UVf.append((x / R0 * 0.5 + 0.5, 1 - (z / R0 * 0.5 + 0.5)))
    Ff = [[0, 1 + (jj + 1) % nf, 1 + jj] for jj in range(nf)]
    b.add("Pan_FloorBaked", np.array(Pf), np.array(Ff), 0.0, np.array(UVf))
    ri = Ro - 5.6
    # --- portico on -Z (the cut faces +Z): intermediate block, 16 columns, entablature, pediment
    pz = -Ro + 2.0
    v, f = box((34.0, 30.5, 8.0)); b.add("Pan_Brick", v + [0, 15.25, pz - 4.0], f)                    # intermediate block
    v, f = box((36.0, 1.3, 17.5)); b.add("Pan_Marble", v + [0, 0.65, pz - 8.0 - 8.75], f)              # stylobate
    front = pz - 8.0 - 15.5
    col_h, col_r = 11.8, 0.75
    xs8 = np.linspace(-15.0, 15.0, 8)
    cols_ = [(x, front + 1.2) for x in xs8] + [(x, front + 6.0) for x in (xs8[0], xs8[2], xs8[5], xs8[7])] + [(x, front + 10.8) for x in (xs8[0], xs8[2], xs8[5], xs8[7])]
    for x, z in cols_:
        v, f = cylinder(col_r * 1.18, 0.7, 20); b.add("Pan_Marble", v + [x, 1.3 + 0.35, z], f, 0.8)      # base
        v, f = cylinder(col_r, col_h, 24, r2=col_r * 0.86); b.add("Pan_Granite", v + [x, 2.0 + col_h / 2, z], f, 0.8)
        v, f = box((1.9, 1.5, 1.9)); b.add("Pan_Marble", v + [x, 2.0 + col_h + 0.75, z], f)              # capital (block)
    top_col = 2.0 + col_h + 1.5
    v, f = box((33.1, 3.2, 16.0)); b.add("Pan_Marble", v + [0, top_col + 1.6, front + 7.2], f)            # entablature
    # pediment: triangular prism
    ap = top_col + 3.2 + 7.2
    tri = np.array([[-16.8, top_col + 3.2], [16.8, top_col + 3.2], [0, ap]])
    P_ = []
    for z in (front - 0.6, front + 15.5):
        for x, y in tri:
            P_.append((x, y, z))
    F_ = [[0, 1, 2], [3, 5, 4], [0, 3, 1], [1, 3, 4], [1, 4, 2], [2, 4, 5], [2, 5, 0], [0, 5, 3]]
    v, f = orient_out(np.array(P_), np.array(F_)); b.add("Pan_Marble", v, f)
    v, f = box((7.5, 7.6, 0.4)); b.add("Pan_Bronze", v + [0, 1.3 + 3.8, pz - 8.0 + 0.2], f)               # bronze doors
    mats = {
        "Pantheon_Splats": dict(unlit=True, emis_tex=tex_path, emissive=np.ones(3), double=True, opacity=1),
        "Pan_Interior": dict(unlit=True, emis_tex=wall_tex, emissive=np.ones(3), double=True, opacity=1),
        "Pan_FloorBaked": dict(unlit=True, emis_tex=floor_tex, emissive=np.ones(3), opacity=1),
        "Pan_Brick": dict(base=srgb_to_lin([0.72, 0.62, 0.50]), metallic=0, roughness=0.92, opacity=1, emissive=np.zeros(3)),
        "Pan_Section": dict(base=srgb_to_lin([0.62, 0.44, 0.32]), metallic=0, roughness=0.95, opacity=1, emissive=srgb_to_lin([0.08, 0.05, 0.03])),
        "Pan_Lead": dict(base=srgb_to_lin([0.42, 0.44, 0.46]), metallic=0.6, roughness=0.5, opacity=1, emissive=np.zeros(3)),
        "Pan_Marble": dict(base=srgb_to_lin([0.90, 0.87, 0.80]), metallic=0, roughness=0.5, opacity=1, emissive=np.zeros(3)),
        "Pan_Granite": dict(base=srgb_to_lin([0.55, 0.50, 0.50]), metallic=0, roughness=0.45, opacity=1, emissive=np.zeros(3)),
        "Pan_Bronze": dict(base=srgb_to_lin([0.45, 0.32, 0.18]), metallic=0.9, roughness=0.4, opacity=1, emissive=np.zeros(3)),
    }
    shell = node("Shell", prims=b.prims())
    interior = node("Interior", prims=[surf])
    root = node("Pantheon", children=[shell, interior])
    return root, mats, dict(height=2 * R_INT + 0.3, note="rotunda 43.3 m inside; interior: surface of revolution fitted to a 50,058-splat capture, splats baked into its texture, free-standing splats kept as surfels; exterior procedural")


# ========================================================================================================= main
BUILDERS = dict(eiffel=eiffel, ferris=ferris, giza=giza, pantheon=pantheon, geosphere=geosphere, bridge=bridge)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--repo", default=os.path.join(HERE, "..", "..", ".."))
    ap.add_argument("--no-usdz", action="store_true")
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, "manifest.json")
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    for name in (a.only.split(",") if a.only else BUILDERS):
        t0 = time.time(); rep = {}
        fn = BUILDERS[name]
        root, mats, info = fn(a.repo, rep) if name == "pantheon" else fn(a.repo)
        st = stats(root)
        glb = os.path.join(OUT, f"{name}.glb")
        write_glb(root, mats, glb, extras=dict(landmark=name, **info))
        rec = dict(info, **st, **rep, glb_raw_bytes=os.path.getsize(glb))
        if not a.no_usdz:
            usdz = os.path.abspath(os.path.join(OUT, f"{name}.usdz"))
            ok = write_usdz(root, mats, usdz)
            rec.update(usdz_bytes=os.path.getsize(usdz), usdz_arkit_pack=bool(ok))
        manifest[name] = rec
        print(f"{name:10s} {st['triangles']:>8,} tris  bounds {st['min']} .. {st['max']}  {time.time() - t0:.1f}s  {rep}")
    tp = os.path.join(OUT, "_pantheon_palette.png")
    json.dump(manifest, open(man_path, "w"), indent=1)


if __name__ == "__main__":
    main()
