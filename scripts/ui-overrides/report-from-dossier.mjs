// Shared by the Sample and Dossier pages: turns a dossier from the API into the report shape the owner's sample design reads
// (ui/dist/sample-data.js). Evidence is numbered in the dossier's order; criteria cite those numbers.
export const TO_REPORT = `const __when=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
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
`;
