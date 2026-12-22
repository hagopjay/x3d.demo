// Live Gaussian splats: the capture itself, 485,000 Gaussians, sorted back to front in a worker and drawn as instanced quads.
import * as THREE from 'three';
import { SUN_GLSL } from './xray.js';
const WORKER = `let P,N,ord,cnt;onmessage=(e)=>{const d=e.data;if(d.P){P=d.P;N=P.length/3;ord=new Uint32Array(N);return;}
 const[a,b,c]=d.f;let lo=1e9,hi=-1e9;const z=new Float32Array(N);for(let i=0;i<N;i++){const v=P[3*i]*a+P[3*i+1]*b+P[3*i+2]*c;z[i]=v;if(v<lo)lo=v;if(v>hi)hi=v}
 const B=65536,k=(B-1)/((hi-lo)||1);cnt=new Uint32Array(B+1);for(let i=0;i<N;i++)cnt[((hi-z[i])*k|0)+1]++;for(let i=0;i<B;i++)cnt[i+1]+=cnt[i];
 for(let i=0;i<N;i++)ord[cnt[(hi-z[i])*k|0]++]=i;const o=ord.slice();postMessage(o,[o.buffer]);};`;
export async function loadSplats(url, onProgress) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = +r.headers.get('content-length') || 7.4e6, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress && onProgress(Math.min(0.99, got / total)); }
  let bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(bytes.buffer), n = dv.getUint32(4, true), f = (i) => dv.getFloat32(8 + 4 * i, true);
  let o = 40; const pu = new Uint16Array(bytes.buffer, o, n * 3); o += n * 6; const su = new Uint8Array(bytes.buffer, o, n * 3); o += n * 3 + ((4 - (n * 3) % 4) % 4);
  const qu = new Int8Array(bytes.buffer, o, n * 4); o += n * 4; const cu = new Uint8Array(bytes.buffer, o, n * 4);
  const W = 1024, H = Math.ceil(n / W), A = new Float32Array(W * H * 4), S = new Uint8Array(W * H * 4), Q = new Int8Array(W * H * 4), C = new Uint8Array(W * H * 4), P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = f(k) + pu[3 * i + k] / 65535 * (f(3 + k) - f(k)); P[3 * i + k] = v; A[4 * i + k] = v; S[4 * i + k] = su[3 * i + k]; }
  Q.set(qu); C.set(cu);
  const tex = (d, t, fmt) => { const x = new THREE.DataTexture(d, W, H, fmt || THREE.RGBAFormat, t); x.minFilter = x.magFilter = THREE.NearestFilter; x.generateMipmaps = false; x.needsUpdate = true; return x; };
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const ids = new Uint32Array(n); for (let i = 0; i < n; i++) ids[i] = i;
  const id = new THREE.InstancedBufferAttribute(ids, 1); id.gpuType = THREE.IntType; id.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aId', id); g.instanceCount = n;
  const qi = tex(Q, THREE.ByteType); qi.internalFormat = 'RGBA8_SNORM';
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { tP: { value: tex(A, THREE.FloatType) }, tS: { value: tex(S, THREE.UnsignedByteType) }, tQ: { value: qi }, tC: { value: tex(C, THREE.UnsignedByteType) },
      uL: { value: new THREE.Vector2(f(6), f(7)) }, uVp: { value: new THREE.Vector2(1, 1) }, uA: { value: 1 }, uDim: { value: 1 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uInt: { value: 0 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: `precision highp float; precision highp int; uniform sampler2D tP,tS,tQ,tC; uniform vec2 uL,uVp; uniform vec3 uSun,uCam; uniform float uInt; ${SUN_GLSL} in highp uint aId; out vec4 vC; out vec2 vQ;
      void main(){ ivec2 t=ivec2(int(aId)%${W},int(aId)/${W}); vec3 p=texelFetch(tP,t,0).xyz; vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=vec4(0.,0.,2.,1.); vC=texelFetch(tC,t,0);
        float far=length(uCam.xz); if((far>24.||uCam.y>46.)&&(dot(p,uCam)/length(uCam)>4.)) return;   // from outside, open the near half
        vC.rgb*=mix(vec3(1.),vec3(1.5,1.42,1.28),oculusHit(p,uSun)*uInt);
        if(mv.z>-.12) return; vec4 cl=projectionMatrix*mv; if(abs(cl.x)>cl.w*1.4||abs(cl.y)>cl.w*1.4) return;
        vec3 s=exp(uL.x+texelFetch(tS,t,0).xyz*(uL.y-uL.x)); vec4 q=normalize(texelFetch(tQ,t,0)); float x=q.x,y=q.y,z=q.z,w=q.w;
        mat3 R=mat3(1.-2.*(y*y+z*z),2.*(x*y+z*w),2.*(x*z-y*w),2.*(x*y-z*w),1.-2.*(x*x+z*z),2.*(y*z+x*w),2.*(x*z+y*w),2.*(y*z-x*w),1.-2.*(x*x+y*y));
        mat3 M=mat3(modelViewMatrix)*R; M[0]*=s.x; M[1]*=s.y; M[2]*=s.z; mat3 V=M*transpose(M);
        vec2 f=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*uVp*.5; float iz=1./-mv.z;
        vec3 a=vec3(f.x*iz,0.,f.x*mv.x*iz*iz), b=vec3(0.,f.y*iz,f.y*mv.y*iz*iz); vec3 Va=V*a; float A=dot(a,Va)+.25,B=dot(b,Va),D=dot(b,V*b)+.25;
        float m=.5*(A+D), r=length(vec2(.5*(A-D),B)), l1=m+r, l2=max(.1,m-r); vec2 e=abs(B)<1e-5?(A>=D?vec2(1.,0.):vec2(0.,1.)):normalize(vec2(B,l1-A));
        vec2 v1=min(sqrt(2.*l1),1024.)*e, v2=min(sqrt(2.*l2),1024.)*vec2(e.y,-e.x); vQ=position.xy*2.;
        gl_Position=vec4(cl.xy/cl.w+(vQ.x*v1+vQ.y*v2)/(uVp*.5),cl.z/cl.w,1.); }`,
    fragmentShader: `precision highp float; uniform float uA,uDim; in vec4 vC; in vec2 vQ; out vec4 o; vec3 lin(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c)); }
      void main(){ float d=dot(vQ,vQ); if(d>4.) discard; float a=vC.a*exp(-d)*uA; if(a<.004) discard; o=linearToOutputTexel(vec4(lin(vC.rgb)*uDim,a)); }`, glslVersion: THREE.GLSL3 });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.name = 'LiveSplats';
  const w = new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }))); w.postMessage({ P });
  let busy = false; const last = new THREE.Vector3(9, 9, 9), v = new THREE.Vector3(), im = new THREE.Matrix4(); mesh.userData.count = n;
  w.onmessage = (e) => { id.array.set(e.data); id.needsUpdate = true; busy = false; mesh.userData.sorted = true; };
  mesh.userData.tick = (cam, renderer, alpha, su) => {                // resort when the view has turned by about a degree
    renderer.getDrawingBufferSize(mat.uniforms.uVp.value); mat.uniforms.uA.value = alpha; mat.uniforms.uDim.value = su.uDim.value; mat.uniforms.uSun.value.copy(su.uSun.value); mat.uniforms.uInt.value = su.uInt.value;
    im.copy(mesh.matrixWorld).invert(); mat.uniforms.uCam.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(im); if (busy) return; v.set(0, 0, -1).transformDirection(cam.matrixWorld).transformDirection(im);
    if (v.dot(last) > 0.99985) return; last.copy(v); busy = true; w.postMessage({ f: [v.x, v.y, v.z] });
  };
  return mesh;
}
