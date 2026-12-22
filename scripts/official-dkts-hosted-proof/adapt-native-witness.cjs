'use strict';
// Source generator used only inside the disposable Windows source overlay.
const fs=require('node:fs');
const {renderMarks,registryStates}=require('./startup-trace-contract.cjs');
function one(s,a,b){if(s.split(a).length!==2)throw Error('Native updater fixture seam changed');return s.replace(a,b);}
function witness(s){
 s=one(s,'com.dk.datastudio.lanfollowerproof','studio.dk.test.tauripreview');
 if(s.split('const TARGET: &str = crate::lan_project_native::TARGET;').length!==2)throw Error('Exact native owner target seam changed');
 const start=s.indexOf('enum Control {'),end=s.indexOf('struct Geometry {');
 if(start<0||end<start)throw Error('Native witness enums changed');
 const startupScript=`const allowed=${JSON.stringify(renderMarks)};const phases=(document.documentElement.dataset.dktsHostedStartupTrace||'').split(',').filter(Boolean);if(phases.length>allowed.length||phases.some(p=>!allowed.includes(p))||new Set(phases).size!==phases.length)return null;let registry='absent';try{const rows=window.DKDSPlugins?.manager?.list?.()?.filter(p=>p?.id==='com.dkts.keithley-4200')||[];if(rows.length===1){const p=rows[0];registry=p.source==='builtin'&&p.version==='0.8.259'?(p.active?'builtin-259-active':'builtin-259-inactive'):p.source==='override'&&p.version==='0.8.260'?(p.active?'override-260-active':'override-260-inactive'):'other';}else if(rows.length>1)registry='other';}catch{registry='other';}return {phases,registry};`;
 const body=String.raw`enum Control { Manage, Manager, Update, Top }
impl Control {
    fn selector(self) -> &'static str {
        match self {
            Self::Manage => "#manageMenuBtn",
            Self::Manager => "#pluginManagerBtn",
            Self::Top => "#dktsHostedTopProof",
            Self::Update => ".plugin-manager-card[data-plugin-id='com.dkts.keithley-4200'] button[data-plugin-action$='check-update']",
        }
    }
}
#[derive(Clone, Copy, Deserialize)]
#[serde(tag = "operation", rename_all = "kebab-case", deny_unknown_fields)]
enum Request { Ready, Version, StartupState, Reload, PrepareUpdate, UpdateState, UpdateActionState, Geometry { control: Control } }
impl Request {
    fn script(self, _: u16) -> String {
        let body = match self {
            Self::Reload => "return false;".into(),
            Self::Ready => "return document.readyState==='complete'&&!!document.getElementById('manageMenuBtn')&&!!window.DKDSPlugins;".into(),
            Self::Version => "const row=document.querySelector('.plugin-manager-card[data-plugin-id=\"com.dkts.keithley-4200\"] .plugin-card-id');return row?.textContent.trim().match(/ · v(0\\.8\\.25[89]|0\\.8\\.260)$/)?.[1]??null;".into(),
            Self::StartupState => ${JSON.stringify(startupScript)}.into(),
            Self::PrepareUpdate => "window.__dktsHostedProbeAbort?.abort();delete window.__dktsHostedProbeAbort;const d=document.documentElement.dataset;delete d.dktsHostedProbe;delete d.dktsHostedPointer;delete d.dktsHostedClickReceipt;return true;".into(),
            Self::UpdateState => "const card=document.querySelector(\".plugin-manager-card[data-plugin-id='com.dkts.keithley-4200']\");if(!card)return 'no-card';const es=card.querySelectorAll(\"button[data-plugin-action$='check-update']\");if(!es.length)return card.querySelector(\"[data-plugin-action='host.package-upgrade']\")?'generic':'missing';if(es.length!==1)return 'ambiguous';const e=es[0];if(e.disabled)return 'disabled';const r=e.getBoundingClientRect();if(r.width<10||r.height<10)return 'hidden';const x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>=innerWidth||y>=innerHeight)return 'offscreen';return e.contains(document.elementFromPoint(x,y))?'hittable':'covered';".into(),
            Self::UpdateActionState => "const d=document.documentElement.dataset;if(d.dktsHostedProbe!=='armed')return 'probe-missing';if(d.dktsHostedClickReceipt!=='target')return d.dktsHostedClickReceipt==='other'?'trusted-other':d.dktsHostedPointer==='target'?'pointer-target-no-click':d.dktsHostedPointer==='other'?'pointer-other':'no-pointer';if(!window.DKDSTauriPluginStageHost?.officialDkts)return 'native-capability-missing';const status=document.getElementById('statusBarMessage')?.textContent||'';if(/当前主程序缺少安全恢复能力|Update DKTS before using the signed recovery channel/.test(status))return 'recovery-capability-missing';if(/检查插件更新失败|Plugin update check failed/.test(status))return 'check-failed';if(/插件更新失败|Plugin update failed/.test(status))return 'install-failed';if(/已是最新版本|is up to date/.test(status))return 'up-to-date';if(/正在检查 DKTS|Checking for DKTS/.test(status))return 'checking';if(/正在验证官方|Verifying the official/.test(status))return 'verifying';if(/测量进行中|Finish the measurement/.test(status))return 'measurement-active';return 'native-present-other';".into(),
            Self::Geometry { control } => format!("const rows=document.querySelectorAll({});if(rows.length!==1)return null;const e=rows[0];if(e.disabled)return null;if({}){{const d=document.documentElement.dataset;if(!d.dktsHostedProbe){{d.dktsHostedProbe='armed';const selector=\".plugin-manager-card[data-plugin-id='com.dkts.keithley-4200'] button[data-plugin-action$='check-update']\";const controller=new AbortController();window.__dktsHostedProbeAbort=controller;for(const [type,key] of [['pointerdown','dktsHostedPointer'],['click','dktsHostedClickReceipt']])document.addEventListener(type,ev=>{{d[key]=!ev.isTrusted?'untrusted':ev.composedPath().some(n=>n instanceof Element&&n.matches(selector))?'target':'other';}},{{capture:true,once:true,signal:controller.signal}});}}}}const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(r.width<10||r.height<10)return null;if(x<0||y<0||x>=innerWidth||y>=innerHeight||!e.contains(document.elementFromPoint(x,y))){{if({}&&e.isConnected)e.scrollIntoView({{block:'center',inline:'nearest',behavior:'instant'}});return null;}}return {{X:x,Y:y,Width:innerWidth,Height:innerHeight,Scale:devicePixelRatio}};", serde_json::to_string(control.selector()).expect("fixed selector"), matches!(control,Control::Update),matches!(control,Control::Update)),
        };
        format!("(()=>{{if(window!==window.top||location.href!=='{TARGET}')return null;{body}}})()")
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "PascalCase", deny_unknown_fields)]
`;
 s=s.slice(0,start)+body+s.slice(end);
 const v=s.indexOf('Request::Ready | Request::PrepareSettings'),geometry=s.indexOf('Request::Geometry { .. } =>',v);
 if(v<0||geometry<v)throw Error('Native validation seam changed');
 s=s.slice(0,v)+'Request::Ready | Request::Reload | Request::PrepareUpdate => value.is_boolean(),\n        Request::Version => value.is_null() || matches!(value.as_str(), Some("0.8.258" | "0.8.259" | "0.8.260")),\n        Request::StartupState => value.as_object().is_some_and(|obj|obj.len()==2)\n            && value.get("registry").and_then(Value::as_str).is_some_and(|v|matches!(v,'+registryStates.map(JSON.stringify).join('|')+'))\n            && value.get("phases").and_then(Value::as_array).is_some_and(|rows|rows.len()<='+renderMarks.length+'&&rows.iter().all(|r|r.as_str().is_some_and(|s|matches!(s,'+renderMarks.map(JSON.stringify).join('|')+')))),\n        Request::UpdateState => matches!(value.as_str(),Some("no-card"|"generic"|"missing"|"ambiguous"|"disabled"|"hidden"|"offscreen"|"hittable"|"covered")),\n        Request::UpdateActionState => matches!(value.as_str(),Some("probe-missing"|"no-pointer"|"pointer-target-no-click"|"pointer-other"|"trusted-other"|"native-capability-missing"|"recovery-capability-missing"|"check-failed"|"install-failed"|"up-to-date"|"checking"|"verifying"|"measurement-active"|"native-present-other")),\n        '+s.slice(geometry);
 const a=s.indexOf('        Request::Snapshot =>'),b=s.indexOf('    };\n    valid.then_some(value)',a);
 if(a<0||b<a)throw Error('Native snapshot seam changed');
 s=s.slice(0,a)+s.slice(b);
 s=one(s,'type Document = crate::lan_project_transport::Document;', 'type Document = u64;');
 s=one(s,'            let completion_core = core.clone();',
 `            if matches!(request,Request::Reload) {
                if !crate::official_dkts_plugin::hosted_reload_is_expected() || unsafe{core.Reload()}.is_err(){
                    let _=tx.send(Err("reload-refused"));return;
                }
                let _=tx.send(Ok((serde_json::json!(true),doc)));return;
            }
            let completion_core = core.clone();`);

 s=s.replaceAll('crate::lan_project_native::hosted_fixture_document','crate::preview_update::host_document_generation');
 s=one(s,'        || !crate::lan_project_native::project_wide_selected()\n','');
 const portStart=s.indexOf('    let port = std::env::var("DKDS_FIXTURE_LAN_PORT")'), portEnd=s.indexOf('    let window = app',portStart);
 if(portStart<0||portEnd<portStart)throw Error('Native port fixture seam changed');
 return s.slice(0,portStart)+'    let port = 0;\n'+s.slice(portEnd);
}
function input(s){
 s=s.replaceAll('DKDS Disposable LAN Witness','DKTS Disposable Signed Plugin Witness');
 s=s.replaceAll('共享当前工程','安装官方 DKTS 插件更新');
 s=s.replaceAll("'*已识别公开科学数值表*'","'*已验证 DKTS 官方发布的插件 v0.8.260*'").replaceAll("'*其他工程*'","'*当前测量和工程不会改变*'");
 s=one(s,"'VerifyDebugListener')][string]$Action","'VerifyDebugListener','AssertNoShare')][string]$Action");
 s=one(s,'$deadline=[DateTime]::UtcNow.AddSeconds(10)',
  `if($Action -eq 'AssertNoShare'){
   $dialogs=@([FollowerNativeInput]::Roots([uint32]$OwnerPid,'安装官方 DKTS 插件更新',$root))
   if($dialogs.Count -ne 0){throw 'Invalid archive unexpectedly opened trusted native consent.'}
   exit 0
  }
  $deadline=[DateTime]::UtcNow.AddSeconds(10)`);
 return s;
}
module.exports={witness,input,one};
if(require.main===module){
 const [src,out]=process.argv.slice(2),path=require('node:path');
 const read=f=>fs.readFileSync(path.join(src,f),'utf8').replaceAll('\r\n','\n');
 const write=(f,s)=>fs.writeFileSync(path.join(out,f),s,{flag:'wx'});
 write('official_dkts_hosted_witness.rs',witness(read('tauri-project-follower-native-witness.rs')));
 write('official-dkts-proof-native-input.ps1',input(read('tauri-project-follower-native-input.ps1')));
}
