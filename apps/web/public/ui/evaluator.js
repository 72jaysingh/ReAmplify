/* Ported from the owner's UI export (ui/dist/evaluator.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["evaluator"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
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
 panel('Sample evaluation','<small>Sample team · Prototype round (sample) · github.com/sindresorhus/is-plain-obj</small><p>ReAmplify is reading the repository and checking four claims against its files. The code is read, never run. This takes up to a minute, then the evaluation opens.</p><p class="busy" role="status">Evaluating…</p>');
 // One evaluation view: the run opens the evaluation page, which shows the claims, the recommendation, the decision form and the report.
 try{const id=(await api('POST','/api/sample/evaluation',{})).evaluationId;$('sheet').close();go('#/evaluator/evaluations/'+encodeURIComponent(id))}
 catch(err){$('body').innerHTML='<p>'+esc(err.message)+'</p><div class="modalButtons"><button id="again" class="primary">Try again</button></div>';$('again').onclick=run}
}
$('run').onclick=run;render();load();

return () => __offs.forEach((f) => f());
};
})();
