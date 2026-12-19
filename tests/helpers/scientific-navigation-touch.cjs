'use strict';
// Real CDP input through the displayed Core scientific controls. Mobile controls
// intentionally auto-hide; direct DOM .click() bypasses both visibility and hit-testing.
const assert=require('node:assert/strict');

module.exports=async function checkNarrowScientificNavigation({evaluate,send}){
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function wait(read,good,label,timeout=2500){
  const end=Date.now()+timeout;let last;
  do{last=await read();if(good(last))return last;await sleep(35);}while(Date.now()<end);
  throw Error(label+'; last='+JSON.stringify(last));
 }
 async function toolbar(action){
  return evaluate((action)=>{
   const frame=document.querySelector('[data-dkts-plot-frame="1"]'),
    bar=frame.querySelector('.dkds-scientific-nav-tools'),btn=bar.querySelector('[data-action="'+action+'"]'),
    b=btn.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,hit=document.elementFromPoint(x,y),
    style=getComputedStyle(bar);
   return {x,y,button:!!hit&&(hit===btn||btn.contains(hit)),hit:hit?.tagName,
    hitScope:hit?.closest('[data-dkts-plot-frame]')?.dataset?.dktsPlotFrame,opacity:Number(style.opacity),events:style.pointerEvents,
    revealed:bar.classList.contains('is-touch-visible'),native:document.documentElement.classList.contains('react-native-client')};
  },action);
 }
 const point=(x,y,id=0)=>({x,y,id,radiusX:1,radiusY:1});
 const touch=(type,touchPoints)=>send('Input.dispatchTouchEvent',{type,touchPoints});
 async function tap(x,y){await touch('touchStart',[point(x,y)]);await touch('touchEnd',[]);}
 const state=()=>evaluate(()=>{
  const surf=window.plotFixture.ui.ws.plots[0],domain=surf.spec.getView().xDomain,rendered=surf.lastRender?.x?.domain();
  return {domain,width:domain[1]-domain[0],rendered:!!rendered&&domain.every((v,i)=>Math.abs(v-rendered[i])<1e-8*Math.max(1,Math.abs(v)))};
 });
 const synchronized=s=>s.rendered, closeTo=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-8*Math.max(1,Math.abs(v)));
 const previous=await wait(state,synchronized,'Stable original viewport not ready');
 await evaluate(()=>{
  const frame=document.querySelector('[data-dkts-plot-frame="1"]');
  window.__dktsToolbarInput=[];
  frame.addEventListener('click',e=>{const action=e.target.closest?.('button[data-action]')?.dataset?.action;if(action)window.__dktsToolbarInput.push({action,trusted:e.isTrusted,detail:e.detail});},{capture:true});
 });
 const hidden=await wait(()=>toolbar('zoom-in'),p=>p.native&&p.opacity<.05&&p.events==='none'&&!p.button&&!p.revealed,
  'Expected auto-hidden native toolbar before touching the plot',5000);
 assert.equal(hidden.hitScope,'1','Expected hidden zoom position to hit plot frame 1');
 const graph=await evaluate(()=>{
  const svg=document.querySelector('[data-dkts-plot-frame="1"] .dkds-scientific-curve').ownerSVGElement,b=svg.getBoundingClientRect();
  const pt=(a,c)=>({x:b.left+b.width*a,y:b.top+b.height*c});
  const tap=pt(.48,.53),start=[pt(.36,.52),pt(.66,.52)],end=[pt(.25,.52),pt(.77,.52)];
  return {tap,start,end,hit:[tap,...start,...end].every(p=>document.elementFromPoint(p.x,p.y)?.closest('svg')===svg)};
 });
 assert(graph.hit,'Reveal and two fingers must hit the plotted SVG');
 await tap(graph.tap.x,graph.tap.y);
 const visible=await wait(()=>toolbar('zoom-in'),p=>p.native&&p.revealed&&p.opacity>.8&&p.events==='auto'&&p.button,
  'Native plot touch did not reveal a hit-testable zoom button');
 async function tapButton(action){const p=await toolbar(action);assert(p.button,'Visible '+action+' is not hit-testable: '+JSON.stringify(p));await tap(p.x,p.y);}
 await tap(visible.x,visible.y);
 const zoomed=await wait(state,s=>s.rendered&&s.width<.8*previous.width,'Native zoom-in tap did not narrow X');
 await tapButton('zoom-out');
 const widened=await wait(state,s=>s.rendered&&s.width>1.25*zoomed.width,'Native zoom-out tap did not widen X');
 await tapButton('home');
 const reset=await wait(state,s=>s.rendered&&closeTo(s.domain,previous.domain),'Native Home tap did not restore original X');
 const trusted=await evaluate(()=>window.__dktsToolbarInput.slice());
 assert.deepEqual(trusted.map(e=>e.action),['zoom-in','zoom-out','home']);
 assert(trusted.every(e=>e.trusted&&e.detail>0),'Expected trusted browser touch-generated clicks, not script activation');

 // Focus and activation by real keyboard events, not by DOM .focus()/.click().
 // Start at the most recently used control (typically Home) and reach Zoom In by tabbing.
 let focused=false,tabSteps=0;
 const reverse=await evaluate(()=>document.activeElement?.dataset?.action==='home');
 for(;tabSteps<130&&!focused;tabSteps++){
  const key={key:'Tab',code:'Tab',windowsVirtualKeyCode:9,modifiers:reverse?8:0};await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...key});await send('Input.dispatchKeyEvent',{type:'keyUp',...key});
  focused=await evaluate(()=>document.activeElement?.dataset?.action==='zoom-in'&&!!document.activeElement.closest('[data-dkts-plot-frame="1"]'));
 }
 assert(focused,'Zoom-in was not reached by keyboard focus traversal');
 const space={key:' ',code:'Space',windowsVirtualKeyCode:32};
 await send('Input.dispatchKeyEvent',{type:'keyDown',...space,text:' ',unmodifiedText:' '});
 await send('Input.dispatchKeyEvent',{type:'keyUp',...space});
 const keyZoomed=await wait(state,s=>s.rendered&&s.width<.8*reset.width,'Keyboard Space on zoom-in did not narrow X');
 const keyClick=await evaluate(()=>window.__dktsToolbarInput.at(-1));
 assert.deepEqual(keyClick,{action:'zoom-in',trusted:true,detail:0});

 const baseline=await state();
 const move=(type,n)=>touch(type,type==='touchEnd'?[]:graph.start.map((p,id)=>point(p.x+(graph.end[id].x-p.x)*n/4,p.y+(graph.end[id].y-p.y)*n/4,id)));
 const pinchHits=await evaluate(points=>points.every(p=>document.elementFromPoint(p.x,p.y)?.closest('svg')&&document.elementFromPoint(p.x,p.y)?.closest('[data-dkts-plot-frame]')?.dataset?.dktsPlotFrame==='1'),graph.start.concat(graph.end));
 assert(pinchHits,'Pinch targets moved outside the real plot');
 await move('touchStart',0);for(let i=1;i<=4;i++){await sleep(40);await move('touchMove',i);}await move('touchEnd',4);
 const pinched=await wait(state,s=>s.rendered&&s.width<.99*baseline.width,'Two-finger pinch did not change X');
 return {hidden,visible,originalWidth:previous.width,zoomWidth:zoomed.width,outWidth:widened.width,homeWidth:reset.width,
  keyWidth:keyZoomed.width,pinchWidth:pinched.width,trustedClicks:trusted.length,keyboardClick:keyClick.trusted,tabSteps};
};
