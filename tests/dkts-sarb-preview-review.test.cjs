'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),h=require('../integrations/dkds-native/hardware-capabilities.js');
test('the combined preview keeps every segment and offsets windows without expanding repeats',()=>{
 const segment=(startV,stopV,durationUs,measure=false)=>({startV,stopV,durationUs,measure,measureStartUs:'0.2',measureStopUs:'0.8'});
 const first={loops:'1000000000000',segments:[segment('0','1','1'),segment('1','1','2'),segment('1','0','1')]};
 const second={loops:'1',segments:[segment('0','2','1'),segment('2','2','3',true),segment('2','0','1')]};
 const v={terminal:'D',channel:'1',rangeV:'10',loadOhms:'1000000',rateHz:'10000000',currentRangeA:'',mode:'spot',testMode:'sequence',arb:{blocks:[first,second]}};
 const all=h.segmentArbTimeline(v),single=h.segmentArbTimeline(v,1);
 assert.deepEqual(all.map(({sequence,index,ordinal})=>[sequence,index,ordinal]),[[1,1,0],[1,2,1],[1,3,2],[2,1,3],[2,2,4],[2,3,5]]);
 assert.equal(all[0].repeats,1e12);
 assert.equal(all.at(-1).endTicks,900);
 assert.deepEqual(all[4].window,{startTicks:520,endTicks:580});
 assert.deepEqual(single[1].window,{startTicks:120,endTicks:180});
 assert.equal(single[1].ordinal,all[4].ordinal);
 assert.deepEqual(h.segmentArbTimeline({...v,arb:second}).map(row=>row.sequence),[1,1,1]);
 assert.throws(()=>h.segmentArbTimeline({...v,arb:{blocks:[{...first,loops:''},second]}}),/重复次数/);
 assert.equal(h.segmentArbTimeline({...v,arb:{blocks:[{...first,loops:''},second]}},1).length,3);
});
test('preview does not expand hardware loops and preserves exact windows',()=>{const v={"terminal":"D","channel":"1","rangeV":"10","loadOhms":"1000000","rateHz":"10000000","mode":"spot","currentRangeA":"0.00001","testMode":"sequence","arb":{"blocks":[{"loops":"1000000000000","segments":[{"startV":"0","stopV":"1","durationUs":"1","measure":false,"measureStartUs":"0","measureStopUs":"0"},{"startV":"1","stopV":"1","durationUs":"1","measure":false,"measureStartUs":"0","measureStopUs":"0"},{"startV":"1","stopV":"0","durationUs":"1","measure":false,"measureStartUs":"0","measureStopUs":"0"}]},{"loops":"1","segments":[{"startV":"0","stopV":"0.1","durationUs":"1","measure":false,"measureStartUs":"0","measureStopUs":"0"},{"startV":"0.1","stopV":"0.1","durationUs":"1","measure":true,"measureStartUs":"0.1","measureStopUs":"0.9"},{"startV":"0.1","stopV":"0","durationUs":"1","measure":false,"measureStartUs":"0","measureStopUs":"0"}]}]}};assert.equal(h.segmentArbPreview(v,0).segments.length,3);const q=h.segmentArbPreview(v,1);assert.deepEqual(q.segments[1].window,{startTicks:110,endTicks:190});assert.equal(q.durationTicks,300);});
