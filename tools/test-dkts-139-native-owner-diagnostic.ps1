# Hosted-only read-only diagnostics of exact retained signed DKTS .139 package.
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if(!$IsWindows -or $env:RUNNER_ENVIRONMENT -cne 'github-hosted' -or $env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_REF -cne 'refs/heads/feat/dkts-139-native-owner-diagnostic'){throw 'Exact hosted diagnostic only.'}
foreach($name in @('WINDOWS_SIGNING_PFX','WINDOWS_SIGNING_PASSWORD','CSC_LINK','CSC_KEY_PASSWORD','WIN_CSC_LINK','WIN_CSC_KEY_PASSWORD','CSC_KEY_LINK')){if([Environment]::GetEnvironmentVariable($name)){throw 'No signing credentials.'}}
$workspace=$PWD.Path
$stage=Join-Path $workspace 'dist/dkts-framework-staging'
$archive=Join-Path $workspace 'dist/paired-release-input/paired-app-stage.zip'
$signed=Join-Path $workspace 'dist/paired-native-signed/dkds-paired-project-host.exe'
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne '766a7e0b721100aae8687c0593385ea519dc943cc0aa70335a55c02e80845f95' -or (Get-FileHash -LiteralPath $signed -Algorithm SHA256).Hash.ToLowerInvariant() -cne '7c2869161b3118f3dabec313d61fe394e25e662bbae25d9e80229c80e1eaaf9a'){throw 'Exact retained immutable app/helper artifact required.'}
$root=Join-Path $env:RUNNER_TEMP ('dkts-139-retained-owner-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root|Out-Null
Push-Location $stage
try {
 $seven='C:\Program Files\7-Zip\7z.exe'
 & $seven x -y -bso0 -bsp0 '-odist' $archive
 $seal=Get-Content -Raw 'dist/paired-helper-seal.json'|ConvertFrom-Json
 if($seal.schema -ne 2 -or $seal.productFamily -cne 'dkts' -or $seal.appId -cne 'studio.dk.test' -or $seal.parentSha256 -cne '668cb98dbab5d6c54839ff048a193e215701c78f6efef3db486d11a31d247f8d' -or $seal.asarSha256 -cne '099b7fdd6ca70e8ad0379ff36e170a716ce6f216d4eba9ecdac16ead8a446857' -or (Get-FileHash -LiteralPath 'dist/paired-helper-build-info.json' -Algorithm SHA256).Hash.ToLowerInvariant() -cne '8ec3b836aace54d0ade0b9d4e1360ca1b9af5d1ba0f89f4b7040d78bab589cb5'){throw 'Exact retained DKTS seal mismatch.'}
 Copy-Item -LiteralPath 'dist/paired-helper-build-info.json' -Destination 'build-info.json'
 New-Item -ItemType Directory -Path 'dist/paired-helper-build'|Out-Null
 Copy-Item -LiteralPath $signed -Destination 'dist/paired-helper-build/dkds-paired-project-host.exe'
 node tools/windows/prepare-paired-helper-package.js stage
 $exe=(Get-Item -LiteralPath 'dist/win-unpacked/DK Test Studio.exe').FullName
 $asar=(Get-Item -LiteralPath 'dist/win-unpacked/resources/app.asar').FullName
 # Actual packaged metadata and exact generated profile bytes, no source rewrite.
 npm.cmd install --prefix (Join-Path $root 'asar') --no-save --no-package-lock --no-audit --no-fund @electron/asar@3.4.1
 $env:DKTS_DIAG_ASAR_MODULE=Join-Path $root 'asar/node_modules/@electron/asar'
 node -e "const fs=require('node:fs'),path=require('node:path'),a=require(process.env.DKTS_DIAG_ASAR_MODULE),archive='dist/win-unpacked/resources/app.asar',extract=p=>Buffer.from(a.extractFile(archive,path.join(...p.split('/')))),pkg=JSON.parse(extract('package.json')),profile=require('./src/core/host/product-profile');const exact=p=>extract(p).equals(fs.readFileSync(p));console.log(JSON.stringify({productNameExact:pkg.productName==='DK Test Studio',packageNameExact:pkg.name==='dk-test-studio-host',effectiveNameExact:(pkg.productName||pkg.name)==='DK Test Studio',packagedVersionExact:pkg.version==='0.3.139',profileExact:exact('src/core/host/product-profile.js')&&profile.name==='DK Test Studio'&&profile.appId==='studio.dk.test',launcherExact:exact('desktop/main-modules/paired-native-launcher.js'),mainExact:exact('desktop/main.js'),preloadExact:exact('desktop/preload.js')}));"
 # Standard Electron run-as-node only on the exact sealed executable, an
 # immutable local witness. No app module invocation or debugger/listener.
 $nodeWitness=Join-Path $root 'physical-path-witness.cjs'
 @'
'use strict';
try{
 const fs=require('original-fs'),path=require('node:path');
 const canonical=p=>fs.realpathSync.native(p),ordinary=(p,d)=>{const s=fs.lstatSync(p);return !s.isSymbolicLink()&&(d?s.isDirectory():s.isFile());};
 const exe=canonical(process.execPath),install=path.dirname(exe),resources=path.join(install,'resources'),native=path.join(resources,'dkds-native'),helper=path.join(native,'dkds-paired-project-host.exe'),asar=path.join(resources,'app.asar');
 const result={originalFs:true,exeNameExact:path.basename(exe)==='DK Test Studio.exe',ordinaryExe:ordinary(exe,false),resourceDirectoryExact:ordinary(resources,true)&&canonical(resources)===resources,helperExact:ordinary(native,true)&&ordinary(helper,false)&&canonical(native)===native&&canonical(helper)===helper,asarExact:ordinary(asar,false)&&canonical(asar)===asar,resourcesPathPresent:typeof process.resourcesPath==='string',resourcesPathExact:typeof process.resourcesPath==='string'&&canonical(process.resourcesPath)===resources};
 process.stdout.write(JSON.stringify(result));
}catch(e){process.stdout.write(JSON.stringify({originalFs:false,closed:true,code:typeof e.code==='string'?e.code.slice(0,32):'unknown'}));process.exitCode=1;}
'@ | Set-Content -LiteralPath $nodeWitness -Encoding utf8
 $out=Join-Path $root 'node-out.txt';$err=Join-Path $root 'node-err.txt'
 $env:ELECTRON_RUN_AS_NODE='1'
 try{
  $np=Start-Process -FilePath $exe -ArgumentList @(('"'+$nodeWitness+'"'),('"--user-data-dir='+(Join-Path $root 'node-profile')+'"')) -WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
  if(!$np.WaitForExit(8000)){if(!$np.HasExited){$np.CloseMainWindow()|Out-Null;if(!$np.WaitForExit(2000)){Stop-Process -Id $np.Id -ErrorAction SilentlyContinue}};Write-Host 'Physical run-as-node witness closed: timeout.'}
  else{try{$witness=Get-Content -Raw -LiteralPath $out|ConvertFrom-Json;Write-Host ('Physical run-as-node witness: '+($witness|ConvertTo-Json -Compress))}catch{Write-Host ('Physical run-as-node witness closed: exit='+$np.ExitCode)}}
 }finally{Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue}
 # Keep actual physical smoke unchanged except diagnostic-only bounded
 # logging on the precise missing-button catch; no renderer injection.
 $source=Get-Content -Raw -LiteralPath 'tools/windows/test-paired-native-owner.ps1'
 $anchor='Click-Exact $process @(''跨电脑工程'',''Cross-computer project'')'
 if([regex]::Matches($source,[regex]::Escape($anchor)).Count -ne 1){throw 'Exact physical diagnostic seam changed.'}
 $probe=@'
try { Click-Exact $process @('跨电脑工程','Cross-computer project') }
catch {
  $process.Refresh()
  if(!$process.HasExited -and $process.MainWindowHandle -ne [IntPtr]::Zero){
    $rootElement=[System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $rect=$rootElement.Current.BoundingRectangle
    Write-Host ('Fixed actual window rectangle: '+[string]$rect.X+','+[string]$rect.Y+','+[string]$rect.Width+','+[string]$rect.Height+'; title brand='+[string]($process.MainWindowTitle.Contains('DK Test Studio')))
    foreach($label in @('跨电脑工程','Cross-computer project','局域网网页版','LAN Web','LAN web','应用设置','Apply settings','停止服务','Stop service','换一个 Key','网页版模式','Web mode','复制地址','隐藏到状态栏','服务设置')){
      $query=[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty,$label)
      $items=$rootElement.FindAll([System.Windows.Automation.TreeScope]::Descendants,$query)
      $geometry=@($items|Select-Object -First 8|ForEach-Object{$r=$_.Current.BoundingRectangle;@{offscreen=$_.Current.IsOffscreen;enabled=$_.Current.IsEnabled;x=[int]$r.X;y=[int]$r.Y;width=[int]$r.Width;height=[int]$r.Height;type=$_.Current.ControlType.ProgrammaticName}})
      Write-Host ('Fixed UIA '+$label+' count='+$items.Count+' geometry='+($geometry|ConvertTo-Json -Compress))
    }
  }
  throw
}
'@
 $source=$source.Replace($anchor,$probe)
 $launchAnchor='-WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -PassThru'
 if([regex]::Matches($source,[regex]::Escape($launchAnchor)).Count -ne 1){throw 'Exact physical launch seam changed.'}
 $source=$source.Replace($launchAnchor,'-WorkingDirectory ([IO.Path]::GetDirectoryName($exe)) -RedirectStandardOutput $env:DKTS_DIAG_STDOUT -RedirectStandardError $env:DKTS_DIAG_STDERR -PassThru')
 $diagnostic=Join-Path $root 'physical-owner-diagnostic.ps1'
 [IO.File]::WriteAllText($diagnostic,$source,[Text.UTF8Encoding]::new($true))
 $env:DKTS_DIAG_STDOUT=Join-Path $root 'app-stdout.txt'
 $env:DKTS_DIAG_STDERR=Join-Path $root 'app-stderr.txt'
 $env:ELECTRON_ENABLE_LOGGING='1'
 $ps=Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
 try{& $ps -NoProfile -NonInteractive -File $diagnostic -ExecutablePath $exe}
 finally{
  foreach($log in @($env:DKTS_DIAG_STDOUT,$env:DKTS_DIAG_STDERR)){
   if(Test-Path -LiteralPath $log){$text=Get-Content -Raw -LiteralPath $log;Write-Host ('Fixed native diagnostic classes: paired IPC='+([regex]::Matches($text,'pairedNative:project').Count)+'; primary-owner='+([regex]::Matches($text,'主窗口').Count)+'; native-helper='+([regex]::Matches($text,'本机配对助手').Count))}
  }
 }
}finally{Pop-Location}
