/* Offline test only. Attach to a fresh, test-owned browser project. */
(({appId})=>{
   const fixture={};window.plotFixture=fixture;let registry;
   Object.defineProperty(window,'DKDSPluginModules',{configurable:true,get(){return registry;},set(raw){
    registry={...raw,define(id,name,mod,opts){
     if(id==='builtin.data-center'&&name==='chart-runtime'){const m=mod;mod={...m,create(...args){fixture.dcCtx=args[0];return fixture.dc=m.create(...args);}};}
     if(id==='builtin.data-center'&&name==='unit-presentation'){const m=mod;mod={...m,mount(...args){return fixture.dcUI=m.mount(...args);}};}
     if(id===appId&&name==='panelContext'){
      const original=mod;mod={...mod,create(...args){const r=original.create(...args);fixture.ui=r;return r;}};
     }
     if(id===appId&&name==='measurementRuntime'){
      const original=mod;mod={...mod,createRuntime(ctx,options){
       const r=original.createRuntime(ctx,options),status=()=>Object.assign({},r.status(),fixture.status);
       fixture.ctx=ctx;fixture.send=(event,details)=>options.onChange({event,...status(),...details});
       return {...r,status,livePlotState:(...a)=>fixture.readState?fixture.readState(...a):r.livePlotState(...a),readLivePlotRows:(...a)=>fixture.readRows?fixture.readRows(...a):r.readLivePlotRows(...a)};
      }};
     }
     return raw.define(id,name,mod,opts);
    }};
   }});
  })({appId:'com.dkts.keithley-4200'});
