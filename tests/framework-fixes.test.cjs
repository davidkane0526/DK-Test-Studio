'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {hookFixes}=require('../framework/fixes.cjs');
const DIR='src/core/ui/modules/scientific-curve/';
function patches(file){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-fixes-')),out=[];
 for(const name of file){fs.mkdirSync(path.dirname(path.join(root,name)),{recursive:true});fs.writeFileSync(path.join(root,name),'');}
 hookFixes(root,(where,from,to)=>out.push({where,from,to}));
 fs.rmSync(root,{recursive:true,force:true});
 return out;
}
test('data points shrink with the room they have and vanish into the line when there is none',()=>{
 const source=patches([DIR+'render.js',DIR+'model.js']).find(row=>row.where.endsWith('model.js')).to;
 const surface=new (Function('return class{yDisplayValue(v){return v}yDisplayable(v){return Number.isFinite(v)}'+source+'}')())();
 const line=(n,width)=>[Array.from({length:n},(_,i)=>({x:i*width/(n-1),y:50}))],same=v=>v;
 const radius=(n,w,h)=>surface.pointMarkRadius(line(n,w),same,same,w,h);
 assert.ok(Math.abs(radius(21,600,300)-10/3)<1e-9);
 assert.ok(radius(150,600,300)<radius(60,600,300));
 assert.equal(radius(1200,600,300),0);
 assert.ok(radius(403,1600,800)>0,'a large window shows them again');
 assert.equal(surface.pointMarksPath([{x:1,y:2},{x:900,y:2}],same,same,0,0,600,300),'M1.0 2.0h0');
});
test('a press on a menu without an anchor stays inside the drawer',()=>{
 const name='src/core/ui/modules/interaction/transient-registry.js';
 assert.match(patches([name])[0].to,/!anchor\|\|/);
});
test('the 4200A asks for data by name in both manifests',()=>{
 const dir=path.join(__dirname,'../integrations/dkds-native'),js=fs.readFileSync(path.join(dir,'plugin.js'),'utf8');
 const inline=JSON.parse(/^ const manifest=(\{.*\});\r?$/m.exec(js)[1]);
 assert.deepEqual(inline.data,JSON.parse(fs.readFileSync(path.join(dir,'plugin.json'),'utf8')).data);
 assert.equal(inline.data.assignment,'explicit');
});
