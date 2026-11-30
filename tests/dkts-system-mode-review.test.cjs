'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compileSystemPlan,parseSystemValues,executeSystemTask,systemNumber}=require('../integrations/dkds-native/kxci-measurement.js');
const slot={"family":"SMU","channel":1,"preamplifier":false};
const base={"plan":{"loops":1,"xSweep":{"terminal":"drain","repeats":1,"delayMs":0,"segments":[{"startV":0,"stopV":0.2,"stepV":0.1,"points":3,"rangeA":"auto","delayMs":0}]},"pSweep":null,"fixedVoltages":{"drain":0.1},"portSettings":{"drain":{"rangeMode":"auto","complianceA":0.001}}},"channels":{"drain":1},"active":["drain"]};
test('Rev F native DC setup and source formatting',()=>{const program=compileSystemPlan(base,{}, {slots:[slot,{family:'SMU',channel:2}]});assert.ok(program.setup.includes('CH2'));assert.ok(program.setup.includes('VR1,0,0.2,0.1,0.001'));assert.ok(program.setup.includes("LI 'V1','I1'"));assert.equal(program.count,3);assert.ok(systemNumber(1e-12).length<=12);assert.deepEqual(parseSystemValues('N0,C1E-9,').map(v=>v.status),['N','C']);});
test('native test starts once and gets instrument data without DV/TI',async()=>{const program=compileSystemPlan(base,{}, {slots:[slot]});let started=false,commands=[],rows=[];const result=await executeSystemTask(program,{command:async c=>{commands.push(c);if(c==='ME1')started=true;if(c==='SP')return started?'1':'0';if(c==="DO 'V1'")return 'N0,N0.1,N0.2';if(c==="DO 'I1'")return 'N1E-9,N2E-9,N3E-9';if(c==="DO 'CH1T'")return '0,0.1,0.2';return '';},wait:async()=>{},cancelled:()=>false,onBatch:r=>rows.push(...r),onPreview:()=>{}});assert.equal(result.state,'completed');assert.equal(commands.filter(c=>c==='ME1').length,1);assert.ok(!commands.some(c=>/^(DV|TI)/.test(c)));assert.equal(rows.length,3);assert.equal(rows[0].timeS,0);});

test('malformed data columns must not collapse empty values',()=>{assert.throws(()=>parseSystemValues('N0,,N1'),/Invalid KXCI reading/);});

test('SO (0x0E) separated readings from a real 4200A parse like commas',()=>{
 // Verbatim DO reply recorded from 4200A 1498377 (DC test, 11 points).
 const raw='N 92.68073E-06\x0eN 100.0899E-03\x0eN 200.0724E-03\x0eN 300.0977E-03\x0eN 400.0909E-03\x0eN 500.0994E-03\x0eN 600.1216E-03\x0eN 700.0907E-03\x0eN 800.1334E-03\x0eN 900.1024E-03\x0eN 1.000107E+00\x0e';
 const values=parseSystemValues(raw);
 assert.equal(values.length,11);
 assert.ok(values.every(v=>v.status==='N'));
 assert.equal(values[0].value,92.68073e-6);
 assert.equal(values[10].value,1.000107);
 assert.throws(()=>parseSystemValues('N0\x0e\x0eN1'),/Invalid KXCI reading/);
});

test('native test completes when DO columns use SO separators',async()=>{const program=compileSystemPlan(base,{}, {slots:[slot]});let started=false,rows=[];const result=await executeSystemTask(program,{command:async c=>{if(c==='ME1')started=true;if(c==='SP')return started?'1':'0';if(c==="DO 'V1'")return 'N 0\x0eN 0.1\x0eN 0.2\x0e';if(c==="DO 'I1'")return 'N 1E-9\x0eN 2E-9\x0eN 3E-9\x0e';if(c==="DO 'CH1T'")return '0\x0e0.1\x0e0.2\x0e';return '';},wait:async()=>{},cancelled:()=>false,onBatch:r=>rows.push(...r),onPreview:()=>{}});assert.equal(result.state,'completed',result.error);assert.equal(rows.length,3);});

test('preserve real zero and trim only unmeasured timestamp suffix',()=>{
 const {acquiredColumnPrefix}=require('../integrations/dkds-native/kxci-measurement.js');
 const program=compileSystemPlan(base,{}, {slots:[slot]});
 const columns={'V1':parseSystemValues('N0,N0.1,0'),'I1':parseSystemValues('N0,C1E-9,0'),'CH1T':parseSystemValues('0,0.1,0')};
 const real=acquiredColumnPrefix(program,columns);
 assert.equal(real.CH1T.length,2);assert.equal(real.CH1T[0].value,0);assert.equal(real.I1[1].status,'C');
 assert.throws(()=>acquiredColumnPrefix(program,{...columns,CH1T:parseSystemValues('0.1,0,0.3')}),/时间戳中间/);
});

test(':ERROR:LAST:GET ACK means no error; real error text is trimmed',()=>{
 const {kxciLastError}=require('../integrations/dkds-native/kxci-measurement.js');
 // Verbatim replies recorded from 4200A 1498377.
 assert.equal(kxciLastError('ACK'),'');
 assert.equal(kxciLastError('ACK\0'),'');
 assert.equal(kxciLastError('KXCI command error. (-992)\r\n'),'KXCI command error. (-992)');
 assert.equal(kxciLastError('No error (0)'),'');
 assert.equal(kxciLastError(''),'');
});
