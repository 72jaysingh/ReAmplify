/* Ported from the owner's UI export (ui/dist/evaluator.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["evaluator"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function menu(open){$('nav').classList.toggle('open',open);$('menu').setAttribute('aria-expanded',open)}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));
__on(__root,'click',e=>{if(!e.target.closest('header'))menu(false)});
__on(__root,'keydown',e=>{if(e.key==='Escape')menu(false)});
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const card=$('demo');
card.onpointermove=e=>{
 if(reduce.matches||e.pointerType==='touch')return;
 const r=card.getBoundingClientRect();
 card.style.setProperty('--ry',((e.clientX-r.left)/r.width-.5)*30+'deg');
 card.style.setProperty('--rx',(.5-(e.clientY-r.top)/r.height)*25+'deg');
};
card.onpointerleave=()=>{card.style.removeProperty('--rx');card.style.removeProperty('--ry')};
if(reduce.matches)__root.querySelector('.orbit').pauseAnimations();
const api=(m,p,b)=>window.ReAmplifyApi(m,p,b);
const go=h=>{location.hash=h};
const REC={advance:'Advance',hold_for_review:'Hold for review',recommend_decline:'Recommend decline'};
const DEC={advance:'Advance',hold:'Request evidence',decline:'Do not advance'};
const FIND={verified:['Verified',''],partially_verified:['Partly verified',''],unverified:['Unverified','warn'],confirmed_noncompliant:['Not supported by the code','warn'],not_applicable:['Not applicable','warn']};
let state={competitions:[]},loaded=false;
async function load(){
 try{
  const list=await api('GET','/api/competitions');
  const rounds=await Promise.all(list.map(c=>api('GET','/api/competitions/'+encodeURIComponent(c.id)+'/rounds').then(r=>r.length).catch(()=>null)));
  state={competitions:list.map((c,i)=>({...c,rounds:rounds[i]}))};
 }catch(err){if(!$('empty'))return;const p=$('empty').querySelector('p');p.textContent=err.message;p.dataset.error='1'}
 if(!$('list'))return; // the page was left while loading
 loaded=true;render();
}
function panel(title,body){
 $('title').textContent=title;$('body').innerHTML=body;$('error').textContent='';
 if(!$('sheet').open)$('sheet').showModal();
 $('sheet').scrollTop=0;
 ($('body').querySelector('input[autofocus]')||$('sheet').querySelector('.close')).focus({preventScroll:true});
}
function render(){
 const q=$('search').value.toLowerCase().trim();
 const rows=state.competitions.filter(c=>(c.name+' '+c.description).toLowerCase().includes(q));
 $('list').replaceChildren();$('count').textContent=rows.length;
 $('empty').hidden=!!rows.length||!loaded;
 $('empty').querySelector('h3').textContent=q?'No matching competitions':'No competitions yet';
 if(loaded&&!$('empty').querySelector('p').dataset.error)$('empty').querySelector('p').textContent=q?'Try another name or description.':'Create a competition to set up your first round, or run the sample evaluation above.';
 $('first').textContent=q?'Clear search':'Create competition →';
 rows.forEach(c=>{
  const b=document.createElement('button');b.className='entry';
  const n=c.rounds;
  b.innerHTML='<span>'+esc(c.name)+'<small><b>'+(n===null?'Rounds unknown':n+' round'+(n===1?'':'s'))+'</b> · '+(esc(c.description)||'Created '+new Date(c.createdAt).toLocaleDateString())+'</small></span><span>→</span>';
  b.onclick=()=>go('#/evaluator/competitions/'+encodeURIComponent(c.id));$('list').append(b);
 });
}
$('search').oninput=render;
$('first').onclick=()=>{if($('search').value.trim()){$('search').value='';render()}else create()};
$('create').onclick=create;
function form(html,submit,fn){
 $('body').insertAdjacentHTML('beforeend','<form id="edit" class="config">'+html+'<button class="primary">'+submit+'</button></form>');
 const f=$('edit'),valid=()=>f.querySelector('button').disabled=[...f.querySelectorAll('[required]')].some(el=>!el.value.trim());
 f.oninput=valid;valid();f.querySelector('[autofocus]')?.focus();
 f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;try{await fn(Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,v.trim()])))}catch(err){$('error').textContent=err.message;b.disabled=false}};
}
function create(){
 panel('New competition','<p>Start with a name. You set the rounds, required artifacts and scoring rubric on the next page.</p>');
 form('<label>Name<input name="name" required autofocus maxlength="200" placeholder="e.g. Campus Build Challenge"></label><label>Description (optional)<textarea rows="3" name="description" maxlength="2000" placeholder="What should teams build?"></textarea></label>','Create competition',async data=>{
  const c=await api('POST','/api/competitions',{name:data.name,...(data.description?{description:data.description}:{})});
  $('sheet').close();go('#/evaluator/competitions/'+encodeURIComponent(c.id));
 });
}
async function run(){
 panel('Sample evaluation','<small>Sample team · Prototype round (sample) · github.com/sindresorhus/is-plain-obj</small><p>ReAmplify is reading the repository and checking four claims against its files. The code is read, never run. This takes up to a minute.</p><p class="busy" role="status">Evaluating…</p>');
 let id,p;
 try{id=(await api('POST','/api/sample/evaluation',{})).evaluationId;p=await api('GET','/api/evaluations/'+encodeURIComponent(id))}
 catch(err){$('body').innerHTML='<p>'+esc(err.message)+'</p><div class="modalButtons"><button id="again" class="primary">Try again</button></div>';$('again').onclick=run;return}
 const ev=p.evaluation,f=ev.implementation,ok=f.filter(x=>x.status==='verified'||x.status==='partially_verified').length;
 panel('Sample evaluation','<small>Sample team · Prototype round (sample) · '+(ev.repoAccess?.status==='read'?'repository read':'repository '+esc(ev.repoAccess?.status||'not read'))+'</small><p>Each claim was checked against the repository’s files. Expand a claim to see what was read. Static reading can show that matching code exists, not that it runs.</p>'+
 f.map(x=>{const s=FIND[x.status]||[x.status,'warn'];return '<details><summary>'+esc(x.feature)+'<b class="'+s[1]+'">'+s[0]+'</b></summary><p>'+esc(x.detail)+'</p>'+(x.filesExamined?.length?'<small>'+esc(x.filesExamined.join(', '))+'</small>':'')+'</details>'}).join('')+
 '<div class="verdict"><small>'+ok+' of '+f.length+' claims supported by the code</small><h3>Recommendation · '+esc(REC[ev.recommendation.recommendation]||ev.recommendation.recommendation)+'</h3><p>The reviewer makes the final decision.</p></div><div id="record"></div><p><a class="text" href="#/evaluator/evaluations/'+encodeURIComponent(id)+'">Open the full evaluation →</a></p>');
 function decision(d){
  const h=d?.humanDecision;
  $('record').innerHTML=h?'<p><strong>'+esc(DEC[h.decision])+'</strong> · '+esc(h.decidedBy)+'</p><p>'+esc(h.reason)+'</p><button id="decide" class="text">Change decision →</button>':'<button class="text" id="decide">Record decision →</button>';
  $('decide').onclick=()=>{
   $('record').replaceChildren();
   form('<label>Reviewer name<input required maxlength="200" name="decidedBy" value="'+esc(h?.decidedBy||'')+'"></label><label>Decision<select name="decision"><option value="hold">Request evidence</option><option value="advance">Advance</option><option value="decline">Do not advance</option></select></label><label>Reason<textarea required rows="3" maxlength="4000" name="reason" placeholder="What did you check?">'+esc(h?.reason||'')+'</textarea></label>','Save decision',async data=>{
    const next=await api('POST','/api/decisions/'+encodeURIComponent(d.id)+'/human',data);
    $('edit').remove();decision(next);
   });
   if(h)$('edit').elements.decision.value=h.decision;
   $('edit').elements.decidedBy.focus();$('edit').scrollIntoView({block:'nearest'});
  };
 }
 decision(p.decision);
}
$('run').onclick=run;render();load();
const signature=__root.querySelector('.signature');
signature.onpointermove=e=>{if(reduce.matches)return;const b=signature.getBoundingClientRect();$('sheen').setAttribute('cx',(e.clientX-b.left)/b.width);$('sheen').setAttribute('cy',(e.clientY-b.top)/b.height)};
signature.onpointerleave=()=>{$('sheen').setAttribute('cx',.5);$('sheen').setAttribute('cy',.5)};

return () => __offs.forEach((f) => f());
};
})();
