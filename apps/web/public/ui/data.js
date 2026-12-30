/* Ported from the owner's UI export (ui/dist/data.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["data"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const art=__root.querySelector('.sculpt'),hero=__root.querySelector('.suiteHero');
hero.onpointermove=e=>{if(!reduce.matches)art.style.setProperty('--angle',((e.clientX/innerWidth-.5)*30)+'deg')};
hero.onpointerleave=()=>art.style.removeProperty('--angle');
const keys=['reamplify.problems.v1','reamplify.evaluator.v1','reamplify.lab.v1','reamplify.guide.v1','reamplify.sharing.v1'];
const page="data";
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
 const api=window.ReAmplifyApi,headers=window.ReAmplifyHeaders,PHRASE='DELETE MY DATA';
 const browser=()=>{const o={};for(const k of keys){try{const v=JSON.parse(localStorage.getItem(k));if(v!=null)o[k]=v}catch{}}return o};
 async function stored(){const r=await fetch('/api/data/export',{credentials:'same-origin',headers:headers()});if(!r.ok)throw new Error('Could not read your data.');return r.json()}
 async function refresh(){
  const j=await stored(),lab=browser()[keys[2]]||{};
  const counts={...j.counts,'Lab shortlist':lab.saved?.length||0,'Lab notes':Object.keys(lab.reviews||{}).length};
  const shown=Object.entries(counts).filter(([,n])=>n>0);
  $('counts').innerHTML=shown.length?shown.map(([k,n])=>'<div class="counts">'+esc(k)+'<span>'+n+'</span></div>').join(''):'<div class="counts">Nothing is stored<span>0</span></div>';
  $('howmany').textContent=Object.values(counts).reduce((a,b)=>a+b,0);
 }
 refresh().catch(err=>{$('report').textContent=err.message||'Some records are unavailable.'});
 api('GET','/api/settings/sharing').then(r=>{$('share').checked=r.enabled}).catch(()=>{$('share').disabled=true});
 $('share').onchange=()=>{const on=$('share').checked;api('PUT','/api/settings/sharing',{enabled:on}).then(()=>{$('report').textContent='Preference saved.'}).catch(err=>{$('share').checked=!on;$('report').textContent=err.message||'Could not save the preference.'})};
 $('export').onclick=async()=>{
  try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({site:await stored(),browser:browser()},null,2)],{type:'application/json'}));a.download='reamplify-export-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
  catch(err){$('report').textContent=err.message||'Unable to read your records.'}
 };
 $('phrase').oninput=()=>$('del').disabled=$('phrase').value!==PHRASE;
 $('del').onclick=()=>$('confirm').showModal();
 $('erase').onclick=async()=>{
  if($('phrase').value!==PHRASE)return;
  try{
   const r=await api('DELETE','/api/data',{confirm:PHRASE});
   keys.forEach(k=>localStorage.removeItem(k));window.ReAmplifyForgetWorkspace&&window.ReAmplifyForgetWorkspace();
   $('report').textContent='Deleted '+r.total+' record(s). Your saved work is gone from this site, and this browser will start a new workspace.';
   await refresh();
  }catch(err){$('report').textContent=err.message||'Some records could not be cleared.'}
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
