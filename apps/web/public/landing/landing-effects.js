/* The home page effects, ported from the standalone "new landing" design. A plain script so the content security policy
   (script-src 'self') allows it. window.ReAmplifyLanding.mount(root) starts everything and returns a function that stops it. */
(function () {
window.ReAmplifyLanding = { mount: function (root) {
const off = [];
const observers = [];
let dead = false;
const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); off.push(() => target.removeEventListener(type, fn, options)); };
const byId = (id) => root.querySelector('#' + id);
const el = byId;
class IO extends IntersectionObserver { constructor(cb, o) { super(cb, o); observers.push(this); } }
class RO extends ResizeObserver { constructor(cb) { super(cb); observers.push(this); } }
// In-page anchors scroll instead of changing the address, because the address is the app's route.
on(root, 'click', (e) => {
  const a = e.target.closest && e.target.closest('[data-scroll]');
  if (!a) return;
  e.preventDefault();
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const id = a.getAttribute('data-scroll');
  if (id === 'top') { window.scrollTo({ top: 0, behavior }); return; }
  const target = byId(id);
  if (target) window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 32, behavior });
});


function menu(open){el('nav').classList.toggle('lp-open',open);el('menu').setAttribute('aria-expanded',open)}
el('menu').onclick=()=>menu(!el('nav').classList.contains('lp-open'));el('nav').onclick=()=>menu(false);on(document,'keydown',e=>{if(e.key==='Escape')menu(false)});
const names=['Problem severity','Software solvability','Unmet market need','Problem frequency','Measurable impact','External independence','Global applicability'],weights=[20,25,20,10,10,10,5];
function update(){const n=+el('coverage').value,w=weights.slice(0,n).reduce((a,b)=>a+b,0),lo=w*7/10,u=100-w;
el('count').textContent=n+' of 7';el('criteria').innerHTML=names.map((name,i)=>'<div class="lp-row lp-criterion"><span>'+name+' <small>'+weights[i]+'%</small></span>'+(i<n?'<span>7 / 10</span>':'<span class="lp-gold">Unknown</span>')+'</div>').join('');
el('score').innerHTML=lo+(u?'–'+(lo+u):'')+' <small>/ 100</small>';el('remaining').textContent=u?u+' points unresolved':'All criteria scored';el('known').style.width=lo+'%';el('missing').style.width=u+'%'}
el('coverage').oninput=update;update();
const quotes=[[root.querySelector('.lp-sample blockquote').innerText,'Sample problem statements · ReAmplify team','Imported · 14 Dec 2026, 7:58 PM · Hash prefix 35c4513945'],['“Late payments affect 85% of freelancers, and 29% of all freelance invoices arrive at least one day past the due date.”','Late Invoice Payments: The Freelancer Playbook (2026)','Public source · 14 Dec 2026, 7:58 PM · Hash prefix 9dc1caa54c'],['“The average freelancer or solo business owner spends somewhere between 10 and 15 hours a month on invoicing, follow-ups, and payment chasing.”','How Much Time Do Freelancers Spend Chasing Payments? The Real Numbers | Saldetto','Public source · 14 Dec 2026, 7:59 PM · Hash prefix 68ef19f600']];
const tabs=[...root.querySelectorAll('#ledger .lp-tabs button')];
const evidence=[
 ['hours every month chasing late invoices','The team says chasing payments hurts cash flow. The submission alone can’t establish that link.'],
 ['29% of all freelance invoices','The Playbook reports how often payments arrive late. It doesn’t measure the time freelancers spend following up.'],
 ['10 and 15 hours a month','Saldetto counts invoicing and follow-ups together. The excerpt doesn’t say how much time goes to chasing late payments alone.']
];
tabs.forEach((button,i)=>button.onclick=()=>{
  tabs.forEach(t=>t.setAttribute('aria-pressed',t===button));
  const [quote,source,meta]=quotes[i], [phrase,finding]=evidence[i];
  const [start,end]=quote.split(phrase);
  const mark=document.createElement('mark');mark.textContent=phrase;
  el('excerpt').replaceChildren(start,mark,end);
  el('source').textContent=source;
  el('meta').textContent=meta;
  el('position').textContent='0'+(i+1)+' / 03';
  el('finding').textContent=finding;
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
    el('excerpt').animate([{opacity:.35,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:260,easing:'ease-out'});
});
tabs[0].click();
let ribbon=byId('ribbon');
function makeField(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false});
  if(!gl)return null;
  const program=gl.createProgram();
  function shader(type,src){
    const s=gl.createShader(type);
    gl.shaderSource(s,src);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER,`#version 300 es
  precision highp float;
  uniform vec4 field,pointer;
  uniform float t,dpr,layer;
  uniform highp int pass;
  out vec4 light;
  void main(){
    int rows=int(field.w)+1;
    int id=pass==1?(gl_VertexID/2/ (rows-1))*rows+(gl_VertexID/2%(rows-1))+gl_VertexID%2:gl_VertexID;
    float i=float(id/rows)-field.z,n=float(id%rows);
    float u=i/field.z,z=n/field.w,w=field.x,h=field.y;
    float phase=t*1.04719755+layer*2.18;
    float crest=.55+.055*sin(9.*u+phase*2.)+.018*sin(28.*u-phase*3.);
    float pulse=.5+.5*cos(8.*u+phase*1.5);
    float dx=(u+.5-pointer.x)/min(.34,200./w);
    float attraction=pointer.z*exp(-dx*dx)/(1.+layer);
    float twist=attraction*(pointer.y*60.+pointer.w*22.*sin(5.*dx-t*6.));
    float x=w*(.5+u*(.62+z*z*1.15))+12.*sin(8.*z+phase+u*3.)+attraction*dx*22.;
    float a=z-crest;
    float wave=sin(u*8.8+z*5.5+phase)+.48*cos(u*13.-z*9.-phase)+.25*sin(6.*u+z*18.+phase*2.);
    float y=h*(.32+.68*z*z)+(h*(w<700.?.065:.089))*wave+twist*exp(-a*a*9.);
    if(layer>0.)y=h*(.54-.088*layer)+(y-.54*h)*(.62-.11*layer);
    gl_Position=vec4(x/w*2.-1.,1.-y/h*2.,0.,1.);
    float fade=min(1.,min(z*6.,(1.-z)*7.));
    float energy=exp(-a*a*920.)*(.25+.66*pulse+attraction*.52);
    float sharp=exp(-a*a*12.);
    float shimmer=.5+.5*sin(i*45.71+n*118.14+t*2.);
    float brightness=fade*(.07+sharp*(.08+.25*shimmer)+energy*.55);
    float radius=3.+z*3.+energy*4.+(1.-sharp)*2.;
    float alpha=layer==0.?1.:(layer==1.?.35:.2);
    float peak=abs(n-crest*field.w)<.5?1.:0.;
    light=vec4(brightness,sharp,energy,peak)*vec4(alpha,1.,alpha,alpha);
    if(pass==1)light.x=sharp>.15?fade*(.10*sharp+.22*energy)*alpha:0.;
    if(pass==2&&energy<.08)gl_Position.x=4.;
    gl_PointSize=dpr*(pass==2?40.:2.*max(radius,peak*(7.+5.*pulse)));
  }`);
  shader(gl.FRAGMENT_SHADER,`#version 300 es
  precision mediump float;
  uniform highp int pass;
  in vec4 light;
  out vec4 color;
  void main(){
    vec3 violet=vec3(.51,.36,1.);
    if(pass==1){color=vec4(vec3(.72,.63,1.)*light.x,light.x);return;}
    vec2 p=gl_PointCoord*2.-1.;
    float r=dot(p,p);
    if(r>1.)discard;
    if(pass==2){float b=.22*light.z*exp(-4.*r);color=vec4(violet*b,b);return;}
    float core=light.y>.58?exp(-55.*r):.42*exp(-5.*r);
    float b=light.x+.68*light.w;
    vec3 c=b*(vec3(.94,.9,1.)*core+violet*(.27*exp(-8.*r)+.07*(1.-r)));
    color=vec4(c,c.b);
  }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  const loc=name=>gl.getUniformLocation(program,name);
  const [field,pointer,clock,ratio,layer,pass]=['field','pointer','t','dpr','layer','pass'].map(loc);
  gl.clearColor(0,0,0,0);
  return function(w,h,t,power){
    gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(clock,t);gl.uniform1f(ratio,canvas.width/w);
    gl.uniform4f(pointer,mouse.x,Math.tanh((mouse.y/h-.56)*3)*power,power,mouse.energy);
    gl.uniform4f(field,w,h,columns,depth);
    for(let l=2;l>=0;l--){
      gl.uniform1f(layer,l);
      for(let mode=2;mode>=0;mode--){
        gl.uniform1i(pass,mode);
        gl.drawArrays(mode===1?gl.LINES:gl.POINTS,0,(2*columns+1)*(mode===1?2*depth:depth+1));
      }
    }
  };
}
let drawField;
try{drawField=makeField(ribbon)}catch(error){
  console.warn(error);const fresh=ribbon.cloneNode(false);ribbon.replaceWith(fresh);ribbon=fresh;
}
ribbon.addEventListener('webglcontextlost',event=>{event.preventDefault();cancelAnimationFrame(raf)});
ribbon.addEventListener('webglcontextrestored',()=>{drawField=makeField(ribbon);resize();sync()});
const ctx=drawField?null:ribbon.getContext('2d');
ribbon.dataset.renderer=drawField?'webgl2':'canvas';

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let width,visible=false,raf=0,last=0,time=0;
const mouse={x:.5,y:280,tx:.5,ty:280,active:false,strength:0,energy:0};

let fieldHeight=460,columns,depth;
let buffer,pixels,stamps;
function resize(){
  width=ribbon.clientWidth;fieldHeight=ribbon.clientHeight;
  const scale=drawField?Math.min(devicePixelRatio,1.65):1;
  ribbon.width=Math.round(width*scale);ribbon.height=Math.round(fieldHeight*scale);
  revision++;if(ctx&&(!worker||reduced.matches))initRaster();
  columns=Math.min(192,Math.ceil(width/(width<700?7:10)));
  depth=width<700?46:64;
  paint();
}
// Precompute compact light stamps, then accumulate into one frame buffer.
// A single putImageData avoids thousands of drawImage and path commands.
function initRaster(){
  buffer=ctx.createImageData(width,fieldHeight);
  pixels=buffer.data;
  stamps=[];
  for(let kind=0;kind<4;kind++){
    const set=[];
    for(let r=1;r<=18;r++){
      const offsets=[],values=[];
      for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
        const q=(x*x+y*y)/(r*r);
        if(q>1)continue;
        const intensity=kind===0?Math.exp(-54*q)+.27*Math.exp(-9*q)+.04*(1-q):kind===1?.55*Math.exp(-5*q):kind===2?.64*Math.exp(-5*q):Math.exp(-2*q);
        if(intensity<.012)continue;
        offsets.push((y*width+x)*4);
        values.push(intensity*255);
      }
      set[r]={off:Int32Array.from(offsets),val:Uint8Array.from(values)};
    }
    stamps.push(set);
  }
}
function dot(kind,x,y,r,alpha){
  x=Math.round(x);y=Math.round(y);r=Math.round(r);
  if(x<0||x>=width||y<0||y>=fieldHeight||alpha<.015)return;
  const {off,val}=stamps[kind][r],base=(y*width+x)*4;
  const red=kind===0?.87:.56,green=kind===0?.82:.44;
  const atEdge=x<r||x+r>=width||y<r||y+r>=fieldHeight;
  for(let i=0;i<off.length;i++){
    const n=base+off[i],v=val[i]*alpha;
    if(atEdge&&(n<0||n>=pixels.length||Math.abs(((n>>2)%width)-x)>r))continue;
    pixels[n]+=v*red;pixels[n+1]+=v*green;pixels[n+2]+=v;
  }
}
function raster(){
  const w=width,h=fieldHeight,t=reduced.matches?0:time,power=reduced.matches?0:mouse.strength;
  if(drawField){drawField(w,h,t,power);return}
  new Uint32Array(pixels.buffer).fill(0xff000000);
  const phase=t*Math.PI/3;
  const focus=mouse.x,drag=Math.tanh((mouse.y/h-.56)*3)*power;
  const span=Math.min(.34,200/w),swell=h*(w<700?.065:.089);
  for(let i=-columns;i<=columns;i++){
    const u=i/columns,dx=(u+.5-focus)/span;
    const attraction=power*Math.exp(-dx*dx);
    const twist=attraction*(drag*60+mouse.energy*22*Math.sin(5*dx-t*6));
    for(let layer=2;layer>=0;layer--){
      const k=phase+layer*2.18;
      const crest=.55+.055*Math.sin(9*u+k*2)+.018*Math.sin(28*u-k*3);
      const pulse=.5+.5*Math.cos(8*u+k*1.5);
      let oldX=-100,oldY=0;
      for(let n=0;n<=depth;n++){
        const z=n/depth;
        const x=w*(.5+u*(.62+z*z*1.15))+12*Math.sin(8*z+k+u*3)+attraction*dx*22/(1+layer);
        if(x<0||x>=w){oldX=-100;continue}
        const offset=z-crest,sq=offset*offset;
        const wave=Math.sin(u*8.8+z*5.5+k)+.48*Math.cos(u*13-z*9-k)+.25*Math.sin(6*u+z*18+k*2);
        let y=h*(.32+.68*z*z)+swell*wave+twist*Math.exp(-sq*9)/(1+layer);
        if(layer)y=h*(.54-.088*layer)+(y-.54*h)*(.62-.11*layer);
        const fade=Math.min(1,z*6,(1-z)*7)*(layer===0?1:layer===1?.35:.2);
        const energy=Math.exp(-sq*920)*(.25+.66*pulse+attraction*.52/(layer+1));
        const sharp=Math.exp(-sq*12),shimmer=.5+.5*Math.sin(i*45.71+n*118.14+t*2);
        const brightness=fade*(.07+sharp*(.08+.25*shimmer)+energy*.55);
        if(oldX>=0&&sharp>.15){
          const steps=Math.ceil(Math.max(Math.abs(x-oldX),Math.abs(y-oldY)));
          for(let p=1;p<steps;p++){
            const a=p/steps,b=Math.round(oldY+(y-oldY)*a),c=Math.round(oldX+(x-oldX)*a);
            if(b>=0&&b<h&&c<w){
              const index=(b*w+c)*4,value=fade*(21*sharp+35*energy);
              pixels[index]+=value*.7;pixels[index+1]+=value*.64;pixels[index+2]+=value;
            }
          }
        }
        dot(sharp>.58?0:1,x,y,layer?3:3+z*3+energy*4+(1-sharp)*2,brightness);
        if(energy>.08)dot(2,x,y,layer?7:16,energy*.28*fade);
        if(n===Math.round(depth*crest))dot(0,x,y,layer?6:7+5*pulse,.9*fade);
        oldX=x;oldY=y;
      }
    }
  }
  ctx.putImageData(buffer,0,0);
}
// Keep only one frame in flight. The next request always uses current input.
let worker=null,pending=false,revision=0,scrollUntil=0,previousScroll=scrollY;
function startPainter(){return; /* no blob worker: the content security policy allows only this site's scripts */
  if(drawField||!window.Worker||!window.OffscreenCanvas||!OffscreenCanvas.prototype.transferToImageBitmap)return;
  const source=[
    "let pixels,buffer,stamps,width,fieldHeight,columns,depth,time,mouse,ctx;const reduced={matches:false},drawField=null;",
    initRaster.toString(),dot.toString(),raster.toString(),
    `onmessage=({data:d})=>{
      if(!ctx||width!==d.width||fieldHeight!==d.fieldHeight){
        width=d.width;fieldHeight=d.fieldHeight;
        ctx=new OffscreenCanvas(width,fieldHeight).getContext('2d');
        initRaster();
      }
      columns=d.columns;depth=d.depth;time=d.time;mouse=d.mouse;
      raster();
      const bitmap=ctx.canvas.transferToImageBitmap();
      postMessage({bitmap,revision:d.revision},[bitmap]);
    }`
  ].join('\n');
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try{
    worker=new Worker(url);
    worker.onmessage=({data})=>{
      pending=false;
      if(data.revision===revision)ctx.drawImage(data.bitmap,0,0);
      data.bitmap.close();
    };
    worker.onerror=()=>{
      worker.terminate();worker=null;pending=false;
      ribbon.dataset.renderer='canvas';initRaster();raster();
    };
    ribbon.dataset.renderer='canvas-worker';
  }catch{worker=null}finally{URL.revokeObjectURL(url)}
}
function paint(){
  if(drawField){drawField(width,fieldHeight,reduced.matches?0:time,reduced.matches?0:mouse.strength);return}
  if(!worker||reduced.matches){raster();return}
  if(pending)return;
  pending=true;
  worker.postMessage({width,fieldHeight,columns,depth,time,mouse,revision});
}
startPainter();

function tick(now){
  const dt=(now-last)/1000;
  last=now;time+=dt;
  const ease=1-Math.exp(-dt*8);
  mouse.x+=(mouse.tx-mouse.x)*ease;
  mouse.y+=(mouse.ty-mouse.y)*ease;
  mouse.strength+=(Number(mouse.active)-mouse.strength)*(1-Math.exp(-dt*4));
  mouse.energy*=Math.exp(-dt*2.8);
  if(drawField||now>=scrollUntil)paint();
  raf=requestAnimationFrame(tick);
}
function sync(){
  cancelAnimationFrame(raf);
  if(reduced.matches){revision++;if(ctx)initRaster();paint();return}
  if(visible&&!document.hidden){last=performance.now();raf=requestAnimationFrame(tick)}
}
function release(){mouse.active=false}
on(window,'pointermove',event=>{
  if(!visible||reduced.matches)return;
  const y=event.clientY-ribbon.getBoundingClientRect().top;
  if(y>fieldHeight||event.clientY<0){release();return}
  const x=event.clientX/width;
  if(!mouse.active){mouse.x=x;mouse.y=y}
  else mouse.energy=Math.min(1,mouse.energy+Math.hypot((x-mouse.tx)*width,y-mouse.ty)/240);
  mouse.tx=x;mouse.ty=y;mouse.active=true;
},{passive:true});
on(document.documentElement,'pointerleave',release);
on(window,'pointercancel',release);
on(window,'pointerup',ev=>{if(ev.pointerType!=='mouse')release()});
on(window,'blur',release);
on(window,'scroll',release,{passive:true});
on(window,'resize',resize);
on(document,'visibilitychange',sync);
on(reduced,'change',sync);
resize();
new IO(([entry])=>{visible=entry.isIntersecting;sync()}).observe(ribbon);

// Each dot has a stable destination in all five illustrations.
const scene=el('constellation'), pen=scene.getContext('2d');
const TAU=2*Math.PI, clamp=x=>Math.max(0,Math.min(1,x)), smooth=x=>clamp(x)**2*(3-2*clamp(x));
const lerp=(a,b,f)=>a+(b-a)*f;
const polar=(r,a)=>[r*Math.cos(a),r*Math.sin(a)];
let seed=2026;
const random=()=>((seed=seed*16807%2147483647)/2147483647);
function line(points,t){
  const u=t*(points.length-1),a=Math.floor(u),b=Math.min(a+1,points.length-1);
  return points[a].map((n,i)=>lerp(n,points[b][i],u-a))
}
const points=Array.from({length:1530},(_,i)=>{
  const page=i%5,group=i%17,t=random(),j=random(),k=random(),turn=t*TAU;
  const angle=(page-2)*.23;
  const [a,b]=j<.54?line([[-53,-72],[53,-72],[53,72],[-53,72],[-53,-72]],t):[-37+t*(k>.2?74:49),-43+Math.floor(k*7)*14];
  const doc=[Math.cos(angle)*a-Math.sin(angle)*(b-158),Math.sin(angle)*a+Math.cos(angle)*(b-158)+133];
  const center=group<11?polar(149,group*TAU/11):group<16?polar(78,group*TAU/5):[0,0];
  const local=polar(9+13*Math.sqrt(j),turn);
  const cluster=[center[0]+local[0],center[1]+local[1]];
  const filter=line([[-149,-115],[149,-115],[44,10],[44,85],[-44,131],[-44,10],[-149,-115]],t);
  const screened=j<.58?filter:[(k-.5)*Math.min(260,74+2*Math.max(0,101-t*221)),t*221-101];
  const arc=polar(130+21*j,TAU*(.375+.75*t));arc[1]+=18;
  const human=j<.44?polar(54+k*9,turn):polar(124+k*10,Math.PI*(1+t));human[1]+=j<.44?-75:122;
  const positions=[doc,cluster,screened,arc,human];
  return {positions,turn,t,k,j,size:.66+random()*1.3};
});
let lastPosition=-1;
function sizeScene(){
  const ratio=Math.min(devicePixelRatio,2);
  scene.width=Math.round(scene.clientWidth*ratio);scene.height=Math.round(scene.clientHeight*ratio);lastPosition=-1;
}
function illustrate(position){
  if(!scene.width||position===lastPosition)return;
  lastPosition=position;
  const w=scene.width,h=scene.height,scale=Math.min(w,h)/465;
  pen.setTransform(scale,0,0,scale,w/2,h/2);
  pen.clearRect(-w/scale,-h/scale,2*w/scale,2*h/scale);
  const from=Math.min(3,Math.floor(position)),f=smooth((position-from-.15)/.70),pulse=Math.sin(f*Math.PI);
  // Rotating registration ticks and the outer orbit follow the scroll.
  for(let i=0;i<144;i++){
    const theta=TAU*i/144+position*.37;
    pen.beginPath();pen.moveTo(...polar(207,theta));pen.lineTo(...polar(i%6?210:217,theta));
    pen.strokeStyle=i%6?'#cfb9ff40':'#d7c1ff95';pen.lineWidth=1;pen.stroke();
  }
  pen.beginPath();pen.arc(0,0,201,-TAU/4,TAU*(position/4-.25));pen.strokeStyle='#c5a1ff8c';pen.stroke();
  const tip=polar(201,TAU*(position/4-.25));
  pen.fillStyle='#ffd38e';pen.beginPath();pen.arc(...tip,4,0,TAU);pen.fill();
  const dial=1-smooth((Math.abs(position-3)-.15)/.6);
  const batches=Array.from({length:12},()=>new Path2D());
  for(const pt of points){
    const {positions,turn,k,j,t,size}=pt,start=positions[from],end=positions[from+1];
    const x=lerp(start[0],end[0],f)+pulse*38*Math.cos(turn);
    const y=lerp(start[1],end[1],f)+pulse*38*Math.sin(turn);
    const gold=dial>.5?t>=.69&&t<.84:k>.9;
    const group=(gold?2:j>.48?1:0)*4+(dial>.5&&t>=.84?0:1+Math.floor(k*3));
    const path=batches[group];
    path.moveTo(x+size,y);path.arc(x,y,size,0,TAU);
  }
  batches.forEach((path,i)=>{
    pen.fillStyle=['#a27aff','#dac9ff','#ffcf82'][Math.floor(i/4)];
    pen.globalAlpha=[.18,.62,.77,.93][i%4];pen.fill(path);
  });
  pen.globalAlpha=dial;pen.textAlign='center';pen.fillStyle='#fcf9ff';pen.font='48px Georgia';pen.fillText('69–84',0,22);
  pen.font='14px Arial';pen.fillStyle='#f7ce89';pen.fillText('OUT OF 100',0,52);
  pen.globalAlpha=1;
}
const select=s=>[...root.querySelectorAll(s)];
const stages=select('.lp-flow article'), closing=root.querySelector('.lp-closing'),sample=el('sample');
const orbit=closing.querySelector('.lp-orbit'),dawn=orbit.querySelector('.lp-dawn');
{
  let grid='';
  for(let i=1;i<20;i++){
    const d=i*i*.52;
    grid+='M0 '+(173+d*.55)+' Q700 '+(-37+d*1.45)+' 1400 '+(173+d*.55);
  }
  for(let i=-48;i<=48;i++){
    const x=i*15;
    grid+='M'+(700+x)+' 66 q'+(x*.12)+' 70 '+(x*.65)+' 162';
  }
  el('mesh').setAttribute('d',grid);
  let seed=71;
  const random=()=>((seed=seed*16807%2147483647)/2147483647);
  closing.querySelector('.lp-stars').innerHTML=[0,1].map(()=>'<g fill="#d8c7ff">'+Array.from({length:120},()=>{
    const x=random()*1400,y=random()*600;
    return Math.abs(x-700)<400&&y<390?'':'<circle cx="'+x+'" cy="'+y+'" r="'+(.35+random()**4*1.25)+'"/>';
  }).join('')+'</g>').join('');
  // The glow at the horizon stays where it is (owner's change, 2026-12-25): it no longer follows the pointer or the buttons.
  const signature=root.querySelector('.lp-signature');
  signature.addEventListener('pointermove',e=>{
    if(reduced.matches)return;
    const b=signature.getBoundingClientRect();
    el('sheen').setAttribute('cx',(e.clientX-b.left)/b.width);
    el('sheen').setAttribute('cy',(e.clientY-b.top)/b.height/2.2);
  });
  signature.addEventListener('pointerleave',()=>{el('sheen').setAttribute('cx',.5);el('sheen').setAttribute('cy',0.2273)});
}
const targets=select('.lp-sample,.lp-mode,.lp-wide>div,.lp-paper,.lp-block>h2,.lp-block>.lp-label,.lp-details details,.lp-closing .lp-wrap,.lp-foot>div,footer>small');
const meters=select('.lp-meter');
const items=[...targets,...meters];
const smallHeight=matchMedia('(max-height:440px)');
let frame=0,dirty=true,layout=[],stageCenters=[],closeTop=0,pageHeight=0;
function measure(){
  dirty=false;
  const yOf=node=>{let y=0;for(let p=node;p;p=p.offsetParent)y+=p.offsetTop;return y};
  layout=items.map(node=>({node,y:yOf(node),height:node.offsetHeight}));
  stageCenters=stages.map(node=>yOf(node)+node.offsetHeight/2);
  closeTop=yOf(closing);pageHeight=document.documentElement.scrollHeight;
}
function invalidate(){dirty=true;requestScroll()}
function renderScroll(){
  frame=0;
  const height=innerHeight, mobile=innerWidth<=760,disabled=reduced.matches||smallHeight.matches;
  if(dirty)measure();
  const scroll=scrollY;
  if(Math.abs(scroll-previousScroll)>6)scrollUntil=performance.now()+95;
  previousScroll=scroll;
  const endBoost=smooth(1-(pageHeight-scroll-height)/200);
  const centers=stageCenters.map(y=>y-scroll);
  const closeY=closeTop-scroll;
  if(disabled){
    for(const node of [...items,...stages,orbit,ribbon,el('excerpt')])node.removeAttribute('style');
    stages.forEach(n=>n.firstElementChild.style.removeProperty("color"));
    return;
  }
  const anchor=height*(mobile?.61:.5);
  let position=0;
  for(let i=1;i<centers.length;i++)position+=clamp((anchor-centers[i-1])/(centers[i]-centers[i-1]));
  if(centers[0]<height*1.4&&centers[4]>-height*.4){illustrate(position);
  stages.forEach((node,i)=>{
    const intensity=smooth(1-Math.abs(i-position)*.85);
    node.style.opacity=.74+.26*intensity;
    node.style.setProperty('--dot',intensity>.5?'#ffce86':position>i?'#bb99ff':'#514566');
    node.style.setProperty('--fill',clamp(i===0?position*2:i===4?(position-3.5)*2:position-i+.5)*100+'%');
    node.firstElementChild.style.color=intensity>.5?'#f5ce90':'#efe7ff';
  });
  }
  for(const rect of layout){
    const node=rect.node,top=rect.y-scroll;
    rect.bottom=top+rect.height;
    if(rect.bottom< -80||top>height+80)continue;
    if(node.dataset.handoff)continue; // placed by the stack hand-off below
    if(node.matches('.lp-mode,.lp-sample,.lp-lab,.lp-paper')){
      // Both edges have a full approach path. The middle stays flat for reading.
      const range=Math.min(height*.62,rect.height*.88+height*.22);
      const down=1-smooth((height-top)/range),up=1-smooth(rect.bottom/range);
      const edge=Math.max(up,down),direction=down-up;
      const side=node.matches('.lp-mode')?(node===node.parentElement.firstElementChild?-1:1):0;
      const distance=mobile?22:Math.min(110,innerWidth*.085);
      const shift=side*edge*distance;
      const pitch=direction*(side?10:20),yaw=-side*direction*24,roll=side*direction*4;
      const st=node.style;
      st.transform=edge<.001?'none':'perspective(1250px) translate3d('+shift+'px,'+(direction*36)+'px,0) rotateX('+pitch+'deg) rotateY('+yaw+'deg) rotateZ('+roll+'deg) scale('+(1-edge*.135)+')';
      st.opacity=1-edge*.56;

      if(node.matches('.lp-paper'))el('excerpt').style.setProperty('--mark',100*(1-edge)+'%');
      continue;
    }
    const p=Math.max(endBoost,smooth((height-top)/Math.min(height*.37,335)));
    const q=smooth(rect.bottom/(height*.19));
    const v=Math.min(p,q),amount=1-v;
    if(node.matches('.lp-meter')){node.style.setProperty('--sweep',(p*145-40)+'%');continue}
    if(node.matches('details')){node.style.setProperty('--rule',p);continue}
    node.style.transform=v===1?'none':'translateY('+((p<q?1:-1)*amount*22)+'px)';
    node.style.opacity=.4+.6*v;
  }
  // The horizon and its glow do not move with the scroll either.
  if(visible||scroll<1200)ribbon.style.transform='translateY('+Math.min(48,scrollY*.09)+'px)';
}
function requestScroll(){if(dead)return;if(!frame)frame=requestAnimationFrame(renderScroll)}
on(window,'scroll',requestScroll,{passive:true});
new RO(()=>{sizeScene();requestScroll()}).observe(scene);
on(window,'resize',invalidate);
new RO(invalidate).observe(document.body);
document.fonts.ready.then(invalidate);
on(reduced,'change',requestScroll);
on(document,'toggle',invalidate,true);
sizeScene();renderScroll();

off.push(()=>{cancelAnimationFrame(raf);cancelAnimationFrame(frame)});

(() => {
const stack=byId('stack'),assembly=stack.querySelector('.lp-assembly');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
// Five layers, bottom to top: the steps of a review, each named on hover.
const WORDS=['Sources','Evidence','Checks','Score','Decision'];
for(let level=-2;level<=2;level++){
  const slab=document.createElement('span');slab.className='lp-slab';slab.style.setProperty('--level',level);
  for(let depth=18;depth>0;depth--){
    const slice=document.createElement('i');slice.style.setProperty('--depth',-depth+'px');slab.append(slice);
  }
  const face=document.createElement('span');face.className='lp-face';
  // Corner markers let the labels find each layer's outer edge on screen as the stack turns.
  face.insertAdjacentHTML('beforeend','<b class="lp-anchor" style="left:4%;top:4%"></b><b class="lp-anchor" style="left:96%;top:4%"></b><b class="lp-anchor" style="left:96%;top:96%"></b><b class="lp-anchor" style="left:4%;top:96%"></b>');
  if(level===2)face.insertAdjacentHTML('afterbegin','<span class="lp-stamp"><svg viewBox="0 0 100 100"><path d="M14 48L41 78L85 20" stroke="#e4d9ff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></span>');
  slab.append(face);assembly.append(slab)
}
const discs=Array.from(assembly.children).slice(0,4); // every layer but the top one turns
const faces=[...assembly.querySelectorAll('.lp-face')];
const slabs=[...assembly.children]; // bottom to top
// ---- Scroll hand-off (owner's design, 2026-12-25).
// The layers live in a fixed dock that starts exactly over the hero stack. Scrolling out of the hero, the dock glides to the lower left
// (desktop) or shrinks into the lower right corner (phones). Each of the five sections below the hero then takes one layer, top layer
// first: the layer leaves the dock as a plate, tilts flat while it flies, grows into the section's frame and fades as the section appears.
// Everything follows the scroll position, so scrolling back up reverses it. Reduced motion and very short screens get none of this.
const dock=document.createElement('div');dock.className='lp-dock';dock.setAttribute('aria-hidden','true');
const plateLayer=document.createElement('div');plateLayer.className='lp-plates';plateLayer.setAttribute('aria-hidden','true');
const plates=[0,1,2,3,4].map(()=>{const p=document.createElement('div');p.className='lp-plate';plateLayer.append(p);return p});
dock.append(assembly);root.append(dock,plateLayer);
const handTargets=[root.querySelector('.lp-sample'),...root.querySelectorAll('.lp-mode'),root.querySelector('#how>div:first-child'),root.querySelector('#how>.lp-lab')];
const STAGGER=[0,0,.08,0,.08]; // the second card of a pair follows its neighbour a little later
handTargets.forEach(n=>{n.dataset.handoff='1'});
const shortScreen=matchMedia('(max-height:440px)'),narrow=matchMedia('(max-width:760px)');
const cl=v=>Math.max(0,Math.min(1,v)),mix=(a,b,f)=>a+(b-a)*f,ease=v=>v<.5?2*v*v:1-Math.pow(-2*v+2,2)/2;
let away=false,heroVisible=false,dockBusy=true,travelFrame=0;
const handoffOn=()=>!reducedMotion.matches&&!shortScreen.matches;
function travel(){
  travelFrame=0;
  const s=stack.getBoundingClientRect(),vw=innerWidth,vh=innerHeight,on=handoffOn();
  const cs=getComputedStyle(stack);
  dock.style.setProperty('--size',cs.getPropertyValue('--size'));dock.style.setProperty('--step',cs.getPropertyValue('--step'));
  dock.style.width=s.width+'px';dock.style.height=s.height+'px';
  // where the dock rests: lower left in the page margin when there is room, else just inside the left edge; lower right on phones
  let D,rx,ry;
  if(narrow.matches){D=64;rx=vw-D-14;ry=vh-D-18}
  else{D=128;const gutter=(vw-Math.min(1140,vw*.89))/2;rx=gutter>=D+28?gutter-D-14:14;ry=vh-D-22}
  const k=D/Math.max(1,s.height);
  // the glide completes when the hero stack's middle reaches the top fifth of the screen
  const t=on?ease(cl(scrollY/Math.max(1,s.top+scrollY+s.height*.5-vh*.2))):0;
  dock.style.transform='translate3d('+mix(s.left,rx+D/2-s.width*k/2,t).toFixed(1)+'px,'+mix(s.top,ry+D/2-s.height*k/2,t).toFixed(1)+'px,0) scale('+mix(1,k,t).toFixed(4)+')';
  const nowAway=t>.02;
  if(nowAway!==away){away=nowAway;setWant(0)}
  let visible=0;
  handTargets.forEach((node,i)=>{
    const slab=slabs[4-i],plate=plates[i];
    if(!on){slab.style.visibility='';plate.style.opacity='0';node.style.opacity='';node.style.transform='';visible++;return}
    const r=node.getBoundingClientRect();
    const p=cl((vh*(.92-STAGGER[i])-r.top)/(vh*.42));
    slab.style.visibility=p>0?'hidden':'';if(p<=0)visible++;
    node.style.opacity=cl((p-.62)/.38).toFixed(3);node.style.transform='none';
    if(p<=0||p>=1){plate.style.opacity='0';return}
    const e=ease(p),f=slab.querySelector('.lp-face'),b=f.getBoundingClientRect();
    const w0=f.offsetWidth*mix(1,k,t),cx=mix((b.left+b.right)/2,r.left+r.width/2,e),cy=mix((b.top+b.bottom)/2,r.top+r.height/2,e);
    const w=mix(w0,r.width,e),h=mix(w0,r.height,e);
    plate.style.width=w.toFixed(1)+'px';plate.style.height=h.toFixed(1)+'px';
    plate.style.transform='translate3d('+(cx-w/2).toFixed(1)+'px,'+(cy-h/2).toFixed(1)+'px,0) perspective(1400px) rotateX('+(58*(1-e)).toFixed(2)+'deg) rotateZ('+(37*(1-e)).toFixed(2)+'deg)';
    plate.style.opacity=(p<.8?1:1-(p-.8)/.2).toFixed(3);
  });
  // keep the stack animating while the hero shows it or the dock still holds a layer
  const busy=heroVisible||(on&&visible>0&&away);
  if(busy!==dockBusy){dockBusy=busy;active=busy;refresh()}
}
function requestTravel(){if(!travelFrame)travelFrame=requestAnimationFrame(travel)}
on(window,'scroll',requestTravel,{passive:true});on(window,'resize',requestTravel);
on(shortScreen,'change',requestTravel);on(narrow,'change',requestTravel);
off.push(()=>cancelAnimationFrame(travelFrame));
const labels=document.createElement('ol');labels.className='lp-layer-labels';labels.setAttribute('aria-hidden','true');
const tags=WORDS.map(w=>{const li=document.createElement('li');li.innerHTML='<span>'+w+'</span>';labels.append(li);return li});
const leads=document.createElementNS('http://www.w3.org/2000/svg','svg');leads.setAttribute('class','lp-layer-leads');leads.setAttribute('aria-hidden','true');
const lines=WORDS.map(()=>{const l=document.createElementNS('http://www.w3.org/2000/svg','path');leads.append(l);return l});
stack.append(leads,labels);
stack.setAttribute('aria-label','Five evidence layers, bottom to top: '+WORDS.join(', ')+'. Press to spread them.');
const noHover=matchMedia('(hover: none)');
let reveal=noHover.matches?1:0,want=reveal;
stack.classList.toggle('lp-labelled',want>0);
function setWant(v){want=away?0:noHover.matches?1:v;stack.classList.toggle('lp-labelled',want>0);if(reducedMotion.matches){reveal=want;paint()}}
on(noHover,'change',()=>setWant(0));
stack.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')setWant(1)});
stack.addEventListener('pointerleave',()=>{if(!drag)setWant(0)});
stack.addEventListener('focus',()=>setWant(1));
stack.addEventListener('blur',()=>setWant(0));
// Labels in one column to the right of the stack, in layer order (Decision at the top), at least GAP apart. A leader runs from each
// layer's outermost corner to its label, so it always touches its own layer however the stack is turned.
const GAP=28;
function place(){
  labels.style.opacity=leads.style.opacity=reveal.toFixed(3);
  if(reveal<.01)return;
  const s=stack.getBoundingClientRect();
  const tips=faces.map(f=>{let best=null;for(const a of f.querySelectorAll('.lp-anchor')){const r=a.getBoundingClientRect();if(!best||r.left>best.left)best=r}return{x:best.left-s.left,y:best.top-s.top}});
  const mids=faces.map(f=>{const r=f.getBoundingClientRect();return (r.top+r.bottom)/2-s.top});
  const col=Math.max(...tips.map(t=>t.x))+26;
  // top layer first: each label at its layer's centre height, pushed down if it would crowd the one above
  const ys=[];for(let i=faces.length-1;i>=0;i--){const above=ys.length?ys[ys.length-1]:-Infinity;ys.push(Math.max(mids[i],above+GAP))}
  ys.reverse();
  leads.setAttribute('viewBox','0 0 '+s.width+' '+s.height);
  tags.forEach((li,i)=>{const y=ys[i],t=tips[i];li.style.transform='translate('+col.toFixed(1)+'px,'+y.toFixed(1)+'px)';
    lines[i].setAttribute('d','M'+t.x.toFixed(1)+' '+t.y.toFixed(1)+'L'+(col-14).toFixed(1)+' '+y.toFixed(1)+'H'+(col-4).toFixed(1))});
}
let x=0,y=0,tx=0,ty=0,active=false,request=0,lastTime=0,clock=0,turnClock=0;
let drag=null,spin=0,pitch=0,suppressClick=false;
const wrap=a=>a-360*Math.round(a/360);
function paint(){
  dock.classList.toggle('lp-hovered',!away&&(stack.matches(':hover')||stack.matches(':focus-visible')));
  dock.classList.toggle('lp-labelled',stack.classList.contains('lp-labelled'));
  dock.classList.toggle('lp-pressed',stack.getAttribute('aria-pressed')==='true');
  const lift=6*Math.sin(clock*1.06);
  const room=stack.clientWidth*.13*reveal;
  assembly.style.transform='translateX('+(-room).toFixed(1)+'px) translateY('+lift+'px) rotateX('+pitch+'deg) rotateY('+(x*17)+'deg) rotateX('+(58+y*11+2.2*Math.sin(clock*.85))+'deg) rotateZ('+(37+Math.sin(clock*.67)*8+x*14+spin)+'deg)';
  // A rolling sequence of quarter turns, starting with the bottom plate.
  discs.forEach((disc,i)=>{
    const phase=Math.max(0,turnClock-i*.68)/5.4;
    const progress=Math.min(1,(phase%1)*2.1);
    const angle=(Math.floor(phase)+progress*progress*(3-2*progress))*90;
    const a=i%2===1?-angle:angle;
    disc.style.rotate=(a+(Math.round(a/90)*90-a)*reveal).toFixed(3)+'deg';
  });
  place();
}
function move(t){
  const dt=Math.min(.06,(t-lastTime)/1000);lastTime=t;
  if(!drag){
    clock+=dt;
    if(want===0)turnClock+=dt;
    const follow=1-Math.exp(-dt*8);
    x+=(tx-x)*follow;y+=(ty-y)*follow;
    spin*=1-follow;pitch*=1-follow;
    if(Math.abs(spin)<.01)spin=0;
    if(Math.abs(pitch)<.01)pitch=0;
    reveal+=(want-reveal)*(1-Math.exp(-dt*7));if(Math.abs(want-reveal)<.002)reveal=want;
    paint();travel();
  }
  request=requestAnimationFrame(move);
}
function refresh(){
  cancelAnimationFrame(request);
  if(reducedMotion.matches){clock=x=y=spin=pitch=0;paint();return}
  if(active&&!document.hidden){lastTime=performance.now();request=requestAnimationFrame(move)}
}
stack.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||drag)return;
  suppressClick=false;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:spin,tilt:pitch,scale:360/Math.min(320,assembly.offsetWidth*1.2)};
  stack.setPointerCapture(e.pointerId);
  stack.classList.add('lp-held');
});
stack.addEventListener('pointermove',e=>{
  if(drag){
    if(drag.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!suppressClick&&Math.hypot(dx,dy)<5)return;
    suppressClick=true;
    spin=drag.start+dx*drag.scale;
    pitch=drag.tilt-dy*drag.scale;
    paint();
    return;
  }
  if(e.pointerType==='touch')return;
  const b=stack.getBoundingClientRect();
  tx=(e.clientX-b.left)*2/b.width-1;ty=1-(e.clientY-b.top)*2/b.height;
});
function finish(e){
  if(!drag||e.pointerId!=null&&e.pointerId!==drag.id)return;
  drag=null;
  stack.classList.remove('lp-held');
  spin=wrap(spin);pitch=wrap(pitch);
  tx=ty=0;
  if(reducedMotion.matches)refresh();
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])stack.addEventListener(event,finish);
on(window,'blur',finish);
stack.addEventListener('pointerleave',()=>{tx=ty=0});
stack.addEventListener('click',e=>{
  if(suppressClick&&e.detail!==0){suppressClick=false;return}
  stack.setAttribute('aria-pressed',stack.getAttribute('aria-pressed')!=='true');
});
new IO(([entry])=>{heroVisible=entry.isIntersecting;travel()}).observe(stack);
travel();
on(document,'visibilitychange',refresh);on(reducedMotion,'change',refresh);
on(document,'click',event=>{if(!event.target.closest('header'))menu(false)});

off.push(() => cancelAnimationFrame(request));
})();
(() => {
const shape='M0 175C0 73 76 0 176 0H195Q207 0 198 11Q153 61 141 119H224Q303 119 303 196V241H190Q148 241 148 284V417H88Q0 417 0 329Z';
const host=byId('particles'),canvas=host.querySelector('canvas');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let visible=false,frame=0,clock=0,last=0,spin=0,pitch=0,drag=null,moved=false,draw;
let seed=57;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
function cloud(){
  const pts=[],mask=document.createElement('canvas').getContext('2d'),shape2D=new Path2D(shape);
  const outline=document.createElementNS('http://www.w3.org/2000/svg','path');
  outline.setAttribute('d',shape);
  const length=outline.getTotalLength();
  // The same outline forms each face, the two rims and the connecting walls.
  function pair(x,y,z,light){
    for(let side of [1,-1])pts.push(side*(x-226)/365,side*(294-y)/365,z/365,side,light,rand());
  }
  for(let i=0;i<10800;i++){
    const x=rand()*304,y=rand()*417;
    if(mask.isPointInPath(shape2D,x,y))pair(x,y,rand()<.5?48:-48,.46+rand()*.54);
  }
  for(let i=0;i<1300;i++){
    const p=outline.getPointAtLength(length*i/1300);
    pair(p.x,p.y,48,1.22);pair(p.x,p.y,-48,.72);
    for(let j=0;j<3;j++)pair(p.x,p.y,rand()*96-48,.5+rand()*.31);
  }
  return new Float32Array(pts);
}
function software(){
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const pts=cloud(),colors=['#e2e3ff','#b178ff','#8050ff'];
  let then=-100;
  return (t,yaw,tilt,progress)=>{
    if(!drag&&!reduce.matches&&t>then&&t-then<.031)return;
    then=t;
    const n=canvas.width,c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(tilt),b=Math.sin(tilt);
    const lift=.021*Math.sin(t*1.32)+.042;
    ctx.clearRect(0,0,n,n);
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<pts.length;i+=6){
      let x=pts[i],y=pts[i+1],z=pts[i+2];
      const r=pts[i+5],v=Math.min(1,Math.max(0,progress*2.45-r*1.45)),spread=1-v*v*(3-2*v);
      if(spread>0){
        const angle=r*467+spread*2.4,d=spread*(.45+1.4*r);
        x+=Math.sin(angle)*d;y+=Math.cos(angle)*d;z+=Math.sin(123*r)*d;
      }
      const u=x*c-z*s,h=x*s+z*c,w=y*a-h*b+lift,depth=y*b+h*a;
      const k=n*.47/(1-.24*depth);
      const fade=spread>0?Math.min(1,Math.max(0,(1-Math.max(Math.abs(u),Math.abs(w))*k*2/n)*7)):1;
      if(!fade)continue;
      const size=Math.max(.95,n/465*(.85+1.02*r+.35*depth));
      const shimmer=Math.max(0,Math.cos(u*2.8+w*1.9-t*1.65));
      ctx.fillStyle=colors[pts[i+3]>0?0:r>.47?1:2];
      ctx.globalAlpha=fade*Math.min(1,pts[i+4]*(.53+.34*depth+.14*Math.sin(3*t+r*173)+.32*shimmer**8)*(1-.76*spread));
      ctx.fillRect(n*.5+u*k,n*.5-w*k,size,size);
    }
  };
}
function renderer(){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false});
  if(!gl)return software();
  const program=gl.createProgram();
  function stage(type,src){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  stage(gl.VERTEX_SHADER,`
  attribute vec3 point,info;
  uniform vec4 motion;
  uniform float scale;
  varying vec3 color;
  varying float intensity;
  mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  void main(){
    float t=motion.x,r=info.z,progress=motion.w;
    vec3 pos=point;
    float spread=1.-smoothstep(0.,1.,progress*2.45-r*1.45);
    float a=r*467.+spread*2.4;
    pos+=spread*vec3(sin(a),cos(a),sin(123.*r))*(.45+1.4*r);
    pos.xz=rot(motion.y)*pos.xz;
    pos.yz=rot(motion.z)*pos.yz;
    pos.y+=.021*sin(t*1.32)+.042;
    gl_Position=vec4(pos.xy*(.94/(1.-.24*pos.z)),0.,1.);
    gl_PointSize=max(1.,scale*(1.55+1.35*r+.6*pos.z));
    float sweep=pow(max(0.,cos(pos.x*2.8+pos.y*1.9-t*1.65)),8.);
    float fade=spread>0.?clamp((1.-max(abs(gl_Position.x),abs(gl_Position.y)))*7.,0.,1.):1.;
    intensity=fade*info.y*(.62+.47*pos.z+.18*sin(3.*t+r*173.)+.37*sweep)*(1.-.76*spread);
    color=info.x>0.?vec3(.82,.84,1.):mix(vec3(.33,.09,1.),vec3(.78,.48,1.),.49+.43*pos.y+.24*sweep);
  }`);
  stage(gl.FRAGMENT_SHADER,`
  precision mediump float;
  varying vec3 color;
  varying float intensity;
  void main(){
    float d=length(gl_PointCoord-.5);
    float f=(1.-smoothstep(.05,.49,d))*intensity;
    gl_FragColor=vec4(color*f,f);
  }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const pts=cloud();
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,pts,gl.STATIC_DRAW);
  ['point','info'].forEach((name,i)=>{
    const attr=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,3,gl.FLOAT,false,24,i*12);
  });
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  const motion=gl.getUniformLocation(program,'motion'),scale=gl.getUniformLocation(program,'scale');
  return (time,yaw,tilt,progress)=>{
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(scale,canvas.width/465);
    gl.uniform4f(motion,time,yaw,tilt,progress);
    gl.drawArrays(gl.POINTS,0,pts.length/6);
  };
}
// Sample once per frame when the viewport moves. Both renderers use this
// same reversible progress. Only an explicit replay uses an elapsed time.
let progress=0,dirty=true,replay=false;
function measureFormation(){
  const box=host.getBoundingClientRect(),h=innerHeight;
  const start=h-Math.min(box.height*.26,h*.22);
  const end=Math.max(.09*h,Math.min(.31*h,(h-box.height)*.55));
  progress=Math.min(1,Math.max(0,(start-box.top)/(start-end)));
  dirty=false;
}
function invalidateFormation(){
  dirty=true;
  replay=false;
  if(visible&&!frame&&draw&&!document.hidden)start();
}
on(window,'scroll',invalidateFormation,{passive:true});
on(window,'resize',invalidateFormation);
new RO(invalidateFormation).observe(document.body);
function paint(){
  if(dirty)measureFormation();
  if(clock>=1.55)replay=false;
  const amount=replay?progress*Math.min(1,clock/1.55):progress;
  const t=reduce.matches?0:clock;
  draw(t,spin+.32*Math.sin(t*.74),pitch+.17*Math.sin(t*.94+.55),reduce.matches?1:amount);
}
function tick(now){
  frame=0;
  if(!visible||document.hidden||!draw)return;
  const dt=Math.min(.15,(now-last)/1000);last=now;
  if(!drag){
    clock+=dt;
    spin*=Math.exp(-6*dt);pitch*=Math.exp(-6*dt);
  }
  paint();
  if(!reduce.matches&&!drag)frame=requestAnimationFrame(tick);
}
function start(){
  cancelAnimationFrame(frame);last=performance.now();
  if(visible&&!document.hidden&&draw)frame=requestAnimationFrame(tick);
}
function init(){
  try{draw=renderer()}catch(error){console.warn(error);draw=null}
  host.classList.toggle('lp-ready',!!draw);host.disabled=!draw;
  if(draw)start();
}
new RO(()=>{
  const n=Math.round(host.clientWidth*Math.min(2,devicePixelRatio));
  if(n!==canvas.width){canvas.width=canvas.height=n;start()}
}).observe(host);
new IO(([e])=>{
  dirty=true;visible=e.isIntersecting;
  if(visible&&!draw)init();else start();
},{threshold:.15}).observe(host);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;host.classList.remove('lp-ready');start()});
canvas.addEventListener('webglcontextrestored',init);
on(document,'visibilitychange',start);on(reduce,'change',start);
host.addEventListener('pointerdown',e=>{
  if(!draw||drag||!e.isPrimary||e.button!==0)return;
  moved=false;clock=Math.max(clock,1.6);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,s:spin,p:pitch,k:8/host.clientWidth};
  host.setPointerCapture(e.pointerId);
});
host.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||!draw)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!moved&&Math.hypot(dx,dy)<4)return;
  moved=true;spin=drag.s-dx*drag.k;pitch=drag.p+dy*drag.k;paint();
});
const shortest=a=>Math.atan2(Math.sin(a),Math.cos(a));
function release(e){
  if(!drag||e.pointerId!=null&&drag.id!==e.pointerId)return;
  drag=null;spin=reduce.matches?0:shortest(spin);pitch=reduce.matches?0:shortest(pitch);start();
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(name,release);
on(window,'blur',release);
host.addEventListener('click',e=>{
  if(e.detail&&moved)return;
  replay=!reduce.matches;clock=spin=pitch=0;start();
});
host.addEventListener('keydown',e=>{
  if(!e.key.startsWith('Arrow')||!draw)return;
  e.preventDefault();clock=Math.max(clock,1.6);
  spin+=e.key==='ArrowLeft'?.6:e.key==='ArrowRight'?-.6:0;
  pitch+=e.key==='ArrowUp'?-.6:e.key==='ArrowDown'?.6:0;
  paint();
});

off.push(() => cancelAnimationFrame(frame));
})();
// The owner's split View sample button (ui/dist/sample-switch.js): Innovator sample or Live Lab.
(() => {
 const box=root.querySelector('.lp-sample-switch'),header=box.closest('header'),nav=header.querySelector('nav'),brand=header.querySelector('.lp-brand'),trigger=box.querySelector('button'),choices=box.querySelector('.lp-sample-pair'),links=[...choices.querySelectorAll('a')];
 let timer,preview,active=false,inside=false;
 function fit(){
  const shown=nav.offsetWidth>0&&getComputedStyle(nav).position!=='absolute';
  const edge=(shown?nav:brand).getBoundingClientRect().right;
  const room=Math.floor(box.getBoundingClientRect().right-edge-10);
  const width=Math.min(shown?216:188,Math.max(box.offsetWidth,room));
  box.style.setProperty('--pair-width',width+'px');
  box.classList.toggle('lp-compact',width<204);
  box.classList.toggle('lp-tiny',width<145);
  links[0].querySelector('span').textContent=width<145?'Sample':'Innovator';
 }
 function set(on,focus=false){
  clearTimeout(timer);clearTimeout(preview);
  if(on){header.querySelector('#menu[aria-expanded=true]')?.click();fit()}
  active=on;trigger.tabIndex=on?-1:0;
  header.classList.toggle('lp-choosing',on);
  trigger.setAttribute('aria-expanded',String(on));
  choices.inert=!on;
  if(on&&focus)links[0].focus({preventScroll:true});
 }
 function later(){clearTimeout(timer);timer=setTimeout(()=>{if(!inside&&!box.contains(document.activeElement))set(false)},160)}
 box.addEventListener('pointerenter',e=>{
  if(e.pointerType==='mouse'){inside=true;set(true)}
 });
 box.addEventListener('pointerleave',e=>{
  if(e.pointerType==='mouse'){inside=false;later()}
 });
 trigger.onclick=e=>set(true,e.detail===0);
 box.addEventListener('focusout',()=>setTimeout(()=>{if(!box.contains(document.activeElement)&&!inside)set(false)},0));
 box.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','ArrowDown'].includes(e.key)){
   e.preventDefault();set(true);links[e.key==='ArrowRight'?1:0].focus()
  }
 });
 on(document,'keydown',e=>{
  if(e.key==='Escape'&&active){const focused=box.contains(document.activeElement);set(false);if(focused)trigger.focus({preventScroll:true})}
 });
 on(document,'pointerdown',e=>{if(!box.contains(e.target))set(false)},true);
 on(window,'pageshow',e=>{if(e.persisted)set(false)});
 on(window,'resize',fit);document.fonts.ready.then(fit);fit();
 if(location.hash==='#preview-samples'){
  preview=setTimeout(()=>{if(!inside&&!active&&!document.activeElement.closest('header'))set(true)},750);
 }

})();
return function unmount() { dead = true; off.forEach((f) => f()); observers.forEach((o) => o.disconnect()); };
},
/** The particle logo alone. root must hold <button id="particles"> with an <img> and a <canvas>, inside an element with class lp. */
mountParticles: function (root) {
const off = [];
const observers = [];
const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); off.push(() => target.removeEventListener(type, fn, options)); };
const byId = (id) => root.querySelector('#' + id);
class IO extends IntersectionObserver { constructor(cb, o) { super(cb, o); observers.push(this); } }
class RO extends ResizeObserver { constructor(cb) { super(cb); observers.push(this); } }
(() => {
const shape='M0 175C0 73 76 0 176 0H195Q207 0 198 11Q153 61 141 119H224Q303 119 303 196V241H190Q148 241 148 284V417H88Q0 417 0 329Z';
const host=byId('particles'),canvas=host.querySelector('canvas');
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let visible=false,frame=0,clock=0,last=0,spin=0,pitch=0,drag=null,moved=false,draw;
let seed=57;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
function cloud(){
  const pts=[],mask=document.createElement('canvas').getContext('2d'),shape2D=new Path2D(shape);
  const outline=document.createElementNS('http://www.w3.org/2000/svg','path');
  outline.setAttribute('d',shape);
  const length=outline.getTotalLength();
  // The same outline forms each face, the two rims and the connecting walls.
  function pair(x,y,z,light){
    for(let side of [1,-1])pts.push(side*(x-226)/365,side*(294-y)/365,z/365,side,light,rand());
  }
  for(let i=0;i<10800;i++){
    const x=rand()*304,y=rand()*417;
    if(mask.isPointInPath(shape2D,x,y))pair(x,y,rand()<.5?48:-48,.46+rand()*.54);
  }
  for(let i=0;i<1300;i++){
    const p=outline.getPointAtLength(length*i/1300);
    pair(p.x,p.y,48,1.22);pair(p.x,p.y,-48,.72);
    for(let j=0;j<3;j++)pair(p.x,p.y,rand()*96-48,.5+rand()*.31);
  }
  return new Float32Array(pts);
}
function software(){
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const pts=cloud(),colors=['#e2e3ff','#b178ff','#8050ff'];
  let then=-100;
  return (t,yaw,tilt,progress)=>{
    if(!drag&&!reduce.matches&&t>then&&t-then<.031)return;
    then=t;
    const n=canvas.width,c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(tilt),b=Math.sin(tilt);
    const lift=.021*Math.sin(t*1.32)+.042;
    ctx.clearRect(0,0,n,n);
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<pts.length;i+=6){
      let x=pts[i],y=pts[i+1],z=pts[i+2];
      const r=pts[i+5],v=Math.min(1,Math.max(0,progress*2.45-r*1.45)),spread=1-v*v*(3-2*v);
      if(spread>0){
        const angle=r*467+spread*2.4,d=spread*(.45+1.4*r);
        x+=Math.sin(angle)*d;y+=Math.cos(angle)*d;z+=Math.sin(123*r)*d;
      }
      const u=x*c-z*s,h=x*s+z*c,w=y*a-h*b+lift,depth=y*b+h*a;
      const k=n*.47/(1-.24*depth);
      const fade=spread>0?Math.min(1,Math.max(0,(1-Math.max(Math.abs(u),Math.abs(w))*k*2/n)*7)):1;
      if(!fade)continue;
      const size=Math.max(.95,n/465*(.85+1.02*r+.35*depth));
      const shimmer=Math.max(0,Math.cos(u*2.8+w*1.9-t*1.65));
      ctx.fillStyle=colors[pts[i+3]>0?0:r>.47?1:2];
      ctx.globalAlpha=fade*Math.min(1,pts[i+4]*(.53+.34*depth+.14*Math.sin(3*t+r*173)+.32*shimmer**8)*(1-.76*spread));
      ctx.fillRect(n*.5+u*k,n*.5-w*k,size,size);
    }
  };
}
function renderer(){
  const gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false});
  if(!gl)return software();
  const program=gl.createProgram();
  function stage(type,src){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  stage(gl.VERTEX_SHADER,`
  attribute vec3 point,info;
  uniform vec4 motion;
  uniform float scale;
  varying vec3 color;
  varying float intensity;
  mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
  void main(){
    float t=motion.x,r=info.z,progress=motion.w;
    vec3 pos=point;
    float spread=1.-smoothstep(0.,1.,progress*2.45-r*1.45);
    float a=r*467.+spread*2.4;
    pos+=spread*vec3(sin(a),cos(a),sin(123.*r))*(.45+1.4*r);
    pos.xz=rot(motion.y)*pos.xz;
    pos.yz=rot(motion.z)*pos.yz;
    pos.y+=.021*sin(t*1.32)+.042;
    gl_Position=vec4(pos.xy*(.94/(1.-.24*pos.z)),0.,1.);
    gl_PointSize=max(1.,scale*(1.55+1.35*r+.6*pos.z));
    float sweep=pow(max(0.,cos(pos.x*2.8+pos.y*1.9-t*1.65)),8.);
    float fade=spread>0.?clamp((1.-max(abs(gl_Position.x),abs(gl_Position.y)))*7.,0.,1.):1.;
    intensity=fade*info.y*(.62+.47*pos.z+.18*sin(3.*t+r*173.)+.37*sweep)*(1.-.76*spread);
    color=info.x>0.?vec3(.82,.84,1.):mix(vec3(.33,.09,1.),vec3(.78,.48,1.),.49+.43*pos.y+.24*sweep);
  }`);
  stage(gl.FRAGMENT_SHADER,`
  precision mediump float;
  varying vec3 color;
  varying float intensity;
  void main(){
    float d=length(gl_PointCoord-.5);
    float f=(1.-smoothstep(.05,.49,d))*intensity;
    gl_FragColor=vec4(color*f,f);
  }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const pts=cloud();
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,pts,gl.STATIC_DRAW);
  ['point','info'].forEach((name,i)=>{
    const attr=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,3,gl.FLOAT,false,24,i*12);
  });
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  const motion=gl.getUniformLocation(program,'motion'),scale=gl.getUniformLocation(program,'scale');
  return (time,yaw,tilt,progress)=>{
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(scale,canvas.width/465);
    gl.uniform4f(motion,time,yaw,tilt,progress);
    gl.drawArrays(gl.POINTS,0,pts.length/6);
  };
}
// Sample once per frame when the viewport moves. Both renderers use this
// same reversible progress. Only an explicit replay uses an elapsed time.
let progress=0,dirty=true,replay=false;
function measureFormation(){
  const box=host.getBoundingClientRect(),h=innerHeight;
  const start=h-Math.min(box.height*.26,h*.22);
  const end=Math.max(.09*h,Math.min(.31*h,(h-box.height)*.55));
  progress=Math.min(1,Math.max(0,(start-box.top)/(start-end)));
  dirty=false;
}
function invalidateFormation(){
  dirty=true;
  replay=false;
  if(visible&&!frame&&draw&&!document.hidden)start();
}
on(window,'scroll',invalidateFormation,{passive:true});
on(window,'resize',invalidateFormation);
new RO(invalidateFormation).observe(document.body);
function paint(){
  if(dirty)measureFormation();
  if(clock>=1.55)replay=false;
  const amount=replay?progress*Math.min(1,clock/1.55):progress;
  const t=reduce.matches?0:clock;
  draw(t,spin+.32*Math.sin(t*.74),pitch+.17*Math.sin(t*.94+.55),reduce.matches?1:amount);
}
function tick(now){
  frame=0;
  if(!visible||document.hidden||!draw)return;
  const dt=Math.min(.15,(now-last)/1000);last=now;
  if(!drag){
    clock+=dt;
    spin*=Math.exp(-6*dt);pitch*=Math.exp(-6*dt);
  }
  paint();
  if(!reduce.matches&&!drag)frame=requestAnimationFrame(tick);
}
function start(){
  cancelAnimationFrame(frame);last=performance.now();
  if(visible&&!document.hidden&&draw)frame=requestAnimationFrame(tick);
}
function init(){
  try{draw=renderer()}catch(error){console.warn(error);draw=null}
  host.classList.toggle('lp-ready',!!draw);host.disabled=!draw;
  if(draw)start();
}
new RO(()=>{
  const n=Math.round(host.clientWidth*Math.min(2,devicePixelRatio));
  if(n!==canvas.width){canvas.width=canvas.height=n;start()}
}).observe(host);
new IO(([e])=>{
  dirty=true;visible=e.isIntersecting;
  if(visible&&!draw)init();else start();
},{threshold:.15}).observe(host);
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();draw=null;host.classList.remove('lp-ready');start()});
canvas.addEventListener('webglcontextrestored',init);
on(document,'visibilitychange',start);on(reduce,'change',start);
host.addEventListener('pointerdown',e=>{
  if(!draw||drag||!e.isPrimary||e.button!==0)return;
  moved=false;clock=Math.max(clock,1.6);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,s:spin,p:pitch,k:8/host.clientWidth};
  host.setPointerCapture(e.pointerId);
});
host.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId||!draw)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!moved&&Math.hypot(dx,dy)<4)return;
  moved=true;spin=drag.s-dx*drag.k;pitch=drag.p+dy*drag.k;paint();
});
const shortest=a=>Math.atan2(Math.sin(a),Math.cos(a));
function release(e){
  if(!drag||e.pointerId!=null&&drag.id!==e.pointerId)return;
  drag=null;spin=reduce.matches?0:shortest(spin);pitch=reduce.matches?0:shortest(pitch);start();
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(name,release);
on(window,'blur',release);
host.addEventListener('click',e=>{
  if(e.detail&&moved)return;
  replay=!reduce.matches;clock=spin=pitch=0;start();
});
host.addEventListener('keydown',e=>{
  if(!e.key.startsWith('Arrow')||!draw)return;
  e.preventDefault();clock=Math.max(clock,1.6);
  spin+=e.key==='ArrowLeft'?.6:e.key==='ArrowRight'?-.6:0;
  pitch+=e.key==='ArrowUp'?-.6:e.key==='ArrowDown'?.6:0;
  paint();
});

off.push(() => cancelAnimationFrame(frame));
})();
return function unmount() { off.forEach((f) => f()); observers.forEach((o) => o.disconnect()); };
} };
})();
