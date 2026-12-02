// Shows when the built-in AI or an MCP client is operating this window:
// light along the screen edges, and a glowing touch point that leaves a trail.
// It only draws. It never takes clicks, and a failure here never blocks a call.
(()=>{
 'use strict';
 if(window.DKTSAiPresence)return;
 const IDLE_MS=2600,HIDE_MS=700,TRAIL_MS=1000,MAX_TRAVEL_MS=480,PAUSE_MS=140,STOP=/(^|[.\-_])(stop|abort|cancel|emergency)/i;
 const UI_TOOLS=new Set(['ui.activity.activate','ui.action.invoke','ui.surface.invoke']);
 const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
 let root=null,point=null,canvas=null,pen=null,frame=0,idleTimer=0,hideTimer=0,active=0,uiCalls=0;
 let at=null,travel=null,trail=[];

 function build(){
  if(root?.isConnected)return;
  root=document.createElement('div');
  root.className='dkts-ai-presence';root.setAttribute('aria-hidden','true');
  for(const side of ['top','right','bottom','left']){
   const edge=document.createElement('div');edge.className='dkts-ai-edge';edge.dataset.side=side;
   edge.appendChild(document.createElement('i'));root.appendChild(edge);
  }
  canvas=document.createElement('canvas');canvas.className='dkts-ai-trail';pen=canvas.getContext('2d');
  point=document.createElement('div');point.className='dkts-ai-point';point.hidden=true;
  root.append(canvas,point);document.body.appendChild(root);
 }
 function show(){
  build();clearTimeout(idleTimer);clearTimeout(hideTimer);
  root.hidden=false;void root.offsetWidth;root.dataset.on='true';
 }
 function idle(){
  clearTimeout(idleTimer);clearTimeout(hideTimer);
  idleTimer=setTimeout(()=>{
   if(active||!root)return;
   root.dataset.on='false';
   hideTimer=setTimeout(()=>{
    if(active)return;
    root.hidden=true;point.hidden=true;at=null;travel=null;trail=[];
    cancelAnimationFrame(frame);frame=0;
   },HIDE_MS);
  },IDLE_MS);
 }

 // --- Where is the AI about to touch? Only a control that is really visible. ---
 function centre(node){
  const box=node?.getBoundingClientRect?.();
  if(!box||box.width<2||box.height<2||getComputedStyle(node).visibility==='hidden')return null;
  const x=box.left+box.width/2,y=box.top+box.height/2;
  return x<0||y<0||x>innerWidth||y>innerHeight?null:{x,y};
 }
 function find(attributes,values){
  for(const raw of values){
   const value=String(raw||'');if(!value)continue;
   for(const name of attributes)
    for(const node of document.querySelectorAll('['+name+'="'+CSS.escape(value)+'"]')){
     const spot=centre(node);if(spot)return spot;
    }
  }
  return null;
 }
 function target(id,args){
  if(id==='ui.activity.activate')return find(['data-activity-id'],[args.id]);
  if(id==='ui.action.invoke')return find(['data-action-id','data-workspace-action-id','data-item-id','id'],[args.itemId,args.id]);
  if(id==='ui.surface.invoke')return find(['data-surface-id','data-action-id','data-workspace-action-id','id'],[args.id]);
  const input=id==='commands.run'?args.payload||{}:args,page=input.pageId||input.testId||'';
  return page?find(['data-action-id'],['dkts-run-'+page])||find(['data-dkts-page-select'],[page]):null;
 }

 // --- Touch point and trail ---
 function place(){point.style.transform='translate3d('+at.x.toFixed(1)+'px,'+at.y.toFixed(1)+'px,0)';}
 function moveTo(spot,done){
  const first=!at;
  at=at||{x:innerWidth/2,y:innerHeight*.62};
  point.hidden=false;place();
  if(reduced()){at={...spot};place();done();return;}
  const from={...at},dx=spot.x-from.x,dy=spot.y-from.y,far=Math.hypot(dx,dy);
  if(far<3){done();return;}
  const bend=Math.min(90,far*.18)*(dx<0?1:-1);
  travel={from,to:spot,done,start:performance.now(),ms:Math.min(MAX_TRAVEL_MS,first?320:180+far*.4),
   mid:{x:(from.x+spot.x)/2-dy/far*bend,y:(from.y+spot.y)/2+dx/far*bend}};
  if(!frame)frame=requestAnimationFrame(draw);
 }
 function draw(now){
  frame=0;
  if(travel){
   const t=Math.min(1,Math.max(0,(now-travel.start)/travel.ms)),k=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,q=1-k;
   at={x:q*q*travel.from.x+2*q*k*travel.mid.x+k*k*travel.to.x,y:q*q*travel.from.y+2*q*k*travel.mid.y+k*k*travel.to.y};
   trail.push({...at,now});place();
   if(t===1){const done=travel.done;travel=null;done();}
  }
  trail=trail.filter(item=>now-item.now<TRAIL_MS);
  const ratio=Math.min(1.5,devicePixelRatio||1),w=Math.round(innerWidth*ratio),h=Math.round(innerHeight*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  pen.setTransform(ratio,0,0,ratio,0,0);pen.clearRect(0,0,innerWidth,innerHeight);
  for(const [width,alpha,colour] of [[16,.2,'59,130,246'],[7,.5,'56,189,248'],[2.4,1,'125,211,252']])
   for(let i=1;i<trail.length;i++){
    if(trail[i].now-trail[i-1].now>300)continue;
    const life=Math.max(0,1-(now-trail[i].now)/TRAIL_MS);
    pen.strokeStyle='rgba('+colour+','+(alpha*life).toFixed(3)+')';pen.lineWidth=width*(.35+.65*life);
    pen.lineCap=alpha===1?'round':'butt';pen.beginPath();pen.moveTo(trail[i-1].x,trail[i-1].y);pen.lineTo(trail[i].x,trail[i].y);pen.stroke();
   }
  if(travel||trail.length)frame=requestAnimationFrame(draw);
 }
 function tap(spot){
  for(let i=0;i<2;i++){
   const ring=document.createElement('span');ring.className='dkts-ai-ring';
   ring.style.left=spot.x+'px';ring.style.top=spot.y+'px';ring.style.animationDelay=i*130+'ms';
   ring.addEventListener('animationend',()=>ring.remove(),{once:true});
   root.appendChild(ring);setTimeout(()=>ring.remove(),1400);
  }
 }
 // Wait briefly so the point lands before the control reacts. Timers, not frames,
 // end the wait: a hidden window draws no frames.
 function reach(spot){
  return new Promise(resolve=>{
   const limit=setTimeout(resolve,MAX_TRAVEL_MS+PAUSE_MS);
   moveTo(spot,()=>{tap(spot);setTimeout(()=>{clearTimeout(limit);resolve();},PAUSE_MS);});
  });
 }

 async function run(id,args,readOnly,work){
  // Reading data is not operating the interface: it keeps a running glow alive, nothing more.
  if(readOnly){
   if(root&&root.dataset.on==='true'&&!active){clearTimeout(hideTimer);idle();}
   return work();
  }
  const ui=UI_TOOLS.has(id);
  active++;if(ui)uiCalls++;
  try{
   try{
    if(document.visibilityState==='visible'){
     show();
     const spot=target(id,args||{});
     // Stops and measurement commands are never held back by the animation.
     const name=[id,args?.id,args?.itemId].map(value=>String(value||'')).join(' ');
     if(spot){const arrived=reach(spot);if(ui&&!name.split(' ').some(part=>STOP.test(part)))await arrived;}
    }
   }catch(error){console.warn('[DKTS] AI presence',error);}
   return await work();
  }finally{active--;if(ui)uiCalls--;if(root&&!active)idle();}
 }
 // Clicks a UI command makes itself are shown too. Real user input is trusted and ignored.
 document.addEventListener('click',event=>{
  if(event.isTrusted||!uiCalls||!root||root.hidden)return;
  const spot=centre(event.target);
  if(spot&&!(at&&Math.hypot(at.x-spot.x,at.y-spot.y)<6))moveTo(spot,()=>tap(spot));
 },true);
 window.DKTSAiPresence=Object.freeze({run});
 // ?ai-demo=1 plays the effect for review. It moves over visible controls and runs none of them.
 async function demo(){
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  for(let i=0;i<150&&!document.querySelector('[data-dkts-page-select]');i++)await wait(100);
  await wait(1200);
  for(let round=0;round<4;round++){
   const spots=[...document.querySelectorAll('[data-action-id],[data-activity-id]')].filter(centre)
    .map(node=>node.dataset.actionId||node.dataset.activityId);
   const step=Math.max(1,Math.floor(spots.length/6));
   for(let i=round%step;i<spots.length;i+=step){
    const id=spots[i];
    await run('ui.action.invoke',{id},false,()=>wait(350));
    await wait(350);
   }
  }
 }
 try{if(new URLSearchParams(location.search).get('ai-demo')==='1')demo().catch(error=>console.warn('[DKTS] AI presence demo',error));}catch{}
})();
