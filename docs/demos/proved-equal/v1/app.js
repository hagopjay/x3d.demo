{
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const NAME={xite:'X_ITE',three:'x3d.threejs',babylon:'x3d.babylonjs',wgpu:'x3d.wgpu',x3dom:'X3DOM'},AFTER={three:'three2',babylon:'babylon2',wgpu:'wgpu2'};
const FAM={place:'Place: transforms and cameras',build:'Build: groups, switches, prototypes',mesh:'Mesh: faces and shapes',light:'Light: lamps, materials, textures',events:'Events: clocks and interpolators'};
const STAT={fixed:'Fixed in a branch.',open:'Open. A report for its authors is drafted.',gap:'Not a wrong drawing but a missing part.',choice:'A choice of the engine, not a slip.'};
let D,cur,step='found';
const proof=l=>l.proof==='D'?'It holds by the way the model is written.':l.proof==='F'?'It is a rule of the file format, outside the model.':l.proof==='O'?'Its proof is still open.':'Proved in Lean as '+l.proof+'.';
const ring=(s,x)=>{ if(!s)return ''; const[cx,cy,r]=s,q=[];for(let i=0;i<=90;i++){const a=-2.2+i/90*6.75,k=r*(1+.035*Math.sin(a*2+1)+i/90*.05);q.push([cx+k*Math.cos(a),cy+k*Math.sin(a)*.96])} return `<path pathLength="1" d="M${q.map(p=>p.map(v=>v.toFixed(4)).join(' ')).join('L')}" fill="none" stroke="#e0002a" stroke-width=".014" stroke-linecap="round" stroke-linejoin="round"/>`};
const code=(a,b)=>{ // lines of a that b does not have, by longest common subsequence
 const A=a.trimEnd().split('\n').slice(2,-1),B=b.trimEnd().split('\n').slice(2,-1),k=s=>s.trim(),n=A.length,m=B.length,T=Array.from({length:n+1},()=>new Uint16Array(m+1));
 for(let i=n;i--;)for(let j=m;j--;)T[i][j]=k(A[i])===k(B[j])?T[i+1][j+1]+1:Math.max(T[i+1][j],T[i][j+1]);
 let i=0,j=0,x='',y='';const line=(s,d)=>`<div${d?' class="d"':''}>${esc(s)||' '}</div>`;
 while(i<n||j<m){if(i<n&&j<m&&k(A[i])===k(B[j])){x+=line(A[i++]);y+=line(B[j++])}else if(j<m&&(i>=n||T[i][j+1]>=T[i+1][j]))y+=line(B[j++],1);else x+=line(A[i++],1)}
 return[x,y]};
function show(id,k){
 const f=D.finds.find(x=>x.id===id)||D.finds[0];cur=f;const can={found:1,min:!!f.min,fix:f.st==='fixed'};if(k)step=k;if(!can[step])step='found';
 const src=step==='found'?f.found:f.min||f.found,base=step==='found'||!f.min?'found':'min',v=step==='fix'?'x':'';
 for(const s of 'ab'){$('p'+s).src=`img/${f.id}-${base}${v}-${s}.webp`;$('p'+s).alt=`${NAME[f.e]}, ${s==='a'?'the file':'the rewritten file'}${v?', after the fix':''}`;$('c'+s).innerHTML=ring(src['spot'+v])}
 const L=D.laws.find(x=>x.n===f.law);
 $('fa').textContent=`${NAME[f.e]}${v?', repaired':''}`;$('fb').textContent=step==='fix'?'No difference left':'The same engine';
 $('t').textContent=f.t;$('w').textContent=f.what;$('l').textContent=L.say+'.';$('m').textContent=`ISO/IEC 19775-1, clause ${L.clause}. ${proof(L)} ${STAT[f.st]}${f.laws.length>1?` It breaks ${f.laws.length} laws.`:''}`;
 for(const b of $('steps').children){b.disabled=!can[b.dataset.k];b.setAttribute('aria-pressed',b.dataset.k===step)}
 for(const b of $('strip').children){const on=b.dataset.id===f.id;b.setAttribute('aria-pressed',on);if(on){const s=$('strip'),l=b.offsetLeft-s.offsetLeft;if(l<s.scrollLeft||l+b.offsetWidth>s.scrollLeft+s.clientWidth)s.scrollLeft=l-20}}
 const[x,y]=code(src.a,src.b);$('xa').innerHTML=x;$('xb').innerHTML=y;{const k=[$('xa'),$('xb')],m=k.map(c=>{const d=c.querySelector('.d');return d?d.getBoundingClientRect().top-c.firstChild.getBoundingClientRect().top:1e9}),y=Math.min(...m);for(const c of k)c.scrollTop=y<1e9?Math.max(0,y-70):0}
 $('filenote').textContent=base==='min'?`The smallest pair that still shows it. The shrinker drew ${f.min.drawn} pictures to get here. Lines that only one file has are marked.`:'A random scene from the campaign. Lines that only one file has are marked.'}
function score(){
 const E=Object.keys(NAME),bad=(e,l)=>l.bad[e]>0,c=e=>D.laws.filter(l=>bad(e,l)).length,found=D.finds.length,fixed=D.finds.filter(f=>f.st==='fixed').length;
 $('scoreh').textContent=`${found} causes in four engines. ${fixed} are fixed.`;
 $('scorep').textContent=`${D.laws.length} laws, ${D.pairs} random pairs, ${D.pics.toLocaleString('en-US')} pictures. X_ITE keeps every law.`;
 const order=[...D.laws].sort((a,b)=>Object.keys(FAM).indexOf(a.fam)-Object.keys(FAM).indexOf(b.fam));
 $('score').innerHTML=E.map(e=>{const a=AFTER[e];return `<div class="eng"><b>${NAME[e]}</b><div class="dots" role="img" aria-label="${c(e)} laws broken${a?', '+c(a)+' after the fixes':''}">${order.map(l=>`<i title="${esc(l.n)}" class="${bad(e,l)?a&&!bad(a,l)?'f':'x':''}"></i>`).join('')}</div><em>${a?`${c(e)} broken, now ${c(a)}`:c(e)?`${c(e)} broken`:'all kept'}</em></div>`}).join('')}
let we='babylon',wa=false,wl=null;
function wall(){
 const e=wa&&AFTER[we]?AFTER[we]:we,rows=Math.ceil(D.laws.length/D.cols);
 $('wtabs').innerHTML=Object.keys(NAME).map(k=>`<button data-e="${k}" aria-pressed="${k===we}">${NAME[k]}</button>`).join('')+(AFTER[we]?`<button data-a="1" aria-pressed="${wa}">After the fix</button>`:'');
 $('wall').innerHTML=Object.keys(FAM).map(f=>`<h3>${FAM[f]}</h3>`+D.laws.map((l,i)=>l.fam!==f?'':`<button data-i="${i}" class="${l.bad[e]?'x':''}" aria-pressed="${i===wl}"><i style="background-image:url(img/wall-${e}.webp);background-size:${D.cols*100}% ${rows*100}%;background-position:${(i%D.cols)/(D.cols-1)*100}% ${Math.floor(i/D.cols)/(rows-1)*100}%"></i>${esc(l.n)}</button>`).join('')).join('');
 tell()}
function tell(){const e=wa&&AFTER[we]?AFTER[we]:we,l=D.laws[wl??D.laws.findIndex(x=>x.bad[e])]||D.laws[0];$('tellp').innerHTML=`<b>${esc(l.say)}.</b> Clause ${esc(l.clause)}. ${esc(proof(l))} ${NAME[we]}${e!==we?' after the fix':''} drew ${l.bad[e]?`${l.bad[e]} of ${l.of} pairs differently`:`all ${l.of} pairs alike`}.`}
/* live */
let run=null;const box=$('eng'),wait=new Map();let ready=null;
const LIVE={babylon:'x3d.babylonjs, as found (2.4 MB)',babylon2:'x3d.babylonjs, repaired (2.4 MB)',three:'x3d.threejs, as found (0.9 MB)',three2:'x3d.threejs, repaired (0.9 MB)',x3dom:'X3DOM (0.8 MB)',xite:'X_ITE (0.4 MB)'};
addEventListener('message',v=>{if(v.source!==box.contentWindow)return;const d=v.data||{};if(d.ready||d.failed)ready&&ready(d);if(wait.has(d.id)){wait.get(d.id)(d);wait.delete(d.id)}});
const draw=(id,xml,time)=>new Promise(r=>{wait.set(id,r);box.contentWindow.postMessage({id,xml,time},'*')});
function lone(a,b,mask){let n=0;const S=240;for(let y=0;y<S;y++)for(let x=0;x<S;x++){const p=4*(y*S+x);let best=999;for(let v=Math.max(0,y-1);v<=Math.min(S-1,y+1)&&best>40;v++)for(let u=Math.max(0,x-1);u<=Math.min(S-1,x+1);u++){const q=4*(v*S+u),d=Math.max(Math.abs(a[p]-b[q]),Math.abs(a[p+1]-b[q+1]),Math.abs(a[p+2]-b[q+2]));if(d<best)best=d}if(best>40){n++;mask[y*S+x]=1}}return n}
const paint=(c,px)=>c.getContext('2d').putImageData(new ImageData(px,240,240),0,0);
function judge(A,B){const m=new Uint8Array(57600),d=lone(A,B,m)+lone(B,A,m),M=new Uint8ClampedArray(230400);for(let i=0;i<57600;i++){const g=(A[4*i]+A[4*i+1]+A[4*i+2])/9;M[4*i]=m[i]?255:g;M[4*i+1]=m[i]?210:g;M[4*i+2]=m[i]?31:g;M[4*i+3]=255}paint($('c2'),M);return d}
async function start(){
 if(run){run.stop=true;run=null;$('go').textContent='Start';return}
 const me=run={stop:false},e=$('le').value;$('go').textContent='Stop';$('hits').textContent='';$('cnt').textContent='0';$('cntp').textContent='pairs drawn differently';$('pr').value=0;$('st').textContent='Loading the engine';
 if(!D.live)try{D.live=await(await fetch('pairs.json')).json()}catch{$('st').textContent='The pairs did not load. Check the connection and start again.';run=null;$('go').textContent='Start';return}
 box.hidden=false;const g=await new Promise(r=>{ready=r;box.src='live.html?e='+e;setTimeout(()=>r({failed:e,err:'no answer in 60 seconds'}),60000)});
 if(me.stop)return;if(g.failed){$('st').textContent='The engine did not start: '+g.err;run=null;$('go').textContent='Start';return}
 const was=e.replace('2',''),P=D.live.filter(p=>$('lw').value==='all'||D.laws.find(l=>l.n===p.law).bad[was]);if(!P.length){$('st').textContent='It broke none. Choose all laws.';run=null;$('go').textContent='Start';return}for(let i=P.length;--i>0;){const j=Math.floor(Math.random()*(i+1));[P[i],P[j]]=[P[j],P[i]]}
 let n=0,bad=0;const broken=new Set();$('pr').max=P.length;
 for(const p of P){
  const a=await draw(p.p+'a',p.a,0);if(me.stop)return;const b=await draw(p.p+'b',p.b,p.t);if(me.stop)return;
  const A=new Uint8ClampedArray(a.pixels),B=new Uint8ClampedArray(b.pixels);
  paint($('c0'),A);paint($('c1'),B);const d=judge(A,B);n++;$('pr').value=n;const L=D.laws.find(l=>l.n===p.law);
  $('st').textContent=`Pair ${n} of ${P.length}`;$('lsay').textContent=`${L.say}. ${d>=12?`${d} pixels differ.`:'Alike.'}`;
  if(d>=12){bad++;$('cnt').textContent=bad;if(!broken.has(p.law)){broken.add(p.law);const h=document.createElement('div'),c=document.createElement('canvas');c.width=480;c.height=240;const x=c.getContext('2d');x.drawImage($('c0'),0,0);x.drawImage($('c1'),240,0);h.append(c,p.law);$('hits').prepend(h)}}
  $('cntp').textContent=`of ${n} pairs drawn differently, ${broken.size} laws broken`}
 $('st').textContent='Done';run=null;$('go').textContent='Start again'}
(async()=>{
 D=await(await fetch('data.json')).json();
 $('strip').innerHTML=D.finds.map(f=>`<button data-id="${f.id}"><i${f.min&&!/picture/.test(f.law)?' class="z"':''}>${'ab'.split('').map(s=>`<u><img src="img/${f.id}-${f.min?'min':'found'}-${s}.webp" alt=""></u>`).join('')}</i>${esc(f.t)}<span>${NAME[f.e]}</span></button>`).join('');
 const T={p:0,D:0,F:0,O:0};for(const l of D.laws)T['DFO'.includes(l.proof)?l.proof:'p']++;
 $('bars').innerHTML=[[T.p,'proved in Lean from the model'],[T.D,'hold by the way the model is written, so the model is the claim'],[T.F,'rules of the file format, outside the model'],[T.O,'still to be proved: turns between two keys']].map(([n,s])=>`<div><strong>${n}</strong><i style="width:${n/T.p*100}%;background:var(--ink)"></i><span>${s}</span></div>`).join('');
 $('le').innerHTML=Object.entries(LIVE).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
 const h=location.hash.slice(1);show(h||'b1');score();wall();
 (async()=>{const f=D.finds.find(x=>x.id==='b5'),P=[];for(const s of 'ab'){const i=new Image();i.src=`img/b5-found-${s}.webp`;await i.decode();const x=$(s==='a'?'c0':'c1').getContext('2d');x.drawImage(i,0,0,240,240);P.push(x.getImageData(0,0,240,240).data)}judge(P[0],P[1]);$('lsay').textContent=`A pair from the campaign: ${D.laws.find(l=>l.n===f.law).say}. x3d.babylonjs as found drew it like this.`})().catch(()=>{});
 $('steps').onclick=e=>e.target.dataset.k&&show(cur.id,e.target.dataset.k);
 $('strip').onclick=e=>{const b=e.target.closest('button');if(b){show(b.dataset.id);try{history.replaceState(null,'','#'+b.dataset.id)}catch{}}};addEventListener('hashchange',()=>show(location.hash.slice(1)));
 $('wtabs').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.a)wa=!wa;else{we=b.dataset.e;wl=null}wall()};
 $('wall').onclick=e=>{const b=e.target.closest('button');if(!b)return;wl=+b.dataset.i;for(const x of $('wall').querySelectorAll('button'))x.setAttribute('aria-pressed',x===b);tell()};
 $('go').onclick=start;$('le').onchange=$('lw').onchange=()=>{if(run)start()}
})().catch(e=>{$('t').textContent='The data did not load';$('w').textContent='Reload the page to try again.';console.error(e)})
}
