'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {load,cacheHarness,axesHarness}=require('./helpers/plot-memory.cjs');

test('4200 display cache evicts old selections, reuses hot ones, respects revisions and drops entries on refresh and deactivate',()=>{
 const {resultsPanel,model}=load(),h=cacheHarness(resultsPanel,model,32768);
 const get=id=>h.read('r'+id);
 const first=get(0),lastSource=first[0].source,expected=first[0].points.map(p=>[p.x,p.y]);
 assert.strictEqual(get(0),first,'unchanged selection is reused');
 // 32 complete records and axes on one unchanged project, no new acquisition.
 for(let i=1;i<=32;i++)get(i);
 const hot=get(32);assert.strictEqual(get(32),hot);
 const rebuilt=get(0);assert.notStrictEqual(rebuilt,first,'older display arrays must be evicted');
 assert.deepEqual(rebuilt[0].points.map(p=>[p.x,p.y]),expected);
 assert.deepEqual(rebuilt[0].source,lastSource);
 h.revision++;assert.notStrictEqual(get(0),rebuilt);
 const beforeRefresh=get(0);h.api.refreshData();assert.notStrictEqual(get(0),beforeRefresh);
 const beforeClose=get(0);h.api.clearPlotCache();assert.notStrictEqual(get(0),beforeClose);
});

test('oversized display results are returned in full but not retained; the point budget also applies below the entry limit',()=>{
 const {resultsPanel,model}=load(),h=cacheHarness(resultsPanel,model,1);
 let count=0,n=40000;
 const points=Array(n).fill({x:1,y:1});
 const large={...model,curvesFromArtifacts(){count++;return [{points:points.slice(0,n)}];}};
 const f=cacheHarness(resultsPanel,large,1);
 const first=f.read('r0');const second=f.read('r1');assert.equal(count,2);
 assert.strictEqual(f.read('r1'),second);
 assert.notStrictEqual(f.read('r0'),first,'two 40000-point entries exceed 65536');
 // Oversize data must neither truncate nor displace the hot entry.
 n=70000;points.length=n;points.fill({x:1,y:1},40000);
 const keep=f.read('r0'),a=f.read('big'),b=f.read('big');
 assert.equal(a[0].points.length,70000);assert.notStrictEqual(a,b);assert.strictEqual(f.read('r0'),keep);
 const tiny=h.read('r0');for(let i=1;i<12;i++)h.read('r'+i);
 assert.notStrictEqual(h.read('r0'),tiny,'tiny entries have their own count limit');
});

test('streaming bounds preserve both Y axes, units, precision, source order, masking, viewport and planned X range',()=>{
 const {plotsPanel,model}=load();
 const left=[{x:-2,y:1e-9},{x:4,y:3e-9},{x:Infinity,y:NaN}];
 const right=[{x:-1,y:-6e-6},{x:1,y:3e-6}];
 const f=axesHarness(plotsPanel,model,'xy|plannedXVoltageV|drainCurrentA,gateCurrentA',[
  {seriesSignal:model.XY_SIGNALS.drainCurrentA[0],points:left},{seriesSignal:model.XY_SIGNALS.gateCurrentA[0],points:right}
 ],{follow:true,plan:[-100,100]});
 const {spec}=f.view,curves=spec.getCurves(),share=.05*1.4;
 assert.strictEqual(curves[0].points,left);assert.strictEqual(curves[1].points,right);assert.equal(curves[1].yAxis,'right');
 assert.deepEqual(spec.getView(),{xDomain:[-110,110],yDomain:[1e-9-(3e-9-1e-9)*share,3e-9+(3e-9-1e-9)*share],
  y2Domain:[-6e-6-(3e-6+6e-6)*share,3e-6+(3e-6+6e-6)*share]});
 assert.match(spec.yTitle,/\(nA\)$/);assert.match(spec.y2Title,/\(µA\)$/);
 f.view.displayYAxisType='log';spec.getCurves();assert.match(spec.yTitle,/\(A\)$/);assert.equal(spec.yTickFormat(1e-9),'1 nA');
 spec.setView({xDomain:[-1,1]});assert.deepEqual(spec.getView().xDomain,[-1,1]);
 const g=axesHarness(plotsPanel,model,'xy|timeS|drainCurrentA,gateCurrentA',[{seriesSignal:model.XY_SIGNALS.gateCurrentA[0],points:[{x:0,y:0}]}]);
 g.view.spec.getCurves();assert.deepEqual(g.view.spec.getView(),{xDomain:[-.05,.05],yDomain:[-share,share]});
 const blank=axesHarness(plotsPanel,model,'iv',[{points:[{x:NaN,y:Infinity}]}]);blank.view.spec.getCurves();assert.deepEqual(blank.view.spec.getView(),{});
});

test('4200 compare can render a 262144-point overlay without spreading into function arguments or changing points',()=>{
 const {plotsPanel,model}=load();
 const item=Array.from({length:8192},(_,i)=>({x:i+.25,y:(i-4000)*1e-9}));
 const records=Array.from({length:32},(_,i)=>({id:'row'+i,points:item}));
 const f=axesHarness(plotsPanel,model,'iv',records),out=f.view.spec.getCurves();
 assert.equal(out.length,32);assert.ok(out.every((c,i)=>c.points===records[i].points));
 assert.deepEqual(f.view.spec.getView().xDomain,[.25-8191*.05,8191.25+8191*.05]);
});
