/* Ported from the owner's UI export (ui/dist/innovator.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["innovator"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
'use strict';
const $=id=>__root.getElementById(id),esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const notesKey='reamplify.problemNotes.v1';
const api=(m,p,b)=>window.ReAmplifyApi(m,p,b);
const go=h=>{location.hash=h};
let webSearch=false,current=null;
api('GET','/api/health').then(h=>{webSearch=!!h.webSearch&&h.webSearch!=='not_configured'}).catch(()=>{});
function localNotes(){try{return JSON.parse(localStorage.getItem(notesKey)||'{}')||{}}catch{return {}}}
function keepNotes(id,notes){if(!notes)return;try{const n=localNotes();n[id]=notes;localStorage.setItem(notesKey,JSON.stringify(n))}catch{}}
function toItem(p){const v=(p.provenance||[])[0]||{};return {id:p.id,text:p.statement,source:v.sourceName||'Unknown source',origin:p.kind==='documented_observation'?'Documented':'Hypothesis',terms:v.licenseNote||'Unknown',time:Date.parse(p.createdAt),notes:localNotes()[p.id]||'',retrieved:v.retrievedAt||null,access:v.accessMethod||null,url:v.sourceUrl||null,dup:p.duplicateGroupId||null}}
async function loadItems(){items=(await api('GET','/api/problems')).map(toItem);return items}
const linksIn=notes=>(notes||'').split(/\s+/).filter(s=>/^https?:\/\/[^\s]+$/i.test(s)).slice(0,5);
let items=[],pending=[],filter=0,fileName='',auto='',busy=false,saveAllowed=true;
function say(message,error=false){$('message').textContent=message;$('message').classList.toggle('error',error)}
function mode(upload){
  $('upload').setAttribute('aria-pressed',upload);$('write').setAttribute('aria-pressed',!upload);
  $('uploading').hidden=!upload;$('writing').hidden=upload;
  if(!upload)$('draft').focus();
  update();
}
$('write').onclick=()=>mode(false);$('upload').onclick=()=>mode(true);
const examples=[
  'Freelancers spend hours every month chasing late invoices by email and it hurts their cash flow.',
  'Students miss placement deadlines because eligibility rules and application links are scattered across group chats.',
  'Small manufacturers lose production time when the outgoing shift forgets to pass on changes to machine settings.',
  'Local shop owners struggle to compare supplier quotes because each vendor uses different pack sizes and delivery fees.',
  'Commuters who use wheelchairs often discover a broken station lift only after reaching the platform.',
  'Small contractors spend days preparing bids only to discover that a required certificate has expired.',
  'Teachers have to search through months of past exam papers to find practice questions for a single chapter.',
  'Hackathon judges spend much of each demo tracking down which parts of a team’s submission actually work.'
];
let exampleIndex=-1,showingExample=false;
const tryLabel=$('example').textContent;
$('example').onclick=()=>{
  if(busy||($('draft').value.trim()&&!showingExample))return;
  exampleIndex=(exampleIndex+1)%examples.length;
  showingExample=true;
  $('draft').value=examples[exampleIndex];
  fileName=auto='';$('source').placeholder='File name or source';
  $('format').value='auto';
  if(saveAllowed)say('');
  update();
};
$('draft').addEventListener('input',()=>{showingExample=false});
function clearDraft(){
  $('composer').reset();$('refs').open=false;fileName=auto='';$('source').placeholder='File name or source';$('settings').open=false;update();
}
$('clear').onclick=()=>{clearDraft();say('');$('draft').focus()};
function csv(text){
  const rows=[];let row=[],value='',quoted=false;
  for(let i=0;i<=text.length;i++){
    const ch=text[i]??'\n';
    if(ch==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++}else quoted=!quoted;
    }else if(!quoted&&(ch===','||ch==='\n')){
      row.push(value.trim());value='';
      if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
    }else value+=ch;
  }
  if(quoted)throw Error('Check the quotation marks in this CSV.');
  if(!rows.length)return [];
  const index=rows[0].findIndex(s=>/^(problem([ _-]?statement)?|text|description|statement|complaint|title)$/i.test(s));
  if(index>=0)rows.shift();
  return rows.map(r=>index<0?r.join(' · '):r[index]||'');
}
function parseText(text,format){
  if(format==='json'){
    let data;
    try{data=JSON.parse(text)}catch{data=text.split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s))}
    const rows=Array.isArray(data)?data:data?.problems||data?.records||data?.items||[data];
    if(!Array.isArray(rows))throw Error('Expected a list of problems.');
    return rows.map(row=>{
      if(typeof row==='string')return row;
      const value=row?.problem??row?.problem_statement??row?.statement??row?.text??row?.description??row?.title;
      if(typeof value!=='string')throw Error('Each JSON entry needs text, a problem or a statement.');
      return value;
    });
  }
  if(format==='csv')return csv(text);
  if(format==='html'){
    const template=document.createElement('template');template.innerHTML=text;
    template.content.querySelectorAll('script,style,noscript,template,svg,iframe,title').forEach(n=>n.remove());
    template.content.querySelectorAll('p,div,br,li,h1,h2,h3').forEach(n=>n.after('\n'));
    text=template.content.textContent.replace(/\n{3,}/g,'\n\n');
  }
  if(format==='md')text=text.replace(/^#{1,6}\s+/gm,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1');
  return text.split(/^\s*---\s*$/m);
}
const norm=s=>s.trim().replace(/\s+/g,' ').toLowerCase();
function update(){
  const text=$('draft').value.trim(),source=$('source').value.trim()||fileName||'Manual entry',origin='Hypothesis',notes=$('notes').value.trim();
  $('chars').textContent=text.length.toLocaleString()+' characters';
  if(!text||fileName)showingExample=false;
  $('example').hidden=!!text&&!showingExample;
  $('example').textContent=showingExample?'↻  Another example':tryLabel;
  $('clear').hidden=!text;$('batch').hidden=true;
  $('tip').textContent=fileName?fileName:'Separate multiple problems with --- on its own line.';
  $('add').disabled=$('save').disabled=true;pending=[];
  $('add').textContent='Investigate problem →';
  if(!text||busy||$('writing').hidden)return;
  try{
    const format=$('format').value==='auto'?auto||(/^[\[{]/.test(text)?'json':'text'):$('format').value;
    const rows=parseText(text,format).map(s=>s.trim()).filter(Boolean);
    if(!rows.length)throw Error('No statements found. Check the import format.');
    const key=r=>JSON.stringify([norm(r.text),r.origin,norm(r.source),r.notes||""]);
    const known=new Set(items.map(key));
    for(const statement of rows){
      const entry={text:statement,source,origin,notes,terms:$('terms').value.trim()||'Unknown'};
      if(!known.has(key(entry))){known.add(key(entry));pending.push(entry)}
    }
    const skipped=rows.length-pending.length;
    $('duplicates').textContent=skipped?skipped+' duplicate'+(skipped===1?'':'s')+' skipped':'';
    $('preview').hidden=!pending.length;$('preview').textContent=pending.length?'Preview '+pending.length+' problem'+(pending.length===1?'':'s')+' ↗':'';
    $('batch').hidden=false;$('add').disabled=$('save').disabled=!pending.length||!saveAllowed;
    if(pending.length>1)$('add').textContent='Review '+pending.length+' problems →';
    if(fileName)$('tip').textContent=fileName+' · '+format.toUpperCase();
  }catch(err){$('tip').textContent=err instanceof SyntaxError?'Check the JSON syntax or choose Plain text in Import settings.':err.message}
}
$('composer').oninput=()=>{if(saveAllowed)say('');update()};
$('composer').onchange=update;
function sheet(title,html){$('title').textContent=title;$('body').innerHTML=html;if(!$('sheet').open)$('sheet').showModal();$('sheet').scrollTop=0}
$('preview').onclick=()=>sheet('Import preview','<p>'+esc(pending[0].source)+' · '+sourceLabel(pending[0])+'</p><ol>'+pending.slice(0,100).map(r=>'<li>'+esc(r.text)+'</li>').join('')+'</ol>'+(pending.length>100?'<p>Showing the first 100 of '+pending.length+'.</p>':'')+'<form method="dialog"><button class="primary">Back to editor</button></form>');
function persist(next){
  try{localStorage.setItem(storeKey,JSON.stringify(next));items=next;return true}
  catch{say('Storage unavailable or full. Allow site storage or try a smaller batch.',true);return false}
}
const hasSources=r=>!!r.notes||r.origin==='Documented';
const sourceLabel=r=>hasSources(r)?'Sources · unverified':'No sources attached';
function keywords(text){
  const words=text.toLowerCase().replace(/https?:\/\/\S+|\S+@\S+|\d+/g,' ').match(/[\p{L}\p{M}]+/gu)||[];
  const omit=new Set('the a an and to of for from that with how can is are this they it their them have has who when because each its by or in on at as often every much after only do not but into'.split(' '));
  return [...new Set(words.filter(w=>!omit.has(w)))].slice(0,14).join(' ').slice(0,180);
}
let request;
$('sheet').addEventListener('close',()=>request?.abort());
function rankTitles(records,q){
  const terms=s=>new Set((s.toLowerCase().match(/[\p{L}\p{M}]+/gu)||[]).map(w=>w.length>4?w.replace(/s$/,''):w));
  const query=[...terms(q)];
  const threshold=Math.min(5,Math.max(1,Math.ceil(query.length*.4)));
  return records.filter(r=>r.title?.[0]&&r.DOI).map(r=>{
    const title=terms(r.title[0]),abstract=terms((r.abstract||'').replace(/<[^>]*>/g,' '));
    const hits=query.filter(w=>title.has(w)).length;
    const overlap=query.filter(w=>title.has(w)||abstract.has(w)).length;
    return {r,hits,overlap,score:hits*2+overlap};
  }).filter(x=>x.hits&&x.overlap>=threshold).sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.r);
}
async function lookupPublications(q,signal,id){
  const r=await fetch('/api/problems/'+encodeURIComponent(id)+'/publications?q='+encodeURIComponent(q),{signal,headers:{accept:'application/json',...window.ReAmplifyHeaders()}});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(j.error||'Request failed ('+r.status+')');
  return j;
}
async function research(){
  const q=$('query').value.trim(),out=$('results');
  if(!q){out.textContent='Enter a few search terms first.';return}
  request?.abort();
  const controller=request=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  out.textContent='Looking for related publications…';
  try{
    const res=await lookupPublications(q,controller.signal,current.id);
    if(controller!==request)return;
    const when=new Date(res.provenance.retrievedAt).toLocaleString();
    out.innerHTML=(res.leads.map(r=>'<a target="_blank" rel="noreferrer" href="'+esc(r.url)+'">'+esc(r.title)+' ↗ <small>'+esc([r.year,r.venue,r.matchedTerms.length?'title shares: '+r.matchedTerms.join(', '):''].filter(Boolean).join(' · '))+'</small></a>').join('')||'No close matches in the first '+res.examined+' Crossref results. Try fewer, more specific terms.')+'<small>Crossref REST API · '+(res.cached?'saved lookup from ':'retrieved ')+esc(when)+' · '+res.examined+' records examined, loose matches dropped. Leads only: none of these counts as evidence.</small>';
  }catch(err){
    if(controller===request)out.textContent=err?.name==='AbortError'?'Crossref took too long to answer. Try searching again.':(err?.message||'Couldn’t load publications.')+' Try searching again.';
  }finally{clearTimeout(timer)}
}
function openItem(item,start=false,investigateNow=false){
  current=item;
  const query=keywords(item.text);
  sheet('Investigate problem','<blockquote>'+esc(item.text)+'</blockquote>'+
    '<small class="violet">'+sourceLabel(item)+' · '+esc(item.source)+' · Terms of use · '+esc(item.terms)+'</small>'+
    (item.notes?'<div class="refsList">'+item.notes.split(/\n/).map(line=>/^https?:\/\/[^\s]+$/i.test(line)?'<a target="_blank" rel="noreferrer" href="'+esc(line)+'">'+esc(line)+' ↗</a>':esc(line)).join('<br>')+'</div>':'')+
    '<small class="violet"> · '+(item.access?esc(item.access)+' · ':'')+(item.retrieved?'retrieved '+esc(new Date(item.retrieved).toLocaleDateString()):'')+(item.url?' · <a target="_blank" rel="noreferrer" href="'+esc(item.url)+'">original ↗</a>':'')+(item.dup?' · near-duplicate group '+esc(item.dup.slice(4)):'')+'</small>'+
    '<h3>ReAmplify investigation</h3>'+(item.origin==='Hypothesis'?'<p>This is your own idea, so it cannot support itself. Only other documented records and pages count as evidence for it.</p>':'')+'<div id="dossiers"><p>Loading earlier investigations…</p></div><div id="reuse"></div>'+
    '<details id="invopts"><summary>Investigation settings</summary><label>Rubric<select id="rubric"><option value="">Loading rubrics…</option></select></label><label>Extra pages to read <small>one public address per line, up to 5</small><textarea id="urls" rows="3" maxlength="10000">'+esc(linksIn(item.notes).join('\n'))+'</textarea></label><label class="check"><input type="checkbox" id="websearch"> Also search the web for sources</label><small id="wsnote"></small></details>'+
    '<div class="modalButtons"><button class="primary" type="button" id="investigate">Investigate with ReAmplify →</button></div><p id="invstate" role="status"></p>'+
    '<h3>Related publications</h3><p>Crossref matches are leads. Check each study before treating it as evidence.</p>'+
    '<form id="lookup"><input type="search" aria-label="Search terms shared with Crossref" id="query" required maxlength="180" value="'+esc(query)+'"><button class="primary">Search</button></form><div id="results" role="status"></div>'+
    '<button class="remove" id="remove">Remove problem</button>');
  $('query').oninput=()=>{request?.abort();request=null;$('results').textContent=''};
  $('lookup').onsubmit=e=>{e.preventDefault();research()};
  if(start)research();
  const range=d=>(Math.round(d.lowerBound*10)/10)+'–'+(Math.round(d.upperBound*10)/10);
  api('GET','/api/problems/'+encodeURIComponent(item.id)).then(p=>{if(current!==item||!$('dossiers'))return;$('dossiers').innerHTML=p.dossiers.length?'<p>Past investigations</p>'+p.dossiers.map(d=>'<a class="text" href="#/innovator/dossier/'+encodeURIComponent(d.id)+'">'+esc(d.verdict)+' · '+range(d)+' points · '+Math.round(d.coverage*100)+'% coverage · '+esc(d.rubricId)+' v'+d.rubricVersion+' · '+esc(new Date(d.generatedAt).toLocaleString())+' →</a>').join('<br>'):'<p>Not investigated yet. Four agents (research, market, technical, skeptic) read your sources and any pages you add, and cite what they find. The rubric engine, not a model, then computes the score range. Unknown stays unknown.</p>'}).catch(err=>{if($('dossiers'))$('dossiers').textContent=err.message});
  api('GET','/api/rubrics').then(rs=>{const s=$('rubric');if(current!==item||!s)return;s.innerHTML=rs.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.name)+' (v'+r.version+')</option>').join('')}).catch(()=>{const s=$('rubric');if(s)s.innerHTML='<option value="">Default rubric</option>'});
  {const w=$('websearch');w.checked=webSearch;w.disabled=!webSearch;$('wsnote').textContent=webSearch?'Sends the problem text to the search provider and reads the public pages it returns, respecting robots.txt.':'Web search is not configured on this server.';}
  api('GET','/api/problems/'+encodeURIComponent(item.id)+'/similar').then(s=>{const m=s.match,box=$('reuse');if(current!==item||!box||!m)return;
    box.innerHTML='<p><strong>Similar research already exists.</strong> '+esc(m.summary)+'</p><small>Researched '+esc(new Date(m.researchedAt).toLocaleDateString())+'. '+m.evidenceCount+' public evidence item(s). It ended as “'+esc(m.outcome.verdict)+'”. Word overlap with your problem: '+Math.round(m.similarity*100)+'%, which can match different problems that share words. Read it before you rely on it.</small><div class="modalButtons"><button type="button" id="reuseBtn">Use this research (fewer model calls, nothing is searched)</button></div>';
    $('reuseBtn').onclick=()=>investigate(m.topicId)}).catch(()=>{});
  async function investigate(reuseTopicId){
    const b=$('investigate');if(!b)return;b.disabled=true;const rb=$('reuseBtn');if(rb)rb.disabled=true;
    const urls=($('urls').value||'').split(/\n/).map(s=>s.trim()).filter(Boolean).slice(0,5),search=$('websearch').checked&&webSearch,rubricId=$('rubric').value;
    $('invstate').textContent=reuseTopicId?'Scoring with the earlier research. This takes under a minute…':'Investigating'+(search?' with web search':'')+(urls.length?' and '+urls.length+' extra page'+(urls.length>1?'s':''):'')+'. This can take a minute or two…';
    try{const d=await api('POST','/api/problems/'+encodeURIComponent(item.id)+'/investigate',{webSearch:search&&!reuseTopicId,urls:reuseTopicId?[]:urls,...(rubricId?{rubricId}:{}),...(reuseTopicId?{reuseTopicId}:{})});$('sheet').close();go('#/innovator/dossier/'+encodeURIComponent(d.id))}
    catch(err){if($('invstate'))$('invstate').textContent=err.message;b.disabled=false;if(rb)rb.disabled=false}
  }
  $('investigate').onclick=()=>investigate();
  if(investigateNow)investigate();
  $('remove').onclick=()=>{
    sheet('Remove this problem?','<p>This removes the local copy only.</p><div class="modalButtons"><button id="cancel">Cancel</button><button id="confirm">Remove</button></div>');
    $('cancel').onclick=()=>openItem(item);
    $('confirm').onclick=async()=>{try{await api('DELETE','/api/problems/'+encodeURIComponent(item.id));await loadItems();render();update();say('Problem removed.')}catch(err){say(err.message,true)} $('sheet').close()};
  };
}
const filters=[...$('filters').children];
function render(){
  const term=norm($('search').value);
  const matches=items.filter(r=>(!filter||hasSources(r)===(filter===1))&&norm(r.text+' '+r.source+' '+(r.notes||'')).includes(term));
  $('count').textContent=matches.length;$('export').disabled=!items.length;
  filters.forEach((b,i)=>b.setAttribute('aria-pressed',i===filter));
  $('list').replaceChildren();$('empty').hidden=!!matches.length;
  $('empty').querySelector('h3').textContent=items.length?'No matches':'No problems yet';
  $('empty').querySelector('p').textContent=items.length?'Try a different search or filter.':'Add your first statement above or explore a completed review.';
  let offset=0;
  function more(){
    $('more')?.remove();
    matches.slice(offset,offset+30).forEach(r=>{
      const b=document.createElement('button');b.className='entry';
      b.innerHTML='<span>'+esc(r.text.slice(0,200))+(r.text.length>200?'…':'')+'<small><b>'+sourceLabel(r)+'</b> &nbsp;·&nbsp; '+esc(r.source)+' &nbsp;·&nbsp; '+new Date(r.time).toLocaleDateString()+'</small></span><span aria-hidden="true">→</span>';
      b.onclick=()=>openItem(r);$('list').append(b);
    });
    offset+=30;
    if(offset<matches.length){const b=document.createElement('button');b.id='more';b.textContent='Show more ↓';b.onclick=more;$('list').append(b)}
  }
  more();
}
$('save').onclick=saveProblems;$('composer').onsubmit=saveProblems;
async function saveProblems(e){
  e.preventDefault();update();if($('add').disabled)return;
  const batch=pending.slice(),source=batch[0].source,terms=batch[0].terms,notes=batch[0].notes;
  $('add').disabled=$('save').disabled=true;say('Saving…');
  try{
    const res=await api('POST','/api/imports',{fileName:(source.replace(/[^\w.-]+/g,'-').slice(0,60)||'typed')+'.json',content:JSON.stringify(batch.map(r=>({problem:r.text}))),format:'json',sourceName:source.slice(0,200),recordKind:'hypothesis',...(terms&&terms!=='Unknown'?{licenseNote:terms.slice(0,500)}:{}),profile:{id:'innovator-page',sourceName:source.slice(0,200),format:'json',statementFields:['problem']}});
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
filters.forEach((b,i)=>b.onclick=()=>{filter=i;render()});$('search').oninput=render;
$('export').onclick=()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(items,null,2)],{type:'application/json'}));a.download='ReAmplify-problems.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200);
};
render();update();
loadItems().then(()=>{render();update();const m=/^#\/innovator\/problems\/([^/?#]+)/.exec(location.hash);if(m){const it=items.find(r=>r.id===decodeURIComponent(m[1]));if(it)openItem(it);else say('That problem is not in this workspace.',true)}}).catch(err=>say(err.message,true));
{const h=__root.querySelector('.submitbar .hint');if(h&&h.lastChild)h.lastChild.textContent='Saved in your workspace on ReAmplify. Investigating sends the statement to the AI model and to web search; related publications send its keywords to Crossref.';
const r=__root.querySelector('#refs small');if(r)r.textContent='Applies to every statement in this batch. Links are fetched and read as sources when you investigate. Notes stay in this browser.';}
// Extract just the document XML, with a cap on expanded text.
async function docx(file){
  const data=new Uint8Array(await file.arrayBuffer()),view=new DataView(data.buffer);
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  const decoder=new TextDecoder();
  let end=data.length-22;
  while(end>=0&&u32(end)!==0x06054b50)end--;
  if(end<0)throw Error('Invalid Word document.');
  for(let i=u32(end+16);i<end&&u32(i)===0x02014b50;){
    const len=u16(i+28);
    if(decoder.decode(data.slice(i+46,i+46+len))==='word/document.xml'){
      const p=u32(i+42),start=p+30+u16(p+26)+u16(p+28);
      let stream=file.slice(start,start+u32(i+20)).stream();
      if(u16(i+10)===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
      const reader=stream.getReader();let xml='';
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        xml+=decoder.decode(value,{stream:true});
        if(xml.length>20000000){await reader.cancel();throw Error('Expanded document is too large.')}
      }
      const doc=new DOMParser().parseFromString(xml+decoder.decode(),'application/xml');
      return [...doc.getElementsByTagNameNS('*','p')].map(p=>[...p.getElementsByTagNameNS('*','t')].map(t=>t.textContent).join('')).join('\n');
    }
    i+=46+len+u16(i+30)+u16(i+32);
  }
  throw Error('No Word document text found.');
}
async function pdf(file){
  const lib=await import('./vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',location.href).href;
  const doc=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise;
  try{
    const pages=[];
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i),content=await page.getTextContent();
      pages.push(content.items.map(x=>(x.str||'')+(x.hasEOL?'\n':' ')).join(''));page.cleanup();
    }
    return pages.join('\n');
  }finally{await doc.destroy()}
}
async function loadFile(f){
  if(!f||busy)return;
  const ext=f.name.split('.').pop().toLowerCase();
  if(f.size>10*1024*1024)return say('Choose a file of 10 MB or less.',true);
  if(!/^(txt|md|markdown|csv|json|jsonl|ndjson|html|htm|pdf|docx)$/.test(ext))return say('Unsupported file type. Choose a supported document or paste its text.',true);
  if($('draft').value.trim()&&!confirm('Replace the current unsaved draft with this file?'))return;
  busy=true;$('draft').readOnly=true;$('write').disabled=$('choose').disabled=$('add').disabled=true;
  say('Reading '+f.name+' on this device…');
  try{
    const text=ext==='pdf'||ext==='docx'?(await window.ReAmplifyExtract(f)).text:await f.text();
    if(!text.trim())throw Error('No readable text found. Paste text from the document instead.');
    $('draft').value=text;fileName=f.name;$('source').placeholder=f.name;
    auto=({markdown:'md',jsonl:'json',ndjson:'json',htm:'html',pdf:'text',docx:'text',txt:'text'})[ext]||ext;
    $('format').value='auto';say('Check the preview before saving.');
    mode(false);
  }catch(e){say(e.message||'Unable to read this file. Paste the text instead.',true)}
  finally{busy=false;$('draft').readOnly=$('write').disabled=$('choose').disabled=false;update()}
}
$('choose').onclick=()=>$('file').click();
$('file').onchange=()=>{loadFile($('file').files[0]);$('file').value=''};
$('composer').ondragover=e=>{e.preventDefault();$('composer').classList.add('over')};
$('composer').ondragleave=()=>$('composer').classList.remove('over');
$('composer').ondrop=e=>{
  e.preventDefault();$('composer').classList.remove('over');
  if(e.dataTransfer.files.length!==1)return say('Drop one file at a time.',true);
  loadFile(e.dataTransfer.files[0]);
};
// Thin strands converge around a point of focus, echoing the landing page.
const canvas=$('signal'),ctx=canvas.getContext('2d'),reduce=matchMedia('(prefers-reduced-motion: reduce)');
let phase=0,visible=false,frame,last=0,aim=0,tilt=0;
function strands(now){
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio,2);
  if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
  phase+=Math.min(.07,(now-last)/1000)*.59;last=now;tilt+=(aim-tilt)*.08;
  const y0=h*(.5+tilt*.1),x0=w*.59;
  const glow=ctx.createRadialGradient(x0,y0,0,x0,y0,h*.44);
  glow.addColorStop(0,'#fbf7ff');glow.addColorStop(.045,'#d4b2ffcc');glow.addColorStop(.24,'#9650ff40');glow.addColorStop(1,'#7333ff00');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
  for(let i=0;i<44;i++){
    const v=i/43,theta=6.283*v+phase;
    const y1=h*(.5+.32*Math.sin(theta)),y2=h*(.5+.33*Math.cos(theta+.4));
    const a=y0+h*.033*Math.sin(theta),b=y0+h*.044*Math.cos(theta);
    ctx.strokeStyle='rgba(187,151,255,'+(.13+.22*v)+')';ctx.lineWidth=.75;
    ctx.beginPath();ctx.moveTo(0,y1);ctx.bezierCurveTo(w*.27,y1+h*.18*Math.cos(theta),w*.43,a,x0,y0);ctx.bezierCurveTo(w*.76,b,w*.78,y2,w,y2);ctx.stroke();
    const t=(v*12.61+phase*.28)%1,q=1-t;
    const y=q**3*y1+3*q*q*t*(y1+h*.18*Math.cos(theta))+3*q*t*t*a+t**3*y0;
    ctx.fillStyle='#eddcffbb';ctx.beginPath();ctx.arc(w*(.81*q*q*t+1.29*q*t*t+.59*t**3),y,.65+v*.8,0,Math.PI*2);ctx.fill();
  }
  if(visible&&!reduce.matches&&!document.hidden)frame=requestAnimationFrame(strands);
}
function schedule(){cancelAnimationFrame(frame);if(visible&&!document.hidden)frame=requestAnimationFrame(strands)}
new IntersectionObserver(([e])=>{visible=e.isIntersecting;schedule()}).observe(canvas);
new ResizeObserver(schedule).observe(canvas);
__on(document,'visibilitychange',schedule);reduce.addEventListener('change',schedule);
canvas.parentElement.onpointermove=e=>{const b=canvas.getBoundingClientRect();aim=(e.clientY-b.top)/b.height*2-1};
canvas.parentElement.onpointerleave=()=>aim=0;

return () => __offs.forEach((f) => f());
};
})();
