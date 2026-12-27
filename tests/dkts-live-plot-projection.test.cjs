'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks'),{attach}=require('../integrations/dkds-native/plot-live.js');
const source=name=>fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',name+'.js'),'utf8');
const model=(()=>{let v;new Function('window',source('model'))({DKDSPluginModules:{define:(_,n,api)=>{v=api;}}});return v;})();
const lod=(()=>{let v;new Function('window',source('plot-lod'))({DKDSPluginModules:{define:(_,n,api)=>{v=api;}}});return v;})();
const N=Number(process.env.DKTS_PROJECTION_ROWS)||262144,POINTS=512,PAGE_A='page-a',PAGE_B='page-b',ROUTINE='routine',DEVICE='sample';
function fixture(){
 const readCalls=[],requests=[],ws={plotScope:'routine',foregroundRun:{id:'A'},frameKinds:['xy|drainVoltageV|drainCurrentA'],plots:[{requestRender:r=>requests.push(r)}]};
 let activeProject=true,activeRun='A',mode='all',committed=0,preview=null,follows=true;
 const state={activeId:PAGE_A,activeDeviceId:DEVICE,activeRoutineId:ROUTINE,pages:[{id:PAGE_A,name:'A'},{id:PAGE_B,name:'B'}],
  routines:[{id:ROUTINE,deviceId:DEVICE}]};
 function point(n,provisional){
  const split=mode==='split'&&n%2===1;
  return {rowIndex:n,sequence:n+1,pageId:split?PAGE_B:PAGE_A,routineId:ROUTINE,stageIndex:split?2:1,
   routineCycle:1,cycle:1,pPoint:1,resource:split?'PMU1-2':null,drainVoltageV:n,
   drainCurrentA:mode==='gaps'&&n===255?NaN:n===71?43000:provisional?-(n+100):n/100,preview:provisional};
 }
 const measure={livePlotState(id){return activeProject&&id===activeRun?{runId:id,jobId:'job-'+id,committed,preview,pageId:PAGE_A,routineId:ROUTINE}:null;},
  readLivePlotRows(id,{jobId,start,limit,previewId}){
   assert.equal(jobId,'job-'+id);assert.ok(limit>=1&&limit<=POINTS);
   if(!activeProject||id!==activeRun||previewId!=null&&preview?.id!==previewId)return null;
   const p=previewId==null?null:preview;
   assert.ok(!p||start>=p.start,'read overlapped committed rows');
   const end=Math.min(start+limit,p?p.end:committed);readCalls.push({start,end,id,previewId});
   return {start,nextCursor:end,rows:Array.from({length:end-start},(_,j)=>point((p?.base||0)+start+j,Boolean(p)))};
  }};
 const app={plotLod:lod,model,measurementRuntime:measure};attach({app,ws,late:{tr:(_zh,en)=>en,xyName:k=>model.XY_SIGNALS[k][0],active:()=>state.pages[0],state:()=>state,isTargetPlot:()=>false,followsRun:()=>follows}});
 const curves=v=>app.liveFrameCurves(0,v);
 function steady(opts={}){
  let out,render=0;
  do{
   requests.length=0;out=curves(opts);
   assert.ok(++render<2048,'live reducer did not settle');
  }while(requests.length);
  return out;
 }
 return {state,ws,curves,steady,readCalls,point,set(x){if('commit'in x)committed=x.commit;if('p'in x)preview=x.p;
  if('mode'in x)mode=x.mode;if('run'in x)activeRun=x.run;if('current'in x)activeProject=x.current;if('follow'in x)follows=x.follow;}};
}
test('262,144 live rows retain sample at the beginning, extrema, latest sample, and exact CSV after constant bounded reads',()=>{
 const f=fixture();f.set({commit:N});const cold=performance.now(),[c]=f.steady({width:512});const indexed=performance.now()-cold;
 assert.equal(c.bounds.yMax,43000);
 assert.ok(c.points.find(p=>p.rowIndex===71&&p.y===43000),'first-block peak disappeared');
 assert.ok(c.points.length<N/10);
 assert.deepEqual([c.points[0].rowIndex,c.points.at(-1).rowIndex],[0,N-1]);
 const cursor=f.readCalls.length;
 f.set({commit:N+250});const [d]=f.steady({width:512});
 assert.ok(f.readCalls.length-cursor<=3,'old run was reread just to append 250 points');
 assert.equal(f.readCalls.slice(cursor).reduce((n,x)=>n+x.end-x.start,0),250);
 assert.equal(d.points.at(-1).rowIndex,N+249);
 const exactRows=Math.min(N+250,65536);f.set({commit:exactRows});const [exact]=f.curves({full:true});assert.equal(exact.points.length,exactRows);
 assert.ok(exact.points.every((p,i)=>p.rowIndex===i&&p.x===i&&p.y===f.point(i,false).drainCurrentA));
 f.set({commit:N+250});
 const [zoom]=f.steady({width:650,xDomain:[5120,5190]}); // old, not in the hot cache
 assert.deepEqual(zoom.points.filter(p=>p.x>=5120&&p.x<=5190).map(p=>p.rowIndex),Array.from({length:71},(_,i)=>5120+i));
 console.log('synthetic 262144 initial incremental projection millis',Math.round(indexed),'preview pts',c.points.length);
});
test('preview is replaced by committed data at the same logical cursor, no leak between project or run scopes',()=>{
 const f=fixture();
 f.set({commit:9,p:{id:1,base:9,start:0,end:9}});let [c]=f.steady({width:512});
 assert.deepEqual(c.points.map(p=>p.rowIndex),Array.from({length:18},(_,i)=>i));
 assert.ok(c.points.slice(9).every(p=>p.y<0&&p.provisional));
 // A stopping signal may advance committed data before clearing all RD.
 f.set({commit:14,p:{id:1,base:9,start:5,end:9}});[c]=f.steady({width:512});
 assert.equal(c.points.length,18);assert.ok(c.points.slice(9,14).every(p=>p.y>=0&&!p.provisional));
 assert.ok(c.points.slice(14).every(p=>p.y<0));
 f.set({commit:15,p:null});[c]=f.steady({width:512});assert.equal(c.points.length,15);assert.ok(c.points.every(p=>!p.provisional));
 f.set({current:false});assert.deepEqual(f.curves({width:512}),[]);
 f.set({current:true,run:'B',commit:2});assert.deepEqual(f.curves({width:512}),[]);
 f.ws.foregroundRun={id:'B'};[c]=f.steady({width:512});assert.equal(c.points.length,2);
 f.set({follow:false});assert.deepEqual(f.curves({width:512}),[]);
});
test('previous stages stay separate, a page sees only its own samples, and no missing value is bridged',()=>{
 const f=fixture();f.set({mode:'split',commit:2048});
 const both=f.steady({width:650});
 assert.equal(both.length,2);assert.deepEqual(both.map(c=>c.points[0].rowIndex),[0,1]);
 assert.ok(both[1].points.every(p=>p.rowIndex%2===1&&!p.breakBefore),'interleaved channel was mistaken for a gap');
 f.ws.plotScope='page';f.state.activeId=PAGE_B;
 const only=f.steady({width:650});assert.equal(only.length,1);
 assert.ok(only[0].points.every(p=>p.rowIndex%2===1));
 const g=fixture();g.set({mode:'gaps',commit:1024});
 const [gap]=g.steady({width:650});assert.ok(gap.points.find(p=>p.rowIndex===256)?.breakBefore);
 assert.ok(!gap.points.some(p=>p.rowIndex===255));
});

