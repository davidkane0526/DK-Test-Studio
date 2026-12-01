'use strict';
// R-20261201-008: point-by-point (KXCI user mode) on RPM-attached SMUs.
// Hardware evidence: bench dc-pointbypoint-step / -no-gate / stop-pointbypoint-rpm-midrun (2026-12-01).
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../integrations/dkds-native');
const exec=fs.readFileSync(path.join(dir,'kxci-measurement.js'),'utf8');
const identity=fs.readFileSync(path.join(dir,'identity-core.js'),'utf8');
const runtime=fs.readFileSync(path.join(dir,'measurement-runtime.js'),'utf8');

test('user mode switches RPMs to SMU before US and back to PMU after outputs are off',()=>{
 const pre=exec.indexOf("await command('RP '+route.pmu+', 2')"),us=exec.indexOf("await command('US');");
 assert.ok(pre>0&&us>pre,'RP …, 2 precedes US');
 assert.ok(exec.indexOf("':PMU:OUTPUT:STATE '+route.pulseChannel+',0'")<pre,'PMU output off before switching');
 assert.match(exec,/PMU 正在测量或状态无法确认；未切换 RPM/);
 const off=exec.indexOf('const outputsOff=outputAttempted?await shutdown(j):true;'),back=exec.lastIndexOf("await command('RP '+route.pmu+', 0')");
 assert.ok(off>0&&back>off,'RPMs return to PMU only after DV off');
 assert.match(exec,/if\(!outputAttempted\)j\.shutdown=rpmRestored\?'not-started':'unconfirmed';/);
 assert.match(exec,/else if\(!rpmRestored\)j\.shutdown='unconfirmed';/);
 assert.doesNotMatch(runtime,/逐点模式不能经 RPM 输出/);
});

test('measurement whitelist admits only RPM routing, page and PMU-off commands for user mode',()=>{
 const m=/USER_RPM_PATTERN=(\/.*?\/);/.exec(identity);assert.ok(m);
 const pattern=eval(m[1]);
 for(const ok of ['RP PMU1-1, 2','RP PMU1-2, 0',':PMU:OUTPUT:STATE 2,0'])assert.ok(pattern.test(ok),ok);
 for(const bad of ['RP PMU1-1, 1',':PMU:OUTPUT:STATE 1,1','RP SMU1, 2',':PMU:EXECUTE'])assert.ok(!pattern.test(bad),bad);
});
