{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const SETS={g:{name:'glTF',std:'glTF 2.0',names:{'g.babylon':'Babylon.js','g.three':'three.js','g.khronos':'Khronos Sample Viewer','g.xite':'X_ITE','g.wgpu':'x3d.wgpu','g.playcanvas':'PlayCanvas','g.cesium':'CesiumJS','g.filament':'Filament'},
  fam:{place:'Place: nodes, matrices, scenes',mesh:'Mesh: accessors, morphs, skins',look:'Look: materials and their extensions',pictures:'Pictures: textures and their transforms',light:'Light: lamps',time:'Time: animation',file:'File: names, extras, order'}},
 x:{name:'X3D',std:'ISO/IEC 19775-1',names:{xite:'X_ITE',three:'x3d.threejs',babylon:'x3d.babylonjs',wgpu:'x3d.wgpu',x3dom:'X3DOM'},
  fam:{place:'Place: transforms and cameras',build:'Build: groups, switches, prototypes',mesh:'Mesh: faces and shapes',light:'Light: lamps, materials, textures',events:'Events: clocks and interpolators'}}};
const NAME={...SETS.g.names,...SETS.x.names},AFTER={three:'three2',babylon:'babylon2',wgpu:'wgpu2','g.wgpu':'g.wgpu2'},setOf=e=>e.startsWith('g.')?'g':'x';
const STAT={fixed:'Fixed in a branch.',open:'Not fixed yet. A report for its authors is drafted.',gap:'Not a wrong drawing but a missing part.',choice:'A choice of the engine, not a slip.'};
const lawOf=(e,n)=>D[setOf(e)].laws.find(l=>l.n===n),where=(l,k)=>k==='g'?`${l.ext?l.sec:'glTF 2.0, '+l.sec}`:`ISO/IEC 19775-1, clause ${l.clause}`;
let D,cur,step='found';
const proof=l=>l.proof==='D'?'It holds by the way the model is written.':l.proof==='F'?'It is a rule of the file format, outside the model.':l.proof==='O'?'Its proof is still open.':'Proved in Lean as '+l.proof+'.';
const ring=(s,x)=>{ if(!s)return ''; const[cx,cy,r]=s,q=[];for(let i=0;i<=90;i++){const a=-2.2+i/90*6.75,k=r*(1+.035*Math.sin(a*2+1)+i/90*.05);q.push([cx+k*Math.cos(a),cy+k*Math.sin(a)*.96])} return `<path pathLength="1" d="M${q.map(p=>p.map(v=>v.toFixed(4)).join(' ')).join('L')}" fill="none" stroke="#e0002a" stroke-width=".014" stroke-linecap="round" stroke-linejoin="round"/>`};
const code=(a,b)=>{ // lines of a that b does not have, by longest common subsequence
 const cutx=t=>{const L=t.trimEnd().split('\n');return L[0].startsWith('<?')?L.slice(2,-1):L},A=cutx(a),B=cutx(b),k=s=>s.trim(),n=A.length,m=B.length,T=Array.from({length:n+1},()=>new Uint16Array(m+1));
 for(let i=n;i--;)for(let j=m;j--;)T[i][j]=k(A[i])===k(B[j])?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
 let i=0,j=0,x='',y='';const line=(s,d)=>`<div${d?' class="d"':''}>${esc(s)||' '}</div>`;
 while(i<n||j<m){if(i<n&&j<m&&k(A[i])===k(B[j])){x+=line(A[i++]);y+=line(B[j++])}else if(j<m&&(i>=n||T[i][j+1]>=T[i+1][j]))y+=line(B[j++],1);else x+=line(A[i++],1)}
 return[x,y]};
function show(id,k){
 const f=D.finds.find(x=>x.id===id)||D.finds[0];cur=f;const can={found:1,min:!!f.min,fix:f.st==='fixed'||!!f.tried};if(k)step=k;if(!can[step])step='found';
 const src=step==='found'?f.found:f.min||f.found,base=step==='found'||!f.min?'found':'min',v=step==='fix'?'x':'';
 for(const s of 'ab'){$('p'+s).src=f.lost&&s==='b'&&!v?'img/lost.webp':`img/${f.id}-${base}${v}-${s}.webp`;$('p'+s).alt=`${NAME[f.e]}, ${s==='a'?'the file':'the rewritten file'}${v?', after the fix':''}`;$('c'+s).innerHTML=ring(src['spot'+v])}
 const L=lawOf(f.e,f.law);
 $('fa').textContent=`${NAME[f.e]}${v?', repaired':''}`;$('fb').textContent=step==='fix'?'No difference left':'The same engine';
 $('t').textContent=f.t;$('w').textContent=f.what;$('l').textContent=L.say+'.';$('m').textContent=`${where(L,setOf(f.e))}. ${f.where?'Found in '+f.where+'. ':''}${proof(L)} ${f.tried?(f.st==='choice'?STAT.choice+' ':'')+'A repair was tried inside the engine, and it works. A report for its authors is drafted.':STAT[f.st]}${f.laws.length>1?` It breaks ${f.laws.length} laws.`:''}`;
 for(const b of $('steps').children){b.disabled=!can[b.dataset.k];b.setAttribute('aria-pressed',b.dataset.k===step)}
 for(const b of $('strip').children){const on=b.dataset.id===f.id;b.setAttribute('aria-pressed',on);if(on){const s=$('strip'),l=b.offsetLeft-s.offsetLeft;if(l<s.scrollLeft||l+b.offsetWidth>s.scrollLeft+s.clientWidth)s.scrollLeft=l-20}}
 for(const b of $('steps').children)if(b.dataset.k==='fix')b.textContent=f.tried?'Repaired':'Fixed';
 $('repair').hidden=!f.tried;if(f.tried)$('repairc').innerHTML=f.tried.map(([a,b])=>`<div class="files"><pre tabindex="0"><div>${esc(a)}</div></pre><pre tabindex="0"><div class="d">${esc(b)}</div></pre></div>`).join('');
 const[x,y]=code(src.a,src.b);$('xa').innerHTML=x;$('xb').innerHTML=y;{const k=[$('xa'),$('xb')],m=k.map(c=>{const d=c.querySelector('.d');return d?d.getBoundingClientRect().top-c.firstChild.getBoundingClientRect().top:1e9}),y=Math.min(...m);for(const c of k)c.scrollTop=y<1e9?Math.max(0,y-70):0}
 $('filenote').textContent=base==='min'?`The smallest pair that still shows it. The shrinker drew ${f.min.drawn} ${setOf(f.e)==='g'?'pairs':'pictures'} to get here. Lines that only one file has are marked.`:f.model?'A sample model, rewritten by the same laws that your own model goes through. Lines that only one file has are marked.':'A random scene from the campaign. Lines that only one file has are marked.'}
function score(){
 const F=D.finds,fixed=F.filter(f=>f.st==='fixed').length;
 $('scoreh').textContent=D.say.scoreh;$('scorep').textContent=D.say.scorep;
 $('score').innerHTML=['g','x'].map(k=>{const S=SETS[k],L=D[k].laws,bad=(e,l)=>l.bad[e]>0,c=e=>L.filter(l=>bad(e,l)).length,order=[...L].sort((a,b)=>Object.keys(S.fam).indexOf(a.fam)-Object.keys(S.fam).indexOf(b.fam));
  return `<h3>${S.name}: ${L.length} laws, ${D[k].pairs} pairs</h3>`+Object.keys(S.names).map(e=>{const a=AFTER[e],na=l=>l.na&&l.na.includes(e);return `<div class="eng"><b>${NAME[e]}</b><div class="dots" style="--n:${Math.ceil(L.length/2)}" role="img" aria-label="${c(e)} laws broken${a?', '+c(a)+' after the fixes':''}">${order.map(l=>`<i title="${esc(l.n)}" class="${na(l)?'n':bad(e,l)?a&&!bad(a,l)?'f':'x':l.ref&&l.ref.includes(e)?'r':''}"></i>`).join('')}</div><em>${a?`${c(e)} broken, now ${c(a)||'none'}`:c(e)?`${c(e)} broken`:'all kept'}</em></div>`}).join('')}).join('')}
let we='g.playcanvas',wa=false,wl=null;
function wall(){
 const k=setOf(we),S=SETS[k],W=D[k],e=wa&&AFTER[we]?AFTER[we]:we,rows=Math.ceil(W.laws.length/W.cols);
 $('wset').innerHTML=['g','x'].map(q=>`<button data-k="${q}" aria-pressed="${q===k}">${SETS[q].name}</button>`).join('');
 $('wtabs').innerHTML=Object.keys(S.names).map(k=>`<button data-e="${k}" aria-pressed="${k===we}">${NAME[k]}</button>`).join('')+(AFTER[we]?`<button data-a="1" aria-pressed="${wa}">After the fix</button>`:'');
 $('wall').innerHTML=Object.keys(S.fam).map(f=>`<h3>${S.fam[f]}</h3>`+W.laws.map((l,i)=>l.fam!==f?'':`<button data-i="${i}" class="${l.bad[e]?'x':''}" aria-pressed="${i===wl}"><i style="background-image:url(img/wall-${e}.webp);background-size:${W.cols*100}% ${rows*100}%;background-position:${(i%W.cols)/(W.cols-1)*100}% ${Math.floor(i/W.cols)/(rows-1)*100}%"></i>${esc(l.n)}</button>`).join('')).join('');
 tell()}
function tell(){const k=setOf(we),W=D[k],e=wa&&AFTER[we]?AFTER[we]:we,l=W.laws[wl??W.laws.findIndex(x=>x.bad[e])]||W.laws[0],na=l.na&&l.na.includes(we),ref=l.ref&&l.ref.includes(we);$('tellp').innerHTML=`<b>${esc(l.say)}.</b> ${esc(where(l,k))}. ${esc(proof(l))} ${NAME[we]}${e!==we?' after the fix':''} ${na?'was not asked':ref?'refuses the file, because it does not know the extension. That is what the standard asks for':`drew ${l.bad[e]?`${l.bad[e]} of ${l.of} pairs differently`:`all ${l.of} pairs alike`}`}.`}
/* live: one engine in a frame, random pairs */
let run=null;const box=$('eng'),wait=new Map();let ready=null,GL=null;const laws=async()=>GL??=await import('./laws.js');
const LIVE={g:{'g.three':'three.js 188 (0.8 MB)','g.babylon':'Babylon.js 9.40 (9.6 MB)','g.playcanvas':'PlayCanvas 2.25 (3 MB)','g.khronos':'Khronos Sample Viewer 1.2 (5 MB)','g.filament':'Filament 1.53 (3.8 MB)','g.xite':'X_ITE 16.9 (0.4 MB)'},
 x:{babylon:'x3d.babylonjs, as found (2.4 MB)',babylon2:'x3d.babylonjs, repaired (2.4 MB)',three:'x3d.threejs, as found (0.9 MB)',three2:'x3d.threejs, repaired (0.9 MB)',x3dom:'X3DOM (0.8 MB)',xite:'X_ITE (0.4 MB)'}};
addEventListener('message',v=>{const d=v.data||{};for(const t of tiles.values())if(t.frame&&v.source===t.frame.contentWindow){if(d.ready||d.failed)t.ready(d);else if(d.id===t.id)t.got(d);return}
 if(v.source!==box.contentWindow)return;if(d.ready||d.failed)ready&&ready(d);if(wait.has(d.id)){wait.get(d.id)(d);wait.delete(d.id)}});
const draw=(id,m)=>new Promise(r=>{wait.set(id,r);box.contentWindow.postMessage({id,...m},'*')});
function lone(a,b,mask,S=240,cut=40){let n=0;for(let y=0;y<S;y++)for(let x=0;x<S;x++){const p=4*(y*S+x);if(Math.abs(a[p]-b[p])<=cut&&Math.abs(a[p+1]-b[p+1])<=cut&&Math.abs(a[p+2]-b[p+2])<=cut)continue;let best=999;for(let v=Math.max(0,y-1);v<=Math.min(S-1,y+1)&&best>cut;v++)for(let u=Math.max(0,x-1);u<=Math.min(S-1,x+1);u++){const q=4*(v*S+u),d=Math.max(Math.abs(a[p]-b[q]),Math.abs(a[p+1]-b[q+1]),Math.abs(a[p+2]-b[q+2]));if(d<best)best=d}if(best>cut){n++;mask[y*S+x]=1}}return n}
const paint=(c,px,S=240)=>{if(c.width!==S)c.width=c.height=S;c.getContext('2d').putImageData(new ImageData(px,S,S),0,0)};
function judge(A,B,c=$('c2'),S=240){const m=new Uint8Array(S*S),d=lone(A,B,m,S)+lone(B,A,m,S);if(!c)return d;const M=new Uint8ClampedArray(S*S*4);for(let i=0;i<S*S;i++){const g=(A[4*i]+A[4*i+1]+A[4*i+2])/9;M[4*i]=m[i]?255:g;M[4*i+1]=m[i]?210:g;M[4*i+2]=m[i]?31:g;M[4*i+3]=255}paint(c,M,S);return d}
const mix=P=>{for(let i=P.length;--i>0;){const j=Math.floor(Math.random()*(i+1));[P[i],P[j]]=[P[j],P[i]]}return P};
async function start(){
 if(run){run.stop=true;run=null;$('go').textContent='Start';return}
 const me=run={stop:false,broken:new Map(),n:0},e=$('le').value,k=setOf(e),W=D[k],off=t=>{$('st').textContent=t;run=null;$('go').textContent='Start'};me.e=e;last=me;$('go').textContent='Stop';$('hits').textContent='';$('cnt').textContent='0';$('cntp').textContent='pairs drawn differently';$('pr').value=0;$('st').textContent='Loading the engine';$('rep').hidden=true;
 const only=$('lw').value!=='all',was=e.replace(/2$/,''),bad=n=>W.laws.find(l=>l.n===n)?.bad[was];let P;
 try{if(k==='x'){D.live??=await(await fetch('pairs.json')).json();P=D.live.filter(p=>!only||bad(p.law)).map(p=>({law:p.law,make:()=>({a:{xml:p.a,time:0},b:{xml:p.b,time:p.t}})}))}
  else{const G=await laws(),now=Date.now()%1e6;P=[];for(const L of G.LAWS.values())if((!only||bad(L.name))&&!(e==='g.xite'&&L.time)&&!(e==='g.filament'&&/second scene|left over/.test(L.name)))for(let c=0;c<3;c++)P.push({law:L.name,make:()=>{for(let s=now+c*1000,z=s+200;s<z;s++){const q=G.pair(G.build(G.recipe(L.name+s)),L.name,s);if(q)return q}return null}})}}catch(x){return off('The pairs did not load. Check the connection and start again.')}
 if(!P.length)return off('It broke none. Choose all laws.');
 box.hidden=false;const g=await new Promise(r=>{ready=r;box.src=k==='x'?'live.html?e='+e:'drive.html?e='+e.slice(2);setTimeout(()=>r({failed:e,err:'no answer in 60 seconds'}),60000)});
 if(me.stop)return;if(g.failed)return off('The engine did not start: '+g.err);me.version=g.version||LIVE.x[e];
 mix(P);const cut=k==='g'?16:12;let bads=0;$('pr').max=P.length;
 for(const p of P){const q=p.make();if(!q)continue;
  const a=await draw(p.law+'a',q.a);if(me.stop)return;const b=await draw(p.law+'b',q.b);if(me.stop)return;
  const L=W.laws.find(l=>l.n===p.law);me.n++;$('pr').value=me.n;$('st').textContent=`Pair ${me.n} of ${P.length}`;
  if(!a.pixels||!b.pixels){const no=!a.pixels&&!b.pixels||L.ext&&/unsupported|not support|extension/i.test(a.err||b.err||'');$('lsay').textContent=`${L.say}. ${no?'The engine refuses this file.':'One of the two files does not load: '+(b.err||a.err)}`;if(!no){bads++;note(me,p.law,a,b)}}
  else{const A=new Uint8ClampedArray(a.pixels),B=new Uint8ClampedArray(b.pixels);paint($('c0'),A);paint($('c1'),B);const d=judge(A,B);$('lsay').textContent=`${L.say}. ${d>=cut?`${d} pixels differ.`:'Alike.'}`;if(d>=cut){bads++;note(me,p.law,a,b)}}
  $('cnt').textContent=bads;$('cntp').textContent=`of ${me.n} pairs drawn differently, ${me.broken.size} laws broken`}
 $('st').textContent='Done';$('rep').hidden=false;run=null;$('go').textContent='Start again'}
function note(me,law){if(me.broken.has(law)){me.broken.set(law,me.broken.get(law)+1);return}me.broken.set(law,1);const h=document.createElement('div'),c=document.createElement('canvas');c.width=480;c.height=240;const x=c.getContext('2d');x.drawImage($('c0'),0,0);x.drawImage($('c1'),240,0);h.append(c,law);$('hits').prepend(h)}
/* what drew it: the name of the graphics card, for reports */
let last=null;const card=()=>{const g=document.createElement('canvas').getContext('webgl2'),x=g&&g.getExtension('WEBGL_debug_renderer_info'),n=g?g.getParameter(x?x.UNMASKED_RENDERER_WEBGL:g.RENDERER):'none';g?.getExtension('WEBGL_lose_context')?.loseContext();return n};
async function copy(text,b){const old=b.textContent;try{await navigator.clipboard.writeText(text);b.textContent='Copied'}catch{const t=document.createElement('textarea');t.value=text;t.readOnly=true;t.className='rep';b.after(t);t.select();b.textContent='Select and copy'}setTimeout(()=>b.textContent=old,2500)}
const head=()=>`Proved equal, drawn differently\n${new Date().toISOString().slice(0,16).replace('T',' ')} UTC\nGraphics: ${card()}\nBrowser: ${navigator.userAgent}\n`;

/* your own model: every engine at once, one law after another */
const TILE={'g.three':.8,'g.babylon':9.6,'g.playcanvas':3,'g.khronos':5.4,'g.filament':3.8,'g.xite':.4},tiles=new Map(),BIG=320;let own=null;
const shell=()=>{$('tiles').innerHTML=Object.keys(TILE).map(e=>`<div class="tile" data-e="${e}"><div class="can" style="background:#000 url(img/fox-${e.slice(2)}.webp) center/cover"><canvas width="${BIG}" height="${BIG}"></canvas></div><div class="th"><b>${NAME[e]}</b><label><input type="checkbox" checked> <span>${TILE[e]} MB</span></label></div><p class="ts"></p><div class="dots"></div></div>`).join('');
 for(const el of $('tiles').children)tiles.set(el.dataset.e,{el,e:el.dataset.e,n:0,can:el.querySelector('canvas'),say:el.querySelector('.ts'),dots:el.querySelector('.dots'),on:el.querySelector('input')})};
const ask=(t,m)=>new Promise(r=>{t.id=Math.random();t.got=r;t.frame.contentWindow.postMessage({id:t.id,...m},'*');});
async function engine(t){if(t.frame&&t.ok)return t.ok;const f=document.createElement('iframe');f.title=NAME[t.e]+' at work';f.tabIndex=-1;t.frame=f;t.ok=new Promise(r=>{t.ready=r;setTimeout(()=>r({failed:1,err:'no answer in 60 seconds'}),60000)});f.src=`drive.html?s=${BIG}&e=${t.e.slice(2)}`;t.el.querySelector('.can').prepend(f);return t.ok}
async function bring(files,label){
 if(own)own.stop=true;const me=own={stop:false,rows:[],e:{}},say=t=>$('ostat').textContent=t;$('ofinds').textContent='';$('orep').hidden=true;$('ohint').hidden=true;let G,g,L;
 try{G=await laws();const got=G.gather(files);g=got.g;me.name=label||got.name;const no=G.refuse(g);if(no)throw new Error(no);say('Reading '+me.name);g=G.G.parse(G.fit(g).write())}catch(x){say(x.message);return}
 const base=g.write(),row=$('omode').value==='row',seed=Math.floor(Math.random()*1e4);me.row=row;me.seed=seed;
 if(row)L=G.chain(g,30,seed).map((c,i)=>({law:c.law,make:()=>({a:{glb:base,time:null},b:{glb:c.glb,time:null}})}));
 else L=[...G.LAWS.keys()].filter(n=>{try{return !!G.pair(g,n,seed)}catch{return false}}).map(n=>({law:n,make:()=>G.pair(g,n,seed)}));
 me.L=L;$('oname').textContent=me.name;$('ofit').textContent=row?`${L.length} rewrites in a row. Each one starts from the file that the last one left.`:`${L.length} of ${G.LAWS.size} laws find something to rewrite in this file.`;say('');
 for(const t of tiles.values())t.el.querySelector('.can').style.background='#000';const go=[...tiles.values()].filter(t=>t.on.checked);for(const t of tiles.values()){t.dots.innerHTML=t.on.checked?L.map(l=>`<i class="w" title="${esc(l.law)}"></i>`).join(''):'';t.say.textContent=t.on.checked?'Loading':'Left out'}
 await Promise.all(go.map(async t=>{const r=me.e[t.e]={kept:0,bad:[],no:0,n:0};const s=await engine(t);if(me.stop)return;if(s.failed){t.say.textContent='It did not start: '+s.err;r.err=s.err;return}r.version=s.version;
  while(t.busy)await t.busy;if(me.stop)return;let end;t.busy=new Promise(q=>end=q);try{
  const z=await ask(t,{glb:base,time:null});if(me.stop)return;if(!z.pixels){t.say.textContent='It does not load this file: '+z.err;r.err=z.err;return}const Z=new Uint8ClampedArray(z.pixels);paint(t.can,Z,BIG);
  for(let i=0;i<L.length;i++){if(skip(t.e,L[i].law,G)){t.dots.children[i].className='n';continue}const q=L[i].make(),same=G.same(q.a.glb,base)&&q.a.time===null;let a=z,A=Z;if(!same){a=await ask(t,q.a);if(me.stop)return;A=a.pixels&&new Uint8ClampedArray(a.pixels)}
   const b=await ask(t,q.b);if(me.stop)return;const B=b.pixels&&new Uint8ClampedArray(b.pixels),dot=t.dots.children[i];r.n++;let k='k';
   if(!A||!B)k=!A&&!B||G.LAWS.get(L[i].law).ext?'n':'x';else{paint(t.can,B,BIG);if(judge(A,B,null,BIG)>=24)k='x'}
   dot.className=k==='k'?'':k;if(k==='k')r.kept++;else if(k==='n')r.no++;else{r.bad.push(L[i].law);found(t,L[i].law,A,B,b.err,i)}
   t.say.innerHTML=`<strong>${r.kept}</strong> of ${r.n} kept${r.bad.length?`, <u>${r.bad.length} broken</u>`:''}${r.no?`, ${r.no} refused`:''}`;
   if(row&&k==='x'){t.say.innerHTML+=`. The picture changed at step ${i+1}.`;for(let c=i+1;c<L.length;c++)t.dots.children[c].className='n';break}
  }paint(t.can,Z,BIG)}finally{t.busy=null;end()}}));
 if(me.stop)return;const all=Object.entries(me.e),ok=all.filter(([,r])=>r.n&&!r.bad.length&&!r.err).length;$('ofit').textContent=`${ok} of ${all.length} engine${all.length===1?'':'s'} kept every law.`;$('orep').hidden=false}
function found(t,law,A,B,err,i){const h=document.createElement('figure'),two=document.createElement('div');two.className='two';for(const P of[A,B]){const c=document.createElement('canvas');c.width=c.height=BIG;if(P)paint(c,P,BIG);two.append(c)}
 if(A&&B){const c=document.createElement('canvas');judge(A,B,c,BIG);two.append(c)}const l=D.g.laws.find(x=>x.n===law),f=document.createElement('figcaption');f.innerHTML=`${esc(NAME[t.e])}: ${esc(law)}<span>${esc(l?l.say:'')}.${err?' It does not load: '+esc(err):''}</span>`;h.append(two,f);$('ofinds').prepend(h)}
const skip=(e,law,G)=>e==='g.xite'&&G.LAWS.get(law).time||e==='g.filament'&&/^(second scene|left over)$/.test(law); // what these engines have no call for
const report=()=>head()+`File: ${own.name}\n${own.row?own.L.length+' rewrites in a row, seed '+own.seed+': '+own.L.map(l=>l.law).join(', '):own.L.length+' laws, seed '+own.seed}\n\n`+Object.entries(own.e).map(([e,r])=>`${r.version||NAME[e]}: ${r.err?'did not draw it, '+r.err:`${r.kept} of ${r.n} kept`}${r.bad.length?'\n  broken: '+r.bad.join(', '):''}`).join('\n');
const read=async L=>Promise.all([...L].map(async f=>({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})));
async function sample(b){$('ostat').textContent='Loading '+b.textContent;try{const r=await fetch('models/'+b.dataset.m+'.glb');if(!r.ok)throw 0;await bring([{name:b.dataset.m+'.glb',bytes:new Uint8Array(await r.arrayBuffer())}],b.textContent)}catch{$('ostat').textContent='The model did not load. Check the connection and try again.'}}
(async()=>{
 D=await(await fetch('data.json')).json();
 $('strip').innerHTML=D.finds.map(f=>`<button data-id="${f.id}"><i${f.min&&!/picture/.test(f.law)?' class="z"':''}>${'ab'.split('').map(s=>`<u><img src="img/${f.lost&&s==='b'?'lost':`${f.id}-${f.min?'min':'found'}-${s}`}.webp" alt=""></u>`).join('')}</i>${esc(f.t)}<span>${NAME[f.e]}</span></button>`).join('');
 if(D.plant?.length){const P=D.plant,kind=f=>f.law?'':f.stop?'s':f.seen>=16?'m':'z',c=k=>P.filter(f=>kind(f)===k).length,vis=P.length-c('z'),word={'':f=>`Caught by the law "${f.law}", after ${f.pairs===1?"one pair":f.pairs+" pairs"}. ${f.d<9999?f.d+' pixels differ.':'The rewritten file does not load.'}`,s:f=>'The engine stops with an error: '+f.stop,m:f=>`${f.seen} pixels change, in both files alike, so no law is broken.`,z:()=>'No picture of any file changes. Nothing could be seen by anyone.'};
  $('plh').textContent=`${P.length} faults planted, ${vis-c('m')} of the ${vis} that show were noticed`;$('plp').textContent=`Would the laws notice a new bug? Lines in the glTF loader of three.js were broken at random, one at a time: a sign turned round, a number off by one, a line left out. No reference picture was used to notice them. The empty squares are lines for old browsers, names and memory, or files that no law makes.`;
  $('grid').innerHTML=P.map((f,i)=>`<button class="${kind(f)}" data-i="${i}" aria-label="Fault ${i+1}, line ${f.line}" aria-pressed="false"></button>`).join('');const tellf=i=>{const f=P[i];$('pls').innerHTML=`<b>Line ${f.line}, ${esc(f.kind)}.</b> <code>${esc(f.code)}</code><br>${esc(word[kind(f)](f))}`;for(const b of $('grid').children)b.setAttribute('aria-pressed',+b.dataset.i===i)};tellf(P.findIndex(f=>f.law));
  $('grid').onclick=e=>{const b=e.target.closest('button');if(b)tellf(+b.dataset.i)}}
 const T={p:0,D:0,F:0,O:0};for(const l of[...D.g.laws,...D.x.laws])T['DFO'.includes(l.proof)?l.proof:'p']++;
 $('bars').innerHTML=[[T.p,'proved in Lean from the model'],[T.D,'hold by the way the model is written, so the model is the claim'],[T.F,'rules of the file format, outside the model'],[T.O,'still to be proved']].map(([n,s])=>`<div><strong>${n}</strong><i style="width:${n/T.p*100}%;background:var(--ink)"></i><span>${s}</span></div>`).join('');
 $('le').innerHTML=['g','x'].map(k=>`<optgroup label="${SETS[k].name}">${Object.entries(LIVE[k]).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</optgroup>`).join('');shell();
 const h=location.hash.slice(1);show(h||D.finds[0].id);score();wall();
 (async()=>{const f=D.finds.find(x=>x.id==='b5'),P=[];for(const s of 'ab'){const i=new Image();i.src=`img/b5-found-${s}.webp`;await i.decode();const x=$(s==='a'?'c0':'c1').getContext('2d');x.drawImage(i,0,0,240,240);P.push(x.getImageData(0,0,240,240).data)}judge(P[0],P[1]);$('lsay').textContent=`A pair from the campaign: ${lawOf(f.e,f.law).say}. x3d.babylonjs as found drew it like this.`})().catch(()=>{});
 $('steps').onclick=e=>e.target.dataset.k&&show(cur.id,e.target.dataset.k);
 $('strip').onclick=e=>{const b=e.target.closest('button');if(b){show(b.dataset.id);try{history.replaceState(null,'','#'+b.dataset.id)}catch{}}};addEventListener('hashchange',()=>show(location.hash.slice(1)));
 $('wtabs').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.a)wa=!wa;else{we=b.dataset.e;wl=null}wall()};
 $('wall').onclick=e=>{const b=e.target.closest('button');if(!b)return;wl=+b.dataset.i;for(const x of $('wall').querySelectorAll('button'))x.setAttribute('aria-pressed',x===b);tell()};
 $('wset').onclick=e=>{const b=e.target.closest('button');if(!b)return;we=b.dataset.k==='g'?'g.playcanvas':'babylon';wa=false;wl=null;wall()};
 $('samples').onclick=e=>{const b=e.target.closest('button[data-m]');if(b)sample(b)};$('ofile').onchange=async e=>{if(e.target.files.length)bring(await read(e.target.files));e.target.value=''};$('opick').onclick=()=>$('ofile').click();
 const dz=$('own');for(const k of['dragover','dragenter'])dz.addEventListener(k,e=>{e.preventDefault();dz.classList.add('over')});dz.addEventListener('dragleave',e=>{if(!dz.contains(e.relatedTarget))dz.classList.remove('over')});dz.addEventListener('drop',async e=>{e.preventDefault();dz.classList.remove('over');if(e.dataTransfer.files.length)bring(await read(e.dataTransfer.files))});
 $('ostop').onclick=()=>{if(own){own.stop=true;$('ostat').textContent='Stopped'}};$('orepb').onclick=e=>copy(report(),e.currentTarget);
 $('rep').onclick=e=>copy(head()+`Engine: ${last.version}
${last.n} random pairs, ${last.broken.size} laws broken
`+[...last.broken].map(([k,n])=>`  ${k}: ${n}`).join('\n'),e.currentTarget);
 $('go').onclick=start;$('le').onchange=$('lw').onchange=()=>{if(run)start()}
})().catch(e=>{$('t').textContent='The data did not load';$('w').textContent='Reload the page to try again.';console.error(e)})
}
