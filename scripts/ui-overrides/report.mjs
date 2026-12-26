// The one report page. Every problem report in the app is drawn by this page, in the owner's sample-report design (ui/dist/sample.*):
//   source=sample      the recorded run (GET /api/sample/dossier), at #/sample
//   source=dossier     an investigation result (GET /api/dossiers/:id), at #/innovator/dossier/:id
//   source=evaluation  the problem-and-solution report inside an evaluation (GET /api/evaluations/:id), shown inline on the evaluation page
// The export states one recorded run in fixed text; here every one of those texts comes from the dossier: the headline, score range,
// verdict, counts, the unknown criteria and the What-if sliders (one per unknown criterion, scored with the rubric's own weights and
// thresholds). Every replacement is exact: a changed export fails the port instead of drifting.
import { TO_REPORT } from "./report-from-dossier.mjs";
export default function (js) {
  let t = js;
  const swap = (a, b) => { if (!t.includes(a)) throw new Error("report override: missing " + a.slice(0, 90)); t = t.replace(a, () => b); };
  // The dial: backed and unknown segments from the dossier's bounds, on a scale of the rubric's total weight.
  swap("const color=i>=84?'#383444':i>=69?'#f1c17a':", "const color=i>=__hiU?'#383444':i>=__loU?'#f1c17a':");
  swap("legend.innerHTML='<span>69 backed</span><span>15 unknown</span>';", "legend.innerHTML='<span>'+__n(__R.lowerBound)+' backed</span>'+(__R.unknownWeight?'<span>'+__n(__R.unknownWeight)+' unknown</span>':'');");
  swap("$('count').textContent=matches+' of 17 findings';", "$('count').textContent=matches+' of '+evidence.length+' finding'+(evidence.length===1?'':'s');");
  swap("$('empty').querySelector('p').textContent=filter===2?'This run recorded no hypotheses.':'No matching evidence.';", "$('empty').querySelector('p').textContent=filter===2?'This run recorded no hypotheses.':evidence.length?'No matching evidence.':'This run found no evidence it could verify.';");
  // What if: one slider per unknown criterion, with the rubric's weights and the engine's verdict rule.
  const ss = t.indexOf("function scenario(){");
  const se = t.indexOf("for(const dialog of document.querySelectorAll('dialog'))");
  if (ss < 0 || se < 0) throw new Error("dossier override: scenario not found");
  t = t.slice(0, ss) + `function scenario(){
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
` + t.slice(se);
  swap("new ResizeObserver(queueMotion).observe(document.body);", "const __ro=new ResizeObserver(queueMotion);__ro.observe(document.body);__offs.push(()=>{__ro.disconnect();observer.disconnect()});");
  t = `${TO_REPORT}
const __n=v=>Math.round(v*10)/10;
const __e=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const __day=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
/** A short headline from the problem: its title, or the first clause of the statement (at most eight words), last word in italics. */
function __headline(p){
 const words=String(p.title||p.statement).replace(/\\s+/g,' ').trim().split(' ');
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
 sc.querySelector('.fine').textContent='Each slider starts at unknown. The next step is 0/10. Each point adds a tenth of the criterion\\'s weight: '+__unknown.map(c=>__e(c.name)+' '+__n(c.weight/10)).join(', ')+'.';
 if(!__unknown.length)for(const id of ['test','simulate']){const b=__root.getElementById(id);if(b)b.hidden=true};
}
const __id=__root.host?.dataset.id||'',__src=__root.host?.dataset.source||'dossier';
const __K={
 sample:{back:()=>'#/',backLabel:'Home',crumb:'Sample review',stamp:'Recorded review',ran:'This recorded run was made',finish:'Review your own idea.',load:()=>fetch('/api/sample/dossier',{headers:{accept:'application/json'}}).then(r=>{if(!r.ok)throw Error('The recorded review could not be loaded (HTTP '+r.status+').');return r.json()})},
 dossier:{back:d=>'#/innovator/problems/'+encodeURIComponent(d.problem.id),backLabel:'Problem',crumb:'Investigation',stamp:'Investigation',ran:'This investigation ran',finish:'Investigate another problem.',load:()=>window.ReAmplifyApi('GET','/api/dossiers/'+encodeURIComponent(__id))},
 evaluation:{back:()=>'#/evaluator/evaluations/'+encodeURIComponent(__id),backLabel:'Evaluation',crumb:'Problem and solution',stamp:'Evaluation report',ran:'This part of the evaluation ran',finish:'Investigate a problem of your own.',load:()=>window.ReAmplifyApi('GET','/api/evaluations/'+encodeURIComponent(__id)).then(p=>{if(!p.evaluation.dossier)throw Error('This evaluation has no problem and solution report.');return p.evaluation.dossier})},
};
const __ready=(__K[__src]||__K.dossier).load().then(d=>{if(!__root.getElementById('overview'))return;const report=__toReport(d);__fill(d,report);
${t}
}).catch(e=>{const n=__root.getElementById('overview');if(n){const p=document.createElement('p');p.className='fine';p.setAttribute('role','alert');p.textContent=e.message+' Reload the page to try again.';n.prepend(p)}console.warn(e)});
`;
  return t;
}
