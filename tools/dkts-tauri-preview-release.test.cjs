'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const api=require('./dkts-tauri-update-channel.cjs'),release=require('./dkts-tauri-preview-release.cjs');
const root=path.resolve(__dirname,'..');
test('DKTS has a distinct preview channel with dedicated tag, asset and version',()=>{
 api.validateChannel();assert.equal(api.channel.applicationId,'studio.dk.test.tauripreview');
 assert.equal(api.channel.releaseTagPrefix,'dkts-tauri-preview-v');assert.equal(api.channel.index,'https://raw.githubusercontent.com/davidkane0526/DK-Test-Studio/refs/heads/feat/tauri-windows-shadow/updates/tauri-preview/latest.json');
 assert.equal(api.installerName('0.3.124'),'DK-Test-Studio-Tauri-Preview-Setup-0.3.124-x64.exe');
 for(const v of ['0.3.124-beta','3.72.83-a1','../latest','0.03.1'])assert.throws(()=>api.installerName(v));
 if(api.channel.state==='awaiting-dedicated-signing')assert.equal(fs.existsSync(path.join(root,'updates/tauri-preview/latest.json')),false);
});
test('protected release request and prior index require correct key and newer DKTS version',()=>{
 const key=Buffer.from('fixture public key'),fp=crypto.createHash('sha256').update(key).digest('hex');
 assert.equal(release.validateRequest({version:'0.3.124',publicKeySha256:fp},key,'0.3.123'),'0.3.124');
 assert.throws(()=>release.validateRequest({version:'0.3.124',publicKeySha256:fp},Buffer.from('different key'),'0.3.123'));
 assert.throws(()=>release.validateRequest({version:'0.3.123',publicKeySha256:fp},key,'0.3.123'));
 const v='0.3.124',url='https://github.com/davidkane0526/DK-Test-Studio/releases/download/dkts-tauri-preview-v'+v+'/'+api.installerName(v);
 const old={version:v,platforms:{'windows-x86_64':{url}}};release.validatePrior(old,'0.3.125');
 assert.throws(()=>release.validatePrior(old,v));
 assert.throws(()=>release.validatePrior({...old,platforms:{'windows-x86_64':{url:url.replace('DK-Test-Studio','DK-Data-Studio')}}},'0.3.125'));
});
test('rehearsal and protected release share the tested build with separate dedicated secrets',()=>{
 const flow=fs.readFileSync(path.join(root,'.github/workflows/dkts-tauri-preview-release.yml'),'utf8');
 const prepare=fs.readFileSync(path.join(root,'.github/actions/prepare-dkts-tauri-release/action.yml'),'utf8');
 assert.match(flow,/branches: \[feat\/tauri-windows-shadow\]/);
 assert.equal((flow.match(/uses: \.\/dkts\/\.github\/actions\/prepare-dkts-tauri-release/g)||[]).length,2);
 assert.equal((flow.match(/scripts\/build-tauri-preview-release\.ps1/g)||[]).length,2);
 assert.equal((flow.match(/-ExpectedUpdaterVersion \$version/g)||[]).length,2);
 assert.match(flow,/secrets\.DKTS_TAURI_UPDATER_PRIVATE_KEY/);assert.doesNotMatch(flow,/secrets\.DKDS_|latest\.yml|plugin-2\//);
 const disposable=flow.split('  disposable-release-rehearsal:')[1];assert.doesNotMatch(disposable,/secrets\.|contents: write|GH_TOKEN/);
 assert.match(prepare,/--features custom-protocol,dkts-shadow-ci/);assert.match(prepare,/tools\/smoke-dkts-tauri-shadow\.cjs/);
 assert.match(prepare,/git -C dkts diff --exit-code HEAD -- tools\/dkds-pin\.json/);
});

test('only the known pre-baseline DKTS Tauri versions can recover without both signed UI assets',()=>{
 const {verifiedBaselinePair}=require('./dkts-tauri-preview-release.cjs'),baseline='DKTS-Tauri-UI-baseline.json';
 for(const version of ['0.3.124','0.3.125','0.3.126'])assert.deepEqual(verifiedBaselinePair([],version),[]);
 assert.throws(()=>verifiedBaselinePair([],'0.3.127'),/incomplete/);
 assert.throws(()=>verifiedBaselinePair([{name:baseline}],'0.3.126'),/incomplete/);
 assert.deepEqual(verifiedBaselinePair([{name:baseline},{name:baseline+'.sig'}],'0.3.127'),[baseline,baseline+'.sig']);
});

test('official hot release is strictly explicit and seals only exact current baseline history',()=>{
 const key=Buffer.from('fixture public key'),fp=crypto.createHash('sha256').update(key).digest('hex');
 const request={version:'0.3.146',publicKeySha256:fp};
 for(const flag of [false,true])assert.equal(release.validateRequest({...request,officialHotMain:flag},key,'0.3.145'),'0.3.146');
 for(const flag of ['true',1,null,{}])assert.throws(()=>release.validateRequest({...request,officialHotMain:flag},key,'0.3.145'));
 const digest='a'.repeat(64),older='b'.repeat(64),current={version:'0.8.264',sha256:digest},history=[{version:'0.8.263',sha256:older},current];
 release.validateBaselineHistory(history,current.version,digest);
 for(const rows of [[],[history[0]],[{...current,sha256:older}],[current,current],[current,{version:'0.8.266',sha256:older}],[current,{version:'0.8.263',sha256:digest}],[{...current,extra:1}]]){
   assert.throws(()=>release.validateBaselineHistory(rows,current.version,digest));
 }
});

test('both DKTS release installers include the exact pinned upstream offline Python compiler before signing',()=>{
 const flow=fs.readFileSync(path.join(root,'.github/workflows/dkts-tauri-preview-release.yml'),'utf8');
 const prep=fs.readFileSync(path.join(root,'.github/actions/prepare-dkts-tauri-release/action.yml'),'utf8');
 assert.match(prep,/Stage the pinned offline Python authoring resources\s+working-directory: dkts-shadow/);
 assert.match(prep,/\.\/scripts\/fixtures\/tauri-python-authoring\/stage-official-python\.ps1 -Destination \$dest -EnvironmentFile \$env:GITHUB_ENV/);
 assert.match(prep,/node --test tests\/tauri-preview-python-resource\.test\.cjs/);
 assert.ok(prep.indexOf('tools/smoke-dkts-tauri-shadow.cjs')<prep.indexOf('stage-official-python.ps1'),'Existing synthetic native acceptance must not be replaced with compiler fixture state');
 assert.doesNotMatch(prep,/TAURI_SIGNING_PRIVATE_KEY|secrets\./);
 assert.equal((flow.match(/if \(-not \$env:DKDS_TOP_CI_PYTHON_RESOURCE_ROOT\)/g)||[]).length,2);
 assert.equal((flow.match(/-PythonResourceRoot \$env:DKDS_TOP_CI_PYTHON_RESOURCE_ROOT/g)||[]).length,2);
 assert.equal((flow.match(/-RequireDirectMain -ExpectAuthoringResources/g)||[]).length,2);
 const release=flow.split('  disposable-release-rehearsal:')[0];
 assert.ok(release.indexOf('-PythonResourceRoot')<release.indexOf('-ExpectAuthoringResources')&&release.indexOf('-ExpectAuthoringResources')<release.indexOf('Sign the exact tested DKTS installer'));
});

test('DKTS read-only paired MCP uses the shared explicit release feature without changing the ordinary lane',()=>{
 const key=Buffer.from('fixture public key'),fp=crypto.createHash('sha256').update(key).digest('hex'),request={version:'0.3.146',publicKeySha256:fp};
 assert.equal(release.pairedStatusFeature(request),'ordinary');
 assert.equal(release.pairedStatusFeature({...request,pairedStatusMcp:false}),'ordinary');
 assert.equal(release.pairedStatusFeature({...request,pairedStatusMcp:true}),'paired-status-mcp-candidate');
 for(const flag of ['true',1,null,{},[]])assert.throws(()=>release.validateRequest({...request,pairedStatusMcp:flag},key,'0.3.145'),/boolean/);
 for(const flag of [false,true])assert.equal(release.validateRequest({...request,pairedStatusMcp:flag},key,'0.3.145'),'0.3.146');
 const flow=fs.readFileSync(path.join(root,'.github/workflows/dkts-tauri-preview-release.yml'),'utf8');
 assert.match(flow,/if \(\$pairedStatus -ceq 'paired-status-mcp-candidate'\) \{ \$featureArgs\.PairedStatusMcp = \$true \}/);
});

test('current-test scope requires both explicit booleans and never changes the ordinary or status-only lane',()=>{
 const request={version:'1.0.1'};
 assert.equal(release.pairedStatusFeature({...request,pairedStatusMcp:true,pairedTestContextMcp:true}),'paired-test-context-candidate');
 assert.equal(release.pairedStatusFeature({...request,pairedStatusMcp:true,pairedTestContextMcp:false}),'paired-status-mcp-candidate');
 assert.equal(release.pairedStatusFeature({...request,pairedTestContextMcp:false}),'ordinary');
 for(const flag of ['true',1,null,{},[]])assert.throws(()=>release.pairedStatusFeature({...request,pairedStatusMcp:true,pairedTestContextMcp:flag}),/boolean/);
 assert.throws(()=>release.pairedStatusFeature({...request,pairedTestContextMcp:true}),/explicit paired-status/);
 assert.throws(()=>release.pairedStatusFeature({...request,pairedStatusMcp:false,pairedTestContextMcp:true}),/explicit paired-status/);
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','.github/workflows/dkts-tauri-preview-release.yml'),'utf8');
 assert.match(source,/paired-test-context-candidate'\) \{ \$featureArgs\.PairedStatusMcp = \$true; \$featureArgs\.PairedTestContextMcp = \$true \}/);
});


test('selected-routine release requires explicit three scopes and official signed main host; ordinary lane stays unchanged',()=>{
 const all={pairedStatusMcp:true,pairedTestContextMcp:true,pairedSelectedRoutineMcp:true,officialHotMain:true};
 assert.equal(release.pairedStatusFeature(all),'paired-run-product-candidate');
 assert.equal(release.pairedStatusFeature({...all,pairedSelectedRoutineMcp:false}),'paired-test-context-candidate');
 assert.equal(release.pairedStatusFeature({pairedSelectedRoutineMcp:false}),'ordinary');
 for(const flag of ['true',1,null,{},[]])assert.throws(()=>release.pairedStatusFeature({...all,pairedSelectedRoutineMcp:flag}),/boolean/);
 for(const flag of ['pairedStatusMcp','pairedTestContextMcp','officialHotMain']){
   const missing={...all};delete missing[flag];
   assert.throws(()=>release.pairedStatusFeature(missing),/requires/);
   assert.throws(()=>release.pairedStatusFeature({...all,[flag]:false}),/requires/);
 }
 const flow=fs.readFileSync(path.join(root,'.github/workflows/dkts-tauri-preview-release.yml'),'utf8');
 const newLane=flow.split("if ($pairedStatus -ceq 'paired-run-product-candidate') {")[1].split('          node dkts/tools/dkts-tauri-preview-release.cjs overlay')[0];
 assert.match(newLane,/official-hot-main/);
 for(const name of ['PairedStatusMcp','PairedTestContextMcp','PairedSelectedRoutineMcp'])assert.ok(newLane.includes('$featureArgs.'+name+' = $true'));
 assert.doesNotMatch(newLane,/paired-run-product-branded-proof|dkts-shadow-ci|top-ci|fixture/);
});
