'use strict';
const cp=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(process.argv[2]||'');
const config=JSON.parse(fs.readFileSync(path.join(root,'src-tauri/tauri.conf.json'),'utf8'));
if(process.platform!=='win32'||process.env.GITHUB_ACTIONS!=='true'||process.env.DKTS_TAURI_SHADOW!=='1'||
 config.identifier!=='studio.dk.test.tauripreview'||config.bundle.active!==false)
  throw Error('The native DKTS shadow acceptance is limited to its temporary Windows preview.');
const temp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'dkts-shadow-webview-'));
const projectDir=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||os.tmpdir(),'dkts-shadow-project-'));
const exe=path.join(root,'src-tauri','target','release','dkds-tauri-desktop.exe');
const child=cp.spawnSync(exe,[],{cwd:root,windowsHide:false,timeout:85000,encoding:'utf8',
  env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:temp,DKTS_SHADOW_PROJECT_DIR:projectDir},stdio:['ignore','pipe','pipe']});
if(child.stdout)process.stdout.write(child.stdout);
if(child.stderr)process.stderr.write(child.stderr);
if(child.error)throw child.error;
if(child.status!==0||!child.stdout?.includes('PASS native DKTS WebView2: isolated host, visible FS-Pro/4200A workspace'))
  throw Error('The isolated native DKTS workspace did not pass its real WebView2 acceptance.');
const evidence=child.stdout?.match(/PASS DKTS offline mixed workflow: (\d+) synthetic points; one archive; matching native Save As and reopen\./);
if(!child.stdout?.includes('PASS DKTS KXCI identity over native Rust TCP: 3 simulator IDN frames; serial mismatch rejected; clean reconnect.'))
  throw Error('No native DKTS KXCI loopback identity evidence was produced.');
if(!child.stdout?.includes('PASS DKTS Connect toolbar over Rust TCP: verified SMU/PMU inventory, RPM channel mapping and disconnect.'))
  throw Error('No native DKTS toolbar and module recognition evidence was produced.');
const project=path.join(projectDir,'dkts-offline-replay.dkds.json');
if(!evidence||Number(evidence[1])<2||!fs.existsSync(project)||fs.statSync(project).size<512)
  throw Error('Native synthetic project evidence is incomplete.');
JSON.parse(fs.readFileSync(project,'utf8'));
