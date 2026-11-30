#!/usr/bin/env python3
"""Giza v2.1 in x3d.wgpu: a 30-second camera flight written as plain X3D 4.0.

The camera is a Viewpoint inside a Transform; one TimeSensor drives a PositionInterpolator and an OrientationInterpolator
on that Transform. The keys are a Catmull-Rom spline through hand-placed waypoints, each with a point the camera looks at
(also splined), sampled 8 times a second, so the flight is smooth in any X3D browser, not just x3d.wgpu.

Landmarks (centres from `x3d-view info giza/giza-nest.x3d --load-all-inlines --shapes`): Khufu at the origin (~140 m),
Khafre (-340, 58, 343), Menkaure (-581, 41, 740), the Sphinx (312, -30, 430), the Osiris Shaft (224, -44, 446).

    python3 make_tour.py            # writes giza-tour.x3d next to the giza/ folder
"""
import math

DURATION = 30.0
RATE = 8  # keys per second

# shots of (time s, camera position, look-at point), X3D Y up, metres; a new shot is a hard cut
SHOTS = [
    [   # over the pyramids, round the mirror ball (BallLight hangs at 0 205 0)
        (0.0,  (600, 230, -460),  (-120, 40, 260)),
        (4.5,  (330, 150, -260),  (0, 70, 0)),
        (8.5,  (150, 30, -150),   (0, 90, 0)),
        (12.5, (135, 165, 5),     (-340, 70, 343)),
        (16.5, (-290, 150, 130),  (-581, 45, 740)),
        (20.0, (-430, 80, 520),   (-581, 40, 740)),
    ],
    [   # the Sphinx, the pyramids behind it
        (20.0, (590, 45, 240),    (312, -15, 430)),
        (26.0, (430, -8, 520),    (250, 10, 360)),
    ],
    [   # inside the Osiris Shaft, among the torches
        (26.0, (238, -32, 458),   (222, -46, 444)),
        (30.0, (229, -38, 449),   (220, -47, 442)),
    ],
]
WAYPOINTS = [w for shot in SHOTS for w in shot]


