/* Ported from the owner's UI export (ui/dist/report.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["report"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
const __when=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
function __toReport(d){
 const ev=d.evidence.map(x=>x.evidence),idx=new Map(ev.map((e,i)=>[e.id,i+1]));
 const urlOf=new Map();for(const e of ev)for(const p of e.provenance||[])if(p.sourceUrl&&!urlOf.has(p.sourceName))urlOf.set(p.sourceName,p.sourceUrl);
 const evidence=d.evidence.map((x,i)=>{const e=x.evidence,p=(e.provenance||[])[0]||{};const r={id:i+1,type:e.kind==='documented_observation'?'Documented':'Hypothesis',direction:e.stance,claim:e.claim,agent:(x.role==='problem-record'?'Problem record ':x.role+' agent ')+e.id.slice(0,11),quote:e.quote||'',source:p.sourceName+' · '+p.accessMethod+' · terms: '+(p.licenseNote||'unknown')+' · hash '+String(p.contentHash||'').slice(0,10)};if(p.sourceUrl)r.url=p.sourceUrl;return r});
 const criteria=d.result.criteria.map(c=>{const r={name:c.name,weight:c.weight,score:c.status==='scored'?c.score:null,reason:c.status==='scored'?c.rationale:(c.unknownReason||'Not enough evidence.'),ids:(c.evidenceIds||[]).map(id=>idx.get(id)).filter(Boolean)};if(c.status!=='scored')r.need=c.neededEvidence||'Evidence that addresses this criterion directly.';return r});
 const sources=d.sources.map(s=>{const r={name:s.name+' · '+s.accessMethod+' · terms: '+(s.licenseNote||'unknown')};if(urlOf.get(s.name))r.url=urlOf.get(s.name);return r});
 const dropped=d.droppedFindings.map(f=>f.role+': '+f.claim+' ('+f.reason+')');
 const sc=d.researchScope||{};
 const methods=['Generated '+__when.format(new Date(d.generatedAt))+' by '+d.modelsUsed.join(', ')+'.','Rubric '+d.result.rubricId+' version '+d.result.rubricVersion+', hash '+d.result.rubricHash.slice(0,10)+'.','Sources read: '+(sc.importedSources??'unknown')+' imported record(s), '+(sc.suppliedPages??'unknown')+' supplied page(s). Web search: '+(sc.webSearch??'unknown')+'.',...d.gaps.map(g=>g.role+' agent could not determine: '+g.gaps.join('; '))];
 return {criteria,evidence,dropped,sources,methods};
}

const __n=v=>Math.round(v*10)/10;
const __e=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const __day=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
/** A short headline from the problem: its title, or the first clause of the statement (at most eight words), last word in italics. */
function __headline(p){
 const words=String(p.title||p.statement).replace(/\s+/g,' ').trim().split(' ');
 let n=words.findIndex((w,i)=>i>=2&&(/[,.;:!?]$/.test(w)||/^(when|because|and|which|but|so|while|who|that|since|as|by|with|for|from|during|after|before|without|to)$/i.test(words[i+1]||'')));
 n=n<0||n>=8?Math.min(words.length,6):n+1;
 const pick=words.slice(0,n).map(w=>w.replace(/[,.;:!?]+$/,''));
 const last=pick.pop()||'';
 // The design's headline is about 24 characters; a longer one is set smaller, relative to the design's own size.
 const len=pick.join(' ').length+last.length+1,k=len>24?Math.max(.55,24/len):1;
 return '<span style="display:block;font-size:'+k.toFixed(3)+'em;line-height:1.03;letter-spacing:-.061em">'+__e(pick.join(' '))+(pick.length?'<br>':'')+'<em>'+__e(last)+'.</em></span>';
}
let __R,__unknown,__loU,__hiU;
function __fill(d,rep){
 const r=d.result,T=r.totalWeight,q=s=>__root.querySelector(s);
 __R=r;__unknown=r.criteria.filter(c=>c.status!=='scored');
 __loU=Math.round(r.lowerBound/T*100);__hiU=Math.round(r.upperBound/T*100);
 const scored=r.criteria.filter(c=>c.status==='scored'),scoredW=scored.reduce((a,c)=>a+c.weight,0);
 const unearned=__n(scoredW-r.lowerBound),pct=Math.round(r.coverage*100);
 const ran=__day.format(new Date(d.generatedAt));
 const K=__K[__src]||__K.dossier;
 q('.crumb').innerHTML='<a href="'+K.back(d)+'">← '+K.backLabel+'</a><span>/</span>'+K.crumb;
 q('.stamp').innerHTML='<i></i> '+K.stamp+' <time datetime="'+__e(d.generatedAt)+'">'+ran+'</time>';
 // In an evaluation the problem's title is the team's name, so the headline comes from the statement.
 q('#overview h1').innerHTML=__headline(__src==='evaluation'?{statement:d.problem.statement}:d.problem);
 q('.problem').textContent=d.problem.statement;
 const dial=q('.dial .number div');dial.innerHTML=r.lowerBound===r.upperBound?String(__n(r.lowerBound)):__n(r.lowerBound)+'<span>–</span>'+__n(r.upperBound);
 // The dial was drawn for whole numbers such as 69–84; a range with decimals is set smaller so it stays inside the ring.
 const dl=dial.textContent.length;if(dl>5){dial.style.fontSize=Math.max(.6,5.5/dl).toFixed(3)+'em';dial.style.letterSpacing='-.06em'}
 const smalls=__root.querySelectorAll('.dial .number small');if(smalls[1])smalls[1].textContent='out of '+T;
 q('figcaption strong').textContent=r.verdict;
 const th=r.thresholds,gap=__n(th.qualify-r.lowerBound);
 q('figcaption p').textContent=r.coverage===0?'No criterion could be scored from verifiable evidence, so the range spans the whole scale. The questions below say what evidence would settle it.':r.lowerBound>=th.qualify?__n(r.lowerBound)+' points are backed by evidence, at or above the qualifying score of '+th.qualify+'.'+(r.coverage<th.minCoverage?' Evidence covers '+pct+'% of the rubric, below the '+Math.round(th.minCoverage*100)+'% needed to qualify.':''):r.upperBound<th.qualify?__n(r.lowerBound)+' points are backed by evidence. Even if every unknown criterion scored full marks, the most it could reach is '+__n(r.upperBound)+', below the qualifying score of '+th.qualify+'.':__n(r.lowerBound)+' points are backed by evidence. '+gap+' more would meet the qualifying score of '+th.qualify+'.';
 const st=__root.querySelectorAll('.stats a');
 st[0].innerHTML='<b>'+pct+'%</b>Rubric coverage';
 st[1].innerHTML='<b>'+scored.length+' <small>/ '+r.criteria.length+'</small></b>Scored criteria';
 st[2].innerHTML='<b>'+rep.evidence.length+'</b>Evidence items';
 st[3].innerHTML='<b>'+rep.sources.length+'</b>Sources read';
 __root.getElementById('weights').setAttribute('aria-label','Rubric weights. '+scored.length+' scored criteria earned '+__n(r.lowerBound)+' of '+scoredW+' possible points.'+(__unknown.length?' '+__unknown.length+' unresolved criteria carry '+__n(r.unknownWeight)+' points.':''));
 q('#criteria .key').innerHTML='<span>'+__n(r.lowerBound)+' backed</span><span>'+unearned+' unearned</span>'+(r.unknownWeight?'<span>'+__n(r.unknownWeight)+' unresolved</span>':'');
 const words=['No','One','Two','Three','Four','Five','Six','Seven'];
 q('.missing').innerHTML=__unknown.length?'<div><h3>What would change the ruling?</h3><p>'+(words[__unknown.length]||__unknown.length)+' question'+(__unknown.length===1?'':'s')+' remain'+(__unknown.length===1?'s':'')+' open. The rubric leaves '+(__unknown.length===1?'its ':'their ')+__n(r.unknownWeight)+' points unresolved.</p></div><div>'+__unknown.map(c=>'<h4>'+__e(c.name)+' · '+c.weight+' points</h4><p>'+__e(c.neededEvidence||c.unknownReason||'Evidence that addresses this criterion directly.')+'</p>').join('')+'<button id="try" class="text">Test a hypothetical score →</button></div>':'<div><h3>Nothing is left unknown.</h3><p>Every criterion was scored from evidence, so no hypothetical score can change this range.</p></div><div></div>';
 const docs=rep.evidence.filter(e=>e.type==='Documented').length;
 const fb=__root.querySelectorAll('#filters button');fb[0].textContent='All '+rep.evidence.length;fb[1].textContent='Documented '+docs;fb[2].textContent='Hypotheses '+(rep.evidence.length-docs);
 const web=(d.researchScope||{}).webSearch==='used';
 q('#method > p').textContent=K.ran+' on '+ran+' with '+d.modelsUsed.join(', ')+(web?' and web search':', without web search')+'. Opening it runs no new analysis.';
 q('#method .notice p').textContent=(d.warnings.length?d.warnings.join(' '):'No source was blocked and every quoted finding was found in its source.')+' Hypotheses never contribute points.';
 q('#sources summary small').textContent=rep.sources.length;
 q('#excluded summary small').textContent=rep.dropped.length;
 q('.finish').innerHTML='<h2>'+K.finish+'</h2><a class="primary" href="#/innovator/problems">Add a problem ↗</a>';
 // What if: one slider per unknown criterion.
 const sc=__root.getElementById('scenario');
 sc.querySelector('p').textContent='Try scores for the '+(__unknown.length===1?'unknown criterion':__unknown.length+' unknown criteria')+'. The investigated '+(r.lowerBound===r.upperBound?__n(r.lowerBound):__n(r.lowerBound)+'–'+__n(r.upperBound))+' range stays unchanged.';
 sc.querySelector('.scale').textContent='Reject below '+th.reject+' · Qualify at '+th.qualify+' with '+Math.round(th.minCoverage*100)+'% coverage';
 sc.querySelectorAll('label').forEach(l=>l.remove());
 sc.querySelector('.fine').insertAdjacentHTML('beforebegin',__unknown.map((c,i)=>'<label>'+__e(c.name)+' <output id="u'+i+'Val"></output><input id="u'+i+'" type="range" min="-1" max="10" value="-1" aria-label="'+__e(c.name)+'"></label>').join(''));
 sc.querySelector('.fine').textContent='Each slider starts at unknown. The next step is 0/10. Each point adds a tenth of the criterion\'s weight: '+__unknown.map(c=>__e(c.name)+' '+__n(c.weight/10)).join(', ')+'.';
 if(!__unknown.length)for(const id of ['test','simulate']){const b=__root.getElementById(id);if(b)b.hidden=true};
}
const __id=__root.host?.dataset.id||'',__src=__root.host?.dataset.source||'dossier';
const __K={
 sample:{back:()=>'#/',backLabel:'Home',crumb:'Sample review',stamp:'Recorded review',ran:'This recorded run was made',finish:'Review your own idea.',load:()=>fetch('/api/sample/dossier',{headers:{accept:'application/json'}}).then(r=>{if(!r.ok)throw Error('The recorded review could not be loaded (HTTP '+r.status+').');return r.json()})},
 dossier:{back:d=>'#/innovator/problems/'+encodeURIComponent(d.problem.id),backLabel:'Problem',crumb:'Investigation',stamp:'Investigation',ran:'This investigation ran',finish:'Investigate another problem.',load:()=>window.ReAmplifyApi('GET','/api/dossiers/'+encodeURIComponent(__id))},
 evaluation:{back:()=>'#/evaluator/evaluations/'+encodeURIComponent(__id),backLabel:'Evaluation',crumb:'Problem and solution',stamp:'Evaluation report',ran:'This part of the evaluation ran',finish:'Investigate a problem of your own.',load:()=>window.ReAmplifyApi('GET','/api/evaluations/'+encodeURIComponent(__id)).then(p=>{if(!p.evaluation.dossier)throw Error('This evaluation has no problem and solution report.');return p.evaluation.dossier})},
};
const __ready=(__K[__src]||__K.dossier).load().then(d=>{if(!__root.getElementById('overview'))return;const report=__toReport(d);__fill(d,report);
'use strict';
const $=id=>__root.getElementById(id);
const escapeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const {criteria,evidence,methods,dropped,sources}=report;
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
  const color=i>=__hiU?'#383444':i>=__loU?'#f1c17a':'hsl('+(256+i*.2)+' 92% '+(68+i*.31)+'%)';
  ticks+='<line x1="'+x+'" y1="'+y+'" x2="'+u+'" y2="'+v+'" stroke="'+color+'" stroke-width="3.5" stroke-linecap="round" style="--delay:'+i*6+'ms"/>';
}
for(const [value,text] of [[0,'0'],[40,'40'],[70,'70'],[100,'100']]){
  const [x,y]=xy(value,186),[u,v]=xy(value,172);
  ticks+='<circle cx="'+u+'" cy="'+v+'" r="2" fill="#e3d5ff"/><text x="'+x+'" y="'+(y+4)+'" font-size="12" fill="#ddd7ea" text-anchor="middle">'+text+'</text>';
}
$('gauge').innerHTML=ticks;
const legend=document.createElement('div');
legend.className='key dialkey';
legend.innerHTML='<span>'+__n(__R.lowerBound)+' backed</span>'+(__R.unknownWeight?'<span>'+__n(__R.unknownWeight)+' unknown</span>':'');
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
  $('count').textContent=matches+' of '+evidence.length+' finding'+(evidence.length===1?'':'s');
  $('empty').hidden=!!matches;
  $('empty').querySelector('p').textContent=filter===2?'This run recorded no hypotheses.':evidence.length?'No matching evidence.':'This run found no evidence it could verify.';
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
  let low=__R.lowerBound,unresolved=0,covered=__R.totalWeight-__R.unknownWeight;
  __unknown.forEach((c,i)=>{
    const el=$('u'+i),v=+el.value,description=v<0?'Unknown':v+' / 10';
    $('u'+i+'Val').textContent=description;el.setAttribute('aria-valuetext',description);
    if(v<0)unresolved+=c.weight;else{low+=c.weight*v/10;covered+=c.weight}
  });
  const T=__R.totalWeight,high=low+unresolved,th=__R.thresholds,blocked=(__R.triggeredRules||[]).length>0;
  $('total').textContent=unresolved?__n(low)+'–'+__n(high):__n(low);
  $('ruling').textContent=blocked||high<th.reject?'Would be rejected':low>=th.qualify&&covered/T>=th.minCoverage&&!unresolved?'Would qualify':low>=th.qualify&&covered/T>=th.minCoverage?'Would qualify, if no rule applies to the rest':'Needs investigation';
  __root.querySelector('.track i').style.width=low/T*100+'%';
  __root.querySelector('.track b').style.width=unresolved/T*100+'%';
}
for(const id of ['test','simulate','try'])if($(id))$(id).onclick=()=>$('scenario').showModal();
__unknown.forEach((c,i)=>{$('u'+i).oninput=scenario});
$('reset').onclick=()=>{__unknown.forEach((c,i)=>{$('u'+i).value=-1});scenario()};
scenario();
for(const dialog of __root.querySelectorAll('dialog'))dialog.addEventListener('click',e=>{
  const rect=dialog.getBoundingClientRect();
  if(e.target===dialog&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))dialog.close();
});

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
for(const node of __root.querySelectorAll('.missing>div,.block>h2,.notice,#method details,.finish')){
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
