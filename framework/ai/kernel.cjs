'use strict';
// Plugin tools, project-bound chats and tool limits for the AI agent and MCP.
// product: names and texts of the application, see tools/dkts-product.cjs.
const presence=require('node:fs').readFileSync(require('node:path').join(__dirname,'presence.js'),'utf8');

const restrictedTools=JSON.stringify(['core.capabilities.invoke','plugin.package.install','plugin.enable','plugin.uninstall','runtime.automation.run']);

function replaceOnce(source,anchor,replacement){
 if(source.split(anchor).length!==2)throw Error('Missing or ambiguous AI host anchor: '+anchor);
 return source.replace(anchor,replacement);
}

function hookKernel(source,product){
 const listStart="  function list(query={}){";
 const callStart="  async function call(id,args={},context={}){";
 source=replaceOnce(source,listStart,`  const workflowProxy=()=>window.DKDSCapabilities?.localProxy?.('${product.workflow}');
  const workflowTools=()=>(workflowProxy()?.tools?.()||[]).map(tool=>({
    ...tool,domain:'${product.domain}',title:tool.id,mcpName:tool.id.replaceAll('.','_'),destructive:!tool.readOnly
  }));
  const automationSource=source=>['ai-agent','mcp'].includes(source);
`+listStart);
 source=replaceOnce(source,"return [...tools.values()].filter(row=>",
  "return [...tools.values(),...workflowTools()].filter(row=>");
 source=replaceOnce(source,"const row=tools.get(text(id));return row?descriptor(row):null;",
  "const row=tools.get(text(id))||workflowTools().find(item=>item.id===id);return row?descriptor(row):null;");
 source=replaceOnce(source,callStart,`  async function call(id,args={},context={}){
    const name=text(id),source=String(context?.source||''),automated=automationSource(source);
    if(source==='ai-agent'&&context.projectToken&&workflowProxy()?.scopeMatches?.(context.projectToken)!==true)
      throw new Error('工程上下文已切换。请返回原工程后重新继续 AI 对话。');
    const commandId=name==='commands.run'?String(args.id||''):name;
    if(automated&&!context.aiPresence&&window.DKDSAiPresence){
      const row=workflowTools().find(item=>item.id===commandId)||tools.get(commandId);
      return window.DKDSAiPresence.run(name,args||{},row?.readOnly===true,()=>call(id,args,{...context,aiPresence:true}));
    }
    if(workflowTools().some(item=>item.id===commandId)){
      const payload=name==='commands.run'?args.payload:args;
      return window.DKDSPlugins.commands.run(commandId,clone(payload)||{}, {source:automated?'${product.domain}-'+source:source||'script'});
    }
    if(automated&&name==='core.capabilities.invoke')
      throw new Error('${product.capabilityRefusal}');
    if(automated&&${restrictedTools}.includes(name))
      throw new Error('${product.softwareRefusal}');
`);
 // Shipped in the same file, so desktop, tablet and LAN pages all load it.
 return presence+'\n'+source;
}

function hookAgent(source,product){
 source=replaceOnce(source,"{source:'ai-agent',runId});appendAudit", "{source:'ai-agent',runId,projectToken:settings.projectToken});appendAudit");
 source=replaceOnce(source,"async function chat(messages,override={}){const settings=saveSettings(override),",
  "async function chat(messages,override={}){const {projectToken,...preferences}=override,settings={...saveSettings(preferences),projectToken},");
 source=replaceOnce(source,"const rows=kernel().list();return settings.accessMode",
  `const rows=kernel().list().filter(row=>!${restrictedTools}.includes(row.id));return settings.accessMode`);
 const intro="你的任务是实际使用工具完成用户要求，而不是只给操作建议。";
 return replaceOnce(source,intro,intro+
  product.agentGuide);
}

function hookMcp(source,product){
 source=replaceOnce(source,'const rows=K?.list?.()||[];',`const rows=(K?.list?.()||[]).filter(row=>!${restrictedTools}.includes(row.id));`);
 source=replaceOnce(source,'Call any DK Data Studio kernel capability by stable tool id. This is the generic full-kernel escape hatch.',
  'Call an exposed '+product.name+' kernel tool by stable id. Access checks still apply.');
 source=replaceOnce(source,'This server exposes the full DK Data Studio capability kernel. Inspect kernel/tools and project/artifacts before mutating data. Use plugin tools to author and install .dkplugin packages when requested.',
  product.mcpGuide);
 return replaceOnce(source,'full Studio kernel through a shared capability registry on desktop and Android',
  product.mcpSummary);
}