def catmull(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return tuple(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
                 for a, b, c, d in zip(p0, p1, p2, p3))


def spline(points, times, t):
    i = max(0, min(len(times) - 2, next(k for k in range(len(times) - 1) if t <= times[k + 1] or k == len(times) - 2)))
    u = (t - times[i]) / (times[i + 1] - times[i])
    p = lambda k: points[max(0, min(len(points) - 1, k))]
    return catmull(p(i - 1), p(i), p(i + 1), p(i + 2), max(0.0, min(1.0, u)))


def look_rotation(eye, target):
    """Axis-angle that turns an X3D camera (looking down -Z, Y up) to look from eye at target."""
    f = [t - e for t, e in zip(target, eye)]
    n = math.sqrt(sum(v * v for v in f)); f = [v / n for v in f]
    up = (0.0, 1.0, 0.0)
    r = (f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0])
    rn = math.sqrt(sum(v * v for v in r)) or 1.0; r = [v / rn for v in r]
    u = (r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0])
    m = [[r[0], u[0], -f[0]], [r[1], u[1], -f[1]], [r[2], u[2], -f[2]]]   # columns: right, up, back
    tr = m[0][0] + m[1][1] + m[2][2]
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2; w = 0.25 * s
        x, y, z = (m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s
    elif m[0][0] > m[1][1] and m[0][0] > m[2][2]:
        s = math.sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2; w = (m[2][1] - m[1][2]) / s
        x, y, z = 0.25 * s, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s
    elif m[1][1] > m[2][2]:
        s = math.sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2; w = (m[0][2] - m[2][0]) / s
        x, y, z = (m[0][1] + m[1][0]) / s, 0.25 * s, (m[1][2] + m[2][1]) / s
    else:
        s = math.sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2; w = (m[1][0] - m[0][1]) / s
        x, y, z = (m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, 0.25 * s
    return (x, y, z, w)


def pose(t):
    """Camera position and look-at point at time t: a spline inside the shot that holds t (cuts between shots)."""
    shot = next((sh for sh in SHOTS if t < sh[-1][0]), SHOTS[-1])
    times = [w[0] for w in shot]
    return spline([w[1] for w in shot], times, t), spline([w[2] for w in shot], times, t)


def quat_to_aa(q, prev=None):
    x, y, z, w = q
    if prev is not None and x * prev[0] + y * prev[1] + z * prev[2] + w * prev[3] < 0:   # keep one hemisphere: no flips
        x, y, z, w = -x, -y, -z, -w
    w = max(-1.0, min(1.0, w)); a = 2 * math.acos(w); s = math.sqrt(1 - w * w)
    axis = (x / s, y / s, z / s) if s > 1e-8 else (0.0, 1.0, 0.0)
    return (x, y, z, w), (*axis, a)


def f(v):
    return f"{v:.4f}".rstrip("0").rstrip(".") or "0"


def main():
    n = int(DURATION * RATE)
    samples = [DURATION * k / n for k in range(n + 1)]
    cuts = [sh[0][0] for sh in SHOTS[1:]]
    keys, pos, rot, prev = [], [], [], None
    for t in sorted(set(samples) | set(cuts)):
        for side in ([-1e-6, 0.0] if t in cuts else [0.0]):   # a cut: the old shot's last pose, then the new one's, at one key
            e, a = pose(t + side if side else t)
            q, aa = quat_to_aa(look_rotation(e, a), None if side == 0.0 and t in cuts else prev)
            prev = q
            keys.append(f(t / DURATION)); pos.append(" ".join(f(v) for v in e)); rot.append(" ".join(f(v) for v in aa))
    x3d = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE X3D PUBLIC "ISO//Web3D//DTD X3D 4.0//EN" "https://www.web3d.org/specifications/x3d-4.0.dtd">
<X3D profile="Immersive" version="4.0" xmlns:xsd="http://www.w3.org/2001/XMLSchema-instance" xsd:noNamespaceSchemaLocation="https://www.web3d.org/specifications/x3d-4.0.xsd">
  <head>
    <meta name="title" content="Giza v2.1: a 30-second flight for x3d.wgpu"/>
    <meta name="description" content="The Giza plateau from x3d.demo (Giza v2.1: 232k triangles, PhysicalMaterials with baked albedo, normal and ORM maps, the Osiris Shaft's torches) flown by one TimeSensor driving a camera Transform. Generated by make_tour.py."/>
  </head>
  <Scene>
    <WorldInfo title="Giza v2.1 flight"/>
    <NavigationInfo headlight="false" type='"EXAMINE" "ANY"'/>
    <Background skyColor="0.05 0.06 0.12"/>
    <Transform DEF="CameraRig">
      <Viewpoint DEF="Flight" description="The flight" position="0 0 0" orientation="0 1 0 0" fieldOfView="0.85"/>
    </Transform>
    <Viewpoint DEF="Plateau" description="The plateau from the south-east" position="820 330 -620" orientation="{' '.join(f(v) for v in quat_to_aa(look_rotation((820, 330, -620), (-150, 40, 280)))[1])}" fieldOfView="0.85"/>
    <Viewpoint DEF="Sphinx" description="The Sphinx and the pyramids" position="430 -8 520" orientation="{' '.join(f(v) for v in quat_to_aa(look_rotation((430, -8, 520), (250, 10, 360)))[1])}" fieldOfView="0.85"/>
    <TimeSensor DEF="Clock" cycleInterval="{f(DURATION)}" loop="true"/>
    <PositionInterpolator DEF="Path" key="{' '.join(keys)}" keyValue="{' '.join(pos)}"/>
    <OrientationInterpolator DEF="Aim" key="{' '.join(keys)}" keyValue="{' '.join(rot)}"/>
    <ROUTE fromNode="Clock" fromField="fraction_changed" toNode="Path" toField="set_fraction"/>
    <ROUTE fromNode="Clock" fromField="fraction_changed" toNode="Aim" toField="set_fraction"/>
    <ROUTE fromNode="Path" fromField="value_changed" toNode="CameraRig" toField="set_translation"/>
    <ROUTE fromNode="Aim" fromField="value_changed" toNode="CameraRig" toField="set_rotation"/>
    <Transform DEF="Sky" scale="11000 11000 11000"><Inline url='"giza/sky.x3d"'/></Transform>
    <Inline DEF="Giza" url='"giza/giza-nest.x3d"'/>
  </Scene>
</X3D>
"""
    open("giza-tour.x3d", "w").write(x3d)
    print(f"giza-tour.x3d: {len(keys)} keys over {DURATION:g} s, {len(SHOTS)} shots, {len(WAYPOINTS)} waypoints")


if __name__ == "__main__":
    main()
