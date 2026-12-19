'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const mods={},win={DKDSPluginModules:{define:(_id,key,value)=>mods[key]=value}};
for(const f of ['model','plot-lod'])new Function('window',fs.readFileSync(path.join(__dirname,'../integrations/dkds-native',f+'.js'),'utf8'))(win);
const {plotLod:L,model:m}=mods;
const tick=ms=>new Promise(r=>setTimeout(r,ms));
function rig(values,{workers=true}={}){
 let rev=1,reads=0,ranges=[],tasks=[],paused=false,allow=[];
 const store={artifactRevision:()=>rev,columnMetadata:()=>Object.entries(values).map(([key,v])=>({id:key,key,length:v.length})),
  readColumnRange:(id,key,{start,limit})=>{assert.ok(limit<=65536);reads+=limit;ranges.push([start,start+limit]);return {values:values[key].subarray(start,start+limit),artifactRevision:rev};}};
 const ctx={ui:{dom:{timeout:(f,ms)=>{const t=setTimeout(f,ms);return ()=>clearTimeout(t);}}},data:{artifacts:store},project:{current:()=>({id:'p'})}};
 if(workers)ctx.tasks={submit(name,{type,input}){
  assert.equal(name,'project-plot-rows');tasks.push(type);let stop=false;
  return {cancel:()=>stop=true,promise:(async()=>{if(paused&&type==='reduce')await new Promise(r=>allow.push(r));await tick(0);if(stop)throw Object.assign(Error('stopped'),{name:'AbortError'});
   return type==='index'?L.indexBlock(input,m):L.reduceBatch(input);})()};}};
 const engine=L.engine(ctx,m),slot=engine.slot();
 const plans=(axis='iv')=>[...m.plotPlans([{artifactId:'record',name:'test'}],store,{axis})].map(p=>({...p,revision:rev}));
 const update=(view,ps=plans(),render=()=>{})=>engine.show(slot,ps,{width:320,logY:false,...view},render);
 const ready=async()=>{for(let i=0;slot.pending&&i<4000;i++)await tick(2);assert.equal(slot.pending,false);assert.equal(slot.error,null);return slot.rows;};
 return {engine,slot,store,plans,update,ready,tasks,get ranges(){return ranges},get reads(){return reads},reset(){reads=0;ranges=[]},replace(){rev++},pause(){paused=true},resume(){paused=false;for(const fn of allow.splice(0))fn();},waiting:()=>allow.length};
}
test('overview reads every raw row, keeps single-sample spikes and holes omitted by old stratified intervals; zoom/CSV recover exact original indices',async()=>{
 const n=131072,pk=65551,gap=65538;
 const x=Float64Array.from({length:n},(_,i)=>i),y=Float64Array.from(x,i=>.3*Math.sin(i*.3));y[pk]=19;y[gap]=NaN;
 const h=rig({plannedDrainVoltageV:x,drainCurrentA:y});
 const old=m.curvesFromArtifacts([{artifactId:'record'}],h.store,{axis:'iv'});
 assert.ok(!old.some(c=>c.points.some(p=>p.y===19)));
 h.reset();const ps=h.plans();h.update({},ps);const home=(await h.ready())[0];
 assert.ok(home.points.length<=4*320+6);assert.ok(home.points.some(p=>p.rowIndex===pk&&p.y===19));assert.ok(home.points.some(p=>p.breakBefore&&p.rowIndex===gap+1));assert.equal(home.bounds.yMax,19);
 assert.ok(h.ranges.every(([a,b])=>b-a<=8192));assert.ok(h.tasks.includes('index')&&h.tasks.includes('reduce'));
 h.reset();h.update({xDomain:[65528,65564]},ps);const zoom=(await h.ready())[0];
 assert.deepEqual(zoom.points.filter(p=>p.x>=65528&&p.x<=65564).map(p=>[p.rowIndex,p.x,p.y]),
  Array.from({length:37},(_,j)=>65528+j).filter(i=>i!==gap).map(i=>[i,x[i],y[i]]));
 assert.ok(h.reads<=8192,'warm narrow view does not scan whole table');assert.ok(zoom.points.some(p=>p.rowIndex===gap+1&&p.breakBefore));
 h.update({},ps);assert.strictEqual((await h.ready())[0],home);
 const full=L.exactRows(ps[0],h.store,m)[0].points;assert.equal(full.length,n-1);assert.deepEqual(full.find(p=>p.rowIndex===pk),{x:pk,y:19,rowIndex:pk});
 assert.equal(y[pk],19);assert.ok(Number.isNaN(y[gap]));assert.ok(h.engine.bytes<=12*1024*1024);h.engine.dispose();
});
test('bidirectional acquisition is never X-sorted; log extrema and zero breaks, secondary signal and cycle membership survive',async()=>{
 const n=8192,h=n/2,x=Float64Array.from({length:n},(_,i)=>i<h?i:2*h-i),y=Float64Array.from(x,(v,i)=>i<h?1:-2),z=Float64Array.from(x,(v,i)=>i<h?5:7),cycle=Float64Array.from(x,()=>1);
 y[302]=0;y[303]=1e-21;y[305]=-12;
 const f=rig({plannedXVoltageV:x,drainCurrentA:y,gateCurrentA:z,cycle});const p=f.plans('xy|plannedXVoltageV|drainCurrentA,gateCurrentA');
 f.update({width:140,logY:true,xDomain:[290,315]},p);const [a,b]=await f.ready();
 assert.ok(a.points.some(v=>v.rowIndex===303&&v.breakBefore&&v.y===1e-21));assert.ok(a.points.some(v=>v.rowIndex===305&&v.y===-12));
 assert.ok(a.points.every((v,i)=>!i||v.rowIndex>a.points[i-1].rowIndex));assert.equal(a.points.filter(v=>v.x===308).length,2);assert.equal(b.points.filter(v=>v.x===308).length,2);
 assert.ok(!a.points.some(v=>v.rowIndex===302));assert.ok(b.points.some(v=>v.rowIndex===302));assert.notEqual(a.seriesSignal,b.seriesSignal);
 f.update({width:140},p);const linear=(await f.ready())[0];assert.ok(linear.points.every(v=>!v.breakBefore));assert.equal(linear.bounds.yMin,-12);f.engine.dispose();
});
test('stale viewport result never publishes after a newer zoom or changed revision; no-worker fallback agrees',async()=>{
 const n=16384,x=Float64Array.from({length:n},(_,i)=>i),y=Float64Array.from(x,i=>Math.cos(i));
 const f=rig({timeS:x,drainCurrentA:y}),p=f.plans('it');f.update({},p);await f.ready();
 f.pause();let writes=0;f.update({xDomain:[114,131]},p,()=>writes++);
 for(let i=0;i<100&&!f.waiting();i++)await tick(2);assert.ok(f.waiting());
 f.update({xDomain:[10314,10344]},p,()=>writes++);f.resume();const v=(await f.ready())[0];
 assert.equal(writes,1);assert.equal(v.points.filter(k=>k.x>=10314&&k.x<=10344).length,31);assert.ok(!v.points.some(k=>k.x===120));
 y[10322]=30;f.replace();f.update({xDomain:[10314,10344]},f.plans('it'));assert.equal((await f.ready())[0].points.find(k=>k.x===10322).y,30);
 const fallback=rig({timeS:x,drainCurrentA:y},{workers:false});fallback.update({xDomain:[10314,10344]},fallback.plans('it'));
 assert.deepEqual((await fallback.ready())[0].points,f.slot.rows[0].points);f.engine.dispose();fallback.engine.dispose();
});
test('flat/repeated X and a crossing with both endpoints outside are not jittered or invented',()=>{
 const list=L.reduceCurves([{points:[{x:1,y:0},{x:1,y:9},{x:1,y:-6},{x:1,y:4},{x:0,y:2},{x:10,y:3}]}],{width:40,xDomain:[4,6]})[0];
 assert.ok(list.points.some(q=>q.x===0)&&list.points.some(q=>q.x===10));
 const same=L.reduceCurves([{points:[{x:1,y:0},{x:1,y:9},{x:1,y:-6},{x:1,y:4}]}],{width:40})[0];assert.deepEqual(same.points.map(p=>p.y),[0,9,-6,4]);
});
test('retiring a source also stops an unused cold build but preserves work still shared by another frame',async()=>{
 const n=100000,x=Float64Array.from({length:n},(_,i)=>i),y=Float64Array.from(x,i=>Math.sin(i));
 const a=rig({timeS:x,drainCurrentA:y}),ps=a.plans('it');
 const second=a.engine.slot();let notifications=0;
 a.update({},ps,()=>assert.fail('retired first frame published'));
 a.engine.show(second,ps,{width:280,logY:false},()=>notifications++);
 a.update({},[],()=>assert.fail('empty source published'));
 for(let i=0;i<2000&&second.pending;i++)await tick(2);
 assert.equal(second.error,null);assert.equal(notifications,1);assert.ok(second.rows[0].points.length>1);assert.deepEqual(a.slot.rows,[]);
 const b=rig({timeS:x,drainCurrentA:y});b.update({},b.plans('it'),()=>assert.fail('closed frame published'));b.engine.release(b.slot);await tick(30);
 assert.ok(b.reads<2*n,'unobserved cold source consumed the full artifact');a.engine.dispose();b.engine.dispose();
});
