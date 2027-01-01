// Two pictures of one object, and a rule between them: a cloud of soft points taught by photographs (with an error bar on every pixel)
// and an X3D scene, read here from the X3D file itself. Plain WebGL2, no library.
const VS_CLOUD = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D data; uniform mat3 R; uniform vec3 T, eye, lo, span; uniform vec4 cam; uniform vec2 size, sr; uniform vec4 lamp; uniform float hs, blur; uniform vec2 tr;
in uint which; out vec3 c; out vec2 q; out float o, b;
float s8(uint v, int k){ int i=int((v>>uint(8*k))&255u); return float(i>127?i-256:i)/127.; }
float u8(uint v, int k){ return float((v>>uint(8*k))&255u)/255.; }
void main(){
  int w=int(which)*3; ivec2 a=ivec2(w%3072,w/3072); uvec4 A=texelFetch(data,a,0),B=texelFetch(data,a+ivec2(1,0),0),C=texelFetch(data,a+ivec2(2,0),0);
  vec3 p=lo+span*vec3(float(A.x&65535u),float(A.x>>16u),float(A.y&65535u))/65535.;
  vec3 s=exp(sr.x+sr.y*vec3(u8(A.y,2),u8(A.y,3),u8(A.z,0))); vec4 Q=normalize(vec4(s8(A.w,0),s8(A.w,1),s8(A.w,2),s8(A.w,3)));
  o=u8(A.z,1); b=exp(tr.x+tr.y*u8(A.z,2));
  vec3 X=R*p+T; gl_Position=vec4(2.,2.,2.,1.); if(X.z<.05) return;
  mat3 M=mat3(1.-2.*(Q.z*Q.z+Q.w*Q.w),2.*(Q.y*Q.z+Q.x*Q.w),2.*(Q.y*Q.w-Q.x*Q.z), 2.*(Q.y*Q.z-Q.x*Q.w),1.-2.*(Q.y*Q.y+Q.w*Q.w),2.*(Q.z*Q.w+Q.x*Q.y), 2.*(Q.y*Q.w+Q.x*Q.z),2.*(Q.z*Q.w-Q.x*Q.y),1.-2.*(Q.y*Q.y+Q.z*Q.z));
  mat3 L=R*mat3(M[0]*s.x,M[1]*s.y,M[2]*s.z); float iz=1./X.z; vec3 j0=vec3(cam.x*iz,0.,-cam.x*X.x*iz*iz),j1=vec3(0.,cam.y*iz,-cam.y*X.y*iz*iz); vec3 u=j0*L,v=j1*L;
  float sx=dot(u,u)+blur,sy=dot(v,v)+blur,sxy=dot(u,v); float m=.5*(sx+sy),d=sqrt(max(0.,.25*(sx-sy)*(sx-sy)+sxy*sxy)),l1=m+d,l2=max(m-d,1e-6); vec2 e=abs(sxy)>1e-9?normalize(vec2(l1-sy,sxy)):(sx>=sy?vec2(1.,0.):vec2(0.,1.)); 
  vec2 k=vec2(float(gl_VertexID&1)*2.-1.,float(gl_VertexID>>1)*2.-1.)*3.1; q=k; vec2 px=vec2(cam.x*X.x*iz+cam.z,cam.y*X.y*iz+cam.w)+e*k.x*sqrt(l1)+vec2(-e.y,e.x)*k.y*sqrt(l2);
  gl_Position=vec4((px.x+.5)/size.x*2.-1.,1.-(px.y+.5)/size.y*2.,0.,1.);
  vec3 dir=normalize(p-eye); float y[9]; y[0]=.28209479; y[1]=.48860251*lamp.x; y[2]=.48860251*lamp.y; y[3]=.48860251*lamp.z; y[4]=.48860251*lamp.w; y[5]=.48860251*dir.y; y[6]=.48860251*dir.z; y[7]=.48860251*dir.x; y[8]=.31539157*(3.*dir.z*dir.z-1.);
  uint H[7]=uint[7](B.x,B.y,B.z,B.w,C.x,C.y,C.z); c=vec3(.5); for(int i=0;i<9;i++)for(int ch=0;ch<3;ch++){ int n=3*i+ch; float g=s8(H[n>>2],n&3); c[ch]+=y[i]*sign(g)*g*g*hs; } c=max(c,0.);
}`;
const FS_CLOUD = `#version 300 es
precision highp float; in vec3 c; in vec2 q; in float o,b; layout(location=0) out vec4 C; layout(location=1) out vec4 E;
void main(){ float m=dot(q,q); if(m>9.6) discard; float a=min(.999,o*exp(-.5*m)); C=vec4(c*a,a); E=vec4(b*a,0.,0.,a); }`;
const VS_MESH = `#version 300 es
precision highp float; uniform mat3 R; uniform vec3 T; uniform vec4 cam; uniform vec2 size; uniform mat3 Y; uniform vec3 move; in vec3 pos,nor; in vec2 uv; in float part; uniform float lift; out vec3 n; out vec2 t; flat out float id;
void main(){ vec3 p=pos+(part==lift?move:vec3(0.)); vec3 X=R*(Y*p)+T; n=Y*nor; t=uv; id=part; float zn=.05,zf=5.; gl_Position=vec4((2.*(cam.x*X.x+(cam.z+.5)*X.z)/size.x-X.z),(X.z-2.*(cam.y*X.y+(cam.w+.5)*X.z)/size.y),(zf+zn)/(zf-zn)*X.z-2.*zf*zn/(zf-zn),X.z); }`;
const FS_MESH = `#version 300 es
precision highp float; uniform sampler2D tex; uniform vec4 lamps[8]; uniform float hide, pick; in vec3 n; in vec2 t; flat in float id; layout(location=0) out vec4 C; layout(location=1) out vec4 I;
void main(){ if(id==hide) discard; vec3 N=normalize(n); float l=0.; for(int i=0;i<8;i++) l+=max(0.,dot(N,lamps[i].xyz))*lamps[i].w; vec3 c=texture(tex,vec2(t.x,1.-t.y)).rgb*l; if(id==pick) c=mix(c,vec3(1.),.22); C=vec4(min(c,1.),1.); I=vec4((id+1.)/255.,0.,0.,1.); }`;
const VS_FULL = `#version 300 es
out vec2 v; void main(){ v=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(v*2.-1.,0.,1.); }`;
const RULE = `
uniform sampler2D light, bar, twin, ident; uniform vec2 size; uniform float lod, slide, floor_, tol, factor[24];
vec4 cell(sampler2D s, vec2 at){ return textureLod(s,at,lod); }
int partAt(vec2 at){ return int(texelFetch(ident,ivec2(at*size),0).r*255.+.5)-1; }
// 0 nothing, 1 agrees, 2 cannot tell, 3 provably off, 4 one side is empty
int rule(vec2 at, out float gap, out float e, out int part){
  vec4 L=cell(light,at); part=partAt(at); gap=0.; e=0.; bool here=part>=0; if(!here&&L.a<.02) return 0; if(L.a<.98||!here) return (here&&L.a<.35&&cell(twin,at).a>.99)||(!here&&L.a>.9&&cell(twin,at).a<.01)?4:0;
  if(cell(twin,at).a<.999) return 0; vec3 lo=vec3(9.),hi=vec3(-9.); for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){ vec3 c=cell(twin,at+vec2(i,j)*slide/size).rgb; lo=min(lo,c); hi=max(hi,c); }
  vec3 g=abs(clamp(L.rgb,lo,hi)-L.rgb); gap=max(g.r,max(g.g,g.b)); e=(cell(bar,at).r+floor_)*factor[part]; return gap>tol+e?3:gap<=tol-e?1:2; }`;
const FS_SHOW = `#version 300 es
precision highp float; in vec2 v; out vec4 O; ${RULE}
uniform float wipe, mode, expose; uniform vec3 paper;
void main(){ vec4 L=texture(light,v),M=texture(twin,v); vec3 g=paper; vec3 a=min(L.rgb*expose,vec3(1.))+g*(1.-L.a),b=min(M.rgb*expose,vec3(1.))+g*(1.-M.a); 
  bool left=v.x<wipe; vec3 c=left?a:b; float gap,e; int part; if(mode>.5&&!left&&(M.a>.5||L.a>.5)){ vec2 at=(floor(v*size/(exp2(lod)))+.5)*exp2(lod)/size; int k=rule(at,gap,e,part); float gr=dot(b,vec3(.3,.59,.11)); vec3 q=mix(vec3(gr),g,.25); 
    if(k==3||k==4) c=mix(vec3(.86,.09,.12),b,.18); else if(k==2) c=mix(q,vec3(.98,.74,.2),.45); else if(k==1) c=mix(q,vec3(.45,.6,.62),.35); else c=q; vec2 f=abs(fract(v*size/exp2(lod))-.5); if(k>2&&max(f.x,f.y)>.44) c=mix(c,vec3(1.),.35); }
  float d=abs(v.x-wipe)*size.x; if(wipe>0.&&wipe<1.&&d<1.5) c=vec3(.72,.19,.1); O=vec4(c,1.); }`;
const FS_COUNT = `#version 300 es
precision highp float; in vec2 v; out vec4 O; ${RULE}
void main(){ float gap,e; int part; int k=rule(v,gap,e,part); O=vec4(float(k)/255.,float(part+1)/255.,min(gap,1.),min(e,1.)); }`;

const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]); return o; };
const ap = (m, v) => [0, 1, 2].map(i => m[3 * i] * v[0] + m[3 * i + 1] * v[1] + m[3 * i + 2] * v[2]);
const tr = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const spinY = a => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const U = [1, 0, 0, 0, 0, 1, 0, -1, 0];                       // the cloud's own frame stands on z, X3D stands on y

export function readX3D(text) {                                // the scene file is the only source of shape, parts and lamps
  const d = new DOMParser().parseFromString(text, 'text/xml'), num = (e, k) => (e.getAttribute(k) || '').trim().split(/[\s,]+/).map(Number), pos = [], nor = [], uv = [], part = [], names = [];
  for (const s of d.querySelectorAll('Shape')) {
    const g = s.querySelector('IndexedTriangleSet'), name = s.parentNode.getAttribute('DEF'), k = names.push(name) - 1, P = num(g.querySelector('Coordinate'), 'point'), N = num(g.querySelector('Normal'), 'vector'), T = num(g.querySelector('TextureCoordinate'), 'point');
    for (const i of num(g, 'index')) { pos.push(P[3 * i], P[3 * i + 1], P[3 * i + 2]); nor.push(N[3 * i], N[3 * i + 1], N[3 * i + 2]); uv.push(T[2 * i], T[2 * i + 1]); part.push(k); }
  }
  const lamps = [...d.querySelectorAll('DirectionalLight')].map(l => [...num(l, 'direction').map(v => -v), +l.getAttribute('intensity')]); while (lamps.length < 8) lamps.push([0, 1, 0, 0]);
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), part: new Float32Array(part), names, lamps: lamps.flat() };
}

export class Court {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('This page needs WebGL 2.');
    this.canvas = canvas; this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear'); this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.cloudP = this.program(VS_CLOUD, FS_CLOUD); this.meshP = this.program(VS_MESH, FS_MESH); this.showP = this.program(VS_FULL, FS_SHOW); this.countP = this.program(VS_FULL, FS_COUNT); this.vao0 = gl.createVertexArray();
    Object.assign(this, { wipe: .5, mode: 0, hide: -1, pick: -1, lift: -1, move: [0, 0, 0], paper: [.9, .93, .94], scale: 1, tol: .25, expose: 1.7 });
  }
  program(v, f) {
    const gl = this.gl, p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n); } return { p, u };
  }
  setCloud(meta, buffer) {
    const gl = this.gl, n = meta.n, h = Math.ceil(n * 3 / 3072), a = new Uint32Array(3072 * h * 4); a.set(new Uint32Array(buffer)); this.meta = meta; this.data ??= gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.data); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 3072, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, a); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.P = new Float32Array(3 * n); for (let i = 0; i < n; i++) { const x = a[12 * i], y = a[12 * i + 1]; this.P[3 * i] = meta.lo[0] + meta.span[0] * (x & 65535) / 65535; this.P[3 * i + 1] = meta.lo[1] + meta.span[1] * (x >>> 16) / 65535; this.P[3 * i + 2] = meta.lo[2] + meta.span[2] * (y & 65535) / 65535; }
    this.order = new Uint32Array(n); this.depth = new Uint16Array(n); this.vaoC ??= gl.createVertexArray(); this.ib ??= gl.createBuffer(); gl.bindVertexArray(this.vaoC); gl.bindBuffer(gl.ARRAY_BUFFER, this.ib); gl.bufferData(gl.ARRAY_BUFFER, this.order.byteLength, gl.DYNAMIC_DRAW); const at = gl.getAttribLocation(this.cloudP.p, 'which'); gl.enableVertexAttribArray(at); gl.vertexAttribIPointer(at, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(at, 1); gl.bindVertexArray(null);
  }
  setMesh(m) {
    const gl = this.gl; this.mesh = m; this.vaoM = gl.createVertexArray(); gl.bindVertexArray(this.vaoM);
    for (const [k, w] of [['pos', 3], ['nor', 3], ['uv', 2], ['part', 1]]) { const b = gl.createBuffer(), at = gl.getAttribLocation(this.meshP.p, k); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m[k], gl.STATIC_DRAW); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, w, gl.FLOAT, false, 0, 0); } gl.bindVertexArray(null);
    this.factors = new Float32Array(24).fill(this.meta.factor); m.names.forEach((n, i) => { if (this.meta.factors[n]) this.factors[i] = this.meta.factors[n]; });
  }
  texture(source) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); return t;
  }
  target(w, h, kinds, depth) {
    const gl = this.gl, f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); const levels = 1 + Math.floor(Math.log2(Math.max(w, h))); const tex = kinds.map((k, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, k.mip ? levels : 1, k.f && this.float ? gl.RGBA16F : gl.RGBA8, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, k.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, k.mip ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); return t; });
    let r; if (depth) { r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); } gl.drawBuffers(kinds.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return { f, tex, r, w, h };
  }
  resize(w, h) {
    if (this.a && this.a.w === w && this.a.h === h) return; const gl = this.gl; for (const t of [this.a, this.b, this.c]) if (t) { gl.deleteFramebuffer(t.f); t.tex.forEach(x => gl.deleteTexture(x)); if (t.r) gl.deleteRenderbuffer(t.r); }
    this.canvas.width = w; this.canvas.height = h; this.a = this.target(w, h, [{ f: 1, mip: 1 }, { f: 1, mip: 1 }]); this.b = this.target(w, h, [{ mip: 1 }, {}], true);
  }
  // view: K [fx, fy, cx, cy] for the canvas, R (rows) and T: X3D world -> camera, turn of the table. ppm: pixels here per pixel of a photograph
  draw(v) {
    const gl = this.gl, { width: w, height: h } = this.canvas, n = this.meta.n, W = mul(v.R, mul(spinY(v.turn), U)), T = v.T, eye = ap(tr(W), T.map(x => -x)); this.view = v; this.ppm = v.K[0] / this.meta.f;
    { const P = this.P, d = this.depth, z0 = W[6], z1 = W[7], z2 = W[8]; let lo = 1e9, hi = -1e9; const f = this.zf ??= new Float32Array(1e6); for (let i = 0, j = 0; i < n; i++, j += 3) { const z = f[i] = z0 * P[j] + z1 * P[j + 1] + z2 * P[j + 2]; if (z < lo) lo = z; if (z > hi) hi = z; } const s = 65535 / (hi - lo + 1e-9), c = this.bins ??= new Uint32Array(65537); c.fill(0); for (let i = 0; i < n; i++) c[(d[i] = (65535 - (f[i] - lo) * s) | 0) + 1]++; for (let i = 0; i < 65536; i++) c[i + 1] += c[i]; for (let i = 0; i < n; i++) this.order[c[d[i]]++] = i; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.a.f); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let p = this.cloudP; gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.data); const m = this.meta, u = p.u; gl.uniform1i(u.data, 0); gl.uniformMatrix3fv(u.R, true, W); gl.uniform3fv(u.T, T); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.lo, m.lo); gl.uniform3fv(u.span, m.span); gl.uniform4fv(u.cam, v.K); gl.uniform2f(u.size, w, h); gl.uniform2fv(u.sr, m.sr); gl.uniform2fv(u.tr, m.tr); gl.uniform1f(u.hs, m.hs); gl.uniform1f(u.blur, .09 * this.ppm ** 2); gl.uniform4f(u.lamp, Math.cos(v.turn), Math.sin(v.turn), Math.cos(2 * v.turn), Math.sin(2 * v.turn));
    gl.bindVertexArray(this.vaoC); gl.bindBuffer(gl.ARRAY_BUFFER, this.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.order); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.b.f); gl.clearColor(0, 0, 0, 0); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); p = this.meshP; gl.useProgram(p.p); gl.bindTexture(gl.TEXTURE_2D, this.skin); gl.uniform1i(p.u.tex, 0); gl.uniformMatrix3fv(p.u.R, true, v.R); gl.uniform3fv(p.u.T, T); gl.uniform4fv(p.u.cam, v.K); gl.uniform2f(p.u.size, w, h); gl.uniformMatrix3fv(p.u.Y, true, mul(spinY(v.turn * (this.backwards ? -1 : 1)), [this.scale, 0, 0, 0, this.scale, 0, 0, 0, this.scale])); gl.uniform4fv(p.u.lamps, this.lamps ?? this.mesh.lamps); gl.uniform1f(p.u.hide, this.hide); gl.uniform1f(p.u.pick, this.pick); gl.uniform1f(p.u.lift, this.lift); gl.uniform3fv(p.u.move, this.move); gl.bindVertexArray(this.vaoM); gl.enable(gl.CULL_FACE); gl.frontFace(gl.CCW); gl.drawArrays(gl.TRIANGLES, 0, this.mesh.part.length); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    for (const t of [...this.a.tex, this.b.tex[0]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    this.lod = Math.max(0, Math.log2(4 * this.ppm)); gl.bindVertexArray(this.vao0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); p = this.bindRule(this.showP); gl.uniform1f(p.u.wipe, this.wipe); gl.uniform1f(p.u.mode, this.mode); gl.uniform1f(p.u.expose, this.expose); gl.uniform3fv(p.u.paper, this.paper); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  bindRule(p) {
    const gl = this.gl; gl.useProgram(p.p); [['light', this.a.tex[0]], ['bar', this.a.tex[1]], ['twin', this.b.tex[0]], ['ident', this.b.tex[1]]].forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[n], i); }); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(p.u.size, this.canvas.width, this.canvas.height); gl.uniform1f(p.u.lod, this.lod); gl.uniform1f(p.u.slide, 2 * this.ppm); gl.uniform1f(p.u.floor_, this.meta.floor); gl.uniform1f(p.u.tol, this.tol); gl.uniform1fv(p.u.factor, this.factors); return p;
  }
  count() {                                                    // the same rule, cell by cell, read back: what this one view says about every part
    const gl = this.gl, s = 4 * this.ppm, w = Math.floor(this.canvas.width / s), h = Math.floor(this.canvas.height / s); if (!this.c || this.c.w !== w || this.c.h !== h) { if (this.c) { gl.deleteFramebuffer(this.c.f); gl.deleteTexture(this.c.tex[0]); } this.c = this.target(w, h, [{}]); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.c.f); gl.viewport(0, 0, w, h); this.bindRule(this.countP); gl.bindVertexArray(this.vao0); gl.drawArrays(gl.TRIANGLES, 0, 3); const px = this.cells = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const out = this.mesh.names.map(name => ({ name, pass: 0, unknown: 0, fail: 0, total: 0, gap: 0 })); let edge = 0; for (let i = 0; i < px.length; i += 4) { const k = px[i], o = out[px[i + 1] - 1]; if (k === 4) edge++; if (!o || !k || k === 4) continue; o.total++; o.gap += px[i + 2] / 255; o[k === 1 ? 'pass' : k === 2 ? 'unknown' : 'fail']++; } return { parts: out, edge };
  }
  probe(x, y) {                                                // one cell under the pointer (0..1 from the top left)
    if (!this.cells) return null; const { w, h } = this.c, i = 4 * (Math.min(h - 1, Math.floor((1 - y) * h)) * w + Math.min(w - 1, Math.floor(x * w))), [k, p, g, e] = this.cells.subarray(i, i + 4); return { rule: k, part: p - 1, gap: g / 255, bar: e / 255 };
  }
}
