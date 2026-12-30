// Wires the Data page of the UI export to the app. The export's page reads and clears browser storage only. In the app the saved work
// (problems, competitions, results, decisions) is on the server under this browser's workspace code, so the page reads, exports and deletes
// that through /api/data and keeps the browser-only parts (Lab notes, shortlist, guide progress) in the same flow.
export function html(h) {
  const swap = (re, to) => { if (!re.test(h)) throw new Error("data override: missing " + re); h = h.replace(re, to); };
  swap(/Inspect and export the records saved in this browser\.[^<]*/, "See what is stored, take a copy, or delete all of it. Deleting also removes this browser\u2019s workspace code, so the next visit starts a new workspace.");
  swap(/Get a JSON file with your saved problems[^<]*/, "One JSON file with your imported records, results, evidence, rubrics, competitions, submissions and decisions, including names you typed when recording decisions, plus the notes and shortlist kept in this browser.");
  swap(/Only public evidence is eligible for reuse\.[^<]*/, "When you investigate a problem, the public evidence found for it (quotes from public pages and posts, with their links) can be filed in the shared library under a neutral one-sentence description. Your own text, imports, decisions and anything that looks like personal data are never filed. This is on unless you turn it off.");
  swap(/Allow reuse of public evidence/, "Add the public evidence from my research to the shared library");
  swap(/This removes ReAmplify records and preferences from this browser\.[^<]*(?=Type)/, "This removes all of your saved work from this site, and your notes and shortlist from this browser. It cannot be undone. Download a copy first if you may need it. ");
  swap(/Only the local ReAmplify workspace will be cleared\./, "Your saved work on this site and your notes in this browser will be deleted.");
  return h;
}
export default function (js) {
  const s = js.indexOf("if(page==='data'){"), e = js.indexOf("\nif(page==='library'){");
  if (s < 0 || e < 0) throw new Error("data override: block not found");
  const block = `if(page==='data'){
 const api=window.ReAmplifyApi,headers=window.ReAmplifyHeaders,PHRASE='DELETE MY DATA';
 const browser=()=>{const o={};for(const k of keys){try{const v=JSON.parse(localStorage.getItem(k));if(v!=null)o[k]=v}catch{}}return o};
 async function stored(){const r=await fetch('/api/data/export',{credentials:'same-origin',headers:headers()});if(!r.ok)throw new Error('Could not read your data.');return r.json()}
 async function refresh(){
  const j=await stored(),lab=browser()[keys[2]]||{};
  const counts={...j.counts,'Lab shortlist':lab.saved?.length||0,'Lab notes':Object.keys(lab.reviews||{}).length};
  const shown=Object.entries(counts).filter(([,n])=>n>0);
  $('counts').innerHTML=shown.length?shown.map(([k,n])=>'<div class="counts">'+esc(k)+'<span>'+n+'</span></div>').join(''):'<div class="counts">Nothing is stored<span>0</span></div>';
  $('howmany').textContent=Object.values(counts).reduce((a,b)=>a+b,0);
 }
 refresh().catch(err=>{$('report').textContent=err.message||'Some records are unavailable.'});
 api('GET','/api/settings/sharing').then(r=>{$('share').checked=r.enabled}).catch(()=>{$('share').disabled=true});
 $('share').onchange=()=>{const on=$('share').checked;api('PUT','/api/settings/sharing',{enabled:on}).then(()=>{$('report').textContent='Preference saved.'}).catch(err=>{$('share').checked=!on;$('report').textContent=err.message||'Could not save the preference.'})};
 $('export').onclick=async()=>{
  try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({site:await stored(),browser:browser()},null,2)],{type:'application/json'}));a.download='reamplify-export-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
  catch(err){$('report').textContent=err.message||'Unable to read your records.'}
 };
 $('phrase').oninput=()=>$('del').disabled=$('phrase').value!==PHRASE;
 $('del').onclick=()=>$('confirm').showModal();
 $('erase').onclick=async()=>{
  if($('phrase').value!==PHRASE)return;
  try{
   const r=await api('DELETE','/api/data',{confirm:PHRASE});
   keys.forEach(k=>localStorage.removeItem(k));window.ReAmplifyForgetWorkspace&&window.ReAmplifyForgetWorkspace();
   $('report').textContent='Deleted '+r.total+' record(s). Your saved work is gone from this site, and this browser will start a new workspace.';
   await refresh();
  }catch(err){$('report').textContent=err.message||'Some records could not be cleared.'}
  $('phrase').value='';$('del').disabled=true;$('confirm').close();
 };
}`;
  return js.slice(0, s) + block + js.slice(e);
}