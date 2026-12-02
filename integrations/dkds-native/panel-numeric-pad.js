(()=>{
 'use strict';
 // The draggable touch number pad.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,fsproField}=late;
  const {units,PAGE,touchNumeric}=app;
  Object.assign(app,{openNumericPad});
  // R-20261201-013: the v0.3.10 draggable nine-key pad the user preferred —
  // drag bar, ± / ×10ⁿ / 清空, 3×4 digits with backspace, ‹ › and 完成. Its
  // position is remembered across fields until the app restarts.
  function numericKeyEdit(value,start,end,key){
   const original=String(value??'');
   const left=Math.max(0,Math.min(original.length,Number(start)||0));
   const right=Math.max(left,Math.min(original.length,Number(end)||0));
   const replace=(insert,a=left,b=right)=>{const next=original.slice(0,a)+insert+original.slice(b);
    return {value:next,start:a+insert.length,end:a+insert.length};};
   const keep={value:original,start:left,end:right};
   if(key==='left'||key==='right'){const p=key==='left'?Math.max(0,left-1):Math.min(original.length,right+1);return {value:original,start:p,end:p};}
   if(key==='clear')return replace('',0,original.length);
   if(key==='backspace'){if(left!==right)return replace('');return left?replace('',left-1,left):keep;}
   if(key==='sign'){
    const exp=original.toLowerCase().indexOf('e');
    if(exp>=0&&left>exp)return original[exp+1]==='-'?replace('',exp+1,exp+2):replace('-',exp+1,exp+1);
    return original.startsWith('-')?replace('',0,1):replace('-',0,0);
   }
   const base=original.slice(0,left)+original.slice(right);
   if(key==='exp')return /e/i.test(base)||!/\d/.test(base)?keep:replace('e');
   if(key==='dot')return /e/i.test(base)||base.split(/e/i)[0].includes('.')?keep:replace('.');
   if(!/^[0-9]$/.test(key)||original.length>=48)return keep;
   return replace(key);
  }
  let padPosition=null;
  function openNumericPad(input,title,commit){
   if(!touchNumeric||!input)return;
   ws.pad?.close?.();ws.pad=null;
   const host=ws.editorRegion?.closest?.('#'+PAGE)||null;
   const pop=units.popover.create(host,{
    variant:'picker',title:title||tr('数值','Value'),role:'dialog',className:'dkts-numeric-pad',
    ariaLabel:'科学计数法数字键盘',anchor:padPosition?null:input,placement:'bottom-start',
    dismissOnOutside:true,offset:4,
    onClose:()=>{if(ws.pad===pop)ws.pad=null;input.classList?.remove?.('dkts-numeric-active');}
   });
   ws.pad=pop;
   input.classList?.add?.('dkts-numeric-active');
   const display=fsproField(pop.body,{kind:'input',controlOnly:true,className:'dkts-numeric-display',
    attributes:{'aria-label':title},value:input.value,inputMode:'none'});
   const value=display.control;
   const issue=units.note.create(pop.body,{variant:'warning',text:tr('请输入有效数字，例如 -1e-6','Enter a valid number, such as -1e-6')});
   issue.hidden=true;
   const accept=()=>{
    const draft=value.value.trim();
    if(draft&&(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(draft)||!Number.isFinite(Number(draft)))){
     issue.hidden=false;value.focus();return;
    }
    commit(draft);
    pop.close();if(ws.pad===pop)ws.pad=null;
   };
   value.addEventListener('input',()=>{issue.hidden=true;});
   value.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();accept();}
    else if(event.key==='Escape'){event.preventDefault();pop.close();}
   });
   const press=key=>{
    if(key==='done'){accept();return;}
    const next=numericKeyEdit(value.value,value.selectionStart??value.value.length,value.selectionEnd??value.value.length,key);
    value.value=next.value;value.focus();value.setSelectionRange?.(next.start,next.end);
    issue.hidden=true;
   };
   const row=(className,keys)=>{
    const group=units.layout.create(pop.body,{variant:'identity',className:'dkts-keypad-row '+className});
    for(const [key,label,aria] of keys)units.action.create(group,{id:'numeric-'+key,label,direct:true,
     variant:key==='done'?'primary':'quiet',title:aria||label,
     className:'dkts-key-'+key,onInvoke:()=>press(key)});
   };
   row('dkts-keypad-functions',[['sign','±','切换正负号'],['exp','×10ⁿ','科学计数法指数'],['clear',tr('清空','Clear'),'清空数值']]);
   row('dkts-keypad-grid',[['7','7'],['8','8'],['9','9'],['4','4'],['5','5'],['6','6'],['1','1'],['2','2'],['3','3'],
    ['dot','.','小数点'],['0','0'],['backspace','⌫','退格']]);
   row('dkts-keypad-foot',[['left','‹','光标左移'],['right','›','光标右移'],['done',tr('完成','Done')]]);
   value.focus();
   value.setSelectionRange?.(0,value.value.length);
   const place=(x,y)=>{padPosition={x,y};pop.reposition({anchor:null,point:{clientX:x,clientY:y}});};
   if(padPosition)place(padPosition.x,padPosition.y);
   else if(host&&pop.element){
    const field=input.getBoundingClientRect(),area=host.getBoundingClientRect();
    const footer=host.ownerDocument.getElementById('statusBar')?.getBoundingClientRect();
    const box=pop.element.getBoundingClientRect(),height=box.height,width=box.width;
    const bottom=Math.min(area.bottom,footer?.top||area.bottom)-8;
    const below=field.bottom+4,above=field.top-height-4;
    // Never cover the field being edited: below, else above, else beside it.
    let x=field.left,y=below;
    if(below+height>bottom){
     if(above>=area.top+8)y=above;
     else{y=Math.max(area.top+8,Math.min(field.top,bottom-height));
      x=field.right+8+width<=area.right?field.right+8:Math.max(area.left+8,field.left-width-8);}
    }
    pop.reposition({anchor:null,point:{clientX:x,clientY:y}});
   }
   // Drag from the title bar (not the close button).
   const handle=pop.header?.element;
   if(handle){
    handle.classList?.add?.('dkts-keypad-handle');
    let drag=null;
    handle.addEventListener('pointerdown',event=>{
     if(event.target?.closest?.('[data-dkds-unit-close],button'))return;
     const rect=pop.element.getBoundingClientRect();
     drag={id:event.pointerId,dx:event.clientX-rect.left,dy:event.clientY-rect.top};
     handle.setPointerCapture?.(event.pointerId);event.preventDefault();
    });
    handle.addEventListener('pointermove',event=>{
     if(!drag||event.pointerId!==drag.id)return;
     event.preventDefault();place(event.clientX-drag.dx,event.clientY-drag.dy);
    });
    const end=event=>{if(drag&&event.pointerId===drag.id)drag=null;};
    handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',end);
   }
  }
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','numericPadPanel',Object.freeze({attach}),{replace:true});
})();
