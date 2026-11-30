'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {patchMobilePluginOverrides}=require('../tools/dkts-mobile-plugin-override.cjs');

// Minimal bridge carrying the exact pinned DKDS 20f0568 anchors.
const FIXTURE=`(()=>{
  const store=new Map(),nativeBridge=true,pluginInstallPending=new Map();let n=0;const uuid=()=>String(++n);
  const mobilePluginStore=async(mode,op)=>op(store);
  const mobilePluginGet=id=>Promise.resolve(store.get(String(id||'')));
  const mobilePluginList=async()=>[...store.values()];
  const mobilePluginPut=pkg=>{store.set(pkg.manifest.id,pkg);return Promise.resolve(true);};
  const mobilePluginDelete=id=>mobilePluginStore('readwrite',store=>store.delete(String(id||'')));
  let nextPkg=null;
  window.api={setNext:p=>{nextPkg=p;},store,
    pluginExternalList: async()=>{
      try{return {packages:await mobilePluginList(),errors:[],unsupported:false};}
      catch(err){return {packages:[],errors:[],unsupported:false};}
    },
    pluginSelectPackage: async()=>{
      try{
        const pkg=nextPkg;
        const previous=await mobilePluginGet(pkg.manifest.id),token=\`plugin-\${uuid()}\`;
        pluginInstallPending.set(token,{pkg,previous});
        return {ok:true,token,manifest:pkg.manifest,exists:!!previous,previousVersion:previous?.manifest?.version||null};
      }catch(err){return {ok:false,error:{message:err.message}};}
    },
    pluginInstallPackage: async token=>{
      const pending=pluginInstallPending.get(String(token||''));
      pluginInstallPending.delete(String(token||''));
      const installed={...pending.pkg,installedAt:'now'};
      await mobilePluginPut(installed);
      return {ok:true,package:{...installed,previousPackage:pending.previous||null}};
    },
    pluginInstallGeneratedPackage: async payload=>{
      try{
        const pkg=payload?.package||payload;
        const previous=await mobilePluginGet(pkg.manifest.id);
        const installed={...pkg,installedAt:new Date().toISOString(),generatedBy:String(payload?.source||'studio-kernel')};
        await mobilePluginPut(installed);
        return {ok:true,package:{...installed,previousPackage:previous||null}};
      }catch(err){return {ok:false,error:{message:String(err?.message||err)}};}
    }
  };
})();`;

function patched(){
 let value=FIXTURE;
 patchMobilePluginOverrides((file,search,replace)=>{
  assert.equal(file,'src/web-bridge.js');
  assert.equal(value.split(search).length,2,'anchor must match once: '+search.slice(0,60));
  value=value.replace(search,replace);
 });
 const window={DKDS_BUILTIN_PLUGINS:[{id:'com.dkts.keithley-4200',manifest:{version:'0.8.57'}}]};
 vm.runInNewContext(value,{window,Map,Promise,String,Number,Error,Date});
 return window.api;
}
const pkg=(id,version)=>({manifest:{id,version}});

test('Android bridge installs a newer built-in DKTS plugin as a restart-pending override',async()=>{
 const api=patched();
 api.setNext(pkg('com.dkts.keithley-4200','0.8.58'));
 const selected=await api.pluginSelectPackage();
 assert.equal(selected.ok,true);
 assert.equal(selected.installationKind,'override');
 assert.equal(selected.requiresRestart,true);
 assert.equal(selected.bundledVersion,'0.8.57');
 const committed=await api.pluginInstallPackage(selected.token);
 assert.equal(committed.installationKind,'override');
 assert.equal(committed.package.requiresRestart,true);
 assert.equal((await api.pluginOverrideList()).packages.map(p=>p.manifest.version).join(','),'0.8.58');
 assert.equal((await api.pluginExternalList()).packages.length,0,'overrides must not also load as external plugins');
});

