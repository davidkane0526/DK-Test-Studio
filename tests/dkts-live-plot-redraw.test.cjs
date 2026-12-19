'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const defaultDir=path.join(__dirname,'..','integrations','dkds-native');
function setup(){
 const dir=defaultDir;
 const mods={},win={DKDSPluginModules:{define(_owner,key,v){mods[key]=v;}}};
 for(const file of ['model','panel-context','panel-results','panel-plots']){
  const filename=path.join(dir,file+'.js');
  new Function('window',fs.readFileSync(filename,'utf8'))(win);
 }
 const {app,late,ws}=mods.panelContext.create(),s=mods.model.initial();
 const calls=[0,0,0,0],cards=Array.from({length:4},()=>({style:{display:''}}));
 Object.assign(app,{model:mods.model,state:()=>s,active:()=>s.pages[0],historyChoices:new Map(),
  targetPlotKeys:[],units:{},measurementRuntime:{status:()=>({run:{running:true}})}});
 Object.assign(ws,{plotScope:'project',runPageId:s.activeId,foregroundRun:{id:'current'},
  plots:calls.map((_,i)=>({requestRender(reason){assert.equal(reason,'measurement-batch');calls[i]++;}})),
  frameCards:cards,frameKinds:['iv','iv','iv','iv'],frameSelections:['','historic','latest','latest\nhistoric'],
  editorOpen:false,plotRegion:{contains:card=>cards.includes(card)&&card.docked!==false}});
 const ctx={ui:{settings:{define:()=>({get:()=>''})}}};
 mods.resultsPanel.attach({app,late,ws,ctx});mods.plotsPanel.attach({app,late,ws,ctx});
 const step=(opts={})=>{calls.fill(0);app.requestLivePlotFrames({activeProjectRun:true,runId:'current',...opts});return [...calls];};
 return {ws,step};
}
test('only the default live frame and explicit latest or mixed overlays update',()=>{
 const {ws,step}=setup();assert.deepEqual(step(),[1,0,1,1]);ws.frameSelections=['historic','','','latest'];
 assert.deepEqual(step(),[0,0,0,1]);ws.frameSelections[1]='latest';assert.deepEqual(step(),[0,1,0,1]);
});
test('hidden layout cards, raw tables and inline plots under the editor do not update',()=>{
 const {ws,step}=setup();ws.frameCards[2].style.display='none';ws.frameKinds[3]='raw';assert.deepEqual(step(),[1,0,0,0]);
 ws.editorOpen=true;assert.deepEqual(step(),[0,0,0,0]);ws.frameCards[0].docked=false;
 assert.deepEqual(step(),[1,0,0,0]);ws.editorOpen=false;ws.frameCards[2].style.display='';ws.frameKinds[3]='iv';
 assert.deepEqual(step(),[1,0,1,1]);
});
test('a different project, job, device/routine scope or missing run does not repaint',()=>{
 const {ws,step}=setup();assert.deepEqual(step({activeProjectRun:false}),[0,0,0,0]);assert.deepEqual(step({runId:'stale'}),[0,0,0,0]);
 ws.runPageId='another-device';assert.deepEqual(step(),[0,0,0,0]);ws.foregroundRun=null;assert.deepEqual(step(),[0,0,0,0]);
});
