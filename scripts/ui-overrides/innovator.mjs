// Wires the Innovator page of the UI export to the real API. The export kept problems in browser storage and called Crossref from the browser.
// Here: problems live in the visitor's workspace (POST /api/imports, GET/DELETE /api/problems), "Investigate" runs ReAmplify's real
// investigation (POST /api/problems/:id/investigate) and opens its dossier, and related publications come from the server's Crossref
// lookup (GET /api/problems/:id/publications), which keeps provenance and marks every match as a lead, never as evidence.
// Word and PDF files are read with the app's own extractor. Every replacement is exact: a changed export fails the port instead of drifting.
export default function (js) {
  let t = js;
  const swap = (a, b) => { if (!t.includes(a)) throw new Error("innovator override: missing " + a.slice(0, 90)); t = t.replace(a, () => b); };
  swap("const storeKey='reamplify.problems.v1';", `const notesKey='reamplify.problemNotes.v1';
const api=(m,p,b)=>window.ReAmplifyApi(m,p,b);
const go=h=>{location.hash=h};
let webSearch=false,current=null;
api('GET','/api/health').then(h=>{webSearch=!!h.webSearch&&h.webSearch!=='not_configured'}).catch(()=>{});
function localNotes(){try{return JSON.parse(localStorage.getItem(notesKey)||'{}')||{}}catch{return {}}}
function keepNotes(id,notes){if(!notes)return;try{const n=localNotes();n[id]=notes;localStorage.setItem(notesKey,JSON.stringify(n))}catch{}}
function toItem(p){const v=(p.provenance||[])[0]||{};return {id:p.id,text:p.statement,source:v.sourceName||'Unknown source',origin:p.kind==='documented_observation'?'Documented':'Hypothesis',terms:v.licenseNote||'Unknown',time:Date.parse(p.createdAt),notes:localNotes()[p.id]||'',retrieved:v.retrievedAt||null,access:v.accessMethod||null,url:v.sourceUrl||null,dup:p.duplicateGroupId||null}}
async function loadItems(){items=(await api('GET','/api/problems')).map(toItem);return items}
const linksIn=notes=>(notes||'').split(/\\s+/).filter(s=>/^https?:\\/\\/[^\\s]+$/i.test(s)).slice(0,5);`);
  // Removing a problem removes it from the workspace.
  swap("$('confirm').onclick=()=>{if(persist(items.filter(r=>r.id!==item.id))){render();update();say('Problem removed.')} $('sheet').close()};",
    "$('confirm').onclick=async()=>{try{await api('DELETE','/api/problems/'+encodeURIComponent(item.id));await loadItems();render();update();say('Problem removed.')}catch(err){say(err.message,true)} $('sheet').close()};");
  // Related publications from the server, with where they came from.
  const ls = t.indexOf("// Publication lookup adapter.");
  const le = t.indexOf("async function research(){");
  if (ls < 0 || le < 0) throw new Error("innovator override: lookup not found");
  t = t.slice(0, ls) + `async function lookupPublications(q,signal,id){
  const r=await fetch('/api/problems/'+encodeURIComponent(id)+'/publications?q='+encodeURIComponent(q),{signal,headers:{accept:'application/json',...window.ReAmplifyHeaders()}});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(j.error||'Request failed ('+r.status+')');
  return j;
}
` + t.slice(le);
  swap("const rows=await lookupPublications(q,controller.signal);\n    if(controller!==request)return;\n    out.innerHTML=rows.map(r=>'<a target=\"_blank\" rel=\"noreferrer\" href=\"https://doi.org/'+esc(encodeURI(r.DOI).replace(/#/g,'%23').replace(/\\?/g,'%3F'))+'\">'+esc(r.title[0])+' ↗ <small>'+esc(r.published?.['date-parts']?.[0]?.[0]||'')+'</small></a>').join('')||'No close matches in the first 25 results. Try fewer, more specific terms.';",
    "const res=await lookupPublications(q,controller.signal,current.id);\n    if(controller!==request)return;\n    const when=new Date(res.provenance.retrievedAt).toLocaleString();\n    out.innerHTML=(res.leads.map(r=>'<a target=\"_blank\" rel=\"noreferrer\" href=\"'+esc(r.url)+'\">'+esc(r.title)+' ↗ <small>'+esc([r.year,r.venue,r.matchedTerms.length?'title shares: '+r.matchedTerms.join(', '):''].filter(Boolean).join(' · '))+'</small></a>').join('')||'No close matches in the first '+res.examined+' Crossref results. Try fewer, more specific terms.')+'<small>Crossref REST API · '+(res.cached?'saved lookup from ':'retrieved ')+esc(when)+' · '+res.examined+' records examined, loose matches dropped. Leads only: none of these counts as evidence.</small>';");
  swap("}catch{\n    if(controller===request)out.textContent='Couldn’t load publications. Try searching again.';", "}catch(err){\n    if(controller===request)out.textContent=err?.name==='AbortError'?'Crossref took too long to answer. Try searching again.':(err?.message||'Couldn’t load publications.')+' Try searching again.';");
  // The investigate sheet: ReAmplify's investigation first, then the Crossref leads.
  swap("function openItem(item,start=false){\n  const query=keywords(item.text);", "function openItem(item,start=false,investigateNow=false){\n  current=item;\n  const query=keywords(item.text);");
  swap("'<h3>Related publications</h3>", "'<small class=\"violet\"> · '+(item.access?esc(item.access)+' · ':'')+(item.retrieved?'retrieved '+esc(new Date(item.retrieved).toLocaleDateString()):'')+(item.url?' · <a target=\"_blank\" rel=\"noreferrer\" href=\"'+esc(item.url)+'\">original ↗</a>':'')+(item.dup?' · near-duplicate group '+esc(item.dup.slice(4)):'')+'</small>'+\n    '<h3>ReAmplify investigation</h3>'+(item.origin==='Hypothesis'?'<p>This is your own idea, so it cannot support itself. Only other documented records and pages count as evidence for it.</p>':'')+'<div id=\"dossiers\"><p>Loading earlier investigations…</p></div><div id=\"reuse\"></div>'+\n    '<details id=\"invopts\"><summary>Investigation settings</summary><label>Rubric<select id=\"rubric\"><option value=\"\">Loading rubrics…</option></select></label><label>Extra pages to read <small>one public address per line, up to 5</small><textarea id=\"urls\" rows=\"3\" maxlength=\"10000\">'+esc(linksIn(item.notes).join('\\n'))+'</textarea></label><label class=\"check\"><input type=\"checkbox\" id=\"websearch\"> Also search the web for sources</label><small id=\"wsnote\"></small></details>'+\n    '<div class=\"modalButtons\"><button class=\"primary\" type=\"button\" id=\"investigate\">Investigate with ReAmplify →</button></div><p id=\"invstate\" role=\"status\"></p>'+\n    '<h3>Related publications</h3>");
  swap("  if(start)research();", `  if(start)research();
  const range=d=>(Math.round(d.lowerBound*10)/10)+'–'+(Math.round(d.upperBound*10)/10);
  api('GET','/api/problems/'+encodeURIComponent(item.id)).then(p=>{if(current!==item||!$('dossiers'))return;$('dossiers').innerHTML=p.dossiers.length?'<p>Past investigations</p>'+p.dossiers.map(d=>'<a class="text" href="#/innovator/dossier/'+encodeURIComponent(d.id)+'">'+esc(d.verdict)+' · '+range(d)+' points · '+Math.round(d.coverage*100)+'% coverage · '+esc(d.rubricId)+' v'+d.rubricVersion+' · '+esc(new Date(d.generatedAt).toLocaleString())+' →</a>').join('<br>'):'<p>Not investigated yet. Four agents (research, market, technical, skeptic) read your sources and any pages you add, and cite what they find. The rubric engine, not a model, then computes the score range. Unknown stays unknown.</p>'}).catch(err=>{if($('dossiers'))$('dossiers').textContent=err.message});
  api('GET','/api/rubrics').then(rs=>{const s=$('rubric');if(current!==item||!s)return;s.innerHTML=rs.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+' (v'+r.version+')</option>').join('')}).catch(()=>{const s=$('rubric');if(s)s.innerHTML='<option value="">Default rubric</option>'});
  {const w=$('websearch');w.checked=webSearch;w.disabled=!webSearch;$('wsnote').textContent=webSearch?'Sends the problem text to the search provider and reads the public pages it returns, respecting robots.txt.':'Web search is not configured on this server.';}
  api('GET','/api/problems/'+encodeURIComponent(item.id)+'/similar').then(s=>{const m=s.match,box=$('reuse');if(current!==item||!box||!m)return;
    box.innerHTML='<p><strong>Similar research already exists.</strong> '+esc(m.summary)+'</p><small>Researched '+esc(new Date(m.researchedAt).toLocaleDateString())+'. '+m.evidenceCount+' public evidence item(s). It ended as “'+esc(m.outcome.verdict)+'”. Word overlap with your problem: '+Math.round(m.similarity*100)+'%, which can match different problems that share words. Read it before you rely on it.</small><div class="modalButtons"><button type="button" id="reuseBtn">Use this research (fewer model calls, nothing is searched)</button></div>';
    $('reuseBtn').onclick=()=>investigate(m.topicId)}).catch(()=>{});
  async function investigate(reuseTopicId){
    const b=$('investigate');if(!b)return;b.disabled=true;const rb=$('reuseBtn');if(rb)rb.disabled=true;
    const urls=($('urls').value||'').split(/\\n/).map(s=>s.trim()).filter(Boolean).slice(0,5),search=$('websearch').checked&&webSearch,rubricId=$('rubric').value;
    $('invstate').textContent=reuseTopicId?'Scoring with the earlier research. This takes under a minute…':'Investigating'+(search?' with web search':'')+(urls.length?' and '+urls.length+' extra page'+(urls.length>1?'s':''):'')+'. This can take a minute or two…';
    try{const d=await api('POST','/api/problems/'+encodeURIComponent(item.id)+'/investigate',{webSearch:search&&!reuseTopicId,urls:reuseTopicId?[]:urls,...(rubricId?{rubricId}:{}),...(reuseTopicId?{reuseTopicId}:{})});$('sheet').close();go('#/innovator/dossier/'+encodeURIComponent(d.id))}
    catch(err){if($('invstate'))$('invstate').textContent=err.message;b.disabled=false;if(rb)rb.disabled=false}
  }
  $('investigate').onclick=()=>investigate();
  if(investigateNow)investigate();`);
  // Saving stores the statements in the workspace as hypotheses: written or imported text is a claim until evidence backs it.
  const ss = t.indexOf("function saveProblems(e){");
  const se = t.indexOf("filters.forEach((b,i)=>b.onclick=");
  if (ss < 0 || se < 0) throw new Error("innovator override: saveProblems not found");
  t = t.slice(0, ss) + `async function saveProblems(e){
  e.preventDefault();update();if($('add').disabled)return;
  const batch=pending.slice(),source=batch[0].source,terms=batch[0].terms,notes=batch[0].notes;
  $('add').disabled=$('save').disabled=true;say('Saving…');
  try{
    const res=await api('POST','/api/imports',{fileName:(source.replace(/[^\\w.-]+/g,'-').slice(0,60)||'typed')+'.json',content:JSON.stringify(batch.map(r=>({problem:r.text}))),format:'json',sourceName:source.slice(0,200),recordKind:'hypothesis',...(terms&&terms!=='Unknown'?{licenseNote:terms.slice(0,500)}:{}),profile:{id:'innovator-page',sourceName:source.slice(0,200),format:'json',statementFields:['problem']}});
    const texts=new Set(batch.map(r=>norm(r.text)));
    const fresh=(await api('GET','/api/problems')).filter(p=>texts.has(norm(p.statement)));
    for(const p of fresh)keepNotes(p.id,notes);
    await loadItems();
    const saved=items.filter(r=>fresh.some(p=>p.id===r.id));
    filter=0;$('search').value='';clearDraft();render();say(res.stored+' problem'+(res.stored===1?'':'s')+' saved'+(res.report.skipped.length?', '+res.report.skipped.length+' skipped':'')+'.');
    if(e.type==='submit'&&saved.length===1)openItem(saved[0],true,true);
    else{
      if(saved.length>1)say('Saved. Open a problem below to investigate it individually.');
      $('collection').scrollIntoView({block:'start'});
    }
  }catch(err){say(err.message,true);update()}
}
` + t.slice(se);
  swap("try{items=JSON.parse(localStorage.getItem(storeKey)||'[]');if(!Array.isArray(items))throw Error()}\ncatch{items=[];saveAllowed=false;say('Local storage is unavailable. Allow storage to save problems.',true)}\nrender();update();",
    "render();update();\nloadItems().then(()=>{render();update();const m=/^#\\/innovator\\/problems\\/([^/?#]+)/.exec(location.hash);if(m){const it=items.find(r=>r.id===decodeURIComponent(m[1]));if(it)openItem(it);else say('That problem is not in this workspace.',true)}}).catch(err=>say(err.message,true));\n{const h=__root.querySelector('.submitbar .hint');if(h&&h.lastChild)h.lastChild.textContent='Saved in your workspace on ReAmplify. Investigating sends the statement to the AI model and to web search; related publications send its keywords to Crossref.';\nconst r=__root.querySelector('#refs small');if(r)r.textContent='Applies to every statement in this batch. Links are fetched and read as sources when you investigate. Notes stay in this browser.';}");
  // Crossref's public pool can take more than 10 seconds; the server gives up at 15.
  swap("const timer=setTimeout(()=>controller.abort(),10000);", "const timer=setTimeout(()=>controller.abort(),20000);");
  // Word and PDF files: the app's extractor (the export expected its own vendor copy of pdf.js).
  swap("const text=ext==='pdf'?await pdf(f):ext==='docx'?await docx(f):await f.text();", "const text=ext==='pdf'||ext==='docx'?(await window.ReAmplifyExtract(f)).text:await f.text();");
  swap("say('Reading '+f.name+'…');", "say('Reading '+f.name+' on this device…');");
  return t;
}
