'use strict';
// Synthetic cycle replies only; never touches TCP or a hardware endpoint.
const assert=require('node:assert/strict'),test=require('node:test');
const {createRunner}=require('../integrations/dkds-native/kxci-measurement.js');
const capabilities=require('../integrations/dkds-native/hardware-capabilities.js');
const slot=channel=>({family:'SMU',channel,type:'SMU',physicalType:'SMU',physicalIdentityVerified:true,
 ratingsVerified:true,powerClass:'medium',preamplifier:false});
const hardware={inventory:{physicalModelsVerified:true,hardwareLimitsVerified:true,slots:[slot(1),slot(2)]},capabilities};
const axes=(role,points)=>({terminal:role,repeats:1,delayMs:0,segments:[{startV:0,stopV:(points-1)*.001,stepV:.001,rangeA:'auto'}]});
const single={kind:'iv',executionMode:'system',requestedOutputs:['Id'],
 sweepProgram:{terminals:{drain:'SMU1'},xSweep:axes('drain',4096),
  portSettings:{drain:{rangeMode:'auto',complianceA:.001},gate:{rangeMode:'auto',complianceA:.001}}}};
const routine={executionMode:'routine',repeat:1,stages:[
 {scope:{pageId:'test-a',routineId:'routine',timeSignals:['Id']},input:single},
 {scope:{pageId:'test-b',routineId:'routine',timeSignals:['Id']},input:single}]};
const total=4096,rd=3881,fields=['timeS','drainCurrentA','plannedXVoltageV','pPoint'];
async function fake(runInput,{cancel=false}={}){
 let stage=0,busy=false,lastRd=0,runner,switched=false;
 const previews=[],observations=[],sent=[];
 const controller={status:()=>({phase:'connected'}),beginSystemProgram(){},endSystemProgram(){},
  async measurementExchange(command){
   sent.push(command);
   if(command==='ME1'){stage++;busy=true;lastRd=0;return 'ACK';}
   if(command==='ME4'){busy=false;return 'ACK';}
   if(command==='SP'){if(busy&&lastRd>=rd+1){busy=false;return '1';}return busy?'16':'0';}
   const q=/^RD '(CH1T|I1)',(\d+)$/.exec(command);
   if(q){
    const i=Number(q[2]);lastRd=i;
    if(i>rd&&q[1]==='CH1T')return 'UNAVAILABLE';
    return q[1]==='CH1T'?String(i*.001):'N'+(1+i*.00001)+'E-8';
   }
   if(command==="DO 'CH1T'")return Array.from({length:total},(_,i)=>String(i*.001)).join(',');
   if(command==="DO 'I1'")return Array.from({length:total},(_,i)=>'N'+(2+i*.00001)+'E-8').join(',');
   if(command===':ERROR:LAST:GET')return 'No error (0)';
   return 'ACK';
  }};
 runner=createRunner({controller,execution:{begin:()=>({end(){}})},wait:async()=>{},
  onProgressSignal(){
   const t=runner.plotReadState();if(!t)return;
   observations.push([t.committed,t.preview?.id||null,t.preview?.start||0,t.preview?.end||0]);
   if(t.preview&&t.preview.end>3600&&previews.at(-1)?.preview.id!==t.preview.id){
    const query={jobId:t.jobId,fields,limit:2,previewId:t.preview.id},first=runner.readPlotRows({...query,start:0}),
     last=runner.readPlotRows({...query,start:t.preview.end-2});
    previews.push({...t,first,last,legacy:runner.status().liveRows.length});
   }
   if(cancel&&stage===2&&t.preview?.end>3600&&!switched){switched=true;runner.stop();}
  }});
 const initial=runner.start(runInput,hardware,'CONFIRM_WIRING_AND_OUTPUT');
 const finished=await runner.waitForCompletion();
 return {runner,initial,finished,previews,observations,sent};
}
test('reads the entire active routine, including earlier stages and RD without copying the raw response',async()=>{
 const {runner,finished,previews,observations}=await fake(routine);
 assert.equal(finished.state,'completed',finished.error);
 assert.strictEqual(finished.totalRows,2*total);
 assert.equal(previews.length,2);
 for(const [i,p] of previews.entries()){
  assert.deepEqual([p.preview.base,p.first.rows[0].rowIndex,p.first.rows[0].sequence,p.legacy],[i*total,i*total,i*total+1,p.preview.end]);
  assert.equal(p.last.rows.at(-1).rowIndex,i*total+p.preview.end-1);
  assert.equal(p.first.rows[0].preview,true);
  assert.equal(p.first.rows[0].pageId,i===0?'test-a':'test-b');
  assert.deepEqual(p.first.stageSignals,{[i+1]:['Id']});
 }
 assert.ok(observations.some(o=>o[0]===total&&!o[1]),'first DO collapsed its preview');
 assert.equal(runner.plotReadState().preview,null);
 const scan=[];for(let i=0;i<finished.totalRows;){
  const b=runner.readPlotRows({jobId:finished.runId,start:i,fields});assert.ok(b.rows.length<=512);
  scan.push(...b.rows);i=b.nextCursor;
 }
 assert.equal(scan.length,2*total);
 assert.ok(scan.every((row,i)=>row.rowIndex===i&&row.sequence===i+1&&!row.preview&&row.drainCurrentA>=2e-8&&!Object.hasOwn(row,'rawKxciResponse')));
 assert.doesNotThrow(()=>runner.status(7000,{rowsOnly:true}));
 assert.equal(runner.readPlotRows({jobId:'obsolete',start:0,fields}),null);
 assert.equal(runner.readPlotRows({jobId:finished.runId,previewId:previews[0].preview.id,start:0,fields}),null);
 assert.throws(()=>runner.readPlotRows({jobId:finished.runId,start:0,fields:['rawKxciResponse']}),/Invalid live plot range/);
});
test('cancel promotes the last announced RD prefix without duplicate overlap or changing earlier DO rows',async()=>{
 const {runner,finished,previews,observations,sent}=await fake(routine,{cancel:true});
 assert.equal(finished.state,'stopped',finished.error);
 const p=previews[1],n=p.preview.end;
 assert.ok(n>3600);
 assert.equal(finished.totalRows,total+n);
 assert.ok(observations.some(([committed,id])=>committed===total+n&&id===null),'overlap remains hidden while preview is being cleared');
 const read=start=>runner.readPlotRows({jobId:finished.runId,start,limit:2,fields}).rows;
 const [do1,rd1]=read(total-1);
 assert.deepEqual([do1.pageId,rd1.pageId,rd1.rowIndex,rd1.sequence,rd1.preview],['test-a','test-b',total,total+1,false]);
 assert.ok(do1.drainCurrentA>=2e-8&&rd1.drainCurrentA<2e-8);
 const tail=runner.status(finished.totalRows-1,{rowsOnly:true}).rows[0];
 assert.equal(tail.source,'4200A-KXCI-RD');
 assert.equal(tail.measurementCompleteness,'partial');
 assert.ok(tail.rawKxciResponse);
 assert.equal(sent.filter(c=>c==='ME1').length,2);
 assert.ok(sent.includes('ME4')&&sent.includes('ZE'));
});

