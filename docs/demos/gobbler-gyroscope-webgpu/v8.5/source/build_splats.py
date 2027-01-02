#!/usr/bin/env python3
"""Turn one of the works into 3D Gaussian splats for js/splats.js.   python3 -I source/build_splats.py works loomhall works/splats
No training and no photographs: the model's triangles are cut until none is longer than a limit, and each small triangle becomes the Gaussian with the
same centre and the same spread. So every splat still knows which part it came from, and the true shape behind the cloud is known exactly.
Light is baked in: one lamp with shadows and light from 96 directions of the sky, both from depth maps."""
import json, struct, sys
from pathlib import Path
import numpy as np
src, name, out = Path(sys.argv[1]), sys.argv[2], sys.argv[3]; LIMIT = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0115
import gzip
info = json.loads((src / f'{name}.json').read_text()); raw = gzip.decompress((src / f'{name}.bin').read_bytes()); n = info['verts']; o = 0
def take(t, *shape):
    global o; a = np.frombuffer(raw, t, int(np.prod(shape)), o).reshape(shape); o += a.nbytes; return a
pos = take('<i2', n, 3) / 32767 * info['scale']; bone = take('<u2', n).astype(int); take('<i2', n, 3); take('<u2', n); take('i1', n, 3); take('u1', n); col = take('u1', n, 3) / 255       # the order of js/works.js
pose = take('<f4', info['bones'], info['frames'], 8)[:, -1]; tri = np.cumsum(take('<u2' if n < 65536 else '<u4', info['tris'] * 3).astype(np.int64)).astype('<u2' if n < 65536 else '<u4').reshape(-1, 3).astype(int)
q, t, s = pose[bone, :4], pose[bone, 4:7], pose[bone, 7:]; p = pos * s; p = p + 2 * np.cross(q[:, :3], np.cross(q[:, :3], p) + p * q[:, 3:]) + t
T, C, B = p[tri], col[tri].mean(1), bone[tri[:, 0]]; keep = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) > 1e-9; T, C, B = T[keep], C[keep], B[keep]
done = []
while len(T):                                        # halve the longest edge until it is short enough
    e = np.stack([np.linalg.norm(T[:, (i + 1) % 3] - T[:, i], axis=1) for i in range(3)], 1); k = e.argmax(1); long = e.max(1) > LIMIT; done.append((T[~long], C[~long], B[~long])); T, C, B, k = T[long], C[long], B[long], k[long]
    r = np.arange(len(T)); a, b, c = T[r, k], T[r, (k + 1) % 3], T[r, (k + 2) % 3]; m = (a + b) / 2; T = np.concatenate([np.stack([a, m, c], 1), np.stack([m, b, c], 1)]); C = np.concatenate([C, C]); B = np.concatenate([B, B])
T, C, B = (np.concatenate([d[i] for d in done]) for i in range(3)); ctr = T.mean(1); N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); N /= np.linalg.norm(N, axis=1)[:, None]
d = T - ctr[:, None]; cov = np.einsum('nij,nik->njk', d, d) / 12 * 2.1                   # a triangle's own spread, widened a little so that neighbours meet
w, ax = np.linalg.eigh(cov); size = np.sqrt(np.maximum(w, 0)); size[:, 0] = np.maximum(size[:, 0], 2.2e-4); size[:, 1:] = np.maximum(size[:, 1:], 4e-4); ax[:, :, 0] *= np.sign(np.linalg.det(ax))[:, None]
def seen(D, grid=700):                               # which splats does direction D reach?
    D = D / np.linalg.norm(D); u = np.cross(D, [0.3, 0.1, 0.95]); u /= np.linalg.norm(u); vv = np.cross(D, u); lo = np.array([(ctr @ u).min(), (ctr @ vv).min()]); step = LIMIT * 1.5; P = ((np.stack([ctr @ u, ctr @ vv], 1) - lo) / step).astype(int); key = P[:, 0] * 100000 + P[:, 1]; h = ctr @ D; _, inv = np.unique(key, return_inverse=True); top = np.full(inv.max() + 1, -9.0); np.maximum.at(top, inv, h); return h > top[inv] - LIMIT * 2.6
sun = np.array([0.55, 0.75, 0.62]); sun /= np.linalg.norm(sun); lit = seen(sun) * np.abs(N @ sun); sky = np.zeros(len(ctr)); tot = 0
for i in range(96):                                  # Fibonacci directions over the upper half
    y = (i + .5) / 96; a = i * 2.399963; D = np.array([np.cos(a) * np.sqrt(1 - y * y), y, np.sin(a) * np.sqrt(1 - y * y)]); g = 0.35 + 0.65 * np.abs(N @ D); sky += seen(D) * g; tot += 1
sky /= tot; light = 0.07 + 0.55 * sky[:, None] * np.array([0.82, 0.92, 1.1]) + 0.78 * lit[:, None] * np.array([1.1, 0.96, 0.8]); rgb = np.clip((np.power(C, 2.2) * light), 0, 1) ** (1 / 2.2)
def quat(R):
    K = np.zeros((len(R), 4, 4)); a = lambda i, j: R[:, i, j]; K[:, 0, 0] = a(0, 0) - a(1, 1) - a(2, 2); K[:, 1, 1] = a(1, 1) - a(0, 0) - a(2, 2); K[:, 2, 2] = a(2, 2) - a(0, 0) - a(1, 1); K[:, 3, 3] = a(0, 0) + a(1, 1) + a(2, 2)
    K[:, 0, 1] = K[:, 1, 0] = a(0, 1) + a(1, 0); K[:, 0, 2] = K[:, 2, 0] = a(0, 2) + a(2, 0); K[:, 1, 2] = K[:, 2, 1] = a(1, 2) + a(2, 1); K[:, 0, 3] = K[:, 3, 0] = a(2, 1) - a(1, 2); K[:, 1, 3] = K[:, 3, 1] = a(0, 2) - a(2, 0); K[:, 2, 3] = K[:, 3, 2] = a(1, 0) - a(0, 1); return np.linalg.eigh(K / 3)[1][:, :, 3]
Q = quat(ax); back = 2 * np.cross(Q[:, :3], np.cross(Q[:, :3], np.array([[1., 0, 0]])) + np.array([[1., 0, 0]]) * Q[:, 3:]) + [1, 0, 0]; assert np.abs(back - ax[:, :, 0]).max() < 1e-6
mid = (ctr.max(0) + ctr.min(0)) / 2; X = ctr - mid; ext = float(np.abs(X).max()); ls = np.log(size); lo, hi = float(ls.min()), float(ls.max()); M = len(X); rec = np.zeros((M, 20), 'u1')
rec[:, 0:6] = np.round(X / ext * 32767).astype('<i2').view('u1').reshape(M, 6); rec[:, 6:9] = np.round((ls - lo) / (hi - lo) * 255); rec[:, 9:12] = np.round(rgb * 255); rec[:, 12:20] = np.round(Q * 32767).astype('<i2').view('u1').reshape(M, 8)
Path(out + '.bin').write_bytes(rec.tobytes()); json.dump(dict(count=M, extent=ext, logmin=lo, logmax=hi, from_=name, parts=int(len(set(B.tolist()))), height=float(np.ptp(X[:, 1]))), open(out + '.json', 'w')); print(M, 'splats', M * 20 // 1024, 'KB from', info['tris'], 'triangles; extent', X.min(0).round(3), X.max(0).round(3), 'sizes', np.exp([lo, hi]).round(5))
