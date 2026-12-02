'use strict';
// Regression: the disk cleanup once shipped with a Bash syntax error and stopped a release build.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const child=require('node:child_process');
const lines=fs.readFileSync(path.join(__dirname,'../.github/workflows/dkts-framework-contract.yml'),'utf8').split(/\r?\n/);
const indexOf=name=>lines.findIndex(line=>line.trim().startsWith('- name: '+name));
const script=name=>{
 const at=indexOf(name);
 assert.ok(at>0,name);
 const start=lines.findIndex((line,i)=>i>at&&line.trim()==='run: |')+1,body=[];
 for(let i=start;i<lines.length&&lines[i].startsWith(' '.repeat(10));i++)body.push(lines[i].slice(10));
 return body.join('\n')+'\n';
};
test('disk cleanup runs after the APK check, before the emulator, and keeps the APK',()=>{
 const order=['Verify package ID and DKTS UI','Free disk space before installing','Launch real DKDS-derived Android'].map(indexOf);
 assert.ok(order[0]>0&&order[0]<order[1]&&order[1]<order[2]);
 assert.ok(script('Free disk space before installing').includes('test -s "$app/build/outputs/apk/release/app-release.apk"'));
});
test('disk scripts have valid Bash syntax',context=>{
 for(const name of ['Free disk space before installing','Report disk space when the Android job fails']){
  const check=child.spawnSync('bash',['-n'],{input:script(name),encoding:'utf8'});
  if(check.error)return context.skip('bash is not available');
  assert.equal(check.status,0,check.stderr);
 }
});
