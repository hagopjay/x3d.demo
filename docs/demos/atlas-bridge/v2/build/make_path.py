#!/usr/bin/env python3
"""make_path: an X3D camera path through the scriptorium, written as X3D (TimeSensor + PositionInterpolator +
OrientationInterpolator routed to one Viewpoint), then sampled exactly as an X3D browser would play it (linear
position, spherical-linear orientation between keys) into Atlas target cameras for an atlasGenerate video.
Writes worlds/scriptorium-path.x3d and out/scriptorium/path-cameras.json. usage: make_path.py [--frames 192] [--seconds 8]"""
import argparse, json, math, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE / "kit"))
import scenes as SC, x3d2atlas as X, atlas2x3d as A
ap = argparse.ArgumentParser(); ap.add_argument("--frames", type=int, default=192); ap.add_argument("--seconds", type=float, default=8.0); a = ap.parse_args()
K = 17                                                   # 16 segments, one loop round the table at eye height
keys, pos, ori = [], [], []
for k in range(K):
    t = 0.13 + 2 * math.pi * k / (K - 1)
    p = (2.9 * math.cos(t), 1.55, -1.65 * math.sin(t)); g = (-1.4 * math.cos(t), 1.2, 1.0 * math.sin(t))
    o = SC.look_at_axis_angle(p, g)
    if ori and np.dot(X.axis_angle_to_q(o), X.axis_angle_to_q(ori[-1])) < 0:
        pass                                             # X3D slerps along the shorter arc itself; nothing to flip in the file
    keys.append(k / (K - 1)); pos.append(p); ori.append(tuple(float(v) for v in o))
f = lambda vs: ", ".join(" ".join(f"{x:.6f}" for x in v) for v in vs)
vfov = float(SC.VFOV)
x3d = f'''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE X3D PUBLIC "ISO//Web3D//DTD X3D 4.0//EN" "https://www.web3d.org/specifications/x3d-4.0.dtd">
<X3D version="4.0" profile="Immersive" xmlns:xsd="http://www.w3.org/2001/XMLSchema-instance" xsd:noNamespaceSchemaLocation="https://www.web3d.org/specifications/x3d-4.0.xsd">
  <head>
    <meta name="title" content="Scriptorium camera path for an Atlas video"/>
    <meta name="description" content="One loop round the table at eye height, {a.seconds:g} s. The path is X3D animation; the Atlas video frames are sampled from these interpolators."/>
    <meta name="license" content="CC0 1.0 (this file: path and cameras)"/>
  </head>
  <Scene>
    <Inline DEF="Room" url='"scriptorium-clean24.x3d"'/>
    <Viewpoint DEF="PathCam" description="Path camera" position="{f(pos[:1])}" orientation="{f(ori[:1])}" fieldOfView="{vfov:.6f}"/>
    <TimeSensor DEF="Clock" cycleInterval="{a.seconds:g}" loop="true"/>
    <PositionInterpolator DEF="PathPos" key="{" ".join(f"{k:.6f}" for k in keys)}" keyValue="{f(pos)}"/>
    <OrientationInterpolator DEF="PathOri" key="{" ".join(f"{k:.6f}" for k in keys)}" keyValue="{f(ori)}"/>
    <ROUTE fromNode="Clock" fromField="fraction_changed" toNode="PathPos" toField="set_fraction"/>
    <ROUTE fromNode="Clock" fromField="fraction_changed" toNode="PathOri" toField="set_fraction"/>
    <ROUTE fromNode="PathPos" fromField="value_changed" toNode="PathCam" toField="set_position"/>
    <ROUTE fromNode="PathOri" fromField="value_changed" toNode="PathCam" toField="set_orientation"/>
  </Scene>
</X3D>
'''
(HERE / "worlds" / "scriptorium-path.x3d").write_text(x3d)
# sample as X3D plays it: fraction = i / frames over one cycle (the last frame stops short of the loop point)
Q = [X.axis_angle_to_q(o) for o in ori]; P = np.array(pos)
cams = []
for i in range(a.frames):
    s = i / a.frames * (K - 1); k = min(int(s), K - 2); t = s - k
    p = P[k] + (P[k + 1] - P[k]) * t
    q = X._slerp(np.asarray(Q[k]), np.asarray(Q[k + 1]), t)
    cams.append(X.viewpoint_to_camera({"position": p.tolist(), "orientation": A.q_to_axis_angle(q), "fieldOfView": vfov}, 1280, 720))
(HERE / "out" / "scriptorium" / "path-cameras.json").write_text(json.dumps(cams))
sys.path.insert(0, "/home/user/x3d_mcp/src")
from validation.validate import validate_xml
v = validate_xml(x3d); print("frames", len(cams), "valid", v.get("valid"), v.get("errors", [])[:2])
