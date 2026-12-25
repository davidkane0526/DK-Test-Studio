#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.argv[2]||'dist/dkts-framework-staging');
const windows=require(path.join(root,'desktop/native-update.js'));
const windowsSource=fs.readFileSync(path.join(root,'desktop/native-update.js'),'utf8');
const android=fs.readFileSync(path.join(root,'mobile/plugins/DkdsAppUpdate.template'),'utf8');
const androidHot=fs.readFileSync(path.join(root,'mobile/plugins/DkdsUiHotUpdate.template'),'utf8');
const packageJson=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const appJson=JSON.parse(fs.readFileSync(path.join(root,'mobile/app.json'),'utf8'));
const mobileApp=fs.readFileSync(path.join(root,'mobile/App.tsx'),'utf8');
const profile=JSON.parse(fs.readFileSync(path.join(root,'DKTS_FRAMEWORK_STAGING.json'),'utf8'));
const updaterUi=fs.readFileSync(path.join(root,'src/app/modules/floating-docks.js'),'utf8');
const ipc=fs.readFileSync(path.join(root,'desktop/main-modules/online-update-ipc.js'),'utf8');
const digest='sha256:'+'a'.repeat(64);
function release(version,buildId,options={}){
 const tag=`dkts-v${version}-${buildId}`;
 const asset=`DKTS-Windows-V${version}-${buildId}.exe`;
 const body=options.body===undefined
  ? `Build identity: ${buildId}\nAndroid versionCode: ${100000+Number(buildId.slice(1))}`
  : options.body;
 const name=options.assetName||asset;
 return {tag_name:tag,body,draft:!!options.draft,assets:[{name,browser_download_url:`https://davidkane0526.github.io/DK-Test-Studio/app/${tag}/${name}`,size:options.size||90000000,digest:options.digest||digest}]};
}
const a184=release('0.3.13','a184'),a185=release('0.3.13','a185');
const legacy=release('0.3.13','a184',{body:'Legacy release created before the V/a and Android versionCode counters were unified.'});
assert.equal(windows.pickRelease([legacy],'0.3.13','a179'),null);
assert.equal(windows.pickRelease([a184],'0.3.13','a184'),null);
assert.equal(windows.pickRelease([a184,a185],'0.3.13','a184').buildId,'a185');
assert.equal(windows.pickRelease([release('0.3.13','a1000')],'0.3.13','a999').buildId,'a1000');
assert.equal(windows.pickRelease([release('0.3.14','a1')],'0.3.13','a999').version,'0.3.14');
assert.equal(windows.pickRelease([release('0.3.14','a194')],'0.3.13','a193').buildId,'a194');
assert.equal(windows.pickRelease([release('0.3.13','a185',{assetName:'wrong.exe'})],'0.3.13','a184'),null);
assert.equal(windows.pickRelease([release('0.3.13','a185',{digest:'sha256:bad'})],'0.3.13','a184'),null);
// R-20261207-007: the installed edition only takes the Setup package, the portable edition only the portable one.
const setupRelease=release('0.3.13','a186',{assetName:'DKTS-Windows-Setup-V0.3.13-a186.exe'});
assert.equal(windows.pickRelease([setupRelease],'0.3.13','a184'),null);
assert.equal(windows.pickRelease([setupRelease],'0.3.13','a184','setup').buildId,'a186');
assert.equal(windows.pickRelease([a185],'0.3.13','a184','setup'),null);
assert.ok(windowsSource.includes("staged=path.join(folder,'DKTS-'+mode+'-'+candidate.version+'-'+candidate.buildId+'.exe');"));
assert.ok(windows.WINDOWS_SIGNERS.includes(require(path.resolve(__dirname,'../product.json')).update.windowsSigner));
assert.equal(windows.RELEASES,'https://davidkane0526.github.io/DK-Test-Studio/app/releases.json');
for(const [url,ok] of [
 [windows.RELEASES,true],['https://davidkane0526.github.io/DK-Test-Studio/app/dkts-v1.0.0-a1/x.exe',true],
 ['http://davidkane0526.github.io/DK-Test-Studio/app/x',false],['https://davidkane0526.github.io/other/x',false],
 ['https://davidkane0526.github.io:8443/DK-Test-Studio/app/x',false],
 ['https://davidkane0526.github.io/DK-Test-Studio/app/../../other/x',false],['https://api.github.com/x',false]
])assert.equal(windows.trusted(new URL(url)),ok,url);
// A 404 with a quota reset header must never become a rate-limit lockout.
const missing=windows.githubHttpError(404,{'x-ratelimit-remaining':'42','x-ratelimit-reset':'9999999999'},windows.RELEASES);
assert.equal(missing.retryAt,0);assert.doesNotMatch(missing.message,/限流|后重试/);
const limited=windows.githubHttpError(429,{'retry-after':'10'},windows.RELEASES);
assert.ok(limited.retryAt>Date.now());assert.match(limited.message,/限流/);
for(const text of [android,androidHot])assert.doesNotMatch(text,/releases\/download|equals\("github\.com"\)/);
assert.doesNotMatch(android,/api\.github\.com/);
assert.match(android,/url\.getPath\(\)\.startsWith\("\/DK-Test-Studio\/app\/"\)/);
assert.equal(packageJson.dktsBuildId,profile.buildId);
assert.equal(appJson.expo.version,packageJson.version);
assert.equal(appJson.expo.android.versionCode,profile.androidVersionCode);
assert.equal(appJson.expo.android.versionCode,100000+Number(packageJson.dktsBuildId.slice(1)));
assert.equal(appJson.expo.android.package,'studio.dk.test');
assert.equal(appJson.expo.androidStatusBar?.hidden,true,'Android system status bar must be hidden in DKTS');
assert.match(mobileApp,/<StatusBar hidden style=\{shell\.theme === 'dark' \? 'light' : 'dark'\} \/>/,'Mounted Expo StatusBar must not override the hidden Android system status bar');
assert.equal(profile.appId,'studio.dk.test');
assert.match(android,/dkts-v/);
assert.match(android,/DKTS-Android/);
assert.match(android,/Build identity: /);
assert.match(android,/Android versionCode: /);
assert.match(android,/compareBuildIds\(found\.buildId,installedBuildId\(\)\)/);
assert.match(android,/archive\.versionCode!=100000\+Integer\.parseInt\(expectedBuildId\.substring\(1\)\)/);
assert.match(android,/MessageDigest\.isEqual/);
// A cached native package must be re-verified against the selected release
// every time it is used, not merely trusted because a previous download passed.
assert.match(windowsSource,/file\?\.buildId!==candidate\.buildId/);
assert.match(windowsSource,/A cached EXE is not trusted merely because it passed verification earlier/);
assert.match(windowsSource,/verifiedSize!==candidate\.size/);
assert.match(windowsSource,/verifiedHash\.digest\('hex'\)!==candidate\.digest/);
assert.match(windowsSource,/Windows 更新缓存校验失败/);
assert.ok(windowsSource.includes('try{await verifyWindowsSigner(staged);}'));
const windowsCacheCheck=windowsSource.indexOf('A cached EXE is not trusted');
// Both launches (Setup installer, portable replacement script) come after the cache and signer checks.
const windowsSigner=windowsSource.indexOf('try{await verifyWindowsSigner(staged);}');
const windowsSetup=windowsSource.indexOf("spawn(staged,['/S','--updated','--force-run']");
const windowsInstaller=windowsSource.indexOf("'-File',preparedScript");
assert.ok(windowsCacheCheck>0&&windowsCacheCheck<windowsSigner&&windowsSigner<windowsSetup&&windowsSetup<windowsInstaller,
 'Windows cached EXE integrity and signer must be checked before launching the updater');
