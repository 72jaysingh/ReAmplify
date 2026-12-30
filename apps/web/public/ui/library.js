/* Ported from the owner's UI export (ui/dist/library.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["library"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const art=__root.querySelector('.sculpt'),hero=__root.querySelector('.suiteHero');
hero.onpointermove=e=>{if(!reduce.matches)art.style.setProperty('--angle',((e.clientX/innerWidth-.5)*30)+'deg')};
hero.onpointerleave=()=>art.style.removeProperty('--angle');
const keys=['reamplify.problems.v1','reamplify.evaluator.v1','reamplify.lab.v1','reamplify.guide.v1','reamplify.sharing.v1'];
const page="library";
if(page==='guide'){
 const boxes=[...__root.querySelectorAll('.step input')];
 let done=[];try{done=JSON.parse(localStorage.getItem(keys[3]))||[]}catch{}
 function update(save){
  const n=boxes.filter(b=>b.checked).length;
  $('progress').textContent=n+' / '+boxes.length;
  __root.querySelector('progress').value=n;
  if(save)try{localStorage.setItem(keys[3],JSON.stringify(boxes.map(b=>b.checked)))}catch{}
 }
 boxes.forEach((b,i)=>{b.checked=!!done[i];b.onchange=()=>update(true)});
 $('reset').onclick=()=>{boxes.forEach(b=>b.checked=false);update(true)};update(false);
}
if(page==='data'){
 function collect(){
  return Object.fromEntries(keys.map(k=>[k,JSON.parse(localStorage.getItem(k))]));
 }
 function refresh(){
  const d=collect(),ev=d[keys[1]]||{},lab=d[keys[2]]||{},cs=ev.competitions||[];
  const counts={Problems:d[keys[0]]?.length||0,Competitions:cs.length,Rounds:cs.reduce((n,c)=>n+c.rounds.length,0),Decisions:+!!ev.decision,Shortlist:lab.saved?.length||0,Reviews:Object.keys(lab.reviews||{}).length};
  $('counts').innerHTML=Object.entries(counts).map(([k,n])=>'<div class="counts">'+k+'<span>'+n+'</span></div>').join('');
  $('howmany').textContent=Object.values(counts).reduce((a,b)=>a+b,0);
  $('share').checked=d[keys[4]]??true;
 }
 try{refresh()}catch{$('report').textContent='Some browser records are unavailable.'}
 $('share').onchange=()=>{try{localStorage.setItem(keys[4],JSON.stringify($('share').checked));$('report').textContent='Preference saved in this browser.'}catch{$('share').checked=!$('share').checked;$('report').textContent='Storage is unavailable.'}};
 $('export').onclick=()=>{
  try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(collect(),null,2)],{type:'application/json'}));a.download='ReAmplify-workspace.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
  catch{$('report').textContent='Unable to read local records.'}
 };
 $('phrase').oninput=()=>$('del').disabled=$('phrase').value!=='DELETE MY DATA';
 $('del').onclick=()=>$('confirm').showModal();
 $('erase').onclick=()=>{
  if($('phrase').value!=='DELETE MY DATA')return;
  try{keys.forEach(k=>localStorage.removeItem(k));refresh();$('report').textContent='Local workspace cleared.'}
  catch{$('report').textContent='Some records could not be cleared.'}
  $('phrase').value='';$('del').disabled=true;$('confirm').close();
 };
}
if(page==='library'){
 const topics=['The problem involves analyzing and solving a specified test scenario.','Libraries use volunteer time to contact borrowers about overdue items due to lack of automated reminder features.','Libraries rely on volunteers to call for overdue books due to lack of automated reminders in their system.'];
 const out=$('results'),term=$('term'),submit=$('find').querySelector('button');
 let rows=[],source='',order=0,loaded=false;
 function show(q){
  term.value=q;submit.disabled=q.trim().length<3;
  if(!loaded)return;
  const words=q.trim().toLowerCase().split(/\s+/);
  let hits=rows.slice();
  const all=hits.length;
  const filters=['All',...new Set(hits.map(r=>r[0]))].map((s,i)=>'<button aria-pressed="'+(source===(i?s:''))+'" data-filter="'+(i?s:'')+'">'+s+' '+(i?hits.filter(r=>r[0]===s).length:all)+'</button>').join('');
  if(source)hits=hits.filter(r=>r[0]===source);
  if(order===1)hits.sort((a,b)=>Date.parse(b[1].slice(7))-Date.parse(a[1].slice(7)));
  if(order===2)hits.sort((a,b)=>parseInt(b[4])-parseInt(a[4]));
  out.innerHTML='<p>'+hits.length+' of '+rows.length+' posts found, best match first. '+(q?'<button id="clear">Clear search ×</button>':'')+'</p><div class="filters">'+filters+'<select aria-label="Order"><option>Best match</option><option>Newest posted</option><option>Most comments</option></select></div>'+(hits.map(r=>'<article class="post"><small>'+esc(r[0])+' · '+esc(r[1])+' · '+esc(r[4]||'0 comments')+'</small><a target="_blank" rel="noopener noreferrer" href="'+esc(r[3])+'">'+esc(r[2])+'</a></article>').join('')||'<p>No matches in this preview. Try a broader search.</p>');
  const sort=out.querySelector('select');sort.selectedIndex=order;sort.onchange=()=>{order=sort.selectedIndex;show(q)};
  out.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{source=b.dataset.filter;show(q)});
  if($('clear'))$('clear').onclick=()=>search('');
 }
 const NAMES={hackernews:'Hacker News',stackexchange:'Stack Exchange',github:'GitHub issues',livelab:'Live Lab'};
 const day=iso=>{const d=new Date(iso);return isNaN(d)?String(iso):d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})};
 let seq=0;
 async function search(q){
  source='';order=0;q=q.trim();const mine=++seq;
  if(q.length<3){rows=[];loaded=false;term.value=q;submit.disabled=true;out.innerHTML='<p>Search the collected public posts. Each result links to the original post.</p>';return}
  term.value=q;submit.disabled=true;out.innerHTML='<p>Searching\u2026</p>';
  try{
   const r=await window.ReAmplifyApi('GET','/api/library/search?q='+encodeURIComponent(q));
   if(mine!==seq)return;
   rows=r.items.map(i=>[NAMES[i.source]||i.source,'Posted '+day(i.postedAt),i.title,i.url,(i.signals&&i.signals.comments!=null?i.signals.comments:0)+' comments','']);
   loaded=true;
  }catch(err){if(mine===seq)out.innerHTML='<p>The search did not finish: '+esc(err.message||'try again')+'.</p>';return}
  show(q);if(term.getBoundingClientRect().top<0)term.scrollIntoView({block:'center'});
 }
 term.oninput=()=>{submit.disabled=term.value.trim().length<3;if(!term.value)search('')};
 $('find').onsubmit=e=>{e.preventDefault();if(!submit.disabled)search(term.value)};
 __root.querySelectorAll('.examples button').forEach(b=>b.onclick=()=>search(b.textContent));
 search('');
 window.ReAmplifyApi('GET','/api/library').then(d=>{
  const wells=__root.querySelectorAll('.overview .well'),by=d.corpus.bySource||{},order=['hackernews','github','stackexchange','livelab'];
  const small=wells[0].querySelector('small');if(small)small.textContent='Public posts collected';
  wells[0].querySelector('strong').textContent=d.corpus.total.toLocaleString();
  wells[0].querySelectorAll('.distribution i').forEach((b,i)=>{b.style.flex=String(by[order[i]]||0)});
  wells[0].querySelector('.legend').innerHTML=order.map(k=>esc(NAMES[k])+' \u00b7 '+(by[k]||0)).join(' &nbsp; ');
  wells[1].querySelector('strong').textContent=d.topics+(d.topics===1?' topic':' topics');
  wells[1].querySelector('p').textContent=d.corpus.lastRetrievedAt?'Last collection \u00b7 '+day(d.corpus.lastRetrievedAt):'Nothing collected yet';
  const list=d.recentTopics||[];
  $('topics').innerHTML=list.length?list.map(x=>'<article class="topic"><div><small>'+day(x.researchedAt)+' \u00b7 '+x.evidenceCount+' public sources \u00b7 Reused '+x.reuseCount+(x.reuseCount===1?' time':' times')+'</small><p>'+esc(x.summary)+'</p><small>'+esc(x.verdict)+'</small></div><button>Find posts</button></article>').join(''):'<p>No earlier research has been filed yet.</p>';
  $('topics').querySelectorAll('button').forEach((b,i)=>{b.onclick=()=>{tabToResults();search(list[i].summary.split(/\s+/).filter(w=>w.length>3).slice(0,5).join(' '))}});
 }).catch(()=>{$('topics').innerHTML='<p>Earlier research could not be loaded.</p>'});
 function tabToResults(){const m=__root.querySelectorAll('.modes button');if(m[0])m[0].click()}
}
if(__root.querySelector('.policy')){
 const sections=[...__root.querySelectorAll('.policy section')],links=[...__root.querySelectorAll('aside a')],toc=__root.querySelector('aside details');
 if(innerWidth<761)toc.open=false;
 function highlight(){const i=Math.max(0,sections.findLastIndex(s=>s.getBoundingClientRect().top<160));links.forEach((a,j)=>a.classList.toggle('active',i===j))}
 __on(window,'scroll',highlight,{passive:true});highlight();
 links.forEach(a=>a.onclick=()=>{if(innerWidth<761)toc.open=false});
}

(()=>{
const el=id=>__root.getElementById(id),all=q=>Array.from(__root.querySelectorAll(q));
const motion=matchMedia('(prefers-reduced-motion:no-preference)');
const range=n=>Array.from({length:n},(_,i)=>i);
const art=el('book')||el('route');
const defs='<defs><linearGradient id="foil" x2="1" y2=".6"><stop stop-color="#8468f5"/><stop offset=".48" stop-color="#f4e5ff"/><stop offset="1" stop-color="#9c75ff"/></linearGradient><pattern id="grain" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".7" fill="#d7bfff" opacity=".26"/></pattern></defs>';
const svg=(h,content)=>'<svg viewBox="0 0 500 '+h+'" fill="none" aria-hidden="true">'+defs+'<rect width="500" height="'+h+'" fill="url(#grain)" class="grain"/>'+content+'</svg>';
if(el('book')){
 const modes=all('.modes button');
 function tab(i){
  modes.forEach((b,j)=>{b.setAttribute('aria-pressed',i===j);el(b.getAttribute('aria-controls')).hidden=i!==j});
 }
 modes.forEach((b,i)=>b.onclick=()=>tab(i));
 const results=el('results');
 let rendered=false;
 function decorate(){
  all('.post').forEach(post=>{
   const name=post.querySelector('small').textContent.split(' ·')[0];
   post.dataset.origin=name==='Stack Exchange'?'SE':name==='Hacker News'?'HN':'GH';
  });
  if(rendered)art.dispatchEvent(new Event('turn'));
  rendered=!!results.textContent.trim();
 }
 new MutationObserver(decorate).observe(results,{childList:true});decorate();
 el('find').addEventListener('submit',()=>tab(0),true);
 all('.examples button,#topics button').forEach(b=>b.addEventListener('click',()=>tab(0),true));
 el('term').addEventListener('input',()=>tab(0));
 return;
}
const steps=all('.step'),checks=all('.step input'),names=steps.map(s=>s.querySelector('h2').textContent);
const colors=['#b498ff','#a392ff','#8eb8ff','#89e1e2','#a9e6bd','#ffdb98','#ff9eca'];
const practice=[
 ['The score ranges from 69 to 84. The threshold is 70. Can you approve it yet?',['Approve','Request evidence'],1,'The range crosses 70. One missing piece of evidence could change the decision.'],
 ['A freelancer reports spending two hours chasing a payment. What should you record?',['One reported experience','An industry average'],0,'A single observation is a useful starting point. It cannot establish an average.'],
 ['A forum post mentions unpaid invoices but gives no time estimate. Does it support “two hours”?',['Yes','Only the payment issue'],1,'The post supports the problem, but the time estimate still needs evidence.'],
 ['You find the same story reposted on two sites. How many independent accounts do you have?',['One','Two'],0,'Follow the links back to the original. Reposting a story adds no independent evidence.'],
 ['The pitch promises automatic reminders. The repository contains only a mockup. What is verified?',['The interface design','Working automation'],0,'The mockup shows the intended interface. You still need a working demonstration or implementation.'],
 ['One team has no video. The rubric makes video optional. How should you compare the projects?',['Deduct points','Use the applicable criteria'],1,'An optional video should carry no penalty. Use the same applicable criteria for both teams.'],
 ['You want a copy of your work before clearing this browser. Which action comes first?',['Reset progress','Export your data'],1,'Export and check the saved file before you clear anything. This exercise does not delete data.']
];
const ends=colors.map((_,i)=>[433+39*Math.sin(i*Math.PI/6),24+i*33]);
const glass='<defs><linearGradient id="glass" x1="0" y1="0" x2="1" y2=".55"><stop stop-color="#ead9ff"/><stop offset=".12" stop-color="#6650b7" stop-opacity=".32"/><stop offset=".46" stop-color="#b6a2ff" stop-opacity=".13"/><stop offset=".86" stop-color="#735ce2" stop-opacity=".55"/><stop offset="1" stop-color="#f5eaff"/></linearGradient><radialGradient id="flare"><stop stop-color="white"/><stop offset=".15" stop-color="#deccff" stop-opacity=".86"/><stop offset="1" stop-color="#8b54ff" stop-opacity="0"/></radialGradient></defs>';
const faces='<g stroke="url(#foil)" stroke-linejoin="round" fill="url(#glass)"><path d="M100 197L194 22L247 43L326 190L276 221Z"/><path d="M100 197L194 22L276 221Z"/><path d="M194 22L247 43L326 190L276 221Z"/><path d="M100 197L152 166L326 190L276 221Z"/><path d="M152 166L247 43" opacity=".45"/></g>';
const beams=ends.map(([x,y],i)=>'<g class="beam" style="--ray:'+colors[i]+';--d:-'+i*.33+'s"><path d="M153 102 L'+(275+i*4)+' '+(101+i*7)+' L'+x+' '+y+'"/><path class="spark" d="M153 102 L'+(275+i*4)+' '+(101+i*7)+' L'+x+' '+y+'"/></g>').join('');
art.innerHTML=svg(245,glass+faces+'<g id="light"><path d="M0 75L153 102" stroke="#eee5ff" stroke-width="2"/><circle cx="153" cy="102" r="35" fill="url(#flare)"/>'+beams+'</g>')+ends.map(([x,y],i)=>'<button style="left:'+x/5+'%;top:'+y/2.45+'%;--ray:'+colors[i]+'" title="'+names[i]+'" aria-label="'+names[i]+'">'+(i+1)+'</button>').join('');
const rays=all('.beam');
rays.forEach((g,i)=>{
 const hit=g.firstChild.cloneNode();
 hit.setAttribute('stroke','transparent');
 hit.setAttribute('stroke-width','12');
 g.append(hit);
 g.style.cursor='pointer';
 g.onclick=()=>select(i);
});
steps.forEach((s,i)=>{
 const [question,answers,key,reason]=practice[i];
 const panel=document.createElement('div');panel.className='practice';
 panel.innerHTML='<div class="tryLabel">Try it here</div><p>'+question+'</p><div class="choices">'+answers.map(a=>'<button aria-pressed="false">'+a+'</button>').join('')+'</div><div class="response" role="status"></div>';
 s.querySelector('.stepActions').before(panel);
 const buttons=[...panel.querySelectorAll('button')],response=panel.lastChild;
 buttons.forEach((b,j)=>b.onclick=()=>{
  buttons.forEach((v,k)=>v.setAttribute('aria-pressed',j===k));
  response.classList.toggle('right',j===key);
  response.textContent=(j===key?'Correct. ':'Try again. ')+reason;
 });
});
el('chapters').innerHTML=names.map((n,i)=>'<button><span>'+(i+1)+'</span>'+n+'</button>').join('');
const dots=all('#route button'),links=all('#chapters button');
let current=0;
function select(i){
 current=i;
 rays.forEach((g,k)=>g.classList.toggle('lit',k===i));
 el('reader').style.setProperty('--accent',colors[i]);
 steps.forEach((s,j)=>{
  s.hidden=j!==i;
  [dots[j],links[j]].forEach(b=>{b.setAttribute('aria-pressed',j===i);b.classList.toggle('done',checks[j].checked);b.onclick=()=>select(j)});
  links[j].firstChild.textContent=dots[j].textContent=checks[j].checked?'✓':j+1;
  dots[j].setAttribute('aria-label',names[j]+(checks[j].checked?', completed':''));
  s.querySelector('label').lastChild.textContent=checks[j].checked?' Completed':' Mark complete';
 });
 el('prev').disabled=!i;
 el('next').textContent=i===6?'Back to start':'Next test';
 if(motion.matches)steps[i].animate([{opacity:.4,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:260});
}
checks.forEach((b,i)=>b.addEventListener('change',()=>select(i)));
el('reset').addEventListener('click',()=>{
 all('.choices button').forEach(b=>b.setAttribute('aria-pressed','false'));
 all('.response').forEach(r=>r.textContent='');select(0)
});
el('prev').onclick=()=>select(Math.max(current-1,0));
el('next').onclick=()=>select((current+1)%7);
select(Math.max(0,checks.findIndex(b=>!b.checked)));
})();

(()=>{
 const box=__root.getElementById('book'),canvas=document.createElement('canvas');
 box.append(canvas);
 const ctx=canvas.getContext('2d'),motion=matchMedia('(prefers-reduced-motion: no-preference)');
 const clamp=x=>Math.min(1,Math.max(0,x)),PI=Math.PI;
 const logo=new Image();logo.src='/brand/favicon.svg';
 const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i/(n-1)));
 function shape(pts,color,stroke,width=1){
  ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
  if(color){ctx.closePath();ctx.fillStyle=color;ctx.fill()}
  if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}
 }
 function grad(a,b,colors){
  const g=ctx.createLinearGradient(...a,...b);colors.forEach(([v,c])=>g.addColorStop(v,c));return g
 }
 function paint(position,v,lean){
  const turns=seq(4,f=>clamp((position-3*f-.5)*(1-.26*Math.min(1,Math.abs(position-target)))+.5));
  let t=0;
  const rise=Math.max(...turns.map(q=>Math.sin(q*PI))),angle=.30+.18*lean,cs=Math.cos(angle),sn=Math.sin(angle),pitch=.62+.085*v;
  const project=(x,z,h)=>[250+cs*x-sn*z,182+rise*12+pitch*(sn*x+cs*z)-h*.78];
  ctx.clearRect(0,0,500,310);
  // Integrate tangents across the width so the paper keeps its length as it turns.
  function surface(side,lift=0,extra=0,turn=false){
   const samples=[];
   for(const end of [-1,1]){
    let x=0,h=lift;
    const row=[[x,h]];
    for(let i=0;i<48;i++){
     const u=(i+.5)/48,bend=.72*Math.exp(-u*5)-.16*u;
     const a=turn?PI*t+bend*(1-2*t)+rise*(.53-.95*u+.28*v*end*u):bend*(.55+lift/40);
     x+=side*(173+extra)/48*Math.cos(a);
     h+=(173+extra)/48*Math.sin(a);
     row.push([x,h]);
    }
    samples.push(row);
   }
   return (u,w)=>{
    let i=Math.min(47,Math.floor(u*48)),f=u*48-i;
    const get=k=>samples.reduce((a,row,j)=>a+(j?w:1-w)*(row[i][k]*(1-f)+row[i+1][k]*f),0);
    return project(get(0),(w*2-1)*(103+extra),get(1));
   };
  }
  const edge=(p,z)=>seq(33,u=>p(u,z));
  const outline=p=>[...edge(p,0),...edge(p,1).reverse()];
  const rect=(p,l,r,a,b,color)=>shape([...seq(14,u=>p(l+(r-l)*u,a)),...seq(14,u=>p(r-(r-l)*u,b))],color);
  const left=surface(-1,18),right=surface(1,18);
  ctx.save();ctx.shadowColor='#090515';ctx.shadowBlur=32;ctx.shadowOffsetY=18;
  for(const s of [-1,1])shape(outline(surface(s,-5,8)),'#221449');
  ctx.restore();
  for(const s of [-1,1]){
   for(let h=-5;h<=0;h+=2.5)shape(outline(surface(s,h,8)),h===0?'#6046a3':'#241942',h===0?'#d5bfff':'#8861da',.9);
   for(let h=2;h<18;h+=2)shape(outline(surface(s,h)),h%4?'#7868a3':'#aa9acf','#d5c9ff',.5);
  }
  function paper(p,flip=false){
   const colors=[[0,'#62547e'],[.05,'#9c8bbd'],[.22,'#dfd6fa'],[.55,'#efeaff'],[.95,'#cfbfef'],[1,'#f7f3ff']];
   shape(outline(p),grad(p(0,.5),p(1,.5),colors),'#f2eaff',.85);
   if(flip)shape(outline(p),'rgba(89,55,165,'+rise*.25+')');
  }
  function lines(p,offset,n){
   for(let i=0;i<n;i++)rect(p,.15,i===n-1?.59:.86-(i*7%5)*.026,offset+i*.045,offset+i*.045+.009,'#54447763');
  }
  function chart(p){
   rect(p,.15,.54,.14,.17,'#584388');
   lines(p,.235,4);
   for(let i=0;i<10;i++)rect(p,.16+i*.071,.204+i*.071,.81-[.11,.16,.13,.2,.18,.24,.28,.235,.31,.36][i],.81,i===9?'#693cbd':'#9976d1');
   rect(p,.13,.89,.84,.845,'#6a5889');
  }
  function front(p){
   if(logo.naturalWidth){
    const [x,y]=p(.65,.205),b=p(.35,.205),c=p(.65,.46);
    ctx.save();ctx.transform(b[0]-x,b[1]-y,c[0]-x,c[1]-y,x,y);ctx.drawImage(logo,0,0,1,1);ctx.restore();
   }
   rect(p,.29,.71,.55,.571,'#544180');lines(p,.64,5);
  }
  function ink(p,id){
   const tone=['#8964bc','#6051a0','#487d93','#96634b','#654598'][id%5];
   if(id===0)front(p);
   if(id===1)chart(p);
   if(id===2||id===7){
    rect(p,.15,.57,.13,.16,tone);
    for(let i=0;i<4;i++){
     const z=.26+i*.15;
     rect(p,.16,.22,z,z+.052,tone);
     rect(p,.26,.85,z,z+.017,'#635487');
     rect(p,.26,.64,z+.042,z+.052,'#9486af');
    }
   }
   if(id===3||id===6){
    rect(p,.14,.85,.15,.46,'#ac96db77');
    shape(seq(41,u=>p(.16+.67*u,.4-.19*u+.03*Math.sin(u*13))),null,tone,2);
    lines(p,.55,6);
   }
   if(id===4||id===9){
    rect(p,.15,.18,.17,.41,tone);
    for(let j=0;j<3;j++)rect(p,.24,j===2?.57:.83,.19+.074*j,.219+.074*j,'#63538e');
    lines(p,.52,7);
   }
   if(id===5||id===8){
    for(let j=0;j<3;j++){
     const a=[0,.31,.76,1];
     shape([p(.5,.34),...seq(32,u=>{const theta=2*PI*(a[j]+u*(a[j+1]-a[j]));return p(.5+.22*Math.cos(theta),.34+.18*Math.sin(theta))})],['#9262d6','#5f5ba3','#b59ada'][j]);
    }
    lines(p,.62,5);
   }
   rect(p,.46,.54,.93,.938,tone);
  }
  // The visible spread underneath the turning sheets depends on both edges of the fan.
  const open=turns.filter(q=>q>=1).length,started=turns.filter(q=>q>0).length;
  paper(left);paper(right);ink(left,started*2);ink(right,open*2+1);
  const a=right(.78,.01),b=right(.78,.23);
  shape([right(.74,0),right(.82,0),right(.82,.23),right(.78,.195),right(.74,.23)],grad(a,b,[[0,'#c18b4c'],[.45,'#ffe7a3'],[1,'#c18541']]));
  const active=turns.map((q,i)=>({q,i})).filter(({q})=>q>0&&q<1);
  active.sort((a,b)=>Math.abs(b.q-.5)-Math.abs(a.q-.5));
  for(const {q,i} of active){
   t=q;
   const p=surface(-1,18,0,true),under=t<.5?left:right;
   ctx.globalAlpha=Math.sin(PI*q);
   shape(outline(under),grad(under(0,.5),under(1,.5),[[0,'#1a0d46a8'],[.28,'#29105444'],[1,'#27174f05']]));
   ctx.globalAlpha=1;
   paper(p,true);ink(p,t<.5?2*i:2*i+3);
  }
 }
 let t=0,v=0,x=0,target=0,vertical=0,tilt=0,frame=0,last=0,auto=0,inside=false,direction=1,start=0,finish=1;
 function tick(now){
  frame=0;
  // Limit mouse-driven turns by elapsed time, independent of display refresh rate.
  const dt=Math.min(40,now-last);last=now;
  const k=1-Math.exp(-dt/(auto?68:165));
  if(auto){const u=clamp((now-auto)/820);target=start+(finish-start)*(.5-.5*Math.cos(PI*u));if(u===1)auto=0}
  t+=Math.sign(target-t)*Math.min(dt/300,Math.abs(target-t)*k);if(Math.abs(target-t)<.001)t=target;v+=(vertical-v)*k;x+=(tilt-x)*k;
  paint(t,v,x);
  if(auto||Math.abs(t-target)+Math.abs(v-vertical)+Math.abs(x-tilt)>.0005)run()
 }
 function run(){if(!frame)frame=requestAnimationFrame(tick)}
 function resize(){
  const scale=Math.min(3,Math.max(1,box.clientWidth*devicePixelRatio/500));
  canvas.width=500*scale;canvas.height=310*scale;ctx.setTransform(scale,0,0,scale,0,0);paint(t,v,x);
 }
 new ResizeObserver(resize).observe(box);logo.onload=resize;
 function move(e){
  if(!motion.matches)return;
  const b=box.getBoundingClientRect();inside=true;auto=0;
  const u=clamp((e.clientX-b.left)/b.width);
  tilt=u*2-1;vertical=clamp((e.clientY-b.top)/b.height)*2-1;
  target=4*clamp((u-.025)/.95);run();
 }
 function leave(){inside=false;vertical=tilt=0;target=Math.round(target);run()}
 box.onpointermove=box.onpointerdown=box.onpointerenter=move;
 box.onpointercancel=box.onpointerleave=leave;
 box.onpointerup=e=>{if(e.pointerType==='touch')leave()};
 box.addEventListener('turn',()=>{if(!inside&&motion.matches){start=t;const here=Math.round(t);if(here===4)direction=-1;if(!here)direction=1;finish=here+direction;auto=performance.now();run()}});
 motion.onchange=()=>{if(!motion.matches){auto=0;t=v=x=target=vertical=tilt=0;resize()}};
})();

return () => __offs.forEach((f) => f());
};
})();
