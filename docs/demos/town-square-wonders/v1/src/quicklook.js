// iPhone Quick Look with your settings: wraps the shipped USDZ in a tiny root layer that applies scale, heading and foundation.
// A .usdz is an uncompressed zip whose files start on 64-byte boundaries; the first file is the root layer.
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
function unzip(buf) {
  const dv = new DataView(buf), u = new Uint8Array(buf); let e = buf.byteLength - 22; while (e > 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  const n = dv.getUint16(e + 10, true); let o = dv.getUint32(e + 16, true); const out = [];
  for (let i = 0; i < n; i++) { const len = dv.getUint32(o + 24, true), nl = dv.getUint16(o + 28, true), xl = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true), lo = dv.getUint32(o + 42, true);
    if (dv.getUint16(o + 10, true) !== 0) throw new Error('compressed entry');
    const name = new TextDecoder().decode(u.subarray(o + 46, o + 46 + nl)), at = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    out.push({ name, data: u.subarray(at, at + len), crc: dv.getUint32(o + 16, true) }); o += 46 + nl + xl + cl; }
  return out;
}
function zip(files) {
  const parts = [], cen = []; let at = 0; const enc = new TextEncoder();
  for (const f of files) {
    const nm = enc.encode(f.name), pad = (64 - ((at + 30 + nm.length + 4) % 64)) % 64, x = 4 + pad, h = new Uint8Array(30 + nm.length + x), d = new DataView(h.buffer), c = f.crc ?? crc(f.data);
    d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(12, 33, true); d.setUint32(14, c, true); d.setUint32(18, f.data.length, true); d.setUint32(22, f.data.length, true); d.setUint16(26, nm.length, true); d.setUint16(28, x, true);
    h.set(nm, 30); d.setUint16(30 + nm.length, 0x1986, true); d.setUint16(32 + nm.length, pad, true); parts.push(h, f.data);
    const e = new Uint8Array(46 + nm.length), v = new DataView(e.buffer); v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(14, 33, true); v.setUint32(16, c, true); v.setUint32(20, f.data.length, true); v.setUint32(24, f.data.length, true); v.setUint16(28, nm.length, true); v.setUint32(42, at, true); e.set(nm, 46);
    cen.push(e); at += h.length + f.data.length;
  }
  const cl = cen.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, cl, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...cen, end], { type: 'model/vnd.usdz+zip' });
}
export async function buildUSDZ(url, { k = 1, lift = 0, yaw = 0, name = 'Wonder' }) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
  const files = unzip(await r.arrayBuffer());
  const usda = `#usda 1.0
(
    customLayerData = { string creator = "Town Square Wonders v2" }
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)
def Xform "Root" ( kind = "component" )
{
    double3 xformOp:translate = (0, ${lift.toFixed(3)}, 0)
    float xformOp:rotateY = ${yaw.toFixed(2)}
    float3 xformOp:scale = (${k.toFixed(3)}, ${k.toFixed(3)}, ${k.toFixed(3)})
    uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateY", "xformOp:scale"]
    def Xform "${name.replace(/\W/g, '')}" ( prepend references = @./${files[0].name}@ )
    {
    }
}
`;
  return zip([{ name: 'root.usda', data: new TextEncoder().encode(usda) }, ...files]);
}
