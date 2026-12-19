// Real Data Center PRIMARY/PRIME beside the real 4200 surface, in a synthetic project only.
(async()=>{
 const f=window.plotFixture,id='offline:viewport-full',N=Number(globalThis.DKTS_LOD_TEST_ROWS)||90000;
 const dc=f.dc,ui=f.dcUI,ctx=f.dcCtx,chart=()=>ui?.chart,activity=window.DKDSPlugins.activities;
 const A=(x,msg)=>{if(!x)throw Error(msg);},info=()=>[ui?.page?.id,chart()?.isConnected,chart()?.getClientRects().length,dc?.hasPreview(),chart()?.parentElement?.className];
 const visible=()=>chart()?.isConnected&&chart().getClientRects().length>0&&(!chart().checkVisibility||chart().checkVisibility({visibilityProperty:true}));
 const wait=async(fn,name)=>{const end=performance.now()+16000;do{if(fn())return;await new Promise(r=>setTimeout(r,25));}while(performance.now()<end);throw Error(name+': '+JSON.stringify(info()));};
 const entities=window.DKDSEntities.registry;
 const point=(index)=>{const plot=ctx.ui.scientificPlot.get(chart());return plot?.entityFromPoint?.({curveNumber:0,pointNumber:index})||plot?.controller?.('selection')?.entityFromPoint?.({curveNumber:0,pointNumber:index});};
 A(ctx&&dc&&chart()&&ui.page?.id,'Data Center test adapters missing: '+JSON.stringify([!!ctx,!!dc,!!chart(),ui?.page?.id]));
 A(!visible(),'Data Center must start hidden: '+JSON.stringify(info()));
 const noPoints=[...entities.rows.values()].every(e=>e.type!=='data.point'||e.ref?.artifactId!==id);
 A(noPoints,'hidden chart registered raw points');const started=performance.now();
 A(await activity.activateEmbedded('data-center',{invoke:true}),'Data Center activity rejected');ui.workbench.openPrime('chart-preview','inline');await wait(()=>visible()&&dc.hasPreview(),'opening Data Center did not render latest');
 const initial=point(N-1);A(initial?.metadata?.sourceIndex===N-1&&initial.ref?.artifactId===id,'revealed chart lacks last raw row: '+JSON.stringify(initial));
 const revealMs=performance.now()-started;
 A(ui.workbench.openPrime('chart-preview','global'),'cannot float real chart PRIME');
 await wait(()=>visible()&&ui.chartPanel?.classList.contains('is-global-floating'),'real floating Data Center did not appear');
 A(await activity.activateEmbedded('dkts-keithley-4200',{invoke:true}),'4200 activity rejected');await wait(()=>!!document.querySelector('[data-dkts-plot-frame="1"]')?.checkVisibility(),'4200 activity not visible');
 const floatingVisibleAcrossActivities=!!visible();
 // A global PRIME physically hidden by the host during an activity switch is
 // not an open view. Exercise the real floating view with its activity visible.
 if(!floatingVisibleAcrossActivities){A(await activity.activateEmbedded('data-center',{invoke:true}),'Data Center activity restore rejected');await wait(()=>visible()&&ui.chartPanel?.classList.contains('is-global-floating'),'float not restored');}
 const oldRevision=ctx.data.artifacts.artifactRevision(id),x=[0,1,2,3],y=[4,8,15,16];
 ctx.data.artifacts.publish(ctx.data.model.createTable({id,name:'Visible floating revision',semanticType:'science.transport.iv',columns:[{key:'plannedXVoltageV',name:'X',dtype:'float64',role:'x',values:x},{key:'pulseCurrentA',name:'I',dtype:'float64',role:'y',values:y}]}));
 const revision=ctx.data.artifacts.artifactRevision(id);A(revision!==oldRevision,'floating capture did not revise the artifact');
 await wait(()=>visible()&&dc.hasPreview()&&String(point(3)?.ref?.artifactRevision)===String(revision),'floating chart missed new raw source revision');
 const updated=point(3);A(updated?.metadata?.sourceIndex===3&&updated.ref?.artifactId===id,'floating point selection lost its source');
 return {hiddenRawEntities:0,initialRows:N,initialLastRow1:N,revealMs,floatingVisible:true,floatingVisibleAcrossActivities,newRevision:revision,newMappedRow1:4};
})()