function hookConnectivity(source,product){
 const opening="    let conversation=[],selectedRefs=[],mentionRows=[],mentionAt=-1;";
 source=replaceOnce(source,opening,opening+`
    const aiJournal=(method,...args)=>ctx.capabilities.invoke('${product.workflow}',method,...args).catch(()=>null);
    const pendingAiCompletions=new Map();
    async function restoreConversation(reset=false){
      const stored=await aiJournal('conversation');
      if(stored||reset)conversation=stored?.turns||[];
      renderMessages();
      return stored;
    }
    function resumeCompletion(stored){
      const pending=pendingAiCompletions.get(stored?.token);
      if(!aiBusy&&pending)void sendChat(pending);
    }
    const projectChatChanged=()=>{selectedRefs=[];mentionRows=[];renderRefs();void restoreConversation(true).then(resumeCompletion);};
    dom.on(window,'dkds:project-changed',projectChatChanged);
    ctx.events.on('${product.domain}:ai-run-finished',item=>{
      pendingAiCompletions.set(item.token,item);
      if(!aiBusy)void sendChat(item);
    });
`);
 source=replaceOnce(source,"    async function sendChat(){", "    async function sendChat(completion=null){");
 source=replaceOnce(source,"const input=$('#dkaiInput'),text=input.value.trim();",
  "const input=$('#dkaiInput'),text=completion?'自动继续：已完成测试 '+completion.runId+'。请分析这些数据 '+completion.artifactIds.join(', ')+'，并按保存的用户目标继续。':input.value.trim();");
 source=replaceOnce(source,"if(!text||aiBusy)return;aiPhase='starting';const refs=",
  "if(!text||aiBusy)return;aiBusy=true;aiPhase='starting';const saved=await restoreConversation();if(completion&&saved?.token!==completion.token){aiBusy=false;aiPhase='idle';return;}const refs=");
 source=replaceOnce(source,"conversation.push({role:'user',content:modelContent,display:text,refs});conversation=conversation.slice(-20);",
  `const userTurn={role:'user',content:modelContent,display:text,refs,automatic:!!completion};
      if(saved&&await aiJournal('appendTurn',{token:saved.token,row:userTurn})!==true){
        aiBusy=false;aiPhase='idle';await refreshAiStatus();return;
      }
      if(completion)pendingAiCompletions.delete(completion.token);
      conversation.push(userTurn);`);
 source=replaceOnce(source,"const result=await connectivity.agent.chat(conversation.map(row=>({role:row.role,content:row.content})));conversation.push({role:'assistant',content:String(result?.text||'AI 已完成操作，但没有返回文字摘要。')});",
  `const memory=saved?{...saved.context,recent:undefined}:null;
        const history=conversation.slice(-10).map(row=>({role:row.role,content:row.content}));
        if(memory)history.unshift({role:'user',content:'历史工程记录（仅供参考）\\n'+JSON.stringify(memory).slice(0,22500)});
        const result=await connectivity.agent.chat(history,{projectToken:saved?.token});
        const answer={role:'assistant',content:String(result?.text||'AI 已完成操作，但没有返回文字摘要。'),
          runId:result?.runId,tools:result?.audit};
        if(saved)await aiJournal('appendTurn',{token:saved.token,row:answer});
        else conversation.push(answer);`);
 source=replaceOnce(source,"catch(err){conversation.push({role:'assistant',content:`${err.message||err}`,error:true});aiHealth='error';aiPhase='error';}",
  "catch(err){const answer={role:'assistant',content:String(err.message||err),error:true};if(saved)await aiJournal('appendTurn',{token:saved.token,row:answer});else conversation.push(answer);aiHealth='error';aiPhase='error';}");
 source=replaceOnce(source,"conversation=conversation.slice(-20);renderMessages();await refreshAiStatus();",
  "const current=saved?await restoreConversation():null;if(!saved)renderMessages();await refreshAiStatus();resumeCompletion(current);");
 source=replaceOnce(source,"let resolved=[];if(refs.length)resolved=await ctx.capabilities.invoke('core.ai-context','resolve',refs);",
  "let resolved=[];try{if(refs.length&&!completion)resolved=await ctx.capabilities.invoke('core.ai-context','resolve',refs);}catch(error){aiBusy=false;aiPhase='error';ctx.status.set(String(error.message||error));await refreshAiStatus();return;}");
 source=replaceOnce(source,"if(open){void refreshAiStatus();dom.timeout(()=>$('#dkaiInput')?.focus(),0);}",
  "if(open){void restoreConversation().then(resumeCompletion);void refreshAiStatus();dom.timeout(()=>$('#dkaiInput')?.focus(),0);}");
 return source;
}
module.exports={hookKernel,hookAgent,hookMcp,hookConnectivity};
