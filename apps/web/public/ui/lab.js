/* Ported from the owner's UI export (ui/dist/lab.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["lab"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const cats={W:['Workplace Efficiency','#bca0ff','M3 8h18v12H3z M9 8V4h6v4M3 12l9 2 9-2M12 12v4'],D:['Daily Life Enhancement','#82d7ce','M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7Z'],S:['Social Good','#96b9ff','M12 21C-8 8 6 0 12 7c6-7 20 1 0 14Z'],P:['Personal Expression','#f8afd6','M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M5 15l4 4'],C:['Commercial Potential','#efc283','M3 20h18M4 15l6-6 4 3 7-8m-6 0h6v6'],U:['Uncategorized','#b9b5c7','M4 4h16v16H4zM8 9h8M8 14h5']};
const key='reamplify.lab.v1',levels=['Unassessed','Needs evidence','Partially supported','Supported'],criteria=['Craft and execution','Usefulness and impact'];
let projects=[],matches=[],data={saved:[],reviews:{}},selected=[],page=1,view=0,timer,refreshSky=()=>{};
const limit=10;
try{data=JSON.parse(localStorage.getItem(key))||data}catch{}
const project=id=>projects.find(p=>p.id===id),saved=id=>data.saved.includes(id),review=id=>data.reviews[id];
function notice(t){clearTimeout(timer);$('notice').textContent=t;$('notice').hidden=false;timer=setTimeout(()=>$('notice').hidden=true,2600)}
function persist(){try{localStorage.setItem(key,JSON.stringify(data))}catch{notice('Storage unavailable. Changes last only until reload.')}render()}
const tags=p=>'<div class="tags">'+p.categories.map(c=>'<span class="tag" style="--ink:'+cats[c][1]+'">'+cats[c][0]+'</span>').join('')+'</div>';
const svg=d=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>';
function render(reset=false){
 if(reset)page=1;
 const q=$('query').value.trim().toLowerCase(),cat=$('cat').value;
 const scored=p=>p.assessment?.eligible===true&&Number.isFinite(p.assessment.score);
 const ranked=projects.filter(scored).sort((a,b)=>b.assessment.score-a.assessment.score).slice(0,100);
 const sets=[projects,projects.filter(p=>saved(p.id)),projects.filter(p=>p.ai?.lab||review(p.id)),ranking?ranking.ranked.map(r=>project(r.submissionId)).filter(Boolean):[]];
 $('sort').disabled=view===3;
 
 $('views').innerHTML=['Submissions','Shortlist','Reviewed','Top 100'].map((name,i)=>'<button aria-pressed="'+(view===i)+'" data-view="'+i+'">'+name+' <span>'+sets[i].length+'</span></button>').join('');
 matches=sets[view].filter(p=>(!cat||p.categories.includes(cat))&&(p.title+' '+p.author).toLowerCase().includes(q));
 const order=$('sort').selectedIndex;
 if(view!==3)matches.sort([(a,b)=>b.time-a.time,(a,b)=>a.time-b.time,(a,b)=>a.title.localeCompare(b.title),(a,b)=>a.author.localeCompare(b.author)][order]);
 {const sl=$('sort');if(sl&&sl.parentElement)sl.parentElement.style.display=view===3?'none':''}
 if(view===3&&ranking){const pos=Object.fromEntries(ranking.ranked.map(r=>[r.submissionId,r.position]));matches.sort((a,b)=>pos[a.id]-pos[b.id])}
 const n=matches.length,last=Math.max(1,Math.ceil(n/limit));page=Math.min(page,last);
 const start=(page-1)*limit;
 $('records').innerHTML=matches.slice(start,start+limit).map(p=>{
 const id=p.id,c=cats[p.categories[0]],on=selected.includes(id),title=esc(p.title);
 return '<article class="gridLab '+(on?'picked':'')+'"><input aria-label="Compare '+title+'" type="checkbox" data-pick="'+id+'" '+(on?'checked':'')+'><button class="project" data-open="'+id+'"><span class="mark" style="--ink:'+c[1]+'">'+svg(c[2])+'</span><span><strong>'+title+'</strong><small>'+esc(p.author)+'</small></span></button>'+tags(p)+'<span class="date">'+p.published.slice(0,-4)+'</span><span class="statusLab">'+aiCell(p)+(review(id)?'<br><span class="accentLab">Notes saved</span>':'')+'</span><button class="book" title="Shortlist" data-save="'+id+'" aria-pressed="'+saved(id)+'" aria-label="Shortlist '+title+'">'+svg('M6 4h12v17l-6-4-6 4z')+'</button><button class="go" aria-label="Review '+title+'" data-open="'+id+'">'+svg('m9 5 7 7-7 7')+'</button></article>';
 }).join('')||'<div class="emptyLab">'+(q||cat?'No matches. <button class="accentLab" id="clear">Clear filters</button>':view===3?(ranking?'No entry is ranked yet. An entry needs a score on enough of the weight.':'Loading the ranking…'):view===1?'Bookmark a project to add it to your shortlist.':'Save a review to see it here.')+'</div>';
 rankInfo();
 $('labTotal').textContent=n?(start+1)+'–'+Math.min(start+limit,n)+' of '+n+(n===1?' submission':' submissions'):'0 submissions';
 $('pages').innerHTML=last===1?'':'<button id="prev" '+(page===1?'disabled':'')+'>← Prev</button>'+page+' / '+last+'<button id="next" '+(page===last?'disabled':'')+'>Next →</button>';
 $('num').textContent=selected.length+'/2';
 $('tray').hidden=!selected.length;
 $('tray').innerHTML='<span>'+selected.length+' of 2 selected</span><button id="resetPair">Clear</button><button id="pair" '+(selected.length===2?'':'disabled')+'>Compare →</button>';
 refreshSky();
}
const rankPos=id=>ranking?.ranked.find(r=>r.submissionId===id)?.position;
function aiCell(p){
 const a=p.ai,l=a?.lab;
 if(l&&l.score!=null){
  const pos=view===3?rankPos(p.id):null;
  return (pos?'<span class="rankNo">#'+pos+'</span> ':'')+(l.ranked?'<span class="accentLab scoreNum">'+l.score+'</span>':'<span class="scoreNum">'+l.score+'</span> <span class="thinTag" title="Scored on too little of the weight to be ranked yet">Thin</span>');
 }
 if(a&&(a.status==='queued'||a.status==='running'))return 'Reviewing…';
 return 'Not scored';
}
async function loadRanking(){
 rankingError=null;
 try{ranking=await api('/api/lab/ranking')}catch(err){rankingError=err.message||'Request failed'}
 render();
}
function rankInfo(){
 let el=$('rankInfo');
 if(!el){el=document.createElement('div');el.id='rankInfo';$('records').before(el)}
 if(view!==3){el.hidden=true;el.innerHTML='';el.dataset.sig='';return}
 el.hidden=false;
 let h='<p class="rankBanner"><strong>AI result, not criticism of any team.</strong> Not an AWS ranking.</p>';
 if(rankingError)h+='<p class="aiNote">The ranking could not be loaded: '+esc(rankingError)+' <button class="accentLab" type="button" id="retryRank">Retry</button></p>';
 else if(!ranking)h+='<p class="aiNote"><span class="aiPulse"></span>Loading the ranking…</p>';
 else{
  h+='<p class="rankCounts"><span><b>'+ranking.rankedTotal+'</b> ranked</span><span><b>'+ranking.thin+'</b> thin, not ranked yet</span><span><b>'+ranking.notScored+'</b> not yet scored</span></p>';
  if(ranking.rankedTotal>ranking.ranked.length)h+='<p class="aiNote">Showing the top '+ranking.ranked.length+' of '+ranking.rankedTotal+'.</p>';
  const rows=(overviewData?.competition?.criteria||[]);
  const paused=rows.filter(r=>r.paused),live=rows.filter(r=>!r.paused);
  h+='<details class="rankMethod"><summary>How this is scored</summary>'+
   (live.length?'<p>Rows and their relative weights: '+live.map(r=>esc(r.name)+' ('+r.weight+')').join(', ')+'. Weights are relative. Adding or removing a row never needs the others rebalanced.</p>':'')+
   '<p>'+esc(ranking.method.score)+'</p>'+
   '<p>'+esc(ranking.method.floorRule)+'</p>'+
   '<p>A row that is left out is not charged to the team. That covers our own failed checks and optional items a team did not provide.</p>'+
   '<p>'+esc(ranking.method.thinRule)+' A thin entry still shows its score and waits for a re-run.</p>'+
   '<p>'+esc(ranking.method.order)+'</p>'+
   (paused.length?'<p>Paused for every entry, so nobody is charged for it: '+paused.map(r=>esc(r.name)).join(', ')+'.</p>':'')+
   (ranking.method.siteWeights?'<p>How the working-deployment row is built from the site checks ('+Object.entries(ranking.method.siteWeights.weights).map(([k,v])=>esc(({loads:'loads',content:'content',errors:'errors',phone:'phone layout',a11y:'accessibility',links:'links'})[k]||k)+' '+v).join(', ')+') is a proposal: '+esc(ranking.method.siteWeights.status)+'.</p>':'')+
   '<p>Likes, comments and views are not collected and play no part. A person makes every decision. The AWS judges decide the hackathon.</p></details>';
 }
 if(el.dataset.sig!==h){el.dataset.sig=h;el.innerHTML=h;const b=$('retryRank');if(b)b.onclick=loadRanking}
}
function pick(id){
 if(selected.includes(id))selected=selected.filter(x=>x!==id);
 else if(selected.length<2)selected.push(id);
 else notice('Clear a selection before adding another.');
 render();
}
function panel(title,html,wide=false){
 $('panel').classList.toggle('wide',wide);$('heading').textContent=title;$('content').innerHTML=html;
 if(!$('panel').open)$('panel').showModal();$('panel').scrollTop=0;$('heading').focus({preventScroll:true});
}
function summary(p){
 return tags(p)+'<h3>'+esc(p.title)+'</h3><div class="meta">'+esc(p.author)+' · '+p.published+'</div><a class="sourceLab" target="_blank" rel="noopener noreferrer" href="'+esc(p.url)+'">Original submission ↗</a>';
}
const clean=s=>String(s||'').replace(/\s*\((?:ev_[a-f0-9]{6,}[,;\s]*)+\)/g,'').replace(/\bev_[a-f0-9]{6,}\b,?\s*/g,'').replace(/\s+([.,;])/g,'$1');
const STATUS={met:'Met',not_met:'Not met',unknown:'Unknown',not_checked:'Not checked',supported:'Supported',partially_supported:'Partly supported',contradicted:'Contradicted',unverifiable:'Unverifiable'};
const safeHref=u=>/^https?:\/\//i.test(String(u||''))?esc(u):'';
const DROP_WHY={ours:'Not examined: our check failed',not_provided:'Not examined: optional, not provided'};
function kindChip(x){
 if(x.kind==='scored')return '<span class="aiStatus aiS_met">Scored '+x.score+'/10</span>';
 if(x.kind==='floor')return '<span class="aiStatus aiS_floor">Floor '+x.score+'/10</span>';
 return '<span class="aiStatus aiS_unknown">'+(DROP_WHY[x.why]||'Not examined')+'</span>';
}
function searchList(rec){
 const src=rec&&rec.sources||[];
 if(!src.length)return '';
 return '<ul class="aiEvidence">'+src.map(s=>'<li><span class="aiQuote">“'+esc(s.quote)+'”</span><small>'+(s.stance==='contradicts'?'Contradicts':'Supports')+' · '+esc(s.group)+(safeHref(s.url)?' · <a class="sourceLab" target="_blank" rel="noopener noreferrer" href="'+safeHref(s.url)+'">source ↗</a>':'')+'</small></li>').join('')+'</ul>';
}
function report(e){
 const r=e.report,d=r.decision;
 const head='<small class="accentLab">ReAmplify score · made by AI from public material</small>';
 if(!d)return '<div class="aiHead">'+head+'<p>Reviewed with an older method (lab-3). Run again for a score.</p><div class="buttons"><button class="primary" type="button" id="runAgain">Run again</button></div></div>';
 const rows=d.rows.filter(x=>x.why!=='paused'),paused=d.rows.filter(x=>x.why==='paused');
 const lines=rows.map(x=>'<div class="aiRow"><div><strong>'+esc(x.label)+'</strong> <small>weight '+x.weight+'</small><p>'+esc(clean(x.reason))+'</p>'+(x.kind==='floor'?'<p class="aiNote">Nothing is shown on the team’s side, so the row gets the floor, not zero.</p>':'')+(x.id==='independent-confirmation'?searchList(r.rows&&r.rows.search):'')+'</div>'+kindChip(x)+'</div>').join('');
 const reqs=r.requirements.map(q=>'<div class="aiRow"><div><strong>'+esc(q.label)+'</strong>'+(q.official?'':' <small>ReAmplify check</small>')+'<p>'+esc(q.detail)+'</p></div><span class="aiStatus aiS_'+q.status+'">'+STATUS[q.status]+'</span></div>').join('');
 const claims=r.claims.length?r.claims.map(c=>'<div class="aiRow"><div><strong>'+esc(c.claim)+'</strong>'+(c.quote?'<p class="aiQuote">“'+esc(c.quote)+'”</p>':'')+'<p>'+esc(c.detail)+'</p></div><span class="aiStatus aiS_'+c.status+'">'+STATUS[c.status]+'</span></div>').join(''):'<p>No checkable claim was found, or there was no repository to check them against.</p>';
 const ev=r.evidence.map(x=>{const p=x.evidence.provenance[0]||{};return '<li><span class="aiQuote">“'+esc(x.evidence.quote||'')+'”</span><small>'+esc(p.sourceName||'')+(x.evidence.selfReported?' · the team’s own words':' · independent')+(p.sourceUrl?' · <a class="sourceLab" target="_blank" rel="noopener noreferrer" href="'+esc(p.sourceUrl)+'">source ↗</a>':'')+'</small></li>'}).join('');
 return '<div class="aiHead">'+head+(d.score==null?'<div class="aiRange">Not scored<small> no row could be examined</small></div>':'<div class="aiRange">'+d.score+'<small> out of 100</small></div>')+
 '<div class="aiBar" aria-hidden="true"><i style="width:'+(d.score||0)+'%"></i></div>'+
 '<p>Examined '+Math.round(d.share*100)+'% of the weight.'+(d.ranked?'':' <span class="thinTag">Thin: not ranked yet</span>')+'</p>'+
 (d.ranked?'':'<p class="aiNote">The rows examined cover too little of the weight. The score is shown, and the entry waits for a re-run before it is ranked.</p>')+
 '<p class="aiNote">A person makes every decision. AWS judges decide the hackathon.</p></div>'+
 '<details open><summary>Scoring rows (relative weights)</summary>'+lines+(paused.length?'<p class="aiNote">Paused for every entry, so nobody is charged for it: '+paused.map(x=>esc(x.label)+' (weight '+x.weight+')').join(', ')+'.</p>':'')+'</details>'+
 '<details><summary>Requirements ('+r.requirements.filter(q=>q.status==='met').length+' of '+r.requirements.length+' met)</summary>'+reqs+'</details>'+
 '<details><summary>Claims checked against the code ('+r.claims.length+')</summary>'+claims+'</details>'+
 '<details><summary>Evidence ('+r.evidence.length+' quoted passages)</summary><ul class="aiEvidence">'+(ev||'<li>No passage could be verified.</li>')+'</ul></details>'+
 (r.injectionAttempts.length?'<p class="aiNote">'+r.injectionAttempts.length+' instruction-like text(s) were found in the submission and treated as data.</p>':'')+
 '<details><summary>What this review cannot see</summary><ul class="aiEvidence">'+r.limits.map(l=>'<li>'+esc(l)+'</li>').join('')+'</ul></details>'+
 '<p class="aiNote">Reviewed '+utc(e.finishedAt)+' · '+esc((r.modelsUsed||[]).join(', ')||'model')+'. ReAmplify’s own method. AWS publishes no thresholds.</p>';
}
async function showAi(id){
 const box=$('ai');if(!box)return;
 try{
  const d=await api('/api/lab/submissions/'+encodeURIComponent(id));
  if(!$('ai')||watching!==id)return;
  const job=d.activeJob;
  if(job){box.innerHTML='<p class="aiNote"><span class="aiPulse"></span>ReAmplify is reviewing this submission: '+esc(job.stage||'queued')+'…</p>';setTimeout(()=>{if(watching===id)showAi(id)},4000);return}
  if(d.latestEvaluation){
   const e=await api('/api/lab/evaluations/'+d.latestEvaluation.id);
   if(watching!==id||!$('ai'))return;
   if(!e.evaluation.report){box.innerHTML='<p class="aiNote">This review has no report. Run it again.</p>'}
   else{
    box.innerHTML=report(e.evaluation);
    const dec=e.evaluation.report.decision,p=project(id);
    if(p){p.ai={id:e.evaluation.id,status:'done',finishedAt:e.evaluation.finishedAt,lab:dec?{score:dec.score,ranked:dec.ranked}:null};render()}
    const again=$('runAgain');
    if(again)again.onclick=async()=>{box.innerHTML='<p class="aiNote"><span class="aiPulse"></span>Starting…</p>';try{await api('/api/lab/submissions/'+encodeURIComponent(id)+'/evaluate',{method:'POST',body:'{}'});showAi(id)}catch(err){box.innerHTML='<p class="aiNote">'+esc(err.message)+'</p>'}};
   }
   return}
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
 panel('Review submission',summary(p)+'<hr><div id="ai"><p class="aiNote"><span class="aiPulse"></span>Loading ReAmplify\'s review…</p></div><hr><small class="accentLab">Your notes · kept in this browser only</small><p>Your own reading, separate from ReAmplify\'s review. Leave any criterion you could not check unassessed.</p><form id="reviewForm">'+criteria.map((c,i)=>'<label>'+c+'<select name="c'+i+'">'+levels.map((l,j)=>'<option '+(r?.ratings[i]===l?'selected':'')+'>'+l+'</option>').join('')+'</select></label>').join('')+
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
function compare(){
 if(selected.length<2){notice('Tick the boxes beside two submissions to compare them.');return}
 const notes=id=>{const r=review(id);return '<p class="notes">'+esc(r?.notes||'No notes of your own yet.')+'</p>'};
 const base=()=>'<div class="duo">'+selected.map(id=>'<div>'+summary(project(id))+'</div>').join('')+'</div>';
 panel('Compare projects','<p>Two reviews side by side for you to weigh. ReAmplify does not pick a winner.</p>'+base()+'<div id="cmp"><p class="aiNote"><span class="aiPulse"></span>Loading both reviews…</p></div>',true);
 const [a,b]=selected;
 api('/api/lab/compare',{method:'POST',body:JSON.stringify({a,b})}).then(async c=>{
  const [ea,eb]=await Promise.all([api('/api/lab/evaluations/'+encodeURIComponent(c.a.evaluationId)),api('/api/lab/evaluations/'+encodeURIComponent(c.b.evaluationId))]);
  const da=ea.evaluation.report?.decision,db=eb.evaluation.report?.decision;
  const big=(x,d)=>'<div><div class="aiRange">'+(x.score==null?'Not scored':x.score+'<small> out of 100</small>')+'</div>'+(d&&!x.ranked?'<span class="thinTag">Thin: not ranked yet</span>':'')+(d?'':'<p class="aiNote">Older method (lab-3). Run again for a score.</p>')+'</div>';
  const cell=x=>{if(!x)return '–';if(x.kind==='scored')return '<span class="accentLab">'+x.score+' / 10</span>';if(x.kind==='floor')return '<span class="aiS_floor">Floor '+x.score+' / 10</span>';if(x.why==='paused')return '<span class="aiNote">Paused</span>';return '<span class="aiUnknown">Not examined</span>'};
  const ids=[];for(const d of [da,db])for(const x of (d?d.rows:[]))if(!ids.includes(x.id))ids.push(x.id);
  const find=(d,id)=>d?d.rows.find(x=>x.id===id):null;
  const label=id=>(find(da,id)||find(db,id)).label;
  $('cmp').innerHTML='<div class="duo">'+big(c.a,da)+big(c.b,db)+'</div>'+
   ids.map(id=>'<div class="aiRow aiCmp"><strong>'+esc(label(id))+'</strong><span>'+cell(find(da,id))+'</span><span>'+cell(find(db,id))+'</span></div>').join('')+
   c.requirements.map(r=>'<div class="aiRow aiCmp"><span>'+esc(r.label)+'</span><span class="aiStatus aiS_'+r.a+'">'+STATUS[r.a]+'</span><span class="aiStatus aiS_'+r.b+'">'+STATUS[r.b]+'</span></div>').join('')+
   '<hr><small class="accentLab">Your notes</small><div class="duo">'+selected.map(id=>'<div>'+notes(id)+'<button class="btnLab" data-open="'+id+'">Open review →</button></div>').join('')+'</div>';
 }).catch(err=>{
  $('cmp').innerHTML='<p class="aiNote">'+esc(err.code==='not_evaluated'?'Both submissions need a ReAmplify review first. Open each one and run it.':err.message)+'</p><div class="duo">'+selected.map(id=>'<div>'+notes(id)+'<button class="btnLab" data-open="'+id+'">Open review →</button></div>').join('')+'</div>';
 });
}
$('about').onclick=$('method').onclick=()=>panel('About these scores','<p>The '+projects.length+' entries come from AWS Builder Center\u2019s public listing of the Amplify Your Ideas hackathon'+(lastSync?', last synchronised '+utc(lastSync.startedAt):'')+'. Each point on the globe is one matching project.</p><p>ReAmplify scores each entry with its own method. It reads the public write-up and repository (code is read, never run), checks the site with a browser, searches for outside pages that confirm or contradict the problem, and scores every row only from passages it can quote word for word. Each row has a relative weight. The score is the points earned divided by the weight of the rows examined, as a whole number out of 100.</p><p>A row the team left empty gets a floor of 2 out of 10. A row our own check could not finish is left out and never charged to the team. An entry that could be examined on too little of the weight is marked Thin and is not ranked until it is run again. The demo video is paused for every entry.</p><p>These are ReAmplify scores made by AI. They are not AWS assessments, not a prediction of the hackathon results and not criticism of any team. Likes, comments and views are not collected and play no part. A person makes every decision, and AWS judges decide the hackathon. Your own notes stay in this browser.</p>'); 
__on(__root,'click',e=>{
 const b=e.target.closest('button,input');if(!b)return;
 const d=b.dataset;
 if(d.open)inspect(d.open);
 if(d.save){data.saved=saved(d.save)?data.saved.filter(id=>id!==d.save):[...data.saved,d.save];persist()}
 if(d.pick)pick(d.pick);
 if(d.view!==undefined){view=+d.view;render(true);if(view===3&&!ranking)loadRanking()}
 if(b.id==='prev'||b.id==='next'){page+=b.id==='prev'?-1:1;render();$('explore').scrollIntoView()}
 if(b.id==='clear'){$('cat').value=$('query').value='';render(true)}
 if(b.id==='compare'||b.id==='pair')compare();
 if(b.id==='resetPair'){selected=[];render()}
});
$('query').oninput=$('cat').onchange=$('sort').onchange=()=>render(true);
__on(__root,'keydown',e=>{if(e.key==='/'&&!$('panel').open&&!e.target.matches('input,textarea,select')){e.preventDefault();$('query').focus()}});
const CODE={'workplace-efficiency':'W','daily-life-enhancement':'D','social-good':'S','personal-expression':'P','commercial-potential':'C'};
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const utc=iso=>{const d=new Date(iso);return d.getUTCDate()+' '+MONTHS[d.getUTCMonth()]+', '+String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0')+' UTC'};
let lastSync=null,overviewData=null,ranking=null,rankingError=null;
async function api(path,opts){const r=await fetch(path,{headers:{'content-type':'application/json'},...opts});const j=await r.json().catch(()=>({}));if(!r.ok){const e=Error(j.error||('Request failed ('+r.status+')'));e.status=r.status;e.code=j.code;throw e}return j}
async function loadSubmissions(){
 const all=[];
 for(let page=1;page<40;page++){const j=await api('/api/lab/submissions?pageSize=50&sort=published_desc&page='+page);all.push(...j.items);if(page>=j.totalPages)break}
 api('/api/lab/overview').then(o=>{overviewData=o;if(view===3)render();lastSync=o.lastSync;if(lastSync&&$('asof'))$('asof').textContent=projects.length+' submissions · synced '+utc(lastSync.startedAt).replace(' UTC',' UTC')}).catch(()=>{});
 return all.map(p=>{const c=p.categories.map(x=>CODE[x]).filter(Boolean);return {id:p.id,title:p.title,author:p.authorName,categories:c.length?c:['U'],published:p.publishedAt?utc(p.publishedAt):'Date unknown UTC',time:p.publishedAt?Date.parse(p.publishedAt):0,url:p.projectUrl,ai:p.latestEvaluation,self:p.source==='self'}});
}
async function init(){
 const label=__root.querySelector('.gridLab.labels span:nth-child(5)');if(label)label.textContent='ReAmplify score';
 const note=__root.querySelector('.disclaimer');if(note&&note.firstChild)note.firstChild.textContent='Scores are made by ReAmplify\u2019s AI from public material. AWS does not issue them. ';
 projects=await loadSubmissions();loadRanking();
 for(const [c,[label]] of Object.entries(cats))$('cat').add(new Option(label+' ('+projects.filter(p=>p.categories.includes(c)).length+')',c));
 $('asof').textContent=projects.length+' submissions · live from AWS Builder Center';
 render();globe();
}
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function globe(){
 const canvas=$('globe'),ctx=canvas.getContext('2d'),tip=$('tip');
 let w,h,r,x,y,frame,angle=.5,last=0,visible=true,drag=null,hover=null,dots=[],coords=[];
 const tau=Math.PI*2;
 function resize(){
  w=canvas.clientWidth;h=canvas.clientHeight;
  const d=Math.min(devicePixelRatio,2);canvas.width=w*d;canvas.height=h*d;ctx.setTransform(d,0,0,d,0,0);
  x=w*.51;y=h*.5;r=Math.min(h*.385,w*.29);schedule();
 }
 function orbit(k,a,alpha){
  ctx.beginPath();ctx.ellipse(x,y,r*k,r*.42,a,0,tau);ctx.strokeStyle='rgba(192,158,255,'+alpha+')';ctx.stroke();
 }
 function draw(t){
  if(t-last<32&&!reduce.matches&&!drag&&!hover){schedule();return}
  if(!hover&&!drag&&!reduce.matches)angle+=Math.min(50,t-last)*.00016;
  last=t;ctx.clearRect(0,0,w,h);
  const g=ctx.createRadialGradient(x,y,0,x,y,2*r);
  g.addColorStop(0,'#190f31');g.addColorStop(.37,'#211440');g.addColorStop(.49,'#653cac77');g.addColorStop(.58,'#5724b22c');g.addColorStop(1,'#35126800');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  orbit(1.96,-.28,.32);orbit(1.72,-.34,.16);orbit(1.48,.42,.22);
  ctx.save();ctx.translate(x,y);ctx.rotate(.23);ctx.lineWidth=.7;
  for(let j=-8;j<=8;j++){
   const lat=j*.165;
   ctx.beginPath();ctx.ellipse(0,r*Math.sin(lat)*.978,r*Math.cos(lat),r*.2*Math.cos(lat),0,0,tau);ctx.strokeStyle='#c399ff28';ctx.stroke();
  }
  for(let j=0;j<16;j++){
   const a=angle+j*Math.PI/16;
   ctx.beginPath();ctx.ellipse(0,0,r*Math.abs(Math.cos(a)),r,0,0,tau);ctx.strokeStyle='#b898ff21';ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.strokeStyle='#c5a2ff99';ctx.shadowColor='#ae76ff';ctx.shadowBlur=10;ctx.stroke();ctx.shadowBlur=0;
  const at=(a,b)=>{const u=Math.cos(a)*b,v=Math.sin(a)*b*.2;return [x+r*(u*.974-v*.228),y+r*(u*.228+v*.974)]};
  for(let i=0;i<440;i++){const a=i*tau/440;ctx.fillStyle=i%10?'#bd9aff75':'#f0e7ff';ctx.fillRect(x+r*Math.cos(a)*1.06,y+r*Math.sin(a)*1.06,i%10?1:2,1.4)}
  dots=coords.map(([p,a,b,z])=>{
   const [u,v]=at(angle+a,b);return {p,u:u-r*z*.223,v:v+r*z*.954,depth:Math.sin(angle+a)*b*.98-z*.2}
  }).sort((a,b)=>a.depth-b.depth);
  for(const d of dots){
   const focus=hover?.p===d.p,size=focus?5:Math.max(1,r/65)*(1.04+.42*d.depth);
   ctx.globalAlpha=focus?1:.67+.33*d.depth;ctx.fillStyle=focus?'white':cats[d.p.categories[0]][1];
   if(d.depth>.4||focus){ctx.shadowBlur=focus?16:7;ctx.shadowColor=ctx.fillStyle}
   ctx.beginPath();ctx.arc(d.u,d.v,size,0,tau);ctx.fill();ctx.shadowBlur=0;
  }
  ctx.globalAlpha=1;
  if(!reduce.matches&&!hover&&!drag)schedule();
 }
 function schedule(){cancelAnimationFrame(frame);if(visible&&!document.hidden&&r)frame=requestAnimationFrame(draw)}
 function reset(){drag=hover=null;tip.hidden=true;schedule()}
 refreshSky=()=>{coords=matches.map((p,i)=>{const z=1-2*(i+.5)/matches.length;return [p,i*2.399963,Math.sqrt(1-z*z),z]});reset()};
 canvas.onpointermove=e=>{
  if(drag){angle=drag.angle+(e.clientX-drag.x)*.012;hover=null;tip.hidden=true;schedule();return}
  hover=dots.findLast(d=>Math.hypot(d.u-e.offsetX,d.v-e.offsetY)<9);
  tip.hidden=!hover;if(hover)tip.textContent=hover.p.title;
  canvas.style.cursor=hover?'pointer':'grab';schedule();
 };
 canvas.onpointerdown=e=>{drag={angle,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointerup=e=>{
  const target=dots.findLast(d=>Math.hypot(d.u-e.offsetX,d.v-e.offsetY)<12);
  if(drag&&target&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)inspect(target.p.id);
  reset();
 };
 canvas.onpointercancel=canvas.onpointerleave=reset;
 new ResizeObserver(resize).observe(canvas);
 new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()}).observe(canvas);
 __on(document,'visibilitychange',schedule);reduce.addEventListener('change',schedule);refreshSky();resize();
}
init().catch(()=>{if(!$('asof'))return;$('asof').textContent='Submission data unavailable';$('records').innerHTML='<div class="emptyLab">Could not load submissions. <button class="accentLab" id="retry">Retry</button></div>';$('retry').onclick=()=>location.reload()});

return () => __offs.forEach((f) => f());
};
})();