test('Android override must be newer than the effective version; superseded overrides are dropped',async()=>{
 const api=patched();
 api.setNext(pkg('com.dkts.keithley-4200','0.8.57'));
 const same=await api.pluginSelectPackage();
 assert.equal(same.ok,false);
 assert.match(same.error.message,/高于当前有效版本 0\.8\.57/);
 api.store.set('com.dkts.keithley-4200',pkg('com.dkts.keithley-4200','0.8.56'));
 assert.equal((await api.pluginOverrideList()).packages.length,0);
 assert.equal(api.store.has('com.dkts.keithley-4200'),false);
});

test('ordinary external plugins keep the existing install path',async()=>{
 const api=patched();
 api.setNext(pkg('com.example.tool','1.0.0'));
 const selected=await api.pluginSelectPackage();
 assert.equal(selected.installationKind,undefined);
 await api.pluginInstallPackage(selected.token);
 assert.equal((await api.pluginExternalList()).packages.length,1);
 assert.equal((await api.pluginOverrideList()).packages.length,0);
});

test('in-app plugin updates (generated install path) also become overrides on Android',async()=>{
 const api=patched();
 const done=await api.pluginInstallGeneratedPackage({package:pkg('com.dkts.keithley-4200','0.8.59'),source:'dkts-plugin-update'});
 assert.equal(done.ok,true);
 assert.equal(done.installationKind,'override');
 assert.equal(done.package.requiresRestart,true);
 const stale=await api.pluginInstallGeneratedPackage({package:pkg('com.dkts.keithley-4200','0.8.59'),source:'dkts-plugin-update'});
 assert.equal(stale.ok,false);
 assert.match(stale.error.message,/高于当前有效版本 0\.8\.59/);
});

test('an override-loaded built-in is not re-queued by the deferred reconcile and reloads are no-ops',async()=>{
 const {patchOverrideReconcile}=require('../tools/dkts-mobile-plugin-override.cjs');
 // Pinned DKDS 20f0568 package-runtime anchors, reduced to the failing path.
 let value=`(()=>{
  const definitions=[],loads=[];
  const definitionById=id=>definitions.find(d=>d.manifest.id===id)||null;
  const generatedBuiltinRows=()=>[{id:'com.dkts.keithley-4200'}];const startupRowId=row=>row.id;
  async function loadOverridePackage(pkg){if(definitionById(pkg.manifest.id))throw new Error('Plugin id already loaded: '+pkg.manifest.id);loads.push(pkg.manifest.version);definitions.push({manifest:pkg.manifest,packageSource:'override'});}
  const builtinOverrideById=new Map([['com.dkts.keithley-4200',{manifest:{id:'com.dkts.keithley-4200',version:'0.8.59'}}]]);
  function missingBuiltinCatalogRows(){
    const registered=new Set(definitions.filter(def=>String(def?.packageSource||'builtin')==='builtin').map(def=>String(def?.manifest?.id||'')).filter(Boolean));
    return generatedBuiltinRows().filter(row=>{const id=startupRowId(row);return id&&!registered.has(id);});
  }
  async function loadBuiltinRow(row){
    const id=String(row?.id||'');
    const override=id?builtinOverrideById.get(id):null;
    if(override){
      try{await loadOverridePackage(override);return;}
      catch(err){throw new Error('override failed: '+err.message);}
    }
  }
  window.rt={definitions,loads,missingBuiltinCatalogRows,loadBuiltinRow};
 })();`;
 patchOverrideReconcile((file,search,replace)=>{
  assert.equal(file,'src/core/plugins/kernel/modules/package-runtime.js');
  assert.equal(value.split(search).length,2,'anchor must match once: '+search.slice(0,60));
  value=value.replace(search,replace);
 });
 const window={};vm.runInNewContext(value,{window,Map,Set,String,Error,Promise});
 const rt=window.rt,row={id:'com.dkts.keithley-4200'};
 await rt.loadBuiltinRow(row);
 assert.equal(rt.missingBuiltinCatalogRows().length,0,'override must count as registered');
 await rt.loadBuiltinRow(row);
 assert.equal(rt.loads.length,1,'second load must be a no-op, not "already loaded"');
 assert.equal(rt.definitions.length,1);
});
