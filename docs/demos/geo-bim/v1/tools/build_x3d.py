#!/usr/bin/env python3
"""build_x3d.py: the X3D twin of the IFC tileset, in the building's own frame.

Reads the geo-placed scene x3d.loom wrote (cesium-twin/v1/data/confluence-geo.x3d), keeps
every node and every IFC MetadataSet byte for byte, and changes only the frame:

  * the GeoLocation wrapper is removed (the page draws the same scene geo-placed in CesiumJS;
    here it is drawn in its local east-up-south frame, so X_ITE needs no geocentric camera)
  * a TouchSensor group, a selection box (DEF SEL), lights, a background and three Viewpoints
    are added so the page can sync a pick with the Cesium view by IFC GlobalId

Usage: python3 -I build_x3d.py IN_geo.x3d OUT.x3d
"""
import math
import re
import sys
from pathlib import Path


def look_at(eye, target):
    """X3D Viewpoint orientation (axis angle) that looks from eye to target with +Y up."""
    f = [t - e for t, e in zip(target, eye)]
    L = math.sqrt(sum(c * c for c in f))
    f = [c / L for c in f]
    up = [0.0, 1.0, 0.0]
    s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]
    L = math.sqrt(sum(c * c for c in s))
    s = [c / L for c in s]
    u = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]]
    # camera basis columns: x = s, y = u, z = -f
    m = [[s[0], u[0], -f[0]], [s[1], u[1], -f[1]], [s[2], u[2], -f[2]]]
    tr = m[0][0] + m[1][1] + m[2][2]
    angle = math.acos(max(-1.0, min(1.0, (tr - 1) / 2)))
    if angle < 1e-9:
        return (0.0, 1.0, 0.0, 0.0)
    ax = [m[2][1] - m[1][2], m[0][2] - m[2][0], m[1][0] - m[0][1]]
    L = math.sqrt(sum(c * c for c in ax))
    if L < 1e-9:  # angle near pi
        i = max(range(3), key=lambda k: m[k][k])
        ax = [0.0, 0.0, 0.0]
        ax[i] = math.sqrt((m[i][i] + 1) / 2)
        L = 1.0
    return tuple(c / L for c in ax) + (angle,)


def vp(desc, eye, target):
    o = look_at(eye, target)
    return (f'<Viewpoint description="{desc}" position="{eye[0]:.3f} {eye[1]:.3f} {eye[2]:.3f}" '
            f'orientation="{o[0]:.6f} {o[1]:.6f} {o[2]:.6f} {o[3]:.6f}" '
            f'centerOfRotation="{target[0]:.3f} {target[1]:.3f} {target[2]:.3f}" fieldOfView="0.7"/>')


def main(src, dst):
    text = Path(src).read_text(encoding="utf-8")
    n_meta = text.count("<MetadataSet")
    text = re.sub(r'\s*<component name="Geospatial" level="1" />', "", text)
    text = re.sub(r'<GeoLocation[^>]*>', '<Group DEF="CONTENT">', text, count=1)
    text = text.replace("</GeoLocation>", "</Group>", 1)
    text = text.replace(
        '<meta name="geo:placement"',
        '<meta name="geo:note" content="local frame of confluence-geo.x3d (GeoLocation removed by x3d.demo geo-bim build_x3d.py; the page places it on the globe in CesiumJS)" />\n    <meta name="geo:placement"', 1)
    center = (0.0, 2.07, 0.8)  # tileset box centre (east, up, -north)
    head = "\n".join([
        '<NavigationInfo type=\'"EXAMINE" "ANY"\' headlight="false"/>',
        '<Background skyColor="0.035 0.05 0.08 0.10 0.14 0.20" skyAngle="1.5"/>',
        vp("Southeast", (22.0, 13.0, 24.0), center),
        vp("Gallery", (0.0, 1.7, 14.0), (0.0, 1.8, 0.0)),
        '<Viewpoint description="Plan" position="0 38 0.8" orientation="1 0 0 -1.570796" centerOfRotation="0 2.07 0.8" fieldOfView="0.7"/>',
        '<DirectionalLight direction="-0.4 -0.8 -0.45" intensity="1.1" color="1 0.97 0.92"/>',
        '<DirectionalLight direction="0.5 -0.3 0.6" intensity="0.35" color="0.7 0.8 1"/>',
        '<Transform DEF="SEL" scale="0.0001 0.0001 0.0001"><Shape><Appearance>'
        '<Material DEF="SEL_MAT" diffuseColor="0 0 0" emissiveColor="1 0.72 0.2" transparency="0.55"/>'
        '</Appearance><Box size="1 1 1"/></Shape></Transform>',
        '<Group DEF="PICK"><TouchSensor DEF="TOUCH" description="pick an IFC element"/>',
    ])
    text = text.replace('<Group DEF="CONTENT">', head + '\n    <Group DEF="CONTENT">', 1)
    text = text.replace("</Group>\n  </Scene>", "</Group>\n    </Group>\n  </Scene>", 1)
    assert text.count("<MetadataSet") == n_meta, "metadata must survive"
    assert "<GeoLocation" not in text
    Path(dst).parent.mkdir(parents=True, exist_ok=True)
    Path(dst).write_text(text, encoding="utf-8")
    print(f"{dst}: {len(text)} bytes, {n_meta} MetadataSet kept")


if __name__ == "__main__":
    main(*sys.argv[1:3])
