"""Sixteen hydrogen orbitals, 1s to 4f, from the exact solution of the Schrodinger equation. Each surface is the level of |psi| inside which the electron is found 80 times in 100; warm is psi > 0, cool is psi < 0.
    python3 orbital.py out.json"""
import json, sys, numpy as np
from math import factorial
from scipy.special import genlaguerre, sph_harm_y
from skimage.measure import marching_cubes
parts, poses, N = [], [], 72
for l, n in ((0, 1), (1, 2), (2, 3), (3, 4)):
    for m in range(-l, l + 1):
        R = {1: 4.2, 2: 12., 3: 24., 4: 38.}[n]; g = np.linspace(-R, R, N); x, y, z = np.meshgrid(g, g, g, indexing='ij'); r = np.sqrt(x * x + y * y + z * z) + 1e-9; rho = 2 * r / n
        rad = np.sqrt((2 / n) ** 3 * factorial(n - l - 1) / (2 * n * factorial(n + l))) * np.exp(-rho / 2) * rho ** l * genlaguerre(n - l - 1, 2 * l + 1)(rho); Y = sph_harm_y(l, abs(m), np.arccos(np.clip(z / r, -1, 1)), np.arctan2(y, x)); Y = Y.real if m == 0 else np.sqrt(2) * (Y.real if m > 0 else Y.imag); psi = rad * Y
        d = psi ** 2; v = np.sort(d.ravel())[::-1]; level = np.sqrt(v[np.searchsorted(np.cumsum(v), .8 * v.sum())]); cell = 2 * R / (N - 1); held = v.sum() * cell ** 3; print(f'{n}{"spdf"[l]} m={m:+d} norm {held:.3f}'); k = .92 / R * (1 if n > 1 else .8)
        b = len(poses); poses.append([[0, 0, 0, 1, m * 1.5, (2.2 - l) * 1.62, 0, 1]])
        for sign in (1, -1):
            if (sign * psi).max() <= level: continue
            P, F, _, _ = marching_cubes(sign * psi, level); P = (P * cell - R)[:, [0, 2, 1]] * k * 1.45; parts.append(dict(name=f'{n}{"spdf"[l]} orbital, m = {m:+d}, psi {"above" if sign > 0 else "below"} zero'.replace('+0', '0'), bone=b, P=P.round(4).ravel().tolist(), F=F[:, ::-1].ravel().tolist(), col=[1., .33, .05] if sign > 0 else [.04, .36, 1.], kind=0))
json.dump(dict(fps=1, parts=parts, poses=poses), open(sys.argv[1], 'w')); print(len(parts), 'surfaces', sum(len(p['F']) // 3 for p in parts))