assert.match(android,/!candidate\.buildId\.equals\(found\.buildId\)/);
assert.match(android,/verifyDownloaded\(apk,selected\)/);
assert.match(android,/APK 缓存大小不匹配/);
assert.match(android,/APK 缓存校验值不匹配/);
assert.match(android,/archive\.versionCode!=100000\+Integer\.parseInt\(expectedBuildId\.substring\(1\)\)/);
const androidInstall=android.indexOf('void downloadAndInstall()');
const androidCacheCheck=android.indexOf('verifyDownloaded(apk,selected)',androidInstall);
const androidInstaller=android.indexOf('requestInstaller(apk)',androidInstall);
assert.ok(androidCacheCheck>androidInstall&&androidCacheCheck<androidInstaller,
 'Android cached APK digest/size must be checked before opening the system installer');
assert.match(androidHot,/dkts-v/);
assert.match(androidHot,/DK-Test-Studio/);
assert.match(updaterUi,/result\.buildId/);
assert.match(ipc,/currentBuildId=require\('\.\.\/\.\.\/package\.json'\)\.dktsBuildId/);
if(profile.pairedNativeProductFamily==='dkts'){
 assert.match(ipc,/createPortableUpdater\(\{[^\n]*currentBuildId,prepareNativeReplacement,nativeReplacementFailed\}/);
 assert.match(windowsSource,/prepareNativeReplacement=null,nativeReplacementFailed=\(\)=>\{\}/);
 const drain=windowsSource.indexOf('drain=await prepareNativeReplacement()');
 const afterDrain=windowsSource.indexOf('finalHash.digest(\'hex\')!==candidate.digest');
 assert.ok(windowsSigner<drain&&drain<afterDrain&&afterDrain<windowsSetup,'native helper must exit and exact approved artifact must be rechecked before both installer paths');
 assert.match(windowsSource,/nativeReplacementFailed\(drain\.token\)/);
}else assert.match(ipc,/createPortableUpdater\(\{[^\n]*currentBuildId\}/);
assert.doesNotMatch(android,/davidkane0526\/DK-Data-Studio/);
assert.doesNotMatch(androidHot,/davidkane0526\/DK-Data-Studio/);
console.log(JSON.stringify({result:'PASS',packageVersion:packageJson.version,buildId:packageJson.dktsBuildId,androidVersionCode:appJson.expo.android.versionCode},null,2));
