// Actual mounted editor in an isolated cloud-only project. Port selections use
// public UI controls. The 126-row starting fixture is seeded before the actual
// sample-interval input event; no instrument protocol is invoked.
(async()=>{
 const {app}=window.plotFixture.ui,model=app.model,root=document.querySelector('#dktsKeithley4200Page'),raf=()=>new Promise(r=>requestAnimationFrame(r));
 const A=(ok,m)=>{if(!ok)throw Error(m);},pause=async()=>{await raf();await raf();};
 const visible=selector=>[...root.querySelectorAll(selector)].find(el=>el.getClientRects().length);
 const choose=async(role,value)=>{
  const sel=()=>visible('select[aria-label*="('+role+')"]');
  let el=sel(),folded=false;if(!el){const menu=visible('[data-dkts-port-mobile]');A(menu,'mapping UI missing');menu.click();await pause();el=sel();folded=true;}
  A(el,'port '+role+' absent');el.value=value;
  A(el.value===value,'requested port absent from selector: '+value);
  el.dispatchEvent(new Event('change',{bubbles:true}));await pause();
  if(folded){const apply=document.querySelector('[data-action-id="apply-port-map"]');A(apply,'apply mapping absent');apply.click();await pause();}
 };
 const before={...app.state().portMapping};
 await choose('D',before.G);const exchanged={...app.state().portMapping};
 A(exchanged.D===before.G&&exchanged.G===before.D,'occupied SMU did not swap in one edit');
 await choose('G','PMU1-1');await choose('B','PMU1-2');await choose('D','SMU3');
 const portMap={...app.state().portMapping};
 A(portMap.G==='PMU1-1'&&portMap.B==='PMU1-2'&&portMap.D==='SMU3','combined table wiring failed');
 let tpl=visible('[data-action-id="library-pmu-smu-timeline"]');
 if(!tpl){const node=root.querySelector('[data-action-id="library-pmu-smu-timeline"]'),fold=node?.closest('[data-dkts-template-category]')?.querySelector('button[aria-expanded="false"]');fold?.click();await pause();tpl=visible('[data-action-id="library-pmu-smu-timeline"]');}
 A(tpl,'timing template not visible');tpl.click();await pause();
 A(model.displayTemplateOf(app.active())==='pmu-smu-timeline','combined timing template not selected');
 const seed=Array.from({length:126},()=>({durationUs:'40000000',G:'.5',B:'-.5',D:'-.1',read:'Id'}));
 app.persist(model.editSteps(app.state(),{rows:seed,sampleMs:'40000'}));await pause();
 A(root.querySelectorAll('[data-dkts-timing-table="steps"]').length===1,'more than one timing table');
 const path='steps.sampleMs',input=root.querySelector('input[data-dkts-parameter-path="'+path+'"]');
 A(input,'sample interval field missing');input.focus();const began=performance.now();
 input.value='50';input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));
 input.blur();const elapsed=performance.now()-began;await pause();
 const page=app.active(),steps=model.stepsOf(page),issue=model.stepIssue(page);
 console.log('DKTS-LOD-STAGE','budget.actual',JSON.stringify({elapsed,issue,rows:steps.rows.length,field:steps.sampleMs}));
 A(steps.rows.length===126&&steps.sampleMs==='50','draft lost during long timing edit');
 A(root.querySelector('input[data-dkts-parameter-path="'+path+'"]')===input,'editing replaced input node');
 A(issue?.field==='steps.rows.1.read'&&/100800 次，最多 888 次/.test(issue.message),'wrong actual KULT count warning: '+JSON.stringify(issue));
 A(root.textContent.includes('100800')&&root.textContent.includes('888'),'budget reason not actually visible');
 return {ports:portMap,swapped:exchanged,stepRows:steps.rows.length,requestCount:100800,elapsedMs:Math.round(elapsed),issue:issue.message,deviceUsed:false};
})()
