'use strict';
// Full-app and UI hot updates: a configurable channel, and version + build number identity.
// product: see "update" in tools/dkts-product.cjs; {{name}} below is filled from it.
function hookUpdates(replace,product,{pairedNative=false}={}){
 const fill=text=>text.replace(/\{\{(\w+)\}\}/g,(all,key)=>{
  if(typeof product[key]!=='string'||!product[key])throw Error('Update setting missing: '+key);
  return product[key];
 });
 const replaceExact=(file,search,value)=>replace(file,search,fill(value));
 // Route all updater APIs and assets to the single release of the application.
 replaceExact('src/app/modules/floating-docks.js',
  "if(el)el.textContent=(label[state]||state)+(result.version?' · V'+result.version:'')+",
  "if(el)el.textContent=(label[state]||state)+(result.version?' · V'+result.version:'')+(result.buildId?' '+result.buildId:'')+");
 replaceExact('desktop/native-update.js',
  "const expected='https://github.com/davidkane0526/DK-Data-Studio/releases/download/'+release.tag_name+'/';",
  "const expected='{{channel}}'+release.tag_name+'/';");
 replaceExact('desktop/native-update.js',
  "const RELEASES='https://api.github.com/repos/davidkane0526/DK-Data-Studio/releases?per_page=100';",
  "const RELEASES='{{channel}}releases.json';");
 // Updates come only from the fixed channel of the application.
 replaceExact('desktop/native-update.js',
  "    url.hostname==='api.github.com'||url.hostname==='github.com'||\n    url.hostname==='release-assets.githubusercontent.com'||\n    url.hostname.endsWith('.githubusercontent.com')\n",
  "    url.hostname==='{{channelHost}}'&&!url.port&&url.pathname.startsWith('{{channelPath}}')\n");
 // Only a real rate limit may delay the next check; a 404 must stay a 404.
 replaceExact('desktop/native-update.js',"const when=time>0?","const when=rateLimited&&time>0?");
 replaceExact('desktop/native-update.js','error.retryAt=time;','error.retryAt=rateLimited?time:0;');
 replaceExact('desktop/native-update.js',
  "rateLimited?'GitHub API 限流':status===403?'GitHub 拒绝访问':'GitHub 请求失败';",
  "rateLimited?'更新服务限流':status===403?'更新服务拒绝访问':'更新服务请求失败';");
 replaceExact('desktop/native-update.js',
  "(endpoint.startsWith('https://api.github.com')?'API':'下载')","(endpoint===RELEASES?'清单':'下载')");
 replaceExact('desktop/native-update.js','GitHub API 暂时限流，请稍后重试','更新服务暂时不可用，请稍后重试');
 replaceExact('desktop/native-update.js',
  "const PREVIEW=/^dkds-windows-v(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})$/;",
  "const PREVIEW=/^{{tag}}(\\d+\\.\\d+\\.\\d+)-(a\\d+)$/;");
 replaceExact('desktop/native-update.js',
  "const PORTABLE=/^DK-Data-Studio-Portable-(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})-x64\\.exe$/;",
  "const PORTABLE=/^{{windowsAsset}}(\\d+\\.\\d+\\.\\d+)-(a\\d+)\\.exe$/;");
 replaceExact('desktop/native-update.js',
  "const SETUP=/^DK-Data-Studio-Setup-(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})-x64\\.exe$/;",
  "const SETUP=/^{{windowsSetupAsset}}(\\d+\\.\\d+\\.\\d+)-(a\\d+)\\.exe$/;");
 // The native package updater compares the full V/a identity, not semver alone.
 replaceExact('desktop/native-update.js',
  "const x=/^a(\\d{4,})$/.exec(String(a||'')),y=/^a(\\d{4,})$/.exec(String(b||''));",
  "const x=/^a(\\d+)$/.exec(String(a||'')),y=/^a(\\d+)$/.exec(String(b||''));");
 replaceExact('desktop/native-update.js',
  "function pickRelease(releases,currentVersion,kind='portable'){",
  "function pickRelease(releases,currentVersion,currentBuildId='a0',kind='portable'){");
 replaceExact('desktop/native-update.js',
  'const releaseVersion=releaseMatch[1],releaseBuildId=releaseMatch[2];',
  'const releaseVersion=releaseMatch[1],releaseBuildId=releaseMatch[2];\n    const expectedVersionCode=100000+Number(releaseBuildId.slice(1));\n    const releaseNotes=String(release.body||\'\');\n    if(!releaseNotes.includes(\'Build identity: \'+releaseBuildId)||!releaseNotes.includes(\'Android versionCode: \'+expectedVersionCode))continue;');
 replaceExact('desktop/native-update.js',
  'if(!match||match[1]!==releaseVersion||match[2]!==releaseBuildId||!newer(releaseVersion,currentVersion))continue;',
  'if(!match||match[1]!==releaseVersion||match[2]!==releaseBuildId||(!newer(releaseVersion,currentVersion)&&!(releaseVersion===currentVersion&&compareBuildIds(releaseBuildId,currentBuildId)>0)))continue;');
 if(pairedNative)replaceExact('desktop/native-update.js',
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,portablePath=process.env.PORTABLE_EXECUTABLE_FILE||'',prepareNativeReplacement=null,nativeReplacementFailed=()=>{}}){",
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,currentBuildId='a0',portablePath=process.env.PORTABLE_EXECUTABLE_FILE||'',prepareNativeReplacement=null,nativeReplacementFailed=()=>{}}){");
 else replaceExact('desktop/native-update.js',
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,portablePath=process.env.PORTABLE_EXECUTABLE_FILE||''}){",
  "function createPortableUpdater({app,userData,scriptPath,currentVersion,currentBuildId='a0',portablePath=process.env.PORTABLE_EXECUTABLE_FILE||''}){");
 replaceExact('desktop/native-update.js',
  'const status=()=>({status:state,version:candidate?.version||currentVersion,error,progress,',
  'const status=()=>({status:state,version:candidate?.version||currentVersion,buildId:candidate?.buildId||currentBuildId,installedVersion:currentVersion,installedBuildId:currentBuildId,error,progress,');
 replaceExact('desktop/native-update.js',
  'const next=pickRelease(releases,currentVersion,mode);',
  'const next=pickRelease(releases,currentVersion,currentBuildId,mode);');
 replaceExact('desktop/native-update.js',
  "state=file&&file.version===next.version&&file.digest===next.digest?'ready':'available';",
  "state=file&&file.version===next.version&&file.buildId===next.buildId&&file.digest===next.digest?'ready':'available';");
 replaceExact('desktop/native-update.js',
  "if(!newer(candidate.version,currentVersion))throw Error('更新版本必须高于本地版本');",
  "if(!newer(candidate.version,currentVersion)&&!(candidate.version===currentVersion&&compareBuildIds(candidate.buildId,currentBuildId)>0))throw Error('更新版本必须高于本地版本');");
 replaceExact('desktop/native-update.js',
  "staged=path.join(folder,'DKDS-'+mode+'-'+candidate.version+'.exe');",
  "staged=path.join(folder,'{{fileName}}-'+mode+'-'+candidate.version+'-'+candidate.buildId+'.exe');");
 replaceExact('desktop/native-update.js',
  'const downloadNeeded=file?.version!==candidate.version||',
  'const downloadNeeded=file?.version!==candidate.version||file?.buildId!==candidate.buildId||');
 replaceExact('desktop/native-update.js',
  'file={version:candidate.version,digest:candidate.digest};',
  'file={version:candidate.version,buildId:candidate.buildId,digest:candidate.digest};');
 replaceExact('desktop/main-modules/online-update-ipc.js',
  "const userData=app.getPath('userData'),currentVersion=app.getVersion();",
  "const userData=app.getPath('userData'),currentVersion=app.getVersion(),currentBuildId=require('../../package.json').{{buildIdField}}||'a0';");
 if(pairedNative)replaceExact('desktop/main-modules/online-update-ipc.js',
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion,prepareNativeReplacement,nativeReplacementFailed});",
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion,currentBuildId,prepareNativeReplacement,nativeReplacementFailed});");
 else replaceExact('desktop/main-modules/online-update-ipc.js',
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion});",
  "scriptPath:path.join(__dirname,'../apply-portable-update.ps1'),currentVersion,currentBuildId});");
 replaceExact('desktop/main-modules/online-update-ipc.js',
  'const hot=createUiHotUpdater({userData,currentVersion});',
  'const hot=createUiHotUpdater({userData,currentVersion,currentBuildId});');
 // Android still requires the same package ID and signing certificate.
 replaceExact('desktop/ui-hot-update.js',
  "const prefix='https://github.com/'+REPO+'/releases/download/'+chosen.tag_name+'/';",
  "const prefix='{{channel}}'+chosen.tag_name+'/';");
 replaceExact('desktop/ui-hot-update.js',
  "const REPO='davidkane0526/DK-Data-Studio';",
  "const REPO='{{repository}}';");
 replaceExact('desktop/ui-hot-update.js',
  "const FILES=Object.freeze(['src/styles/structure/connectivity-panels.css',\n  'src/styles/platform/native-client-shell.css','src/styles/theme/component-appearance.css']);",
  "const FILES=Object.freeze(['src/styles/structure/connectivity-panels.css',\n  'src/styles/platform/native-client-shell.css','src/styles/theme/component-appearance.css','{{hotStyles}}']);");
 replaceExact('desktop/ui-hot-update.js',
  'const buildIdPattern=/^a\\d{4,}$/;',
  'const buildIdPattern=/^a\\d+$/;');
 replaceExact('desktop/ui-hot-update.js',
  'const releasePattern=/^dkds-(?:ui|android)-v(\\d+\\.\\d+\\.\\d+)-(a\\d{4,})$/;',
  'const releasePattern=/^{{tag}}(\\d+\\.\\d+\\.\\d+)-(a\\d+)$/;');
 replaceExact('desktop/ui-hot-update.js',
  'function createUiHotUpdater({userData,currentVersion}){',
  "function createUiHotUpdater({userData,currentVersion,currentBuildId='a0'}){");
 replaceExact('desktop/ui-hot-update.js',
  "let status='idle',error='',appVersion=currentVersion,buildId='a0000',tag='',css='',busy=null;",
  "let status='idle',error='',appVersion=currentVersion,buildId=currentBuildId,tag='',css='',busy=null;");
 replaceExact('desktop/ui-hot-update.js',
  "const value=valid(row.bundle,currentVersion);",
  "const value=valid(row.bundle,currentVersion);\n    if(compareUiIdentities({appVersion:row.bundle.appVersion,buildId:row.bundle.buildId},{appVersion:currentVersion,buildId:currentBuildId})<0)throw Error('Cached UI is older than the installed app');");
 replaceExact('desktop/ui-hot-update.js',
  "catch{css='';tag='';appVersion=currentVersion;buildId='a0000';}",
  "catch{css='';tag='';appVersion=currentVersion;buildId=currentBuildId;}");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "if(!/^a\\d{4,}$/.test(buildId))",
  "if(!/^a\\d+$/.test(buildId))");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "  'src/styles/platform/native-client-shell.css',\n  'src/styles/theme/component-appearance.css'",
  "  'src/styles/platform/native-client-shell.css',\n  'src/styles/theme/component-appearance.css',\n  '{{hotStyles}}'");
 replaceExact('tools/updates/build-ui-hot-bundle.js',
  "repository:'davidkane0526/DK-Data-Studio'",
  "repository:'{{repository}}'");
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String REPO = "davidkane0526/DK-Data-Studio";',
  'private static final String REPO = "{{repository}}";');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String API = "https://api.github.com/repos/" + REPO + "/releases?per_page=100";',
  'static final String CHANNEL = "{{channel}}";\n    private static final String API = CHANNEL + "releases.json";');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '        return h.equals("api.github.com")||h.equals("github.com")||\n            h.equals("release-assets.githubusercontent.com")||\n            h.endsWith(".githubusercontent.com");',
  '        return h.equals("{{channelHost}}")&&url.getPort()==-1&&\n            !url.getPath().contains("..")&&url.getPath().startsWith("{{channelPath}}");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '!url.startsWith("https://github.com/"+REPO+"/releases/download/"+\n                    row.getString("tag_name")+"/")',
  '!url.startsWith(CHANNEL+row.getString("tag_name")+"/")');
 replaceExact('mobile/plugins/DkdsAppUpdate.template','long at=retry>0L?retry:reset;','long at=retry>0L?retry:limited?reset:0L;');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'limited?"GitHub API 限流":status==403?"GitHub 拒绝访问":"GitHub 请求失败"',
  'limited?"更新服务限流":status==403?"更新服务拒绝访问":"更新服务请求失败"');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '(url.startsWith("https://api.github.com")?" · API":" · 下载")','(url.equals(API)?" · 清单":" · 下载")');
 replaceExact('mobile/plugins/DkdsAppUpdate.template','GitHub API 限流，稍后自动恢复','更新服务暂时不可用，稍后自动恢复');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private static final String APK_ASSET = "DK-Data-Studio-arm64-v8a-release.apk";',
  'private static final Pattern APK_ASSET = Pattern.compile("{{androidAsset}}(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)\\\\.apk");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'Pattern.compile("dkds-android-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d{4,})")',
  'Pattern.compile("^{{tag}}(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)$")');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'if(row.optBoolean("draft",false)||!tagMatcher.matches())continue;',
  'if(row.optBoolean("draft",false)||!tagMatcher.matches())continue;\n            long expectedVersionCode=100000L+Long.parseLong(tagMatcher.group(2).substring(1));\n            String releaseNotes=row.optString("body","");\n            if(!releaseNotes.contains("Build identity: "+tagMatcher.group(2))||!releaseNotes.contains("Android versionCode: "+expectedVersionCode))continue;');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'if(APK_ASSET.equals(item.optString("name")))apk=item;',
  'Matcher asset=APK_ASSET.matcher(item.optString("name"));if(asset.matches()&&releaseVersion.equals(asset.group(1))&&releaseBuildId.equals(asset.group(2)))apk=item;');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'JSONObject status() throws org.json.JSONException {',
  'private String installedBuildId(){\n        try{int code=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionCode;return code>=100000?"a"+(code-100000):"a0";}\n        catch(Exception ignored){return "a0";}\n    }\n    JSONObject status() throws org.json.JSONException {');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'return new JSONObject().put("status",state).put("version",version)',
  'return new JSONObject().put("status",state).put("version",version).put("buildId",candidate==null?installedBuildId():candidate.buildId).put("installedBuildId",installedBuildId())');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'if(found==null||compareVersions(found.version,installed)<=0){',
  'int versionOrder=found==null?-1:compareVersions(found.version,installed);\n                if(found==null||versionOrder<0||(versionOrder==0&&compareBuildIds(found.buildId,installedBuildId())<=0)){');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'if(candidate==null||!candidate.version.equals(found.version)||',
  'if(candidate==null||!candidate.version.equals(found.version)||!candidate.buildId.equals(found.buildId)||');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'try{verifyDownloaded(apk,selected);validateApk(apk,selected.version);}',
  'try{verifyDownloaded(apk,selected);validateApk(apk,selected.version,selected.buildId);}');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'validateApk(apk,selected.version);',
  'validateApk(apk,selected.version,selected.buildId);');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'File destination=new File(folder,"verified-update.apk");',
  'File destination=new File(folder,"{{fileName}}-"+selected.version+"-"+selected.buildId+".apk");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'File temp=new File(folder,"download.tmp");',
  'File temp=new File(folder,"download-"+selected.version+"-"+selected.buildId+".tmp");');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  'private void validateApk(File apk,String expectedVersion)throws Exception{',
  'private void validateApk(File apk,String expectedVersion,String expectedBuildId)throws Exception{');
 replaceExact('mobile/plugins/DkdsAppUpdate.template',
  '||!expectedVersion.equals(archive.versionName))',
  '||!expectedVersion.equals(archive.versionName)||archive.versionCode!=100000+Integer.parseInt(expectedBuildId.substring(1)))');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  '!url.startsWith("https://github.com/"+REPO+"/releases/download/"+latestTag+"/")',
  '!url.startsWith(DkdsAppUpdateManager.CHANNEL+latestTag+"/")');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'private static final String REPO="davidkane0526/DK-Data-Studio";',
  'private static final String REPO="{{repository}}";');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'private static final Pattern TAG=Pattern.compile("dkds-(?:ui|android)-v(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-[0-9]+");',
  'private static final Pattern TAG=Pattern.compile("^{{tag}}(\\\\d+\\\\.\\\\d+\\\\.\\\\d+)-(a\\\\d+)$");');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'private static final String[] FILES={"src/styles/structure/connectivity-panels.css",\n    "src/styles/platform/native-client-shell.css","src/styles/theme/component-appearance.css"};',
  'private static final String[] FILES={"src/styles/structure/connectivity-panels.css",\n    "src/styles/platform/native-client-shell.css","src/styles/theme/component-appearance.css","{{hotStyles}}"};');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'private volatile String status="idle",version="",tag="",error="",css="";',
  'private volatile String status="idle",version="",buildId="a0",tag="",error="",css="";');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'try{JSONObject data=readBundle(active);css=validate(data);tag=data.optString("_tag");version=data.optString("version");}',
  'try{JSONObject data=readBundle(active);css=validate(data);tag=data.optString("_tag");version=data.optString("appVersion");buildId=data.optString("buildId","a0");}');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'try{JSONObject data=readBundle(backup);css=validate(data);tag=data.optString("_tag");version=data.optString("version");',
  'try{JSONObject data=readBundle(backup);css=validate(data);tag=data.optString("_tag");version=data.optString("appVersion");buildId=data.optString("buildId","a0");');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'catch(Exception ignored){css="";tag="";version="";}',
  'catch(Exception ignored){css="";tag="";version="";buildId="a0";}');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  '    }\n  }\n  private static void copy(File a,File b)throws Exception{',
  '    }\n    try{String installed=installedBuildId();if(DkdsAppUpdateManager.compareBuildIds(buildId,installed)<0){css="";tag="";version="";buildId=installed;}}catch(Exception ignored){}\n  }\n  private static void copy(File a,File b)throws Exception{');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  '  private String installedVersion()throws Exception{',
  '  private String installedBuildId()throws Exception{int code=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0).versionCode;return code>=100000?"a"+(code-100000):"a0";}\n  private String installedVersion()throws Exception{');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'return candidate[0].equals(current[0])&&candidate[1].equals(current[1]);',
  'return available.equals(installed);');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'if(!"dkds-ui-v1".equals(doc.optString("schema"))||!REPO.equals(doc.optString("repository")))',
  'if(!"dkds-ui-v2".equals(doc.optString("schema"))||!REPO.equals(doc.optString("repository")))');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'String ver=doc.optString("version");',
  'String ver=doc.optString("appVersion");');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'JSONObject files=doc.getJSONObject("files");',
  'if(!doc.optString("buildId").matches("a\\\\d+"))throw new SecurityException("Invalid UI build identity");\n    JSONObject files=doc.getJSONObject("files");');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'return new JSONObject().put("status",status).put("version",version).put("tag",tag).put("error",error).put("applied",!css.isEmpty());',
  'return new JSONObject().put("status",status).put("appVersion",version).put("version",version).put("buildId",buildId).put("tag",tag).put("error",error).put("applied",!css.isEmpty());');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'JSONObject chosen=null,asset=null;String latestTag="",latestVersion="";long latestRun=-1;',
  'JSONObject chosen=null,asset=null;String latestTag="",latestVersion="",latestBuildId="";long latestRun=-1;');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'String tagVersion=matcher.group(1);',
  'String tagVersion=matcher.group(1),tagBuildId=matcher.group(2);');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'long run=Long.parseLong(row.getString("tag_name").substring(row.getString("tag_name").lastIndexOf(\'-\')+1));',
  'long run=Long.parseLong(tagBuildId.substring(1));');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'chosen=row;asset=target;latestTag=row.getString("tag_name");latestVersion=tagVersion;latestRun=run;',
  'chosen=row;asset=target;latestTag=row.getString("tag_name");latestVersion=tagVersion;latestBuildId=tagBuildId;latestRun=run;');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'if(chosen==null||latestTag.equals(tag)){status="current";return;}',
  'String floor=installedBuildId();if(DkdsAppUpdateManager.compareBuildIds(buildId,floor)>0)floor=buildId;\n        if(chosen==null||DkdsAppUpdateManager.compareBuildIds(latestBuildId,floor)<=0){status="current";return;}');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'if(!latestVersion.equals(bundle.optString("version")))throw new SecurityException("UI version mismatch");',
  'if(!latestVersion.equals(bundle.optString("appVersion"))||!latestBuildId.equals(bundle.optString("buildId")))throw new SecurityException("UI version/build identity mismatch");');
 replaceExact('mobile/plugins/DkdsUiHotUpdate.template',
  'css=nextCss;tag=latestTag;version=latestVersion;status="updated";',
  'css=nextCss;tag=latestTag;version=latestVersion;buildId=latestBuildId;status="updated";');
}
module.exports={hookUpdates};
