'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
test('the plugin starts, draws its workspace and blocks invalid settings with the real framework parts',()=>{
 const run=spawnSync(process.execPath,[path.join(__dirname,'test-dkds-native-host.cjs')],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);
 assert.match(run.stdout,/PASS/);
});
