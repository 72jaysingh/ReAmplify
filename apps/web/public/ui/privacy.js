/* Ported from the owner's UI export (ui/dist/privacy.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["privacy"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const art=__root.querySelector('.sculpt'),hero=__root.querySelector('.suiteHero');
hero.onpointermove=e=>{if(!reduce.matches)art.style.setProperty('--angle',((e.clientX/innerWidth-.5)*30)+'deg')};
hero.onpointerleave=()=>art.style.removeProperty('--angle');
const keys=['reamplify.problems.v1','reamplify.evaluator.v1','reamplify.lab.v1','reamplify.guide.v1','reamplify.sharing.v1'];
const page="privacy";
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


return () => __offs.forEach((f) => f());
};
})();
