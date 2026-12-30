// Wires the Library page of the UI export to the app. The export searches a bundled preview file. Here the counts and earlier research come
// from /api/library and a search asks /api/library/search, which returns the best matches from the collected public posts.
export default function (js) {
  let t = js;
  const swap = (a, b) => { if (typeof a === "string" ? !t.includes(a) : !a.test(t)) throw new Error("library override: missing " + String(a).slice(0, 80)); t = t.replace(a, () => b); };
  swap("logo.src='favicon.svg'", "logo.src='/brand/favicon.svg'");
  swap("let hits=rows.filter(r=>!q||r[5].includes(q.toLowerCase())||words.every(w=>r[2].toLowerCase().includes(w)));", "let hits=rows.slice();");
  swap(/' of '\+rows\.length\+' posts in this preview [^']*'/, "' of '+rows.length+' posts found, best match first. '");
  swap("function search(q){source='';order=0;show(q.trim());if(term.getBoundingClientRect().top<0)term.scrollIntoView({block:'center'})}", `const NAMES={hackernews:'Hacker News',stackexchange:'Stack Exchange',github:'GitHub issues',livelab:'Live Lab'};
 const day=iso=>{const d=new Date(iso);return isNaN(d)?String(iso):d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})};
 let seq=0;
 async function search(q){
  source='';order=0;q=q.trim();const mine=++seq;
  if(q.length<3){rows=[];loaded=false;term.value=q;submit.disabled=true;out.innerHTML='<p>Search the collected public posts. Each result links to the original post.</p>';return}
  term.value=q;submit.disabled=true;out.innerHTML='<p>Searching\\u2026</p>';
  try{
   const r=await window.ReAmplifyApi('GET','/api/library/search?q='+encodeURIComponent(q));
   if(mine!==seq)return;
   rows=r.items.map(i=>[NAMES[i.source]||i.source,'Posted '+day(i.postedAt),i.title,i.url,(i.signals&&i.signals.comments!=null?i.signals.comments:0)+' comments','']);
   loaded=true;
  }catch(err){if(mine===seq)out.innerHTML='<p>The search did not finish: '+esc(err.message||'try again')+'.</p>';return}
  show(q);if(term.getBoundingClientRect().top<0)term.scrollIntoView({block:'center'});
 }`);
  swap("term.oninput=()=>{submit.disabled=term.value.trim().length<3;if(!term.value){source='';show('')}};", "term.oninput=()=>{submit.disabled=term.value.trim().length<3;if(!term.value)search('')};");
  const ts = t.indexOf(" $('topics').innerHTML=topics.map(");
  const te = t.indexOf("\n}\nif(document.querySelector('.policy'))");
  if (ts < 0 || te < 0) throw new Error("library override: topics block not found");
  t = t.slice(0, ts) + ` search('');
 window.ReAmplifyApi('GET','/api/library').then(d=>{
  const wells=document.querySelectorAll('.overview .well'),by=d.corpus.bySource||{},order=['hackernews','github','stackexchange','livelab'];
  const small=wells[0].querySelector('small');if(small)small.textContent='Public posts collected';
  wells[0].querySelector('strong').textContent=d.corpus.total.toLocaleString();
  wells[0].querySelectorAll('.distribution i').forEach((b,i)=>{b.style.flex=String(by[order[i]]||0)});
  wells[0].querySelector('.legend').innerHTML=order.map(k=>esc(NAMES[k])+' \\u00b7 '+(by[k]||0)).join(' &nbsp; ');
  wells[1].querySelector('strong').textContent=d.topics+(d.topics===1?' topic':' topics');
  wells[1].querySelector('p').textContent=d.corpus.lastRetrievedAt?'Last collection \\u00b7 '+day(d.corpus.lastRetrievedAt):'Nothing collected yet';
  const list=d.recentTopics||[];
  $('topics').innerHTML=list.length?list.map(x=>'<article class="topic"><div><small>'+day(x.researchedAt)+' \\u00b7 '+x.evidenceCount+' public sources \\u00b7 Reused '+x.reuseCount+(x.reuseCount===1?' time':' times')+'</small><p>'+esc(x.summary)+'</p><small>'+esc(x.verdict)+'</small></div><button>Find posts</button></article>').join(''):'<p>No earlier research has been filed yet.</p>';
  $('topics').querySelectorAll('button').forEach((b,i)=>{b.onclick=()=>{tabToResults();search(list[i].summary.split(/\\s+/).filter(w=>w.length>3).slice(0,5).join(' '))}});
 }).catch(()=>{$('topics').innerHTML='<p>Earlier research could not be loaded.</p>'});
 function tabToResults(){const m=document.querySelectorAll('.modes button');if(m[0])m[0].click()}` + t.slice(te);
  return t;
}