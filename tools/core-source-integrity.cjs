'use strict';
// A GitHub checkout and the clean git-archive ZIP must describe the same files.
// Store SHA-256 of sorted [relative path, Git blob ID] rows beside the pin.
// The pin updater reads the committed tree, NEVER a local worktree or index.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {isUtf8}=require('node:buffer'),{execFileSync}=require('node:child_process');
const ignored=new Set(['.git','node_modules','dist','.expo','.gradle','.cache','coverage','build']);
// DKDS regenerates the runtime, SDK and per-plugin ZIPs. None should
// participate in either the input digest or the source copied to the host.
const generated=new Set(['assets/dkds-icon.png','mobile/assets/adaptive-icon.png','mobile/assets/icon.png',
 'src/generated/dkds-sdk-export.zip','src/generated/plugin-index.js','src/generated/runtime/app.js',
 'src/generated/runtime/plugin-kernel.js','src/generated/runtime/ui-infrastructure.js','src/generated/sdk-authoring-reference.js']);
const git=(root,args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
const isGenerated=rel=>generated.has(rel)||rel==='src/generated/plugins'||rel.startsWith('src/generated/plugins/')||
 rel==='src/generated/document-reader'||rel.startsWith('src/generated/document-reader/');
const digest=rows=>crypto.createHash('sha256').update(JSON.stringify(rows.sort(([a],[b])=>a<b?-1:a>b?1:0))).digest('hex');
function committedDigest(root,commit){
 if(!/^[0-9a-f]{40}$/.test(commit))throw Error('Expected complete DKDS Git SHA');
 const rows=git(root,['ls-tree','-rz','--full-tree',commit]).split('\0').filter(Boolean).map(line=>{
  const m=/^100(?:644|755) blob ([0-9a-f]{40})\t(.+)$/.exec(line);
  if(!m)throw Error('DKDS pin contains non-file entry: '+line);
  return [m[2],m[1]];
 });
 if(rows.some(([rel])=>isGenerated(rel)||rel.split('/').some(p=>ignored.has(p))))
  throw Error('DKDS pin now tracks an excluded output; review staging exclusions');
 return digest(rows);
}
function inspect(root){
 const rows=[];
 function walk(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   if(ignored.has(entry.name))continue;
   const file=path.join(dir,entry.name),rel=path.relative(root,file).split(path.sep).join('/');
   if(isGenerated(rel))continue;
   if(entry.isDirectory()){walk(file);continue;}
   if(!entry.isFile())throw Error('DKDS source contains a link or non-file: '+rel);
   let bytes=fs.readFileSync(file);
   // .cmd/.ps1 and Windows text checkouts use CRLF, whereas Git records LF.
   if(bytes.includes(13)&&!bytes.includes(0)&&isUtf8(bytes))bytes=Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'));
   rows.push([rel,crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')]);
  }
 }
 walk(root);
 return {sourceTreeSha256:digest(rows),fileCount:rows.length,files:rows.map(row=>row[0])};
}
function ensureLocalOnly(env=process.env){
 if(env.CI||env.GITHUB_ACTIONS||env.DKTS_FINAL_BUILD)throw Error('Local Core preview is forbidden in CI or final builds');
}
function checkSnapshot(root,pin,{localPreview=false,testFixture=false}={}){
 if(localPreview)ensureLocalOnly();
 const {sourceTreeSha256,fileCount}=inspect(root);
 const verified=!localPreview&&!testFixture;
 if(verified&&sourceTreeSha256!==pin.sourceTreeSha256)
  throw Error('DKDS snapshot differs from pinned source '+pin.commit+'; use a clean checkout or the matching source archive');
 return {sourceTreeSha256,fileCount,verified,commit:verified?pin.commit:null,
  ...(verified?{}:{baseCommit:pin.commit,sourceMode:testFixture?'test-fixture':'local-preview'})};
}
function stageSnapshot(source,target,pin,options={}){
 const checkout=fs.existsSync(path.join(source,'.git'));
 if(checkout&&!options.localPreview){
  if(git(source,['rev-parse','HEAD']).trim()!==pin.commit||committedDigest(source,pin.commit)!==pin.sourceTreeSha256)
   throw Error('DKDS checkout must match commit and tree of the recorded pin');
 }
 fs.cpSync(source,target,{recursive:true,filter:file=>{
  if(file===source)return true;
  if(ignored.has(path.basename(file))||isGenerated(path.relative(source,file).split(path.sep).join('/')))return false;
  if(fs.lstatSync(file).isSymbolicLink())throw Error('DKDS source links are not supported: '+file);
  return true;
 }});
 // Verify the bytes in the actual stage, before any product code is loaded.
 return checkSnapshot(target,pin,options);
}
module.exports={committedDigest,inspect,ensureLocalOnly,checkSnapshot,stageSnapshot};
