'use strict';
const fs=require('node:fs'),path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {stageProposal}=require('../tools/stage-ai-patch.cjs');

test('AI source proposal edits an isolated snapshot and refuses a mismatched baseline',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-ai-patch-'));
 const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:['pipe','pipe','pipe']}).toString();
 try{
  git('init','-q');
  fs.writeFileSync(path.join(root,'README.md'),'approved\n');
  git('add','README.md');
  git('-c','user.name=fixture','-c','user.email=fixture@example.test','commit','-qm','baseline');
  const base=git('rev-parse','HEAD').trim();
  fs.writeFileSync(path.join(root,'README.md'),'proposed\n');
  const diff=git('diff');
  fs.writeFileSync(path.join(root,'README.md'),'approved\n');
  assert.throws(()=>stageProposal(root,{baseCommit:'a'.repeat(40),patch:diff}),/does not match/);
  const result=stageProposal(root,{baseCommit:base,patch:diff});
  assert.equal(fs.readFileSync(path.join(result,'README.md'),'utf8'),'proposed\n');
  assert.equal(fs.readFileSync(path.join(root,'README.md'),'utf8'),'approved\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(result,'DKTS-AI-PROPOSAL.json'),'utf8')).baseCommit,base);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
