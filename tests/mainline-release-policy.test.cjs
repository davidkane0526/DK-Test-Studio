'use strict';
// Hermetic Git fixtures: only file:// transport is allowed and only a temporary
// scratch repository is mutated. No network, production token or release run.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {pathToFileURL}=require('node:url');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const content=file=>fs.readFileSync(path.join(root,file),'utf8');
const upstream='davidkane0526/DK-Data-Studio';
const assets=['DK-Data-Studio-Windows-Portable.exe','DK-Data-Studio-Android-arm64.apk'].map(name=>({name}));
const release=tag_name=>({tag_name,assets});
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-pin-fixture-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const bare=path.join(dir,'upstream.git'),app=path.join(dir,'app');
 const env={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:path.join(dir,'gitconfig'),
  GIT_ALLOW_PROTOCOL:'file',GIT_TERMINAL_PROMPT:'0',GIT_AUTHOR_NAME:'Fixture',GIT_COMMITTER_NAME:'Fixture',
  GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_EMAIL:'fixture@example.invalid'};
 for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_OBJECT_DIRECTORY','GIT_COMMON_DIR','GIT_CONFIG_COUNT','GH_TOKEN','GITHUB_TOKEN','DKTS_DKDS_SOURCE','DKTS_LOCAL_CORE_PREVIEW'])delete env[key];
 const git=(args,input)=>execFileSync('git',args,{cwd:dir,env,input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
 git(['init','-q','--bare',bare]);
 const run=(args,input)=>git(['-C',bare,...args],input);
 run(['config','uploadpack.allowFilter','true']);
 const make=(version,parent)=>{
  const blob=run(['hash-object','-w','--stdin'],JSON.stringify({name:'dk-data-studio',version}));
  const tree=run(['mktree'],'100644 blob '+blob+'\tpackage.json\n');
  return run(['commit-tree',tree,...(parent?['-p',parent]:[]),'-m',version]);
 };
 const a=make('1.0.0'),b=make('1.1.0',a),c=make('1.2.0',b),dev=make('9.0.0',a);
 run(['update-ref','refs/heads/main',c]);run(['update-ref','refs/heads/dev',dev]);
 run(['tag','v1.0.0',a]);run(['tag','v1.1.0',b]);run(['tag','-a','v1.2.0','-m','annotated',c]);run(['tag','v9.0.0',dev]);
 git(['config','--file',env.GIT_CONFIG_GLOBAL,'url.'+pathToFileURL(bare).href+'.insteadOf','https://github.com/'+upstream+'.git']);
 fs.mkdirSync(path.join(app,'tools'),{recursive:true});
 for(const file of ['dkds-source','dkds-mainline','core-source-integrity','follow-dkds'])
  fs.copyFileSync(path.join(root,'tools',file+'.cjs'),path.join(app,'tools',file+'.cjs'));
 const pin={repository:upstream,branch:'main',commit:a,version:'1.0.0',sourceTreeSha256:'fixture'};
 const write=(f,value)=>fs.writeFileSync(path.join(app,f),value);
 write('tools/dkds-pin.json',JSON.stringify(pin));write('package.json','{"version":"0.2.0"}');
 write('README.md','V0.2.0');write('BUILD-INFO.md','V0.2.0');
 const snapshot=()=>['tools/dkds-pin.json','package.json','README.md','BUILD-INFO.md'].map(f=>fs.readFileSync(path.join(app,f),'utf8'));
 const node=(...args)=>spawnSync(process.execPath,args,{cwd:app,env,encoding:'utf8',timeout:30000});
 const check=rows=>node('-e','global.fetch=async()=>({ok:true,json:async()=>'+JSON.stringify(rows)+'});require("./tools/follow-dkds.cjs").check().then(x=>console.log(JSON.stringify(x)),err=>{console.error(err.message);process.exitCode=1})');
 return {a,b,c,dev,pin,env,write,run,snapshot,node,check};
}
test('main ancestry beats a higher unmerged release; lightweight and annotated tags resolve to commits',t=>{
 const f=fixture(t),before=f.snapshot();
 const choose=rows=>{const result=f.check(rows);assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
 assert.equal(choose([release('v9.0.0'),release('v1.1.0')]).commit,f.b);
 const picked=choose([release('v1.2.0'),release('v9.0.0'),release('v1.1.0')]);
 assert.equal(picked.version,'1.2.0');assert.equal(picked.commit,f.c);
 assert.notEqual(f.c,f.run(['rev-parse','v1.2.0']));
 assert.equal(choose([release('v9.0.0'),release('v1.0.0')]).newer,false);
 assert.equal(choose([{...release('v1.2.0'),draft:true},{...release('v1.1.0'),assets:assets.slice(0,1)}]).newer,false);
 assert.deepEqual(f.snapshot(),before);
 const applied=f.node('tools/follow-dkds.cjs','apply',picked.commit,picked.version);
 assert.equal(applied.status,0,applied.stderr);
 const [pin,pkg,readme,info]=f.snapshot();assert.equal(JSON.parse(pin).commit,f.c);
 assert.equal(JSON.parse(pin).version,'1.2.0');assert.match(JSON.parse(pin).sourceTreeSha256,/^[a-f0-9]{64}$/);
 assert.equal(JSON.parse(pkg).version,'0.2.1');assert.equal(readme,'V0.2.1');assert.equal(info,readme);
});
test('reject a dev commit, a tag object, changed main, missing tags, version mismatch or unavailable Git without advancing the pin or app',t=>{
 const f=fixture(t),initial=f.snapshot();
 const reject=(r)=>{assert.notEqual(r.status,0);assert.deepEqual(f.snapshot(),initial);};
 reject(f.node('tools/follow-dkds.cjs','apply',f.dev,'9.0.0'));
 reject(f.node('tools/dkds-source.cjs','update',f.dev));
 reject(f.node('tools/dkds-source.cjs','update',f.run(['rev-parse','v1.2.0'])));
 reject(f.node('tools/follow-dkds.cjs','apply',f.b,'1.2.0'));
 reject(f.check([release('v4.4.4')]));
 f.run(['update-ref','refs/heads/main',f.b]);
 reject(f.node('tools/follow-dkds.cjs','apply',f.c,'1.2.0'));
 f.env.GIT_ALLOW_PROTOCOL='none';
 reject(f.check([release('v1.1.0')]));
 reject(f.node('tools/dkds-source.cjs','update'));
});
test('main-only direct update works; an edited branch field cannot authorize a release',t=>{
 const f=fixture(t),result=f.node('tools/dkds-source.cjs','update');assert.equal(result.status,0,result.stderr);
 assert.equal(JSON.parse(f.snapshot()[0]).commit,f.c);
 f.write('tools/dkds-pin.json',JSON.stringify({...f.pin,branch:'dev'}));
 const before=f.snapshot();
 for(const r of [f.node('tools/dkds-mainline.cjs'),f.node('tools/dkds-source.cjs','update'),f.check([release('v9.0.0')])])assert.notEqual(r.status,0);
 assert.deepEqual(f.snapshot(),before);
});
test('manual and held workflows stay on main and validate source before publication',()=>{
 const read=n=>content('.github/workflows/'+n+'.yml').replace(/\r\n?/g,'\n');
 for(const n of ['dkts-framework-contract','follow-dkds','publish-held-build','core-pages','ui-update','source-zip']){
  const firstJob=read(n).split('jobs:\n')[1].split('runs-on:')[0];
  assert.match(firstJob,/if: (?:\$\{\{ )?github\.ref == 'refs\/heads\/main'/,n);
 }
 const held=read('publish-held-build');
 assert.match(held,/\.head_branch == "main" and \.head_repository\.full_name == \$repo/);
 assert.match(held,/\.conclusion == "success"/);assert.match(held,/\.event == "workflow_dispatch"/);
 assert.match(held,/\.github\/workflows\/dkts-framework-contract\.yml/);
 assert.ok(held.indexOf('node tools/dkds-mainline.cjs "$SOURCE"')<held.indexOf('git checkout --detach "$SOURCE"'));
 assert.match(read('core-pages'),/workflow_run\.head_branch == 'main'/);
 for(const workflow of ['core-pages','dkts-framework-contract'])assert.match(read(workflow),/node tools\/dkds-mainline\.cjs/);
 assert.match(content('tools/create-dkts-release.sh'),/GITHUB_REF:-\}" == refs\/heads\/main/);
});


test('a held source must be on DKTS main and itself pin an upstream main commit',t=>{
 const f=fixture(t);
 // In the held job HEAD is the checked out DKTS main. No installation, token or remote writes.
 const run=(...args)=>{
  const r=spawnSync('git',args,{cwd:path.join(path.dirname(f.env.GIT_CONFIG_GLOBAL),'app'),env:f.env,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);return r.stdout.trim();
 };
 run('init','-q','-b','main');run('add','tools/dkds-pin.json');run('commit','-q','-m','valid held source');
 const good=run('rev-parse','HEAD');
 run('checkout','-q','-b','dev');run('commit','-q','--allow-empty','-m','side fixture');
 const side=run('rev-parse','HEAD');
 run('checkout','-q','main');f.write('tools/dkds-pin.json',JSON.stringify({...f.pin,commit:f.dev}));
 run('add','tools/dkds-pin.json');run('commit','-q','-m','upstream side pin fixture');
 const wrongUpstream=run('rev-parse','HEAD');
 const verify=sha=>f.node('tools/dkds-mainline.cjs',sha);
 const success=verify(good);assert.equal(success.status,0,success.stderr);
 assert.notEqual(verify(side).status,0);assert.notEqual(verify(wrongUpstream).status,0);
 assert.notEqual(verify('not-a-sha').status,0);
});
