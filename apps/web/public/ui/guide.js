/* Ported from the owner's UI export (ui/dist/guide.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["guide"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const art=__root.querySelector('.sculpt'),hero=__root.querySelector('.suiteHero');
hero.onpointermove=e=>{if(!reduce.matches)art.style.setProperty('--angle',((e.clientX/innerWidth-.5)*30)+'deg')};
hero.onpointerleave=()=>art.style.removeProperty('--angle');
const keys=['reamplify.problems.v1','reamplify.evaluator.v1','reamplify.lab.v1','reamplify.guide.v1','reamplify.sharing.v1'];
const page="guide";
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
  let hits=rows.filter(r=>!q||r[5].includes(q.toLowerCase())||words.every(w=>r[2].toLowerCase().includes(w)));
  const all=hits.length;
  const filters=['All',...new Set(hits.map(r=>r[0]))].map((s,i)=>'<button aria-pressed="'+(source===(i?s:''))+'" data-filter="'+(i?s:'')+'">'+s+' '+(i?hits.filter(r=>r[0]===s).length:all)+'</button>').join('');
  if(source)hits=hits.filter(r=>r[0]===source);
  if(order===1)hits.sort((a,b)=>Date.parse(b[1].slice(7))-Date.parse(a[1].slice(7)));
  if(order===2)hits.sort((a,b)=>parseInt(b[4])-parseInt(a[4]));
  out.innerHTML='<p>'+hits.length+' of '+rows.length+' posts in this preview · 28 Dec 2026 '+(q?'<button id="clear">Clear search ×</button>':'')+'</p><div class="filters">'+filters+'<select aria-label="Order"><option>Best match</option><option>Newest posted</option><option>Most comments</option></select></div>'+(hits.map(r=>'<article class="post"><small>'+esc(r[0])+' · '+esc(r[1])+' · '+esc(r[4]||'0 comments')+'</small><a target="_blank" rel="noopener noreferrer" href="'+esc(r[3])+'">'+esc(r[2])+'</a></article>').join('')||'<p>No matches in this preview. Try a broader search.</p>');
  const sort=out.querySelector('select');sort.selectedIndex=order;sort.onchange=()=>{order=sort.selectedIndex;show(q)};
  out.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{source=b.dataset.filter;show(q)});
  if($('clear'))$('clear').onclick=()=>search('');
 }
 function search(q){source='';order=0;show(q.trim());if(term.getBoundingClientRect().top<0)term.scrollIntoView({block:'center'})}
 term.oninput=()=>{submit.disabled=term.value.trim().length<3;if(!term.value){source='';show('')}};
 $('find').onsubmit=e=>{e.preventDefault();if(!submit.disabled)search(term.value)};
 __root.querySelectorAll('.examples button').forEach(b=>b.onclick=()=>search(b.textContent));
 $('topics').innerHTML=topics.map((t,i)=>'<article class="topic"><div><small>14 Dec 2026 · '+[6,5,9][i]+' public sources · Reused 0 times</small><p>'+esc(t)+'</p><small>Requires further investigation</small></div><button>Find posts</button></article>').join('');
 $('topics').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>search(['test scenario','overdue items','overdue books'][i]));
 fetch('library-data.json').then(r=>r.json()).then(d=>{rows=d;loaded=true;show(term.value)}).catch(()=>out.textContent='Could not load posts. Reload to retry.');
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

return () => __offs.forEach((f) => f());
};
})();