// The detail cache stays at a fixed budget while live blocks are compacted.
// While observing a previously zoomed segment, incoming data must not discard
// those exact points or silently bridge a NaN across the former tile boundary.
test('compaction during a live close zoom preserves cached detail, gaps and acquisition order',()=>{
 const f=fixture();f.set({mode:'gaps',commit:262144});const view={width:1024,xDomain:[0,8191]};
 const inside=c=>c.points.filter(p=>p.x>=0&&p.x<=8191);
 const before=inside(f.steady(view)[0]);assert.ok(before.length>1000);assert.ok(before.some(p=>p.rowIndex===256&&p.breakBefore));
 const calls=f.readCalls.length;f.set({commit:262400});
 const during=inside(f.steady(view)[0]);
 assert.deepEqual(during,before,'old zoom degraded to extrema as unrelated points arrived');
 assert.equal(f.readCalls.slice(calls).reduce((n,x)=>n+x.end-x.start,0),256,'compacting complete cached blocks reread old evidence');
 // One half of a compacted pair may not have been cached. Its retained budget
 // must be released, and exact points must become available inside the new zoom.
 f.set({commit:327936});const y=f.steady({width:800,xDomain:[126,210]})[0];
 assert.deepEqual(y.points.filter(p=>p.x>=126&&p.x<=210).map(p=>p.rowIndex),Array.from({length:85},(_,i)=>126+i));
});
test('an active one-block zoom reacquires its exact points after that block is replaced',()=>{
 const f=fixture();f.set({commit:262144});
 const view={width:650,xDomain:[50,100]},inside=c=>c.points.filter(p=>p.x>=50&&p.x<=100).map(p=>p.rowIndex);
 const before=inside(f.steady(view)[0]),expected=Array.from({length:51},(_,i)=>50+i);
 assert.deepEqual(before,expected);
 f.set({commit:262400});
 assert.deepEqual(inside(f.steady(view)[0]),expected);
});

test('a close zoom reads exact old points inside a compacted block larger than the detail budget',()=>{
 const f=fixture();f.set({mode:'gaps',commit:600000});f.steady({width:650});
 const count=f.readCalls.length,view={width:650,xDomain:[245,275]};
 const zoom=f.steady(view)[0],inside=zoom.points.filter(p=>p.x>=245&&p.x<=275);
 assert.deepEqual(inside.map(p=>p.rowIndex),Array.from({length:31},(_,i)=>245+i).filter(i=>i!==255));
 assert.ok(inside.some(p=>p.rowIndex===256&&p.breakBefore));
 assert.equal(zoom.bounds.yMax,43000,'clipping reduced the exact full-run extrema');
 assert.ok(f.readCalls.slice(count).reduce((n,x)=>n+x.end-x.start,0)<=32768,'a narrow viewport reread too much history');
});
// The budget remains bounded even if a compacted interval contains more
// visible samples than can be retained. A later paint does not retry endlessly.
test('a dense old viewport remains a bounded summary, without repeated futile reads',()=>{
 const f=fixture();f.set({commit:600000});f.steady({width:650});
 const domain={width:650,xDomain:[0,12000]},first=f.steady(domain)[0],calls=f.readCalls.length;
 assert.ok(first.points.length<12000);
 f.steady(domain);assert.equal(f.readCalls.length,calls);
 const narrow=f.steady({width:650,xDomain:[500,550]})[0];
 assert.deepEqual(narrow.points.filter(p=>p.x>=500&&p.x<=550).map(p=>p.rowIndex),Array.from({length:51},(_,i)=>500+i));
});
