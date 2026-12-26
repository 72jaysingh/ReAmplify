// Wires the Sample page of the UI export to the recorded dossier the server returns (GET /api/sample/dossier), in place of the copy in
// ui/dist/sample-data.js. The page's summary text (69–84, 17 findings, 5 sources...) describes that recording; apps/web/src/uiSample.test.ts
// fails if the recording and the text drift apart. Every replacement is exact: a changed export fails the port instead of drifting.
export default function (js) {
  let t = js;
  const swap = (a, b) => { if (!t.includes(a)) throw new Error("sample override: missing " + a.slice(0, 90)); t = t.replace(a, () => b); };
  swap("const {criteria,evidence,methods,dropped,sources}=report;", "const {criteria,evidence,methods,dropped,sources}=report;\nif(report.mismatch){const n=document.createElement('p');n.className='fine';n.setAttribute('role','alert');n.textContent='The recorded run behind this page has changed since its text was written: '+report.mismatch+'. The scores and evidence below come from the recording itself.';__root.querySelector('.lead')?.append(n)}");
  // Observers stop with the page, so a resize after leaving it does not touch removed nodes.
  swap("new ResizeObserver(queueMotion).observe(document.body);", "const __ro=new ResizeObserver(queueMotion);__ro.observe(document.body);__offs.push(()=>{__ro.disconnect();observer.disconnect()});");
  // The script runs once the recording has loaded. Its declarations stay inside this function, as before.
  t = `const __when=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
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
${t}
}).catch(e=>{const n=__root.getElementById('overview');if(n){const p=document.createElement('p');p.className='fine';p.setAttribute('role','alert');p.textContent=e.message+' Reload the page to try again.';n.prepend(p)}console.warn(e)});
`;
  return t;
}
