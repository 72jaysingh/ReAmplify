/* Ported from the owner's UI export (ui/dist/sample.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["sample"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
const __when=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
function __toReport(d){
 const ev=d.evidence.map(x=>x.evidence),idx=new Map(ev.map((e,i)=>[e.id,i+1]));
 const urlOf=new Map();for(const e of ev)for(const p of e.provenance||[])if(p.sourceUrl&&!urlOf.has(p.sourceName))urlOf.set(p.sourceName,p.sourceUrl);
 const evidence=d.evidence.map((x,i)=>{const e=x.evidence,p=(e.provenance||[])[0]||{};const r={id:i+1,type:e.kind==='documented_observation'?'Documented':'Hypothesis',direction:e.stance,claim:e.claim,agent:(x.role==='problem-record'?'Problem record ':x.role+' agent ')+e.id.slice(0,11),quote:e.quote,source:p.sourceName+' · '+p.accessMethod+' · terms: '+p.licenseNote+' · hash '+String(p.contentHash||'').slice(0,10)};if(p.sourceUrl)r.url=p.sourceUrl;return r});
 const criteria=d.result.criteria.map(c=>{const r={name:c.name,weight:c.weight,score:c.status==='scored'?c.score:null,reason:c.status==='scored'?c.rationale:c.unknownReason,ids:c.evidenceIds.map(id=>idx.get(id)).filter(Boolean)};if(c.neededEvidence)r.need=c.neededEvidence;return r});
 const sources=d.sources.map(s=>{const r={name:s.name+' · '+s.accessMethod+' · terms: '+s.licenseNote};if(urlOf.get(s.name))r.url=urlOf.get(s.name);return r});
 const dropped=d.droppedFindings.map(f=>f.role+': '+f.claim+' ('+f.reason+')');
 const sc=d.researchScope||{};
 const methods=['Generated '+__when.format(new Date(d.generatedAt))+' by '+d.modelsUsed.join(', ')+'.','Rubric '+d.result.rubricId+' version '+d.result.rubricVersion+', hash '+d.result.rubricHash.slice(0,10)+'.','Sources read: '+sc.importedSources+' imported record(s), '+sc.suppliedPages+' supplied page(s). Web search: '+sc.webSearch+'.',...d.gaps.map(g=>g.role+' agent could not determine: '+g.gaps.join('; '))];
 const want=[[d.result.lowerBound,69,'lower bound'],[d.result.upperBound,84,'upper bound'],[evidence.length,17,'evidence items'],[sources.length,5,'sources'],[dropped.length,11,'excluded findings'],[Math.round(d.result.coverage*100),85,'coverage']];
 const off=want.filter(([a,b])=>a!==b).map(([a,b,n])=>n+' is '+a+', the text says '+b);
 return {criteria,evidence,dropped,sources,methods,mismatch:off.join('; ')};
}
const __ready=fetch('/api/sample/dossier',{headers:{accept:'application/json'}}).then(r=>{if(!r.ok)throw Error('The recorded review could not be loaded (HTTP '+r.status+').');return r.json()}).then(d=>{const report=__toReport(d);
'use strict';
const $=id=>__root.getElementById(id);
const escapeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const {criteria,evidence,methods,dropped,sources}=report;
if(report.mismatch){const n=document.createElement('p');n.className='fine';n.setAttribute('role','alert');n.textContent='The recorded run behind this page has changed since its text was written: '+report.mismatch+'. The scores and evidence below come from the recording itself.';__root.querySelector('.lead')?.append(n)}
function menu(on){$('nav').classList.toggle('open',on);$('menu').setAttribute('aria-expanded',on)}
$('menu').onclick=()=>menu(!$('nav').classList.contains('open'));
__on(__root,'click',e=>{if(!e.target.closest('header'))menu(false)});
__on(__root,'keydown',e=>{if(e.key==='Escape')menu(false)});
const links=[...__root.querySelectorAll('.dock a')];
const sections=links.map(a=>__root.querySelector(a.hash));
let current=-1,scheduled=false;
function updateNav(){
  scheduled=false;
  const index=Math.max(0,sections.findLastIndex(el=>el.getBoundingClientRect().top<=100));
  updateMotion();
  if(index===current)return;
  current=index;
  links.forEach((a,i)=>i===index?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current'));
}
__on(window,'scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(updateNav)}},{passive:true});


// 100 equal units. The amber segment represents unresolved weight.
const xy=(n,r)=>{
  const angle=(145+2.5*n)*Math.PI/180;
  return [220+r*Math.cos(angle),184+r*Math.sin(angle)];
};
let ticks='';
for(let i=0;i<100;i++){
  const [x,y]=xy(i+.5,139),[u,v]=xy(i+.5,164);
  const color=i>=84?'#383444':i>=69?'#f1c17a':'hsl('+(256+i*.2)+' 92% '+(68+i*.31)+'%)';
  ticks+='<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+color+'" stroke-width="3.5" stroke-linecap="round" style="--delay:'+i*6+'ms"/>';
}
for(const [value,text] of [[0,'0'],[40,'40'],[70,'70'],[100,'100']]){
  const [x,y]=xy(value,186),[u,v]=xy(value,172);
  ticks+='<circle cx="'+u+'" cy="'+v+'" r="2" fill="#e3d5ff"/><text x="'+x+'" y="'+(y+4)+'" font-size="12" fill="#ddd7ea" text-anchor="middle">'+text+'</text>';
}
$('gauge').innerHTML=ticks;
const legend=document.createElement('div');
legend.className='key dialkey';
legend.innerHTML='<span>69 backed</span><span>15 unknown</span>';
__root.querySelector('figcaption').append(legend);
function sourceLink(name,url){
  return url?'<a target="_blank" rel="noopener noreferrer" href="'+escapeText(url)+'">'+escapeText(name)+' ↗</a>':escapeText(name);
}
function quote(e){
  const [name,...meta]=e.source.split(' · ');
  return '<div class="citation"><small>'+escapeText(e.type+' · '+e.direction+' · '+e.agent)+'</small><blockquote>“'+escapeText(e.quote)+'”</blockquote>'+sourceLink(name,e.url)+'<p>'+escapeText(meta.join(' · '))+'</p></div>';
}
function preview(id){
  const e=evidence[id-1];
  $('citebody').innerHTML='<small class="violet">Evidence #'+id+'</small><h3 id="citationTitle">'+escapeText(e.claim)+'</h3>'+quote(e);
  $('jump').href='#evidence-'+id;
  $('citation').showModal();
}
$('jump').onclick=()=>{$('citation').close();resetFilters();openHash($('jump').hash)};
let selected=0;
function showContribution(i){
  const c=criteria[i];
  const points=c.score===null?'Up to '+c.weight+' points unresolved':(c.score*c.weight/10)+' of '+c.weight+' points earned';
  $('contribution').textContent=c.name+' · '+points;
}
function inspect(i){
  selected=i;
  showContribution(i);
  [...$('weights').children].forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  const c=criteria[i];
  [...$('rows').children].forEach((b,j)=>b.setAttribute('aria-pressed',i===j));
  $('basis').innerHTML='<small>Weight '+c.weight+'% &nbsp; · &nbsp; '+(c.score===null?'Unresolved':(c.weight*c.score/10)+' of '+c.weight+' points')+'</small><h3>'+c.name+'</h3><p>'+escapeText(c.reason)+'</p>'+
  (c.need?'<h4>Evidence needed</h4><p>'+escapeText(c.need)+'</p>':'<div class="chips">Citations '+c.ids.map(id=>'<button aria-label="View evidence '+id+'" data-id="'+id+'">#'+id+'</button>').join('')+'</div>');
  $('basis').querySelectorAll('button').forEach(b=>b.onclick=()=>preview(+b.dataset.id));
}
criteria.forEach((c,i)=>{
  const b=document.createElement('button');
  b.innerHTML='<span>'+c.name+'</span><span class="bar"><i style="width:'+c.score*10+'%"></i></span>'+(c.score===null?'<span class="unknown">Unknown</span>':'<span>'+c.score+' / 10</span>');
  b.onclick=()=>inspect(i);$('rows').append(b);
  const part=document.createElement('button');
  part.style.flex=c.weight;
  part.setAttribute('aria-label',c.name+', '+c.weight+'% weight, '+(c.score===null?'unknown':c.score+' out of 10'));
  part.innerHTML=c.score===null?'<span class="pending"></span>':'<span><i style="width:'+c.score*10+'%"></i></span>';
  part.onpointerenter=part.onfocus=()=>showContribution(i);
  part.onpointerleave=part.onblur=()=>showContribution(selected);
  part.onclick=()=>{
    inspect(i);
    if($('basis').getBoundingClientRect().top<72)$('basis').scrollIntoView({block:'center'});
  };
  $('weights').append(part);
});
inspect(0);

let filter=0;
const buttons=[...$('filters').children];
const records=evidence.map(e=>{
  const node=document.createElement('details');
  node.id='evidence-'+e.id;
  node.innerHTML='<summary><small>#'+e.id+'</small><span>'+escapeText(e.claim)+'</span></summary>'+quote(e);
  $('records').append(node);
  return node;
});
function applyFilters(){
  const term=$('search').value.trim().toLowerCase();
  let matches=0;
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',filter===i));
  records.forEach((r,i)=>{
    const e=evidence[i];
    r.hidden=(filter===1&&e.type!=='Documented')||(filter===2&&e.type!=='Hypothesis')||!r.textContent.toLowerCase().includes(term);
    if(!r.hidden)matches++;
  });
  $('count').textContent=matches+' of 17 findings';
  $('empty').hidden=!!matches;
  $('empty').querySelector('p').textContent=filter===2?'This run recorded no hypotheses.':'No matching evidence.';
}
function resetFilters(){filter=0;$('search').value='';applyFilters()}
$('empty').querySelector('button').onclick=resetFilters;
buttons.forEach((b,i)=>b.onclick=()=>{filter=i;applyFilters()});
$('search').oninput=applyFilters;
applyFilters();
$('sources').querySelector('ol').innerHTML=sources.map(s=>{const [name,...rest]=s.name.split(' · ');return '<li>'+sourceLink(name,s.url)+' · '+escapeText(rest.join(' · '))+'</li>'}).join('');
for(const [id,data] of [['excluded',dropped],['provenance',methods]]){
  $(id).querySelector('ol,ul').innerHTML=data.map(d=>'<li>'+escapeText(d)+'</li>').join('');
}
function openHash(hash){
  const item=$(hash.slice(1));
  if(item?.tagName!=='DETAILS')return;
  if(item.hidden)resetFilters();
  item.open=true;
  item.querySelector('summary').focus({preventScroll:true});
  item.scrollIntoView({block:'start'});
}
__on(window,'hashchange',()=>openHash(location.hash));
openHash(location.hash);
__root.querySelector('a[href="#sources"]').onclick=()=>openHash('#sources');

function scenario(){
  let low=69,unresolved=0;
  for(const [id,weight] of [['ext',10],['glob',5]]){
    const v=+$(id).value;
    const description=v<0?'Unknown':v+' / 10';
    $(id+'Val').textContent=description;
    $(id).setAttribute('aria-valuetext',description);
    if(v<0)unresolved+=weight;else low+=weight*v/10;
  }
  const high=low+unresolved;
  $('total').textContent=unresolved?low+'–'+high:low;
  $('ruling').textContent=low>=70?'Would qualify':'Needs investigation';
  __root.querySelector('.track i').style.width=low+'%';
  __root.querySelector('.track b').style.width=unresolved+'%';
}
for(const id of ['test','simulate','try'])$(id).onclick=()=>$('scenario').showModal();
$('ext').oninput=$('glob').oninput=scenario;
$('reset').onclick=()=>{$('ext').value=$('glob').value=-1;scenario()};
scenario();
for(const dialog of __root.querySelectorAll('dialog'))dialog.addEventListener('click',e=>{
  const rect=dialog.getBoundingClientRect();
  if(e.target===dialog&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))dialog.close();
});
const signature=__root.querySelector('.signature');
signature.onpointermove=e=>{
  const rect=signature.getBoundingClientRect();
  $('sheen').setAttribute('cx',(e.clientX-rect.left)/rect.width);
  $('sheen').setAttribute('cy',(e.clientY-rect.top)/rect.height);
};
signature.onpointerleave=()=>{$('sheen').setAttribute('cx',.5);$('sheen').setAttribute('cy',.5)};

// Animate from the current scroll position, including reverse scroll and anchor jumps.
// Measure stationary containers first, then transform only their children.
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const trackScroll=new Map();
const onScreen=new Set();
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(entry.isIntersecting)onScreen.add(entry.target);
    else onScreen.delete(entry.target);
  }
  queueMotion();
},{rootMargin:'120px 0px'});
function watch(node,render){
  trackScroll.set(node,render);
  observer.observe(node);
}
function queueMotion(){
  if(!scheduled){scheduled=true;requestAnimationFrame(updateNav)}
}
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>(x=clamp(x),x*x*(3-2*x));
function updateMotion(){
  const h=innerHeight,short=reduceMotion.matches||h<425;
  const frames=[];
  for(const node of onScreen){
    const {top,bottom,height}=node.getBoundingClientRect();
    if(!height)continue;
    const entry=short?1:ease((h-top)/Math.min(h*.34,height*.65+105));
    const exit=short?1:ease((bottom-52)/Math.min(h*.29,height*.63+70));
    frames.push([node,entry,exit,top,height,node.open?node.firstElementChild.offsetHeight:height]);
  }
  const total=document.documentElement.scrollHeight-h;
  const pct=total>0?clamp(scrollY/total):0;
  __root.querySelector('.dock').style.setProperty('--read',pct);
  for(const [node,entry,exit,top,height,summaryHeight] of frames){
    trackScroll.get(node)(entry,exit,top,height,h,short,summaryHeight);
  }
}
const dial=__root.querySelector('.dial');
watch(dial.parentNode,(entry,exit,top,height,h,short)=>{
  const out=short?0:ease((64-top)/(height*.78));
  dial.style.transform='perspective(950px) translateY('+((1-entry)*30+out*36)+'px) rotateX('+((1-entry)*22-out*36)+'deg) scale('+(1-.13*(1-entry)-out*.16)+')';
  dial.style.opacity=1-.65*out;
});
const stats=__root.querySelector('.stats');
watch(stats,(a,b)=>{
  [...stats.children].forEach((item,i)=>{
    const e=ease(a*1.54-i*.18),f=ease(b*1.54-(3-i)*.18);
    item.style.transform='translateY('+((f-e)*22)+'px)';
    item.style.opacity=.35+.65*e*f;
  });
});
const rubric=__root.querySelector('.rubric');
watch(rubric,(a,b)=>{
  const edge=1-Math.min(a,b);
  rubric.style.setProperty('--tilt',(b-a)*9+'deg');
  rubric.style.setProperty('--shrink',1-edge*.045);
  rubric.style.setProperty('--travel',(b-a)*30+'px');
  rubric.style.opacity=1-edge*.4;
  for(const [i,row] of [...$('rows').children].entries()){
    const fill=ease(a*1.9-i*.15)*ease(b*1.9-(6-i)*.15);
    row.style.setProperty('--fill',fill);
    row.style.setProperty('--slide',(1-fill)*(a<b?-10:10)+'px');
  }
});
watch($('weights'),(a,b)=>{
  [...$('weights').children].forEach((item,i)=>{
    const v=ease(a*1.72-i*.12)*ease(b*1.72-(6-i)*.12);
    item.style.setProperty('--grow',v);
  });
});
const trail=document.createElement('div');
trail.className='trail';trail.setAttribute('aria-hidden','true');
$('records').prepend(trail);
watch($('records'),(a,b,top,height,h,short)=>{
  const y=clamp((h*.46-top)/height);
  trail.style.setProperty('--at',short?0:y);
});
for(const item of records){
  const summary=item.querySelector('summary');
  watch(item,(a,b,top,height,h,short,summaryHeight)=>{
    const mid=top+summaryHeight/2;
    const strength=short?0:ease(1-Math.abs(mid-h*.46)/Math.min(h*.22,155));
    summary.style.setProperty('--light',strength);
    summary.style.setProperty('--shift',(b-a)*18+'px');
    summary.style.opacity=.52+.48*Math.min(a,b);
  });
}
for(const node of __root.querySelectorAll('.missing>div,.block>h2,.notice,#method details,.finish,.signature')){
  watch(node,(a,b)=>{
    const direction=b-a;
    node.style.translate='0 '+(direction*24)+'px';
    node.style.opacity=.44+.56*Math.min(a,b);
  });
}
const __ro=new ResizeObserver(queueMotion);__ro.observe(document.body);__offs.push(()=>{__ro.disconnect();observer.disconnect()});
__on(window,'resize',queueMotion);
reduceMotion.addEventListener('change',queueMotion);
__on(__root,'toggle',queueMotion,true);
updateNav();

}).catch(e=>{const n=__root.getElementById('overview');if(n){const p=document.createElement('p');p.className='fine';p.setAttribute('role','alert');p.textContent=e.message+' Reload the page to try again.';n.prepend(p)}console.warn(e)});

return () => __offs.forEach((f) => f());
};
})();
