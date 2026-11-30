'use strict';
// Versioned built-in plugin overrides for the DKTS-derived Android bridge.
// Upstream DKDS implements this contract only in the Electron host, so on
// Android a newer com.dkts.keithley-4200 .dkplugin failed with
// "不能覆盖内置插件". The Core package runtime already understands
// pluginOverrideList() and installationKind:'override'; this supplies them.
const HELPERS=`
  // DKTS: built-in override layer for Android (mirrors desktop plugin-overrides).
  const dktsBundledRow=id=>(window.DKDS_BUILTIN_PLUGINS||[]).find(row=>String(row?.id||'')===String(id||''))||null;
  const dktsVersionParts=v=>String(v||'0').split(/[.+-]/).slice(0,3).map(x=>Number.parseInt(x,10)||0);
  const dktsNewer=(a,b)=>{const x=dktsVersionParts(a),y=dktsVersionParts(b);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]>y[i];}return false;};
  const dktsEffectiveVersion=(row,previous)=>{const bundled=String(row?.manifest?.version||'0.0.0'),installed=String(previous?.manifest?.version||'');return installed&&dktsNewer(installed,bundled)?installed:bundled;};`;

function patchMobilePluginOverrides(replaceExact){
 const file='src/web-bridge.js';
 const deleteHelper="  const mobilePluginDelete=id=>mobilePluginStore('readwrite',store=>store.delete(String(id||'')));";
 replaceExact(file,deleteHelper,deleteHelper+HELPERS);
 replaceExact(file,
  "      try{return {packages:await mobilePluginList(),errors:[],unsupported:false};}",
  "      try{return {packages:(await mobilePluginList()).filter(pkg=>!dktsBundledRow(pkg?.manifest?.id)),errors:[],unsupported:false};}");
 replaceExact(file,
  '    pluginSelectPackage: async()=>{',
  `    pluginOverrideList: async()=>{
      if(!nativeBridge)return {packages:[],errors:[]};
      const packages=[];
      for(const pkg of await mobilePluginList()){
        const row=dktsBundledRow(pkg?.manifest?.id);if(!row)continue;
        // An APK update can ship a newer baseline; drop overrides it supersedes.
        if(dktsNewer(pkg.manifest.version,row.manifest?.version||'0.0.0'))packages.push(pkg);else await mobilePluginDelete(pkg.manifest.id);
      }
      return {packages,errors:[]};
    },
    pluginSelectPackage: async()=>{`);
 replaceExact(file,
  "        const previous=await mobilePluginGet(pkg.manifest.id),token=`plugin-${uuid()}`;\n        pluginInstallPending.set(token,{pkg,previous});\n        return {ok:true,token,manifest:pkg.manifest,exists:!!previous,previousVersion:previous?.manifest?.version||null};",
  "        const previous=await mobilePluginGet(pkg.manifest.id),token=`plugin-${uuid()}`,bundled=dktsBundledRow(pkg.manifest.id);\n"+
  "        if(bundled){const effective=dktsEffectiveVersion(bundled,previous);if(!dktsNewer(pkg.manifest.version,effective))throw new Error(`内置插件更新版本必须高于当前有效版本 ${effective}`);\n"+
  "          pluginInstallPending.set(token,{pkg,previous,bundled:true});\n"+
  "          return {ok:true,token,manifest:pkg.manifest,exists:true,installationKind:'override',requiresRestart:true,bundledVersion:String(bundled.manifest?.version||''),previousVersion:effective};}\n"+
  "        pluginInstallPending.set(token,{pkg,previous});\n        return {ok:true,token,manifest:pkg.manifest,exists:!!previous,previousVersion:previous?.manifest?.version||null};");
 replaceExact(file,
  "      await mobilePluginPut(installed);\n      return {ok:true,package:{...installed,previousPackage:pending.previous||null}};",
  "      await mobilePluginPut(installed);\n"+
  "      if(pending.bundled)return {ok:true,installationKind:'override',requiresRestart:true,package:{...installed,installationKind:'override',requiresRestart:true,previousPackage:pending.previous||null}};\n"+
  "      return {ok:true,package:{...installed,previousPackage:pending.previous||null}};");
 // In-app plugin updates arrive through the generated-package path.
 replaceExact(file,
  "        const previous=await mobilePluginGet(pkg.manifest.id);\n        const installed={...pkg,installedAt:new Date().toISOString(),generatedBy:String(payload?.source||'studio-kernel')};\n        await mobilePluginPut(installed);\n        return {ok:true,package:{...installed,previousPackage:previous||null}};",
  "        const previous=await mobilePluginGet(pkg.manifest.id),bundled=dktsBundledRow(pkg.manifest.id);\n"+
  "        if(bundled){const effective=dktsEffectiveVersion(bundled,previous);if(!dktsNewer(pkg.manifest.version,effective))throw new Error(`内置插件更新版本必须高于当前有效版本 ${effective}`);}\n"+
  "        const installed={...pkg,installedAt:new Date().toISOString(),generatedBy:String(payload?.source||'studio-kernel')};\n        await mobilePluginPut(installed);\n"+
  "        if(bundled)return {ok:true,installationKind:'override',requiresRestart:true,package:{...installed,installationKind:'override',requiresRestart:true,previousPackage:previous||null}};\n"+
  "        return {ok:true,package:{...installed,previousPackage:previous||null}};");
}

// Core treats only packageSource 'builtin' as registered, so a plugin loaded
// through its override was re-queued by the deferred reconcile, failed with
// "Plugin id already loaded" and its definition was removed (seen on Android
// with com.dkts.keithley-4200 0.8.59). Count overrides as registered and make
// the override branch idempotent.
function patchOverrideReconcile(replaceExact){
 const file='src/core/plugins/kernel/modules/package-runtime.js';
 replaceExact(file,
  "    const registered=new Set(definitions.filter(def=>String(def?.packageSource||'builtin')==='builtin').map(def=>String(def?.manifest?.id||'')).filter(Boolean));",
  "    const registered=new Set(definitions.filter(def=>['builtin','override'].includes(String(def?.packageSource||'builtin'))).map(def=>String(def?.manifest?.id||'')).filter(Boolean));");
 replaceExact(file,
  "    if(override){\n      try{await loadOverridePackage(override);return;}",
  "    if(override){\n      if(String(definitionById(id)?.packageSource||'')==='override')return;\n      try{await loadOverridePackage(override);return;}");
}
module.exports={patchMobilePluginOverrides,patchOverrideReconcile};
