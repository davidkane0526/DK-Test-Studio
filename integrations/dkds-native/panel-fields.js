(()=>{
 'use strict';
 // Parameter fields and sweep rows shared by every test page.
 // Part of the 4200A workbench: see panel-context.js for "late", "app" and "ws".
 function attach({ctx,app,late,ws}){
  const {tr,t,fsproField,state,active,saveProject,commitTransaction,changeSegment,removeSweepSegment,
   openNumericPad,numberField,planMessage,refreshParameterIssue}=late;
  const {model,units,segmentDrafts,fieldIssues,measurementRuntime,touchNumeric}=app;
  Object.assign(app,{scalarField,numericField,validatedField,terminalPeaks,currentRanges,rangeChoices,
   terminalChoice,renderSweepAxis,renderTerminalBadge,renderTerminalCaption,sweepSegmentActions,
   segmentStepFor,nextSweepSegment,insertSweepSegment,editSweepSegment,focusParameter,parameterInput,orientStepInput});
  // Numeric edits are drafts until the whole literal is valid. A cleared optional
  // value belongs to the model (e.g. no area, auto window end), not to Number('').
  const optionalNumber=path=>/(?:^|\.)(?:areaUm2|widthMinusUs|averageEndS|measureStopUs|windowStartUs|windowTimeUs|basePeakV)$/.test(path||'');
  const normalized=value=>String(value??'').replace(/\u2212/g,'-');
  function validNumber(value,allowEmpty){
   if(ctx.ui.parts?.numericState)return ctx.ui.parts.numericState(value,allowEmpty)==='valid';
   // Older Core versions stripped units and punctuation before validation. Keep
   // the complete draft instead; do not turn "1,2" into "12" or "1m" into "1".
   const text=normalized(value).trim();
   if(!text)return allowEmpty;
   if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text))return false;
   const n=Number(text);
   return Number.isFinite(n)&&(n!==0||!/[1-9]/.test(text.split(/e/i)[0]));
  }
  function numericDraftIssue(page){
   if(ws.editorPageId!==page.id||!ws.editorOpen)return null;
   const selector='[data-dkts-number-error],[data-dkds-numeric-state="draft"],[data-dkds-numeric-state="invalid"]';
   for(const input of ws.editorRegion?.querySelectorAll?.(selector)||[]){
    if(input.disabled||input.readOnly)continue;
    const path=input.getAttribute('data-dkts-parameter-path')||'';
    if(validNumber(input.value,optionalNumber(path)))continue;
    return {path,label:input.getAttribute('aria-label')||input.labels?.[0]?.textContent,
     message:tr('请补全数字，去掉单位或分隔符。','Enter a complete number without units or separators.')};
   }
   return null;
  }
  Object.assign(app,{numericDraftIssue});
  function scalarField(host,label,value,commit,disabled=false,attributes={},readOnly=false,live=false,onInvalid){
   // R-20261213-003: a number in E form always reads with a capital E (1E-6), wherever it was typed or stored.
   if(/^\s*[-+]?(?:\d+\.?\d*|\.\d+)e[-+]?\d+\s*$/.test(String(value??'')))value=String(value).replace('e','E');
   if(readOnly)return fsproField(host,{kind:'input',label,value,attributes,readOnly});
   const allowEmpty=optionalNumber(attributes['data-dkts-parameter-path']),pageId=ws.editorPageId;
   let committed=String(value??'').trim(),invalid=false;
   const check=(input,raw)=>{
    const next=!validNumber(raw,allowEmpty);
    if(next!==invalid){
     invalid=next;
     if(next)input?.setAttribute?.('data-dkts-number-error','true');
     else input?.removeAttribute?.('data-dkts-number-error');
     const page=ws.editorOpen&&ws.editorPageId===pageId&&state().pages.find(row=>row.id===pageId);
     if(page)refreshParameterIssue(page);
    }
    return !invalid;
   };
   const save=raw=>{
    if(!check(field.control,raw)){onInvalid?.(raw);return;}
    const next=normalized(raw);
    committed=next.trim();commit(next);
   };
   const onInput=event=>{
    if(event.isComposing)return;
    if(live)save(event.target.value);
    else check(event.target,event.target.value);
   };
   const blurSave=event=>{
    if(!touchNumeric&&check(event.target,event.target.value)&&normalized(event.target.value).trim()!==committed)save(event.target.value);
   };
   const field=numberField(host,{label,value,attributes,disabled,onCommit:live?undefined:save,
    numbersOnly:Boolean(ctx.ui.parts?.numericState),allowEmpty,onInput,onBlur:blurSave})||fsproField(host,{kind:'input',label,value,attributes,
    inputMode:touchNumeric?'none':'decimal',disabled,
    onFocus:event=>openNumericPad(event.target,label||attributes['aria-label'],next=>{
     event.target.value=next;save(next);
    }),onInput,onBlur:blurSave
   });
   return {...field,setValue:next=>{
    if(!validNumber(next,allowEmpty))return;
    committed=String(next??'').trim();
    if(field.control){field.control.value=next;check(field.control,next);}
   }};
  }
  function numericField(host,logical,key,label,value,disabled=false){
   return validatedField(host,label,value,logical+'.'+key,
    v=>model.edit(state(),logical,{[key]:v}),{disabled,ariaLabel:logical+' '+label});
  }
  function saveField(pageId,path,label,value,edit){
   const issues=fieldIssues.get(pageId)||new Map();
   let page;
   try{
    const next=edit(value);
    saveProject(next);
    page=next.pages.find(item=>item.id===pageId);
    issues.delete(path);
   }catch(error){
    issues.set(path,{path,label,message:planMessage(error),value});
   }
   if(issues.size)fieldIssues.set(pageId,issues);
   else fieldIssues.delete(pageId);
   refreshParameterIssue(page||active());
  }
  function validatedField(host,label,value,path,edit,{disabled=false,ariaLabel=label,text=false}={}){
   const pageId=ws.editorPageId;
   const change=value=>saveField(pageId,path,ariaLabel,value,edit);
   const raw=fieldIssues.get(pageId)?.get(path)?.value??value;
   const attributes={'aria-label':ariaLabel,'data-dkts-parameter-path':path};
   return text?fsproField(host,{kind:'input',label,value:raw,attributes,onInput:event=>change(event.target.value)}):
    scalarField(host,label,raw,change,disabled,attributes,false,true);
  }
  const logicalNames=Object.freeze({S:'Source',D:'Drain',G:'Gate',B:'Body'});
  const peakVoltage=segment=>Math.max(Math.abs(Number(segment.start)),Math.abs(Number(segment.stop)));
  function terminalPeaks(page,terminal){
   if(terminal.role==='X')return page.sweep.xSegments.map(peakVoltage);
   if(terminal.role==='P'&&page.sweep.pEnabled)return page.sweep.pSegments.map(peakVoltage);
   return [Math.abs(Number(terminal.bias))];
  }
  function currentRanges(terminal,peaks){
   if(terminal?.sourceMode!=='voltage')return null;
   return measurementRuntime.currentRanges?.(terminal.resource,peaks)??null;
  }
  // R-20261210-019: every range list reads the same way, with SI prefixes (1 nA, 100 µA, 10 mA).
  // The stored value keeps its old exponential form so saved tests still match.
  function rangeChoices(available,saved,{auto=true,unit='A'}={}){
   const selected=available?.some(value=>value===Number(saved));
   const choices=available?.map(value=>{
    const formatted=value===1?'1':value.toExponential();
    return {value:value===Number(saved)?String(saved):formatted,label:late.formatSi(value,unit)};
   })||[];
   if(auto)choices.unshift({value:'auto',label:'Auto'});
   const invalid=saved&&saved!=='auto'&&!selected;
   if(invalid)choices.push({value:saved,selected:true,disabled:true,label:(Number.isFinite(Number(saved))?late.formatSi(Number(saved),unit):String(saved))+' · '+
    (available===null?tr('待核验','Unverified'):tr('不适用','Unsupported'))});
   const help=available===null?tr('连接仪器并核验该 SMU 后显示可用量程。','Connect and verify the mapped SMU to see its ranges.'):
    tr('按实装 SMU、前放和所设电压筛选。','Filtered by the installed SMU, preamp and configured voltage.');
   return {choices,invalid:Boolean(invalid),help};
  }
  function terminalChoice(host,spec){
   const wrap=units.layout.create(host,{variant:'identity',className:'dkts-terminal-choice'});
   const selected=spec.options.some(option=>option.value===spec.value)&&logicalNames[spec.value];
   const field=fsproField(wrap,{...spec,controlDataset:{...spec.controlDataset,
    dktsTerminalChoice:selected?spec.value:''}});
   for(const option of field.control?.options||[]){
    if(logicalNames[option.value])option.setAttribute('data-dkts-terminal-tone',option.value);
   }
   if(selected){
    const badge=renderTerminalBadge(wrap,spec.value);
    badge?.classList?.add('dkts-terminal-selected');
    badge?.setAttribute?.('aria-hidden','true');
   }
   return field;
  }
  const speedOptions=()=>['Fast','Normal','Quiet'].map(value=>({value,label:t(value)}));
  const isSmu=term=>/^SMU[1-9]$/.test(term?.resource||'');
  const scanPortOptions=(p,axis)=>{
   const other=axis==='X'?'P':'X';
   return p.terminals.filter(term=>isSmu(term)&&
    term.role!==other).map(term=>({value:term.logical,label:t(logicalNames[term.logical])}));
  };
  function assignSweepPort(axis,logical){
   const term=active().terminals.find(row=>row.logical===logical);
   if(!isSmu(term)){
    ctx.status.set('Xsweep/Psweep 必须选择已分配的 SMU 端口');return;
   }
   commitTransaction(()=>{const next=model.edit(state(),logical,{role:axis});if(ws.sweepIssue?.key==='port'&&ws.sweepIssue.axis===axis)ws.sweepIssue=null;return next;});
  }
  function setPsweepEnabled(enabled){
   commitTransaction(()=>{
    let next=state(),page=next.pages.find(row=>row.id===next.activeId);
    if(enabled&&!page.terminals.some(term=>term.role==='P'&&isSmu(term))){
     const candidate=page.terminals.find(term=>term.logical==='G'&&
      isSmu(term)&&term.role!=='X')||
      page.terminals.find(term=>isSmu(term)&&term.role!=='X');
     if(!candidate)throw Error('Psweep 已启用，请先为其分配独立 SMU');
     next=model.edit(next,candidate.logical,{role:'P'});
    }
    return model.editSweep(next,{pEnabled:Boolean(enabled)});
   });
  }
  function renderSweepAxis(host,p,axis){
   const sw=p.sweep,isP=axis==='P',enabled=!isP||sw.pEnabled;
   const current=p.terminals.find(term=>term.role===axis&&isSmu(term));
   const fallback=p.terminals.find(term=>term.logical===(isP?'G':'D')&&isSmu(term));
   const selected=current||(!enabled?fallback:null);
   const available=scanPortOptions(p,axis);
   const panel=units.panel.create(host,{variant:'headed',title:isP?'Psweep':'Xsweep',
    meta:t(isP?'Outer Sweep':'Inner Sweep'),sizing:'content',className:'dkts-sweep-axis',actionHost:true});
   panel.element?.setAttribute?.('data-dkts-sweep-panel',axis);
   // Unit stage 3: the axis panel's header row, actions, body inset and title row are public Layout geometry.
   // R-20261217-017: DKDS 3.72.36 drops an explicit alignItems, so the flex title row centres with placeItems;
   // the justify-items half of it has no effect on a flex container.
   const geometry=(node,value)=>node&&units.layout.apply(node,{variant:'identity',geometry:value});
   geometry(panel.header?.element,{justifyContent:'space-between'});
   geometry(panel.header?.actions,{justifyContent:'flex-end'});
   geometry(panel.body,{padding:'0'});
   geometry(panel.header?.title,{display:'flex',placeItems:'center',gap:'7px'});
   const missingPort=ws.sweepIssue?.pageId===p.id&&ws.sweepIssue.axis===axis&&ws.sweepIssue.key==='port';
   panel.header?.element?.setAttribute?.('data-dkts-axis',axis);
   panel.header?.title?.setAttribute?.('data-dkts-axis',axis);
   const controls=units.layout.create(panel.header?.actionHost||panel.header?.actions,
    {variant:'identity',className:'dkts-sweep-header-controls'});
   if(isP)units.check.create(controls,{kind:'checkbox',label:t('启用'),checked:sw.pEnabled,
    className:'dkts-psweep-enable',onChange:event=>setPsweepEnabled(event.target.checked)});
   const portGroup=units.layout.create(controls,{variant:'identity',className:'dkts-sweep-header-field'});
   const portField=terminalChoice(portGroup,{kind:'select',label:false,controlOnly:true,
    value:selected?.logical||'',options:selected?available:[{value:'',label:tr('选择端子','Select terminal')},...available],
    className:'dkts-sweep-head-port',controlClassName:'dkts-sweep-head-control',
    controlDataset:{dktsFsproHeadControl:'port'},
    attributes:{'aria-label':(isP?'Psweep':'Xsweep')+' '+tr('扫描端子','Sweep terminal'),'data-dkts-sweep-key':'port',...(missingPort?{'aria-invalid':'true'}:{})},
    disabled:!available.length,onChange:event=>assignSweepPort(axis,event.target.value)});
   // Core's header select minimum applies to general-purpose fields. Sweep
   // selectors only show a terminal badge and arrow.
   if(portField.control?.style)Object.assign(portField.control.style,{
    width:'var(--dkts-sweep-terminal-width,62px)',minWidth:'0'
   });
   const repeatGroup=units.layout.create(controls,{variant:'identity',className:'dkts-sweep-header-field'});
   const repeatLabel=units.note.create(repeatGroup,{variant:'meta',text:t('重复')});
   repeatLabel?.setAttribute?.('data-dkts-sweep-control-label','true');
   const repeatKey=isP?'pRepeats':'xRepeats',repeatName=(isP?'Psweep':'Xsweep')+' '+tr('重复次数','Repeat count');
   const saveRepeat=value=>saveField(p.id,repeatKey,repeatName,value,next=>model.editSweep(state(),{[repeatKey]:next}));
   fsproField(repeatGroup,{kind:'number',inputType:touchNumeric?'text':'number',label:false,controlOnly:true,
    value:fieldIssues.get(p.id)?.get(repeatKey)?.value??sw[repeatKey],min:1,max:10000,step:1,
    className:'dkts-sweep-repeat',controlClassName:'dkts-sweep-repeat-control',
    controlDataset:{dktsFsproHeadControl:'repeat'},
    attributes:{'aria-label':repeatName,'data-dkts-parameter-path':repeatKey},
    disabled:!enabled,inputMode:touchNumeric?'none':'numeric',
    onFocus:event=>openNumericPad(event.target,repeatName,value=>{event.target.value=value;saveRepeat(value);}),
    onInput:event=>saveRepeat(event.target.value)});
   units.action.create(controls,{id:'add-segment-'+axis,label:'＋',title:tr('新增扫描段','Add sweep segment')+' · '+(isP?'Psweep':'Xsweep'),
    variant:'quiet',enabled:enabled,onInvoke:()=>commitTransaction(()=>model.addSegment(state(),axis))});
   if(isP&&!enabled){
    panel.element?.setAttribute?.('data-dkts-psweep-off','true');
    panel.header?.title?.setAttribute?.('data-dkds-tooltip',t('固定偏置 · Psweep 未启用'));
    return;
   }
   if(missingPort)ctx.status.set(ws.sweepIssue.message);
   const segments=isP?sw.pSegments:sw.xSegments;
   const list=units.layout.create(panel.body,{variant:'stack-compact',className:'dkts-sweep-segments'});
   const head=units.layout.create(list,{variant:'identity',className:'dkts-sweep-segment-head'});
   // A C–V bias plan has no live SMU current-range readback. Reuse the
   // saved segment editor and show the actual per-segment delay instead.
   const cv=p.kind==='cv',delayLabel=tr('延迟 (ms)','Delay (ms)');
   const labels=['#','Start (V)','Stop (V)','Step (V)','Range (A)','Speed',''];
   if(cv){
    labels[4]=delayLabel;
    if(current?.sourceMode==='current')labels.splice(1,3,
     tr('起始 (A)','Start (A)'),tr('终止 (A)','Stop (A)'),tr('步进 (A)','Step (A)'));
   }
   const axisFields=[['start',labels[1]],['stop',labels[2]],['step',labels[3]]];
   for(const label of labels)units.note.create(head,{variant:'meta',text:t(label)});
   for(const [index,saved] of segments.entries()){
    const draft=segmentDrafts.get(p.id)?.get(axis+'-'+index);
    const segment={...saved,...draft?.values};
    const fieldAttributes=(key,name)=>({
     'aria-label':name,'data-dkts-sweep-key':key,
     'data-dkts-parameter-path':axis+'.'+index+'.'+key
    });
    const row=units.layout.create(list,{variant:'identity',className:'dkts-sweep-segment'});
    row?.setAttribute?.('data-dkts-segment',String(index+1));
    row?.setAttribute?.('data-dkts-sweep-row',axis+'-'+index);
    const number=units.note.create(row,{variant:'meta',text:String(index+1),className:'dkts-sweep-index'});
    number?.setAttribute?.('data-dkts-segment-index',String(index+1));
    for(const [key,label] of axisFields){
     const linked=key==='start'&&index>0;
     const attributes=fieldAttributes(key,axis+' '+label+' segment '+(index+1));
     if(linked)attributes['data-dkds-tooltip']=tr('起始值随上一段的终止值更新。','The start follows the previous segment’s stop.');
     scalarField(row,t(label),segment[key],value=>changeSegment(axis,index,key,value,true),false,
      attributes,linked,true);
    }
    if(cv){
     scalarField(row,delayLabel,segment.delayMs,value=>changeSegment(axis,index,'delayMs',value,true),false,
      fieldAttributes('delayMs',axis+' '+delayLabel+' '+(index+1)),false,true);
    }else{
     const range=rangeChoices(currentRanges(current,[peakVoltage(segment)]),segment.range);
     fsproField(row,{kind:'select',label:t('Range (A)'),value:segment.range,
      options:range.choices,className:'dkts-sweep-field',
      attributes:{...fieldAttributes('range',t('Range (A)')+' '+axis+' '+(index+1)),
       'data-dkds-tooltip':range.help+' '+tr('Auto 沿用端子量程。','Auto follows the terminal range.'),
       ...(range.invalid?{'aria-invalid':'true'}:{})},
      onChange:event=>changeSegment(axis,index,'range',event.target.value)});
    }
    fsproField(row,{kind:'select',label:t('Speed'),value:segment.speed||'Normal',
     options:speedOptions(),className:'dkts-sweep-field',
     attributes:fieldAttributes('speed',axis+' Speed segment '+(index+1)),
     onChange:event=>changeSegment(axis,index,'speed',event.target.value)});
    const removeHost=units.layout.create(row,{variant:'identity',className:'dkts-sweep-remove'});
    const remove=units.action.create(removeHost,{id:'remove-'+axis+'-'+index,label:'×',title:t('删除此扫描段'),
     variant:'quiet',enabled:segments.length>1,
     onInvoke:()=>removeSweepSegment(axis,index)});
    // R-20261217-017: the × button is centred by Core's own action button (flex, centred). The batch-9 geometry
    // landed on the action's wrapper, not on the button, so it is gone.
   }
  }
  function renderTerminalBadge(host,logical){
   const badge=units.note.create(host,{variant:'meta',className:'dkts-terminal-badge',text:t(logicalNames[logical])});
   badge?.setAttribute?.('data-dkts-terminal-badge',logical);
   badge?.setAttribute?.('data-dkts-terminal-tone',logical);
   return badge;
  }
  function renderTerminalCaption(host,terminal,unit=''){
   const caption=units.layout.create(host,{variant:'identity',className:'dkts-terminal-caption'});
   renderTerminalBadge(caption,terminal.logical);
   if(terminal.resource!=='None')units.note.create(caption,{variant:'meta',text:terminal.resource+unit});
  }
  // R-20261209-004: smart Start/Stop/Step segments. Only plain numbers are adjusted; expressions stay as typed.
  const plainNumber=value=>{const text=String(value??'').trim();return text!==''&&Number.isFinite(Number(text))?Number(text):null;};
  const cleanNumber=value=>String(Number(value.toPrecision(12)));
  // The Step that points from Start to Stop, or null when Step needs no change.
  function segmentStepFor(start,stop,step){
   const a=plainNumber(start),b=plainNumber(stop),c=plainNumber(step);
   if(a===null||b===null||c===null)return null;
   if(a===b)return c===0?null:'0';
   if(c===0)return null;
   return Math.sign(c)===Math.sign(b-a)?null:cleanNumber(-c);
  }
  // A new segment starts where the last one stopped and, by default, goes back to the last Start.
  function nextSweepSegment(last,{start='start',stop='stop',step='step'}={}){
   const next={...last,[start]:last[stop]};
   const back=plainNumber(last[start]),end=plainNumber(last[stop]);
   next[stop]=back!==null&&end!==null&&back!==end?last[start]:last[stop];
   if(Object.hasOwn(last,step)){
    const size=plainNumber(last[step]);
    next[step]=next[start]===next[stop]?'0':size===null?last[step]:segmentStepFor(next[start],next[stop],last[step])??last[step];
    if(size===0&&next[start]!==next[stop]){const a=plainNumber(next[start]),b=plainNumber(next[stop]);if(a!==null&&b!==null)next[step]=cleanNumber((b-a)/10);}
   }
   return next;
  }
  // R-20261209-044: one rule for every segmented sweep (DC, Pulse I–V, SMU pulse): Start/Stop set the
  // Step sign, and a changed Stop carries into the next segment's Start when it was joined to it.
  // Returns the new rows and the [index,key,value] cells that changed besides the edited one.
  function editSweepSegment(list,index,key,value,{start='start',stop='stop',step='step'}={}){
   const rows=list.map(row=>({...row})),changed=[];
   const before=rows[index][key];
   rows[index][key]=String(value);
   const orient=i=>{
    if(!Object.hasOwn(rows[i],step))return;
    const next=segmentStepFor(rows[i][start],rows[i][stop],rows[i][step]);
    if(next!==null&&next!==rows[i][step]){rows[i][step]=next;changed.push([i,step,next]);}
   };
   if(key===start||key===stop)orient(index);
   const after=rows[index+1];
   if(key===stop&&after&&after[start]===before){
    after[start]=String(value);changed.push([index+1,start,after[start]]);
    orient(index+1);
   }
   return {rows,changed};
  }
  // R-20261209-040: a segment can be inserted after any segment; the one after it starts where
  // the new segment stops, its Step following the new direction.
  function insertSweepSegment(list,index,keys={}){
   const {start='start',stop='stop',step='step'}=keys;
   const added=nextSweepSegment(list[index],keys),rows=list.slice();
   rows.splice(index+1,0,added);
   const after=rows[index+2];
   if(after&&Object.hasOwn(after,start)){
    const moved={...after,[start]:added[stop]};
    if(Object.hasOwn(moved,step))moved[step]=segmentStepFor(moved[start],moved[stop],moved[step])??moved[step];
    rows[index+2]=moved;
   }
   return rows;
  }
  function parameterInput(path){
   const selector='[data-dkts-parameter-path="'+path+'"]';
   return ws.editorRegion?.querySelector?.(selector)||null;
  }
  // After Start or Stop changed: flip the Step field at stepPath when it points the wrong way.
  // Returns the new Step text, or null when nothing changed.
  function orientStepInput(start,stop,stepPath,save){
   const input=parameterInput(stepPath);
   if(!input)return null;
   const step=segmentStepFor(start,stop,input.value);
   if(step===null)return null;
   input.value=step;
   save?.(step);
   return step;
  }
  // Put the cursor in a field after the editor redraws (the new segment's Stop).
  function focusParameter(path){
   const host=ws.editorRegion,pageId=ws.editorPageId;
   if(!host)return;
   if(ctx.ui.parts?.focusAfterRender){
    ctx.ui.parts.focusAfterRender(host,'[data-dkts-parameter-path="'+path+'"]',{select:true});
    return;
   }
   // Legacy hosts: one scoped retry. Never steal focus from another editor.
   const active=host.ownerDocument?.activeElement;
   const go=()=>{
    if(host!==ws.editorRegion||host.isConnected===false||ws.editorPageId!==pageId||!ws.editorOpen)return;
    const input=parameterInput(path),current=host.ownerDocument?.activeElement;
    if(!input||input.disabled||input.readOnly||current===input||current!==active&&current!==host.ownerDocument?.body)return;
    input.focus?.({preventScroll:false});input.select?.();input.scrollIntoView?.({block:'nearest'});
   };
   if(ctx.ui.dom?.timeout)ctx.ui.dom.timeout(go,0);
   else go();
  }
  function sweepSegmentActions(line,{removeId,addId,index,rows,allowAdd=true,editable=true,blockedTitle,remove,add}){
   const removeLabel=tr('删除扫描段','Remove sweep segment');
   const addLabel=tr('新增扫描段','Add sweep segment');
   app.controls4200.segmentPair(line,{
    remove:{id:removeId,title:removeLabel,enabled:editable&&rows>1,onInvoke:remove},
    // R-20261209-040: every segment has its own + to insert a segment right after it.
    add:{id:index===rows-1?addId:addId+'-after-'+index,title:allowAdd?addLabel:blockedTitle,
     ariaLabel:addLabel,enabled:editable&&allowAdd&&rows<16,onInvoke:add}
   });
  }
  Object.assign(app,{logicalNames,speedOptions,isSmu});
 }
 window.DKDSPluginModules.define('com.dkts.keithley-4200','fieldsPanel',Object.freeze({attach}),{replace:true});
})();
