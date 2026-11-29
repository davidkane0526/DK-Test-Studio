#!/usr/bin/env node
'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');

function stageProposal(repo,proposal,outRoot=path.join(repo,'dist')){
 const git=(args,options={})=>execFileSync('git',args,{cwd:repo,stdio:['pipe','pipe','pipe'],...options});
 const base=String(proposal?.baseCommit||'');
 const patch=String(proposal?.patch||'');
 if(!/^[a-f0-9]{40}$/.test(base)||!patch.startsWith('diff --git ')||Buffer.byteLength(patch)>240000)
  throw Error('Invalid bounded DKTS source proposal');
 if(git(['rev-parse','HEAD']).toString().trim()!==base)
  throw Error('The proposal baseline does not match the checked-out commit');
 if(/^(?:new file|old|new) mode (?:120000|160000)$|^GIT binary patch\s*$/m.test(patch))
  throw Error('Executable source proposals must be text changes without symlinks or submodules');
 fs.mkdirSync(outRoot,{recursive:true});
 const target=fs.mkdtempSync(path.join(outRoot,'ai-source-'));
 try{
  const tar=git(['archive','--format=tar',base],{maxBuffer:64*1024*1024});
  execFileSync('tar',['-xf','-','-C',target],{input:tar});
  const env={...process.env,GIT_CEILING_DIRECTORIES:path.dirname(target)};
  delete env.GIT_DIR;delete env.GIT_WORK_TREE;delete env.GIT_INDEX_FILE;
  const apply=flags=>execFileSync('git',['apply',...flags,'-'],{cwd:target,env,input:patch,stdio:['pipe','pipe','pipe']});
  apply(['--check']);
  apply([]);
  fs.writeFileSync(path.join(target,'DKTS-AI-PROPOSAL.json'),JSON.stringify(proposal,null,2)+'\n',{flag:'wx'});
  return target;
 }catch(error){fs.rmSync(target,{recursive:true,force:true});throw error;}
}

if(require.main===module){
 const file=process.argv[2];
 if(!file){process.stderr.write('Usage: node tools/stage-ai-patch.cjs proposal.json\n');process.exitCode=2;}
 else{
  try{const repo=path.resolve(__dirname,'..'),proposal=JSON.parse(fs.readFileSync(file,'utf8'));
   process.stdout.write(stageProposal(repo,proposal)+'\n');}
  catch(error){process.stderr.write(String(error.stderr?.toString().trim()||error.message)+'\n');process.exitCode=1;}
 }
}
module.exports={stageProposal};
