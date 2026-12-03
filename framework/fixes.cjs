'use strict';
// Core corrections: data nobody assigned, presses inside a menu, empty charts and data points.
const fs=require('node:fs'),path=require('node:path');
function hookFixes(root,replaceExact){
 const has=file=>fs.existsSync(path.join(root,file));
 // A workbench with data.assignment "explicit" in its manifest is not part of "all analyses": the
 // user assigns data to it by name, and the workbench takes only the rows that name it.
 const api='src/core/plugins/kernel/modules/plugin-api.js';
 if(has(api)){
  replaceExact(api,"const expanded=current.includes('*')?targets.map(item=>String(item.id)):current;",
   "const expanded=current.includes('*')?targets.filter(item=>!item.explicit).map(item=>String(item.id)):current;");
 }
 const targets='src/app/modules/import-workbench.js';
 if(has(targets))replaceExact(targets,"accepts:Array.isArray(row?.data?.accepts)?row.data.accepts.map(String):[]\n    }))",
  "accepts:Array.isArray(row?.data?.accepts)?row.data.accepts.map(String):[],explicit:String(row?.data?.assignment||'')==='explicit'\n    }))");
 const center='src/plugins/data-center/feature-runtime.js';
 if(has(center)){
  replaceExact(center,"return raw.includes('*')?targets.map(row=>String(row.id)):raw.slice();}",
   "return raw.includes('*')?targets.filter(row=>row.explicit!==true).map(row=>String(row.id)):raw.slice();}");
  replaceExact(center,"if(!Array.isArray(rows))return false;return rows.includes('*')||rows.includes(filter);}",
   "if(!Array.isArray(rows))return false;return rows.includes('*')&&!assignmentTargets().some(row=>String(row.id)===filter&&row.explicit===true)||rows.includes(filter);}");
 }
 // A menu opened at a finger position has no anchor. Pressing one of its items is not a press
 // outside the drawer, which used to close the drawer and swallow the press.
 const menus='src/core/ui/modules/interaction/transient-registry.js';
 if(has(menus))replaceExact(menus,"    if(anchor===ancestor||ancestor.contains?.(anchor))return true;","    if(!anchor||anchor===ancestor||ancestor.contains?.(anchor))return true;");
 // A chart without data shows the page behind it instead of a grey box.
 const chart='src/core/scientific/d3-chart-renderer.js';
 if(has(chart)){
  replaceExact(chart,"  function ensureEmitter(el){\n","  const plotFill=state=>state?.data?.some(trace=>visible(trace)&&[trace.x,trace.y,trace.z].some(rows=>rows?.length))?theme().plot:'transparent';\n\n  function ensureEmitter(el){\n");
  replaceExact(chart,".attr('height',state.innerH).call(selectionPaint,'fill',t.plot);\n    drawAxes",".attr('height',state.innerH).call(selectionPaint,'fill',plotFill(state));\n    drawAxes");
  replaceExact(chart,"svg.selectAll('.dkds-d3-plot-bg').call(selectionPaint,'fill',t.plot);","svg.selectAll('.dkds-d3-plot-bg').call(selectionPaint,'fill',plotFill(state));");
 }
 hookPointMarks(replaceExact,has);
 hookPinch(replaceExact,has);
}
// curve.pointMarks draws the data points of a curve as one path. Their size follows the distance
// between neighbouring points on screen, so a full plot stays readable and zooming in enlarges them.
function hookPointMarks(replaceExact,has){
 const render='src/core/ui/modules/scientific-curve/render.js',model='src/core/ui/modules/scientific-curve/model.js';
 if(!has(render)||!has(model))return;
 replaceExact(model,"    finite(value){return Number.isFinite(Number(value));}\n",`    finite(value){return Number.isFinite(Number(value));}
    pointMarkRadius(list,x,y,width,height){
      const steps=[];let total=0;
      for(const points of list){
        const every=Math.max(1,Math.floor(points.length/256));total+=points.length;
        for(let i=1;i<points.length;i+=every){const a=points[i-1],b=points[i],d=Math.hypot(x(b.x)-x(a.x),y(this.yDisplayValue(b.y))-y(this.yDisplayValue(a.y)));if(Number.isFinite(d))steps.push(d);}
      }
      const largest=Math.max(2,Math.min(4,Math.min(width,height)/90));
      if(!steps.length)return largest;
      steps.sort((a,b)=>a-b);
      // Many curves share one plot: also leave each point its share of the area.
      const radius=Math.min(largest,steps[steps.length>>1]*.6,Math.sqrt(width*height/Math.max(1,total))*.32);
      return radius<.75?0:radius;
    }
    pointMarksPath(points,x,y,left,top,right,bottom){
      let d='';
      for(const p of points){
        if(!this.yDisplayable(p.y))continue;
        const px=x(p.x),py=y(this.yDisplayValue(p.y));
        if(px<left||px>right||py<top||py>bottom)continue;
        d+='M'+px.toFixed(1)+' '+py.toFixed(1)+'h0';
      }
      return d;
    }
`);
 replaceExact(render,"      for(const curve of curves){\n        const points=normalized.get(String(curve.id))||[],active=","      const marked=curves.filter(curve=>curve.pointMarks),markRadius=marked.length?this.pointMarkRadius(marked.map(curve=>normalized.get(String(curve.id))||[]),x,y,innerW,innerH):0;\n      for(const curve of curves){\n        const points=normalized.get(String(curve.id))||[],active=");
 replaceExact(render,"        dataLayer.append('path').datum(points).attr('class','dkds-scientific-curve-hit')",
  "        if(curve.pointMarks&&markRadius)dataLayer.append('path').attr('class','dkds-scientific-point-marks').attr('d',this.pointMarksPath(points,x,y,margin.left-markRadius,margin.top-markRadius,margin.left+innerW+markRadius,margin.top+innerH+markRadius)).attr('pointer-events','none').call(selectionPaint,'fill','none').call(selectionPaint,'stroke',color).call(selectionPaint,'stroke-width',markRadius*2).call(selectionPaint,'stroke-linecap','round').call(selectionPaint,'opacity',hasCurveSelection&&!active?opacity:.95);\n        dataLayer.append('path').datum(points).attr('class','dkds-scientific-curve-hit')");
}
// Two fingers zoom every data plot (core/ui/plot-pinch.js). While they are down a curve surface keeps
// the data it has; only the view changes. A surface whose owner keeps no view keeps its own.
function hookPinch(replaceExact,has){
 const model='src/core/ui/modules/scientific-curve/model.js',render='src/core/ui/modules/scientific-curve/render.js',chart='src/core/scientific/d3-chart-renderer.js';
 if(has(model)&&has(render)){
  replaceExact(model,"    curves(){const rows=this.spec.getCurves?.()||[];return Array.isArray(rows)?rows.filter(Boolean):[];}",
   "    curves(){if(this.pinch?.active()&&this.pinchedCurves)return this.pinchedCurves;const rows=this.spec.getCurves?.()||[];return this.pinchedCurves=Array.isArray(rows)?rows.filter(Boolean):[];}");
  replaceExact(model,"    view(){const raw=this.spec.getView?.()||{};","    view(){const raw=(this.spec.getView||this.spec.setView?this.spec.getView?.():this.ownView)||{};");
  replaceExact(model,"    setView(next,meta={}){this.spec.setView?.(next,meta);","    setView(next,meta={}){if(!this.spec.getView&&!this.spec.setView)this.ownView={...this.ownView,...next};this.spec.setView?.(next,meta);");
  replaceExact(model,"      this.installLegendHost();\n","      this.pinch=window.DKDSPlotPinch?.curve(this,this.container)||null;\n      this.installLegendHost();\n");
  replaceExact(render,"    dispose(){if(this.disposed)return;this.disposed=true;","    dispose(){if(this.disposed)return;this.disposed=true;this.pinch?.dispose();");
 }
 if(has(chart))replaceExact(chart,"function prepareHost(el){","function prepareHost(el){window.DKDSPlotPinch?.chart(el);");
 const html='src/index.html',win='src/plugin-window/runtime.js';
 if(has(html)&&has(win)){
  replaceExact(html,'  <script src="core/scientific/d3-chart-renderer.js"></script>\n','  <script src="core/ui/plot-pinch.js"></script>\n  <script src="core/scientific/d3-chart-renderer.js"></script>\n');
  replaceExact(win,"    'd3-chart-renderer':'../core/scientific/d3-chart-renderer.js',\n","    'plot-pinch':'../core/ui/plot-pinch.js',\n    'd3-chart-renderer':'../core/scientific/d3-chart-renderer.js',\n");
  replaceExact(win,"'d3-chart-renderer','","'plot-pinch','d3-chart-renderer','");
 }
}
module.exports={hookFixes};
