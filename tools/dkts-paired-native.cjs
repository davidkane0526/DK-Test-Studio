'use strict';
// Core owns the fixed two-product package family. DKTS only verifies the
// generated branded profile and exact native source pin in its disposable
// derived source; no executable/path identity rewriting.
const fs=require('node:fs'),path=require('node:path');
const APP_ID='studio.dk.test',NAME='DK Test Studio',FAMILY='dkts';
const SHA=/^[a-f0-9]{40}$/;
function validNativePin(pin){
 const keys=['schema','repository','commit','tree','coreCargoLockBlob','standaloneCargoLockBlob','features','binary'];
 return !!pin&&typeof pin==='object'&&!Array.isArray(pin)&&Object.keys(pin).sort().join('|')===keys.sort().join('|')&&
  pin.schema===1&&pin.repository==='davidkane0526/DK-Data-Studio'&&pin.features==='electron-native-host'&&pin.binary==='dkds-paired-project-host'&&
  [pin.commit,pin.tree,pin.coreCargoLockBlob,pin.standaloneCargoLockBlob].every(v=>typeof v==='string'&&SHA.test(v)&&v!=='0'.repeat(40));
}
function validSmbPickerNativePin(pin){
 const keys=['schema','repository','commit','tree','coreCargoLockBlob','standaloneCargoLockBlob','features','binary'];
 return !!pin&&typeof pin==='object'&&!Array.isArray(pin)&&Object.keys(pin).sort().join('|')===keys.sort().join('|')&&
  pin.schema===1&&pin.repository==='davidkane0526/DK-Data-Studio'&&Array.isArray(pin.features)&&pin.features.length===0&&
  pin.binary==='dkds-smb-picker-host'&&
  [pin.commit,pin.tree,pin.coreCargoLockBlob,pin.standaloneCargoLockBlob].every(v=>typeof v==='string'&&SHA.test(v)&&v!=='0'.repeat(40));
}
function verifySmbPickerNative(root,pkg,product){
 const adapter=path.join(root,'tools/windows/prepare-smb-picker-package.js');
 const source=path.join(root,'tools/windows/smb-picker-native-source-pin.json');
 if(!fs.existsSync(adapter)&&!fs.existsSync(source))return false;
 if(!fs.existsSync(adapter)||!fs.existsSync(source)||!verifyPairedNative(root,pkg,product))throw Error('Exact shared SMB picker requires the unchanged paired package family and independent source pin');
 const pin=JSON.parse(fs.readFileSync(source,'utf8'));
 if(!validSmbPickerNativePin(pin))throw Error('Exact independent SMB picker native source pin required');
 return true;
}
function verifyPairedNative(root,pkg,product){
 const resolver=path.join(root,'desktop/main-modules/paired-native-product.js');
 if(!fs.existsSync(resolver))return false;
 if(product.appId!==APP_ID||product.name!==NAME)throw Error('Fixed DKTS product required');
 const profile=require(path.join(root,'src/core/host/product-profile.js'));
 const {forPackage}=require(resolver);
 if(typeof forPackage!=='function')throw Error('Shared native family contract unavailable');
 const family=forPackage(pkg,profile);
 if(!family||family.family!==FAMILY||family.appId!==APP_ID||family.name!==NAME||family.parentExe!=='DK Test Studio.exe'||family.profileName!=='dkts-v1')throw Error('Exact shared DKTS native package family required');
 const pin=JSON.parse(fs.readFileSync(path.join(root,'tools/windows/paired-native-source-pin.json'),'utf8'));
 if(!validNativePin(pin))throw Error('Exact shared native source pin required');
 return true;
}
function applySmokeReadiness(replace,root){
 const smoke='tools/windows/test-paired-native-owner.ps1';
 // Modern Core owns the complete exact UIA proof. Do not overlay obsolete
 // source anchors onto an already versioned test script. The stage has
 // verified the full Core content before inspecting this marker.
 if(root&&/^# DKDS_SHARED_PAIRED_UI_PROOF_V[23]:/m.test(fs.readFileSync(path.join(root,smoke),'utf8').replace(/^\uFEFF/,'')))return false;
 replace(smoke,
  "function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels){\n  $match=Wait-Condition { Find-ExactButton $Process $Labels } 25 ('fixed Unit '+($Labels -join '/'))\n  $r=$match.Rect\n  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))\n}",
  "function Click-Exact([System.Diagnostics.Process]$Process,[string[]]$Labels){\n  $match=Wait-Condition {\n    $first=Find-ExactButton $Process $Labels\n    if(!$first){return $null}\n    Start-Sleep -Milliseconds 200\n    $second=Find-ExactButton $Process $Labels\n    if(!$second -or $first.Hwnd -ne $second.Hwnd){return $null}\n    $a=$first.Rect;$b=$second.Rect\n    if([Math]::Abs($a.X-$b.X) -gt 1 -or [Math]::Abs($a.Y-$b.Y) -gt 1 -or [Math]::Abs($a.Width-$b.Width) -gt 1 -or [Math]::Abs($a.Height-$b.Height) -gt 1){return $null}\n    return $second\n  } 25 ('stable fixed Unit '+($Labels -join '/'))\n  $r=$match.Rect\n  [PairedProofMouse]::Click($match.Hwnd,[uint32]$Process.Id,[int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))\n}");
 replace(smoke,
  "  Click-Exact $process @('软件管理 ▾','软件管理','Manage ▾','Manage')\n  Click-Exact $process @('局域网网页版','LAN Web','LAN web')",
  "  $lanSettings=@('应用设置','应用并启动','应用并刷新','Apply settings','Apply Settings','Apply and start','Apply and refresh','隐藏面板，网页版服务继续运行','Hide panel, keep web service running')\n  function Find-LanPanelWitness([System.Diagnostics.Process]$Process,[string[]]$Labels){\n    foreach($label in $Labels){if(Find-ExactButton $Process @($label)){return $true}}\n    return $false\n  }\n  $lanMenu=@('局域网网页版','LAN Web','LAN web')\n  $manage=@('软件管理 ▾','软件管理','Manage ▾','Manage')\n  $opened=$false\n  for($attempt=1;$attempt -le 3;$attempt++){\n    if(Find-LanPanelWitness $process $lanSettings){$opened=$true;break}\n    if(!(Find-ExactButton $process $lanMenu)){Click-Exact $process $manage}\n    Click-Exact $process $lanMenu\n    $deadline=[DateTime]::UtcNow.AddSeconds(5)\n    do{\n      if(Find-LanPanelWitness $process $lanSettings){$opened=$true;break}\n      Start-Sleep -Milliseconds 250\n    }while([DateTime]::UtcNow -lt $deadline)\n    if($opened){Write-Host ('PASS actual basic LAN settings panel visible after stable physical attempt '+$attempt);break}\n    Write-Host ('Basic LAN settings panel absent after physical attempt '+$attempt)\n  }\n  if(!$opened){throw 'Physical LAN panel did not open after bounded stable clicks.'}");
 replace(smoke,
  "  $named=[System.Windows.Automation.OrCondition]::new($names)",
  "  $named=if($names.Count -eq 1){$names[0]}else{[System.Windows.Automation.OrCondition]::new($names)}");
}
module.exports=Object.freeze({verifyPairedNative,validNativePin,verifySmbPickerNative,validSmbPickerNativePin,applySmokeReadiness,FAMILY});
