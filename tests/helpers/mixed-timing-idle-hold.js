// Actual UI edit in an isolated project: late constant hold with no G/B/D read.
(async()=>{
 const {app}=window.plotFixture.ui,model=app.model,root=document.querySelector('#dktsKeithley4200Page'),raf=()=>new Promise(r=>requestAnimationFrame(r));
 const A=(ok,m)=>{if(!ok)throw Error(m);},pause=async()=>{await raf();await raf();};
 const visible=selector=>[...root.querySelectorAll(selector)].find(el=>el.getClientRects().length);
 const choose=async(role,value)=>{
  const sel=()=>visible('select[aria-label*="('+role+')"]');
  let el=sel(),folded=false;if(!el){const menu=visible('[data-dkts-port-mobile]');A(menu,'mapping UI missing');menu.click();await pause();el=sel();folded=true;}
  A(el,'port '+role+' absent');el.value=value;A(el.value===value,'port absent: '+value);
  el.dispatchEvent(new Event('change',{bubbles:true}));await pause();
  if(folded){const apply=document.querySelector('[data-action-id="apply-port-map"]');A(apply,'apply mapping absent');apply.click();await pause();}
 };
 await choose('D','None');await choose('G','PMU1-1');await choose('B','PMU1-2');
 let tpl=visible('[data-action-id="library-pmu-smu-timeline"]');
 if(!tpl){const node=root.querySelector('[data-action-id="library-pmu-smu-timeline"]'),fold=node?.closest('[data-dkts-template-category]')?.querySelector('button[aria-expanded="false"]');fold?.click();await pause();tpl=visible('[data-action-id="library-pmu-smu-timeline"]');}
 A(tpl,'timing template unavailable');tpl.click();await pause();
 const read={durationUs:'1000',G:'.5',B:'-.5',D:'0',read:'Ig, Vg, Ib, Vb'},hold={...read,durationUs:'1000000',read:''};
 const rows=[...Array.from({length:127},()=>({...read})),hold,{...read}];
 app.persist(model.editSteps(app.state(),{rows,loops:'2'}));await pause();
 A(model.stepIssue(app.active())===null,'legal 1s seed should have no parameter issue');
 const pager=visible('select[aria-label="行范围"],select[aria-label="Rows"]');
 A(pager,'the timing page selector is missing');pager.value='3';pager.dispatchEvent(new Event('change',{bubbles:true}));await pause();
 const selector='input[data-dkts-parameter-path="steps.rows.127.durationUs"]',input=root.querySelector(selector);
 A(input,'unmeasured logical hold field missing');
 const value=String(Number(input.value)*5);input.focus();input.value=value;
 input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();await pause();
 const page=app.active(),steps=model.stepsOf(page),issue=model.stepIssue(page);
 A(steps.rows.length===129&&steps.rows[127].durationUs==='5000000','logical hold or row count was rewritten');
 A(root.querySelector(selector)===input,'editing replaced its logical input');
 A(!issue,'a constant unmeasured 5 s hold is still rejected: '+JSON.stringify(issue));
 const resolved=model.resolveSteps(page),a=resolved.timing.arb.blocks[0].segments,b=resolved.timing.arbPartner.arb.blocks[0].segments;
 A(a.length===135&&b.length===135&&resolved.stepPlan.totalUs===5128000,'incorrect segment count or time');
 for(const channel of [a,b])for(const s of channel.slice(128,133))
  A(s.startV===s.stopV&&s.durationUs==='1000000'&&s.measure===false&&s.measureStartUs==='0'&&s.measureStopUs==='0','an idle definition acquired data or changed level');
 A(root.querySelectorAll('[data-dkts-timing-table="steps"]').length===1,'more than one logical table');
 return {rowCount:steps.rows.length,holdUs:steps.rows[127].durationUs,constructsPerChannel:a.length,lateNoReadSegments:5,logicalDurationUs:resolved.stepPlan.totalUs,loops:resolved.stepPlan.loops,deviceUsed:false};
})()
