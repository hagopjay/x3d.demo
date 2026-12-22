import {MeshoptSimplifier as M} from 'meshoptimizer';import fs from 'fs';
await M.ready;const [,,target]=process.argv;
const v=new Float32Array(fs.readFileSync('v.bin').buffer.slice(0)),f=new Uint32Array(new Uint8Array(fs.readFileSync('f.bin')).buffer);
let [idx,err]=M.simplify(f,v,3,Math.floor(+target)*3,0.02,[]);console.log('simplified',f.length/3,'->',idx.length/3,'err',err*M.getScale(v,3),'m');
fs.writeFileSync('fs.bin',Buffer.from(idx.buffer,idx.byteOffset,idx.byteLength));
