(() => {
'use strict';
// Experimental pure KXCI ABI adapter. Not registered in the plugin or connected
// to a device. A live transport must own and revoke the exclusive lease itself.
const MISSING=1e22, MAX=15999, LIB='DKTSCoRunCompile', MOD='PmusmuCorun';
const plans=new WeakSet(),headerPlans=new WeakMap();
const ok=(v,msg)=>{if(!v)throw Error(msg)};
const number=(x)=>typeof x==='number'&&Number.isFinite(x);
const within=(x,min,max)=>number(x)&&x>=min&&x<=max;
const integer=(x,min,max)=>within(x,min,max)&&Number.isInteger(x);
const list=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(number);
const tick=x=>{ok(within(x,0,604800),'duration outside native limit');const t=x*1e8;ok(Math.abs(t-Math.round(t))<=Math.max(1e-6,Math.abs(t)*2e-15),'duration not on 10 ns grid');return Math.round(t)};
const range=(source,rpm,i)=> (source===40?[.8,.01,.0001]:rpm?[.2,.01,.001,.0001,.00001,.000001,.0000001]:[.2,.01]).includes(i);
function sequence(a,src,vr,rate){
 ok(Array.isArray(a)&&a.length>=18&&a.length<=12288&&a.length%6===0&&a.every(number),'invalid segment array');
 let ticks=0,bound=0,last=0;
 for(let i=0;i<a.length;i+=6){const [v,w,d,m,ms,me]=a.slice(i,i+6),t=tick(d),x=tick(ms),y=tick(me);
  ok(v===last&&Math.abs(v)<=Math.min(src,vr)&&Math.abs(w)<=Math.min(src,vr)&&t>=2&&integer(m,0,2),'invalid segment or discontinuity');
  ok(m===0?x===0&&y===0:y>x&&y<=t,'invalid acquisition window');
  ticks+=t;ok(Number.isSafeInteger(ticks),'segment duration overflow');last=w;
  bound+=m===1?1:m===2?Math.ceil((y-x)/1e8*rate)+2:0;
 }
 ok(last===0&&bound>0,'sequence requires explicit zero endpoints and acquisition');
 return {ticks,bound};
}
function prepareCorun({cfg,wa,wb,opts,token,npa,npb},evidence){
 // This only checks a caller's *already resolved* evidence; no object can prove
 // exclusivity by itself. Do not use this in a live path until transport enforces it.
 ok(list(cfg,21)&&list(opts,6),'invalid ABI array');
 ok(integer(cfg[0],1,4)&&integer(cfg[1],1,8)&&[0,1].includes(cfg[2])&&[0,1].includes(cfg[3]),'invalid instrument topology');
 const lease=evidence?.lease, topology=evidence?.topology;
 ok(lease&&lease.active===true&&lease.exclusive===true&&typeof lease.id==='string'&&lease.id&&typeof evidence.attemptId==='string'&&evidence.attemptId&&typeof lease.serial==='string'&&lease.serial&&
   topology?.serial===lease.serial&&topology?.verified===true&&topology.pmuCard===cfg[0]&&
   Array.isArray(topology.channels)&&topology.channels.length===2&&topology.channels[0]?.channel===1&&topology.channels[1]?.channel===2&&
   topology.channels.every((c,i)=>c&&c.card===cfg[0]&&typeof c.rpm==='boolean'&&Number(c.rpm)===cfg[2+i])&&
   topology.smu===cfg[1]&&topology.smuDirect===true&&Array.isArray(topology.rpmMappedSmu)&&topology.rpmMappedSmu.every(x=>integer(x,1,8))&&!topology.rpmMappedSmu.includes(cfg[1])&&topology.rpmMappingComplete===true,'verified independent topology and exclusive lease required');
 cfg=cfg.slice();cfg[20]=1;
 for(let i=0;i<2;i++)ok([10,40].includes(cfg[4+i])&&[10,40].includes(cfg[6+i])&&range(cfg[4+i],cfg[2+i],cfg[8+i])&&within(cfg[10+i],1e-9,cfg[4+i]===10?.2:.4)&&within(cfg[12+i],1,1e7),'invalid PMU range/load/limit');
 ok(within(cfg[15],.01,210)&&within(cfg[16],1e-12,1.05)&&within(cfg[17],1e-12,cfg[16])&&Math.abs(cfg[14])<=cfg[15]&&within(cfg[18],.01,10)&&within(cfg[19],.001,100),'invalid SMU range or bias');
 ok(integer(token,1,2147483647)&&integer(opts[0],1,1e12)&&within(opts[1],1e3,200e6)&&within(opts[2],0,604800)&&within(opts[3],.001,604800)&&integer(opts[4],1,888)&&within(opts[5],0,opts[3])&&opts[5]<opts[3],'invalid options or receipt token');
 const rate=200e6/Math.floor(200e6/opts[1]),a=sequence(wa,cfg[4],cfg[6],rate),b=sequence(wb,cfg[5],cfg[7],rate),duration=a.ticks/1e8*opts[0],nsmu=opts[4]*18;
 ok(a.ticks===b.ticks&&within(duration,.001,604800)&&opts[2]+(opts[4]-1)*opts[3]<duration,'unequal sequence duration or SMU schedule outside sequence');
 ok(integer(npa,4,MAX)&&integer(npb,4,MAX)&&npa%4===0&&npb%4===0&&a.bound*opts[0]<=npa/4&&b.bound*opts[0]<=npb/4,'PMU output capacity below conservative footprint');
 const args=[cfg,21,wa,wa.length,wb,wb.length,opts,6,token,'',nsmu,'',npa,'',npb,'',32,''];
 const plan=Object.freeze({abi:1,leaseId:lease.id,attemptId:evidence.attemptId,serial:lease.serial,token,nsmu,npa,npb,rate,duration,
  description:'GD '+LIB+' '+MOD,execute:'EX '+LIB+' '+MOD+'('+args.map(v=>Array.isArray(v)?v.join(';'):v).join(',')+')',
  metaQuery:'GP 16 32',receiptQuery:'GP 18'}); plans.add(plan);return plan;
}
function values(raw,count){
 ok(typeof raw==='string'&&integer(count,1,MAX)&&raw.length<=count*64+16,'invalid GP response length');
 const parts=raw.replace(/[\r\n\0]+$/,'').trim().replace(/;$/,'').split(';');
 ok(parts.length===count,'GP response count mismatch');
 return parts.map(s=>{s=s.trim();ok(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s),'invalid GP numeric literal');const n=Number(s);ok(Number.isFinite(n),'nonfinite GP value');return n});
}
function parseHeader(plan,metaRaw,receiptRaw,binding){
 ok(plans.has(plan)&&binding?.leaseId===plan.leaseId&&binding?.attemptId===plan.attemptId&&binding?.token===plan.token&&binding?.serial===plan.serial&&binding?.exCompleted===true&&binding?.idleConfirmed===true,'GP results not bound to this exclusive completed EX');
 const meta=values(metaRaw,32),receipt=values(receiptRaw,1)[0],rc=meta[0];
 ok(integer(rc,-2147483648,0)&&integer(meta[2],1,10)&&((rc===0&&receipt===plan.token)||(rc<0&&receipt===0)),'inconsistent or stale EX receipt');
 const counts=[meta[3],meta[6],meta[8]],capacity=[plan.nsmu/9,plan.npa/4,plan.npb/4];
 counts.forEach((n,i)=>ok(integer(n,0,capacity[i]),'output count outside capacity'));
 for(const [available,fetched] of [[meta[5],counts[1]],[meta[7],counts[2]]])ok(available===MISSING?fetched===0:integer(available,fetched,2147483647),'invalid available/fetched count');
 for(const i of [4,23,24,26,27,28])ok(integer(meta[i],0,counts[0]),'invalid SMU classification count');
 ok(meta[26]+meta[27]===meta[4]&&meta[4]+meta[23]+meta[24]+meta[28]<=counts[0],'SMU classifications inconsistent');
 if(rc===0)ok(meta[26]>0&&meta[27]>0&&meta[24]===0&&meta[5]===meta[6]&&meta[7]===meta[8]&&meta[6]>0&&meta[8]>0,'success receipt contradicts native metadata');
 const header=Object.freeze({receipt,rc,metadata:Object.freeze(meta),counts:Object.freeze(counts),complete:rc===0,
  queries:Object.freeze(counts.map((n,i)=>n?'GP '+[10,12,14][i]+' '+n*[9,4,4][i]:null))});headerPlans.set(header,plan);return header;
}
function parseRows(plan,header,raws){
 ok(plans.has(plan)&&headerPlans.get(header)===plan&&Array.isArray(raws)&&raws.length===3,'invalid row response');
 const arrays=raws.map((s,i)=>{const n=header.counts[i],w=[9,4,4][i];if(n===0){ok(s==null,'unexpected GP for zero rows');return []}const a=values(s,n*w),rows=[];for(let j=0;j<a.length;j+=w)rows.push(a.slice(j,j+w));return rows});
 let previous=-1,activeI=0,activeV=0,miss=0,invalid=0,late=0;
 for(const r of arrays[0]){
  const [slot,q,begin,end,before,after,code,raw,kind]=r;
  ok(integer(slot,0,plan.nsmu/18-1)&&integer(q,0,1)&&slot*2+q>previous&&begin>=0&&end>=begin&&integer(before,-2147483648,2147483647)&&integer(after,-2147483648,2147483647)&&integer(code,-2147483648,2147483647)&&integer(kind,0,5),'invalid SMU row');
  previous=slot*2+q;
  if(kind===1){ok(before===1&&after===1&&code>=0&&Math.abs(raw)<MISSING,'invalid active read');q?activeV++:activeI++}
  if(kind===2){ok(raw===MISSING,'missing row does not carry absent marker');miss++}
  if(kind===4){ok(Math.abs(raw)>=MISSING,'invalid sentinel row');invalid++}
  if(kind===5){ok(before===1&&after===1&&code>=0&&Math.abs(raw)<MISSING,'invalid late read');late++}
 }
 for(const rows of arrays.slice(1))for(const r of rows)ok(integer(r[3],0,4294967295),'invalid raw PMU status');
 const m=header.metadata;ok(activeI===m[26]&&activeV===m[27]&&miss===m[23]&&invalid===m[24]&&late===m[28],'raw rows disagree with classifications');
 const rawRecords=raws.map((s,i)=>{if(s==null)return [];const literals=s.replace(/[\r\n\0]+$/,'').trim().replace(/;$/,'').split(';'),w=[9,4,4][i],rows=[];for(let j=0;j<literals.length;j+=w)rows.push(literals.slice(j,j+w).join(';'));return rows});
 return {complete:header.complete,receipt:header.receipt,rc:header.rc,metadata:m.slice(),rawRecords,smu:arrays[0],pmuA:arrays[1],pmuB:arrays[2],timebases:'independent',physicalOverlapVerified:false};
}
const api=Object.freeze({prepareCorun,parseHeader,parseRows,isPlan:plan=>plans.has(plan),isHeaderForPlan:(plan,header)=>headerPlans.get(header)===plan});
if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','dkts-corun-wire',api,{replace:true});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