test('Point By Point publishes readable signed points before the run finishes using only the production progress signal',async()=>{
 const input={...single,executionMode:'user',sweepProgram:{...single.sweepProgram,xSweep:axes('drain',3)}};
 const observed=[],sent=[];
 let runner,index=0;
 const controller={status:()=>({phase:'connected'}),async measurementExchange(command){
  sent.push(command);
  if(command==='SP')return '0';
  if(command==='TI1')return ['NAI-1E-9','NAI+0E+0','NAI+1E-9'][index++];
  return 'ACK';
 }};
 runner=createRunner({controller,execution:{begin:()=>({end(){}})},wait:async()=>{},
  onProgressSignal(){
   const state=runner.plotReadState();
   if(!state?.running||!state.committed)return;
   const {rows}=runner.readPlotRows({jobId:state.jobId,start:state.committed-1,limit:1,fields});
   observed.push([state.committed,rows[0].drainCurrentA,rows[0].plannedXVoltageV]);
  }});
 runner.start(input,hardware,'CONFIRM_WIRING_AND_OUTPUT');
 const finished=await runner.waitForCompletion();
 assert.equal(finished.state,'completed',finished.error);
 assert.deepEqual(observed,[[1,-1e-9,0],[2,0,.001],[3,1e-9,.002]]);
 assert.equal(finished.totalRows,3);
 assert.ok(sent.includes('DV1'),'the normal output-off command is unchanged');
});
