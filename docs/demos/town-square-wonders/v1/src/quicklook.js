// iPhone Quick Look at any scale and heading. The shipped .usdz files hold one binary layer whose placement is a single raw
// matrix (tools/ar.py), so a new size is 128 bytes changed in place plus a checksum: still one plain file, as ARKit wants it.
const T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const E = 1 + 2 ** -30;
export async function buildUSDZ(url, { k = 1, lift = 0, yaw = 0, base = 1, z = 0 }) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
  const buf = await r.arrayBuffer(), dv = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const cd = dv.getUint32(e + 16, true), B = base * E, size = dv.getUint32(cd + 24, true), at = 30 + dv.getUint16(26, true) + dv.getUint16(28, true);   // the first entry is the layer
  if (dv.getUint16(cd + 10, true) !== 0 || dv.getUint32(cd + 42, true) !== 0) throw new Error('unexpected package');
  let m = -1, n = 0; for (let o = at; o + 128 <= at + size; o++) if (u8[o + 7] === 0x3f && dv.getFloat64(o, true) === B && dv.getFloat64(o + 40, true) === B && dv.getFloat64(o + 80, true) === B) { m = o; n++; }
  if (n !== 1) throw new Error('placement not found');
  const y0 = dv.getFloat64(m + 104, true), a = yaw * Math.PI / 180, c = Math.cos(a) * k, s = Math.sin(a) * k;
  [c, 0, -s, 0, 0, k, 0, 0, s, 0, c, 0, 0, y0 / base * k + lift, z, 1].forEach((v, i) => dv.setFloat64(m + 8 * i, v, true));
  const sum = crc(u8.subarray(at, at + size)); dv.setUint32(14, sum, true); dv.setUint32(cd + 16, sum, true);
  return new Blob([buf], { type: 'model/vnd.usdz+zip' });
}
