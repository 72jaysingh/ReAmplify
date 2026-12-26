// Wires the Lab page of the UI export to the live API. Every replacement is exact: a changed export fails the port instead of drifting.
export default function (js) {
  let t = js;
  const swap = (a, b) => { if (!t.includes(a)) throw new Error("lab override: missing " + a.slice(0, 90)); t = t.replace(a, () => b); };

  // 1. Data: the synchronised submissions instead of the snapshot file.
  const ls = t.indexOf("async function loadSubmissions(){");
  const le = t.indexOf("async function init(){");
  if (ls < 0 || le < 0) throw new Error("lab override: loadSubmissions not found");
  t = t.slice(0, ls) + `const CODE={'workplace-efficiency':'W','daily-life-enhancement':'D','social-good':'S','personal-expression':'P','commercial-potential':'C'};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const utc=iso=>{const d=new Date(iso);return d.getUTCDate()+' '+MONTHS[d.getUTCMonth()]+', '+String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')+' UTC'};
let lastSync=null;
async function api(path,opts){const r=await fetch(path,{headers:{'content-type':'application/json'},...opts});const j=await r.json().catch(()=>({}));if(!r.ok){const e=Error(j.error||('Request failed ('+r.status+')'));e.status=r.status;e.code=j.code;throw e}return j}
async function loadSubmissions(){
 const all=[];
 for(let page=1;page<40;page++){const j=await api('/api/lab/submissions?pageSize=50&sort=published_desc&page='+page);all.push(...j.items);if(page>=j.totalPages)break}
 api('/api/lab/overview').then(o=>{lastSync=o.lastSync;if(lastSync&&$('asof'))$('asof').textContent=projects.length+' submissions · synced '+utc(lastSync.startedAt).replace(' UTC',' UTC')}).catch(()=>{});
 return all.map(p=>{const c=p.categories.map(x=>CODE[x]).filter(Boolean);return {id:p.id,title:p.title,author:p.authorName,categories:c.length?c:['U'],published:p.publishedAt?utc(p.publishedAt):'Date unknown UTC',time:p.publishedAt?Date.parse(p.publishedAt):0,url:p.projectUrl,ai:p.latestEvaluation,self:p.source==='self'}});
}
` + t.slice(le);
  swap("$('asof').textContent=projects.length+' submissions · Snapshot 26 Dec 2026';", "$('asof').textContent=projects.length+' submissions · live from AWS Builder Center';");

  // 2. The review column and the Reviewed view show ReAmplify's own review.
  swap("async function init(){\n projects=await loadSubmissions();", "async function init(){\n const label=__root.querySelector('.gridLab.labels span:nth-child(5)');if(label)label.textContent='ReAmplify review';\n projects=await loadSubmissions();");
  swap("const sets=[projects,projects.filter(p=>saved(p.id)),projects.filter(p=>review(p.id))];", "const sets=[projects,projects.filter(p=>saved(p.id)),projects.filter(p=>p.ai?.range||review(p.id))];");
  swap("<span class=\"statusLab\">'+(review(id)?'<span class=\"accentLab\">Reviewed</span>':'Not reviewed')+'</span>", "<span class=\"statusLab\">'+aiCell(p)+'</span>");
  swap("function pick(id){", `function aiCell(p){
 const a=p.ai;
 if(a?.range&&a.range.coverage===0)return '<span class="aiUnknown">Unknown</span>';
 if(a?.range)return '<span class="accentLab">'+fmtRange(a.range)+'</span>';
 if(a&&(a.status==='queued'||a.status==='running'))return 'Reviewing…';
 return 'Not reviewed';
}
const num=v=>Math.round(v*10)/10;
const fmtRange=r=>num(r.lower)+'–'+num(r.upper);
function pick(id){`);
  swap(":'Save a review to see it here.')", ":'Reviewed submissions appear here.')");

  // 3. The review panel: ReAmplify's review first, then the visitor's own notes.
  const is = t.indexOf("function inspect(id){");
  const ie = t.indexOf("function compare(){");
  if (is < 0 || ie < 0) throw new Error("lab override: inspect not found");
  t = t.slice(0, is) + `const clean=s=>String(s||'').replace(/\\s*\\((?:ev_[a-f0-9]{6,}[,;\\s]*)+\\)/g,'').replace(/\\bev_[a-f0-9]{6,}\\b,?\\s*/g,'').replace(/\\s+([.,;])/g,'$1');
const STATUS={met:'Met',not_met:'Not met',unknown:'Unknown',not_checked:'Not checked',supported:'Supported',partially_supported:'Partly supported',contradicted:'Contradicted',unverifiable:'Unverifiable'};
let watching=null;
function report(e){
 const r=e.report,s=r.scores;
 const crit=s.criteria.map(c=>'<div class="aiRow"><div><strong>'+esc(c.name)+'</strong> <small>'+c.weight+'%</small><p>'+esc(clean(c.status==='scored'?(c.rationale||''):(c.unknownReason||'Not enough evidence.')+(c.neededEvidence?' Needed: '+c.neededEvidence:'')))+'</p></div><span class="'+(c.status==='scored'?'accentLab':'aiUnknown')+'">'+(c.status==='scored'?c.score+' / 10':'Unknown')+'</span></div>').join('');
 const reqs=r.requirements.map(q=>'<div class="aiRow"><div><strong>'+esc(q.label)+'</strong>'+(q.official?'':' <small>ReAmplify check</small>')+'<p>'+esc(q.detail)+'</p></div><span class="aiStatus aiS_'+q.status+'">'+STATUS[q.status]+'</span></div>').join('');
 const claims=r.claims.length?r.claims.map(c=>'<div class="aiRow"><div><strong>'+esc(c.claim)+'</strong>'+(c.quote?'<p class="aiQuote">“'+esc(c.quote)+'”</p>':'')+'<p>'+esc(c.detail)+'</p></div><span class="aiStatus aiS_'+c.status+'">'+STATUS[c.status]+'</span></div>').join(''):'<p>No checkable claim was found, or there was no repository to check them against.</p>';
 const ev=r.evidence.map(x=>{const p=x.evidence.provenance[0]||{};return '<li><span class="aiQuote">“'+esc(x.evidence.quote||'')+'”</span><small>'+esc(p.sourceName||'')+(x.evidence.selfReported?' · the team\\'s own words':' · independent')+(p.sourceUrl?' · <a class="sourceLab" target="_blank" rel="noopener noreferrer" href="'+esc(p.sourceUrl)+'">source ↗</a>':'')+'</small></li>'}).join('');
 return '<div class="aiHead"><small class="accentLab">ReAmplify review · made by AI from public material</small>'+(s.coverage===0?'<div class="aiRange">Unknown<small> no criterion could be scored from verifiable evidence</small></div>':'<div class="aiRange">'+fmtRange({lower:s.lowerBound,upper:s.upperBound})+'<small> of '+s.totalWeight+'</small></div>')+''+
 '<div class="aiBar" aria-hidden="true"><i style="width:'+s.lowerBound/s.totalWeight*100+'%"></i><b style="width:'+(s.upperBound-s.lowerBound)/s.totalWeight*100+'%"></b></div>'+
 '<p>Evidence backs '+Math.round(s.coverage*100)+'% of the weight. A criterion without evidence stays Unknown and is never counted as zero, so the range shows how far the unknowns could move the score.</p>'+
 '<p>ReAmplify gives no verdict on other teams\\' entries. The AWS judges decide.</p></div>'+
 '<details open><summary>Official criteria · 25% each</summary>'+crit+'</details>'+
 '<details><summary>Requirements ('+r.requirements.filter(q=>q.status==='met').length+' of '+r.requirements.length+' met)</summary>'+reqs+'</details>'+
 '<details><summary>Claims checked against the code ('+r.claims.length+')</summary>'+claims+'</details>'+
 '<details><summary>Evidence ('+r.evidence.length+' quoted passages)</summary><ul class="aiEvidence">'+(ev||'<li>No passage could be verified.</li>')+'</ul></details>'+
 (r.injectionAttempts.length?'<p class="aiNote">'+r.injectionAttempts.length+' instruction-like text(s) were found in the submission and treated as data.</p>':'')+
 '<details><summary>What this review cannot see</summary><ul class="aiEvidence">'+r.limits.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul></details>'+
 '<p class="aiNote">Reviewed '+utc(e.finishedAt)+' · '+esc((r.modelsUsed||[]).join(', ')||'model')+'. Thresholds behind the range are ReAmplify assumptions: AWS publishes none.</p>';
}
async function showAi(id){
 const box=$('ai');if(!box)return;
 try{
  const d=await api('/api/lab/submissions/'+encodeURIComponent(id));
  if(!$('ai')||watching!==id)return;
  const job=d.activeJob;
  if(job){box.innerHTML='<p class="aiNote"><span class="aiPulse"></span>ReAmplify is reviewing this submission: '+esc(job.stage||'queued')+'…</p>';setTimeout(()=>{if(watching===id)showAi(id)},4000);return}
  if(d.latestEvaluation){const e=await api('/api/lab/evaluations/'+d.latestEvaluation.id);if(watching===id&&$('ai'))box.innerHTML=report(e.evaluation);const p=project(id);if(p&&e.evaluation.report){p.ai={id:e.evaluation.id,status:'done',finishedAt:e.evaluation.finishedAt,range:{lower:e.evaluation.report.scores.lowerBound,upper:e.evaluation.report.scores.upperBound,coverage:e.evaluation.report.scores.coverage}};render()}return}
  box.innerHTML='<p>ReAmplify has not reviewed this submission yet.</p><div class="buttons"><button class="primary" type="button" id="runAi">Run ReAmplify review</button></div><p class="aiNote">Takes about a minute. The repository is read, never run.</p>';
  $('runAi').onclick=async()=>{
   box.innerHTML='<p class="aiNote"><span class="aiPulse"></span>Starting…</p>';
   try{await api('/api/lab/submissions/'+encodeURIComponent(id)+'/evaluate',{method:'POST',body:'{}'});showAi(id)}
   catch(err){box.innerHTML='<p class="aiNote">'+esc(err.message)+'</p>'}
  };
 }catch(err){box.innerHTML='<p class="aiNote">'+esc(err.message)+' <button class="accentLab" type="button" id="retryAi">Retry</button></p>';const b=$('retryAi');if(b)b.onclick=()=>showAi(id)}
}
function inspect(id){
 const p=project(id),r=review(id);watching=id;
 panel('Review submission',summary(p)+'<hr><div id="ai"><p class="aiNote"><span class="aiPulse"></span>Loading ReAmplify\\'s review…</p></div><hr><small class="accentLab">Your notes · kept in this browser only</small><p>Your own reading, separate from ReAmplify\\'s review. Leave any criterion you could not check unassessed.</p><form id="reviewForm">'+criteria.map((c,i)=>'<label>'+c+'<select name="c'+i+'">'+levels.map((l,j)=>'<option '+(r?.ratings[i]===l?'selected':'')+'>'+l+'</option>').join('')+'</select></label>').join('')+
 '<label>Evidence and notes<textarea name="notes" rows="3" maxlength="4000" placeholder="What did you verify? Include a source or a question for the team.">'+esc(r?.notes||'')+'</textarea></label><div id="warning" role="alert"></div><div class="buttons"><button class="primary">Save notes</button><button type="button" class="btnLab" id="selectOne">'+(selected.includes(id)?'Remove from comparison':'Add to comparison')+'</button></div></form>');
 showAi(id);
 const toggle=$('selectOne');
 function syncPick(){
   toggle.setAttribute('aria-pressed',selected.includes(id));
   toggle.textContent=selected.includes(id)?'Remove from comparison':'Add to comparison';
   toggle.disabled=selected.length===2&&!selected.includes(id);
   if(toggle.disabled)toggle.textContent='Two projects selected';
 }
 toggle.onclick=()=>{pick(id);syncPick()};
 syncPick();
 $('reviewForm').onsubmit=e=>{
  e.preventDefault();const f=new FormData(e.currentTarget),notes=f.get('notes').trim(),ratings=criteria.map((_,i)=>f.get('c'+i));
  if(!notes){$('warning').textContent='Add a note or source to explain your reading.';return}
  data.reviews[id]={ratings,notes};notice('Notes saved in this browser');persist();
 };
}
` + t.slice(ie);

  // 4. Compare: ReAmplify's two reviews side by side, then the visitor's notes. No winner.
  const cs = t.indexOf("function compare(){");
  const ce = t.indexOf("$('about').onclick=");
  if (cs < 0 || ce < 0) throw new Error("lab override: compare not found");
  t = t.slice(0, cs) + `function compare(){
 if(selected.length<2){notice('Tick the boxes beside two submissions to compare them.');return}
 const notes=id=>{const r=review(id);return '<p class="notes">'+esc(r?.notes||'No notes of your own yet.')+'</p>'};
 const base=()=>'<div class="duo">'+selected.map(id=>'<div>'+summary(project(id))+'</div>').join('')+'</div>';
 panel('Compare projects','<p>Two reviews side by side for you to weigh. ReAmplify does not pick a winner.</p>'+base()+'<div id="cmp"><p class="aiNote"><span class="aiPulse"></span>Loading both reviews…</p></div>',true);
 const [a,b]=selected;
 api('/api/lab/compare',{method:'POST',body:JSON.stringify({a,b})}).then(c=>{
  const cell=x=>x?(x.status==='scored'?'<span class="accentLab">'+x.score+' / 10</span>':'<span class="aiUnknown">Unknown</span>'):'–';
  $('cmp').innerHTML='<div class="duo"><div><div class="aiRange">'+fmtRange(c.a.range)+'<small> of 100</small></div></div><div><div class="aiRange">'+fmtRange(c.b.range)+'<small> of 100</small></div></div></div>'+
   c.criteria.map(r=>'<div class="aiRow aiCmp"><strong>'+esc(r.name)+'</strong><span>'+cell(r.a)+'</span><span>'+cell(r.b)+'</span></div>').join('')+
   c.requirements.map(r=>'<div class="aiRow aiCmp"><span>'+esc(r.label)+'</span><span class="aiStatus aiS_'+r.a+'">'+STATUS[r.a]+'</span><span class="aiStatus aiS_'+r.b+'">'+STATUS[r.b]+'</span></div>').join('')+
   '<hr><small class="accentLab">Your notes</small><div class="duo">'+selected.map(id=>'<div>'+notes(id)+'<button class="btnLab" data-open="'+id+'">Open review →</button></div>').join('')+'</div>';
 }).catch(err=>{
  $('cmp').innerHTML='<p class="aiNote">'+esc(err.code==='not_evaluated'?'Both submissions need a ReAmplify review first. Open each one and run it.':err.message)+'</p><div class="duo">'+selected.map(id=>'<div>'+notes(id)+'<button class="btnLab" data-open="'+id+'">Open review →</button></div>').join('')+'</div>';
 });
}
` + t.slice(ce);

  // 5. About: what is shown, honestly.
  const as = t.indexOf("$('about').onclick=$('method').onclick=()=>panel(");
  const ae = t.indexOf("\n", as);
  if (as < 0) throw new Error("lab override: about not found");
  t = t.slice(0, as) + `$('about').onclick=$('method').onclick=()=>panel('About these reviews','<p>The '+projects.length+' entries come from AWS Builder Center\\'s public listing of the Amplify Your Ideas hackathon'+(lastSync?', last synchronised '+utc(lastSync.startedAt):'')+'. Each point on the globe is one matching project.</p><p>ReAmplify reviews each entry with its own engine: it reads the public write-up and repository (code is read, never run), checks the official requirements, checks the write-up\\'s claims against the code, and scores the four official criteria, 25% each, only from passages it can quote word for word. A criterion without evidence stays Unknown and is never counted as zero.</p><p>These are independent ReAmplify reviews made by AI, not AWS assessments, not rankings and not predictions of the results. Likes, comments and views are not collected and play no part. A person makes every decision. Your own notes stay in this browser.</p>');` + t.slice(ae);
  // A load cut short by leaving the page must not write into the removed page.
  swap("init().catch(()=>{$('asof').textContent=", "init().catch(()=>{if(!$('asof'))return;$('asof').textContent=");
  return t;
}
