/* Ported from the owner's UI export (ui/dist/switch.js) by scripts/port-ui.mjs. Runs inside the page's shadow root. */
(function () {
window.ReAmplifyUI = window.ReAmplifyUI || {};
window.ReAmplifyUI["switch"] = function (__root) {
const __offs = [];
const __on = (t, ...a) => { t.addEventListener(...a); __offs.push(() => t.removeEventListener(...a)); };
(()=>{
 const box=__root.querySelector('.sample-switch'),header=box.closest('header'),nav=header.querySelector('nav'),brand=header.querySelector('.brand'),trigger=box.querySelector('button'),choices=box.querySelector('.sample-pair'),links=[...choices.querySelectorAll('a')];
 let timer,preview,active=false,inside=false;
 function fit(){
  const shown=nav.offsetWidth>0&&getComputedStyle(nav).position!=='absolute';
  const edge=(shown?nav:brand).getBoundingClientRect().right;
  const room=Math.floor(box.getBoundingClientRect().right-edge-10);
  const width=Math.min(shown?216:188,Math.max(box.offsetWidth,room));
  box.style.setProperty('--pair-width',width+'px');
  box.classList.toggle('compact',width<204);
  box.classList.toggle('tiny',width<145);
  links[0].querySelector('span').textContent=width<145?'Sample':'Innovator';
 }
 function set(on,focus=false){
  clearTimeout(timer);clearTimeout(preview);
  if(on){header.querySelector('#menu[aria-expanded=true]')?.click();fit()}
  active=on;trigger.tabIndex=on?-1:0;
  header.classList.toggle('choosing',on);
  trigger.setAttribute('aria-expanded',String(on));
  choices.inert=!on;
  if(on&&focus)links[0].focus({preventScroll:true});
 }
 function later(){clearTimeout(timer);timer=setTimeout(()=>{if(!inside&&!box.contains((__root.activeElement||document.body)))set(false)},160)}
 box.addEventListener('pointerenter',e=>{
  if(e.pointerType==='mouse'){inside=true;set(true)}
 });
 box.addEventListener('pointerleave',e=>{
  if(e.pointerType==='mouse'){inside=false;later()}
 });
 trigger.onclick=e=>set(true,e.detail===0);
 box.addEventListener('focusout',()=>setTimeout(()=>{if(!box.contains((__root.activeElement||document.body))&&!inside)set(false)},0));
 box.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','ArrowDown'].includes(e.key)){
   e.preventDefault();set(true);links[e.key==='ArrowRight'?1:0].focus()
  }
 });
 __on(document,'keydown',e=>{
  if(e.key==='Escape'&&active){const focused=box.contains((__root.activeElement||document.body));set(false);if(focused)trigger.focus({preventScroll:true})}
 });
 __on(document,'pointerdown',e=>{if(!e.composedPath().includes(box))set(false)},true);
 __on(window,'pageshow',e=>{if(e.persisted)set(false)});
 __on(window,'resize',fit);document.fonts.ready.then(fit);fit();
 if(location.hash==='#preview-samples'){
  preview=setTimeout(()=>{if(!inside&&!active&&!(__root.activeElement||document.body).closest('header'))set(true)},750);
 }
})();

return () => __offs.forEach((f) => f());
};
})();
