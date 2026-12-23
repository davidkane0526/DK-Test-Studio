(() => {
  'use strict';
  // All controllers in this plugin realm share the instrument serial lock.
  // Different external applications/processes still require the user's explicit exclusive-control confirmation.
  const corunSerialOwners=new Map();
  function isIPv4(input){const parts=String(input).split('.');return parts.length===4&&parts.every(p=>/^\d{1,3}$/.test(p)&&Number(p)<=255);}
  function integer(value,fallback,min,max,label){const n=value===undefined||value===''?fallback:Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(label+' 必须是 '+min+' 至 '+max+' 的整数');return n;}
  function normalizeSettings(input={}){
    const host=String(input.host??'').trim();
    if(!host||host.length>253||/[\s\/\\]/.test(host))throw Error('仪器地址无效');
    const port=integer(input.port,1225,1,65535,'TCP 端口'),timeoutMs=integer(input.timeoutMs,5000,250,30000,'超时时间');
    const networkMode=String(input.networkMode||'auto').trim().toLowerCase();
    if(!['auto','ethernet','wifi','interface'].includes(networkMode))throw Error('不支持的网络连接方式');
    const interfaceName=String(input.interfaceName||'').trim();if(networkMode==='interface'&&!interfaceName)throw Error('指定网卡模式必须填写网卡名称');
    const localAddress=String(input.localAddress||'').trim();if(localAddress&&!isIPv4(localAddress))throw Error('本地 IP 必须是 IPv4 地址');
    const expectedSerial=String(input.expectedSerial??'').trim();if(expectedSerial.length>128)throw Error('序列号过长');
    return Object.freeze({host,port,timeoutMs,networkMode,interfaceName,localAddress,expectedSerial});
  }
  function summarizeError(error){
    const s=String(error?.message||error||'未知错误');
    if(/ECONNREFUSED|refused/i.test(s))return '仪器拒绝连接，请检查 KXCI 服务和端口';
    if(/timeout|ETIMEDOUT/i.test(s))return '连接超时，请检查网线、地址与路由';
    if(/ENETUNREACH|EHOSTUNREACH|route/i.test(s))return '网络不可达，请检查网卡与仪器地址';
    if(/序列号不匹配/.test(s))return '设备序列号与设置不符';
    if(/身份不匹配/.test(s))return '设备不是预期的 Keithley 4200A';
    return s.split('\n')[0].slice(0,110);
  }
  function decodeKxciFrame(base64){
    const frame=atob(base64||'');
    if(!frame.endsWith('\0')||frame.slice(0,-1).includes('\0'))throw Error('KXCI 响应不是单个完整 NUL 帧');
    return frame.slice(0,-1).trim();
  }
  function createIdentityController(tcp,protocol,{delay,onExchange,captureRejectedFrame,connectionAdoptionHost,activeExecution}={}){
    if(!tcp||typeof tcp.open!=='function'||typeof tcp.exchange!=='function'||typeof tcp.close!=='function')throw Error('必须提供宿主 TCP open/exchange/close 适配器');
    if(!protocol||typeof protocol.parseIdentity!=='function'||protocol.IDN_REQUEST!=='*IDN?\0')throw Error('缺少已验证的 KXCI 身份协议');
    let connection=null,phase='disconnected',identity=null,diagnostic='',settings=null,pending=null,inventory=null,inventoryError='',inventoryTrace=[],inventoryPending=null,verificationPending=null;
    // Optional native-authenticated same-socket adoption contract. This is
    // separate from project data, never serializes commands/results, and
    // never reconnects, sends IDN, claims or closes a native session.
    const ownerKeys=['pluginId','ownerId','projectId','tabId','activityId','sessionId','documentGeneration','version'];
    const validOwner=o=>!!o&&ownerKeys.every(k=>typeof o[k]==='string'&&o[k]);
    const sameOwner=(a,b)=>validOwner(a)&&validOwner(b)&&ownerKeys.every(k=>a[k]===b[k]);
    const sameScope=(a,b)=>validOwner(a)&&validOwner(b)&&ownerKeys.slice(0,5).every(k=>a[k]===b[k]);
    const canonical=value=>{
      if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
      if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
      if(value&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null))
        return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
      throw Error('Invalid private connection adoption state');
    };
    const copy=value=>JSON.parse(canonical(value));
    const equal=(a,b)=>{try{return canonical(a)===canonical(b);}catch{return false;}};
    const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
    const boundedString=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n;
    let adoptionPhase=connectionAdoptionHost?.staged===true?'staged':'live',sourceLease=null,sourcePreviousPhase=null,candidateReceipt=null,expectedAdoption=false,adoptedPublished=false;
    function pendingConnectionAdoption(){
      try{if(connectionAdoptionHost?.readCandidate?.()!=null)expectedAdoption=true;}catch{return true;}
      return expectedAdoption;
    }
    function nativePublished(receipt){try{return connectionAdoptionHost?.isPublished?.(receipt)===true;}catch{return false;}}
    function transportProtected(){
      if(adoptionPhase==='source-held'||adoptionPhase==='retired'||adoptionPhase==='rolled-back')return true;
      if(!connectionAdoptionHost)return false;
      if(adoptionPhase==='staged'){
        // Disconnected ordinary candidate with no native connection witness:
        // still wait for its verified native document publication.
        if(candidateReceipt===null&&!pendingConnectionAdoption()&&phase==='disconnected'&&!connection&&!identity&&!settings&&!inventory&&nativePublished(null)){adoptionPhase='live';return false;}return true;
      }
      if(adoptionPhase==='candidate-restored')return true;
      if(adoptionPhase==='candidate-ack'||candidateReceipt!==null){
        if(nativePublished(candidateReceipt)){adoptedPublished=true;return false;}return true;
      }
      return false;
    }
    function assertTransportAdmission(ongoing=false){
      if(!transportProtected())return;
      // Revocation never authorizes a new run. If a previously published
      // successor already started an actual run, preserve its internal
      // whitelisted completion/emergency-off attempts; native authority is
      // still checked by the transport. A held/retired source or unready
      // candidate cannot use this path at all.
      if(ongoing&&adoptedPublished&&adoptionPhase==='candidate-ack'&&(systemProgram||activeExecution?.()===true))return;
      throw Error('DKTS_PLUGIN_UPDATE_PENDING');
    }
    function connectionIdle(){
      return !pending&&!inventoryPending&&!verificationPending&&!inFlight&&!systemProgram&&
        !(identity?.serial&&corunSerialOwners.has(identity.serial))&&!(lastCorunSerial&&corunSerialOwners.has(lastCorunSerial));
    }
    function privateConnectionState(){
      return copy({phase,connection,identity,settings,inventory,inventoryError,inventoryTrace,diagnostic});
    }
    function stateValid(state,grant,owner){
      if(!plain(state)||!Array.isArray(state.inventoryTrace)||state.inventoryTrace.length>512||typeof state.inventoryError!=='string'||typeof state.diagnostic!=='string')return false;
      try{if(canonical(state).length>262144)return false;}catch{return false;}
      if(state.phase==='disconnected')return state.connection===null&&state.identity===null&&state.settings===null&&state.inventory===null&&grant===null;
      if(state.phase!=='connected'||!plain(state.connection)||!plain(state.identity)||!boundedString(state.identity.serial,128)||!plain(state.settings)||
        state.inventory!==null&&!plain(state.inventory)||!plain(grant)||!boundedString(grant.token,256)||!boundedString(grant.sessionId,256)||
        state.connection.sessionId!==grant.sessionId||grant.claimedPluginId!==owner.pluginId)return false;
      try{return equal(normalizeSettings(state.settings),state.settings)&&(!state.settings.expectedSerial||state.settings.expectedSerial===state.identity.serial);}catch{return false;}
    }
    // Pure renderer preflight: verify logical state before native reserves
    // the socket. A native TCP snapshot can look idle between exchanges of
    // an active measurement, so never rely on the broker to test this.
    function canPreflightConnectionAdoption(owner,{held=false}={}){
      if(!validOwner(owner)||owner.pluginId!=='com.dkts.keithley-4200'||!connectionIdle()||activeExecution?.()===true||
        phase!=='connected'||!connection||!identity||!boundedString(connection.sessionId,256)||!boundedString(identity.serial,128)||!settings)return false;
      if(adoptionPhase==='candidate-ack'){
        // Repeated hot update of a previously published successor. Before
        // preflight accept require the exact previous receipt's live native
        // marker. Once local admission is held, native reserve may transition
        // this document to a new source scope; only the exact new source
        // receipt can upgrade it, never the prior candidate grant.
        if(!sameOwner(candidateReceipt?.owner,owner))return false;
        if(!held){if(!nativePublished(candidateReceipt))return false;adoptedPublished=true;}
        if(!adoptedPublished)return false;
      }else if(adoptionPhase!=='live')return false;
      try{
        const state=privateConnectionState();
        return Array.isArray(state.inventoryTrace)&&state.inventoryTrace.length<=512&&canonical(state).length<=262144&&
          equal(normalizeSettings(state.settings),state.settings)&&(!state.settings.expectedSerial||state.settings.expectedSerial===state.identity.serial);
      }catch{return false;}
    }
    function canPrepareConnectionAdoption(owner){
      if(!connectionAdoptionHost||!canPreflightConnectionAdoption(owner,{held:true})||
        !sameOwner(connectionAdoptionHost.readOldOwner?.(),owner))return false;
      const grant=connectionAdoptionHost.canLease?.(owner,connection.sessionId);
      return stateValid(privateConnectionState(),grant,owner);
    }
    function prepareConnectionAdoption(owner){
      if(!canPrepareConnectionAdoption(owner))return {ready:false};
      const leaseId=connectionAdoptionHost.nonce?.();if(!boundedString(leaseId,128))return {ready:false};
      const nativeGrant=connectionAdoptionHost.canLease?.(owner,connection.sessionId);
      const state=privateConnectionState();if(!stateValid(state,nativeGrant,owner))return {ready:false};
      const witness=copy({schema:1,owner,leaseId,nativeGrant,state});
      sourcePreviousPhase=adoptionPhase;sourceLease=witness;adoptionPhase='source-held';
      return Object.freeze({ready:true,owner:copy(owner),leaseId,witness:copy(witness),release(){return releaseConnectionAdoption(witness);}});
    }
    function exactSource(witness){
      return adoptionPhase==='source-held'&&sourceLease&&equal(sourceLease,witness)&&connectionIdle()&&equal(witness.state,privateConnectionState());
    }
    function releaseConnectionAdoption(witness){
      if(adoptionPhase==='retired'&&sourceLease&&equal(sourceLease,witness))return true;
      if(!exactSource(witness))return false;
      if(connectionAdoptionHost.canRetire?.(copy(witness))===true){adoptionPhase='retired';return true;}
      if(connectionAdoptionHost.canRelease?.(copy(witness))!==true)return false;
      adoptionPhase=sourcePreviousPhase;sourcePreviousPhase=null;sourceLease=null;return true;
    }
    function retireConnectionAdoption(witness){
      if(adoptionPhase==='retired'&&sourceLease&&equal(witness,sourceLease))return true;
      if(!exactSource(witness)||connectionAdoptionHost.canRetire?.(copy(witness))!==true)return false;
      adoptionPhase='retired';return true;
    }
    function validCandidate(receipt){
      let trusted;try{trusted=connectionAdoptionHost?.readCandidate?.();}catch{return false;}
      if(trusted!=null)expectedAdoption=true;
      if(!receipt||!trusted||!equal(receipt,trusted)||receipt.schema!==1||!boundedString(receipt.ticket,128)||
        !boundedString(receipt.checkpointReceipt,128)||!boundedString(receipt.leaseId,128)||!sameScope(receipt.owner,receipt.previousOwner)||
        receipt.owner.pluginId!=='com.dkts.keithley-4200'||receipt.owner.sessionId===receipt.previousOwner.sessionId||receipt.owner.documentGeneration===receipt.previousOwner.documentGeneration)return false;
      if(receipt.rollbackOfTicket!==undefined&&(!boundedString(receipt.rollbackOfTicket,128)||receipt.rollbackOfTicket===receipt.ticket||receipt.owner.version!==receipt.previousOwner.version))return false;
      if(receipt.rollbackOfTicket===undefined&&receipt.owner.version===receipt.previousOwner.version)return false;
      return stateValid(receipt.state,receipt.nativeGrant,receipt.owner);
    }
    function restoreConnectionAdoption(receipt){
      if(candidateReceipt!==null&&equal(candidateReceipt,receipt)&&['candidate-restored','candidate-ack'].includes(adoptionPhase))return validCandidate(receipt)&&equal(privateConnectionState(),receipt.state);
      if(adoptionPhase!=='staged'||candidateReceipt!==null||phase!=='disconnected'||connection||!connectionIdle()||!validCandidate(receipt))return false;
      const saved=copy(receipt.state);candidateReceipt=copy(receipt);
      phase=saved.phase;connection=saved.connection;identity=saved.identity;settings=saved.settings;inventory=saved.inventory;
      inventoryError=saved.inventoryError;inventoryTrace=saved.inventoryTrace;diagnostic=saved.diagnostic;
      adoptionPhase='candidate-restored';return true;
    }
    function acknowledgeConnectionAdoption(receipt){
      if(adoptionPhase==='candidate-ack'&&equal(candidateReceipt,receipt))return nativePublished(receipt)||(validCandidate(receipt)&&equal(privateConnectionState(),receipt.state)&&connectionIdle());
      if(adoptionPhase!=='candidate-restored'||!equal(candidateReceipt,receipt)||!validCandidate(receipt)||!equal(privateConnectionState(),receipt.state)||!connectionIdle())return false;
      adoptionPhase='candidate-ack';return true;
    }
    function rollbackConnectionAdoption(receipt){
      if(adoptionPhase==='rolled-back')return equal(candidateReceipt,receipt);
      if(!['staged','candidate-restored','candidate-ack'].includes(adoptionPhase)||nativePublished(receipt)||!validCandidate(receipt)||
        candidateReceipt!==null&&!equal(candidateReceipt,receipt))return false;
      candidateReceipt=copy(receipt);adoptionPhase='rolled-back';connection=null;identity=null;settings=null;inventory=null;
      inventoryError='';inventoryTrace=[];diagnostic='';phase='disconnected';return true;
    }
    const hotUpdateCandidatePrepared=()=>['candidate-restored','candidate-ack'].includes(adoptionPhase)&&candidateReceipt!==null&&validCandidate(candidateReceipt)&&equal(privateConnectionState(),candidateReceipt.state)&&connectionIdle();
    const hotUpdateRetired=()=>adoptionPhase==='retired';
    function status(){const shielded=adoptionPhase!=='live'&&connectionAdoptionHost;return {phase,sessionId:connection?.sessionId||'',identity:shielded?copy(identity):identity,inventory:shielded?copy(inventory):inventory,inventoryError,inventoryTrace:shielded?copy(inventoryTrace):inventoryTrace,inventoryPending:Boolean(inventoryPending),verificationPending:Boolean(verificationPending),route:connection?{localAddress:connection.localAddress,remoteAddress:connection.remoteAddress,remotePort:connection.remotePort,interfaceName:connection.interfaceName,routeStrategy:connection.routeStrategy}:null,summary:phase==='connected'?'4200A 已识别':phase==='connecting'?'正在连接':phase==='error'?summarizeError(diagnostic):'未连接',diagnostic};}
    async function closeCurrent(){const id=connection?.sessionId;connection=null;identity=null;inventory=null;inventoryError='';inventoryTrace=[];if(id)await tcp.close({sessionId:id}).catch(()=>{});}
    async function connect(payload={},reuseSessionId=''){assertTransportAdmission();
      if(systemProgram?.corunOwner)throw Error('并行采集期间不能更换仪器连接');
      if(pending)return pending;
      const task=(async()=>{
        const next=normalizeSettings(payload);
        if(phase==='connected'&&(!reuseSessionId||reuseSessionId===connection?.sessionId)&&
            settings&&JSON.stringify(settings)===JSON.stringify(next))return status();
        if(inventoryPending)await inventoryPending;
        if(verificationPending)await verificationPending;
        await closeCurrent();settings=next;phase='connecting';diagnostic='';
        let opened=null,receivedIdentity=false;
        try{
          opened=await tcp.open({host:next.host,port:next.port,networkMode:next.networkMode,interfaceName:next.interfaceName,localAddress:next.localAddress,connectTimeoutMs:next.timeoutMs,preferLinkLocalEthernet:next.networkMode==='auto'&&next.host.startsWith('169.254.')},reuseSessionId);
          const reply=await tcp.exchange({sessionId:opened.sessionId,base64:btoa(protocol.IDN_REQUEST),responseTerminator:'nul',readTimeoutMs:next.timeoutMs,idleTimeoutMs:120,maxBytes:8192});
          receivedIdentity=true;
          const found=protocol.parseIdentity(decodeKxciFrame(reply.base64),next.expectedSerial);
          connection=opened;identity=found;phase='connected';diagnostic='';return status();
        }catch(e){
          if(opened){
            if(receivedIdentity&&reuseSessionId&&tcp.release)
              await tcp.release({sessionId:opened.sessionId}).catch(()=>{});
            else await tcp.close({sessionId:opened.sessionId}).catch(()=>{});
          }
          connection=null;identity=null;phase='error';diagnostic=String(e?.message||e);throw e;
        }
      })();pending=task;try{return await task;}finally{if(pending===task)pending=null;}
    }
    async function inspectModules({refresh=false}={}){assertTransportAdmission();
      if(systemProgram?.corunOwner)throw Error('并行采集期间不能重新扫描模块');
      if(pending)await pending;
      if(verificationPending)await verificationPending;
      if(!connection||!identity||phase!=='connected')throw Error('必须先验证 4200A 仪器身份');
      if(inventoryPending){await inventoryPending;return status();}
      if(!refresh&&inventory&&!inventoryError)return status();
      const required=['OPTIONS_REQUEST','UL_REQUEST','INSTRUMENT_INFO_REQUEST','REMOTE_MODULE_INFO_REQUEST','GN_RESULT_REQUEST','GP_RESULT_REQUEST','SYSTEM_INFO_REQUEST','DE_REQUEST','SP_REQUEST'];
      if(required.some(name=>!protocol[name])||typeof protocol.parseOptions!=='function'||typeof protocol.parseHardwareInventory!=='function')throw Error('当前 KXCI 协议不支持物理模块信息查询');
      const targetId=connection.sessionId;
      const trace=[];
      const request=(async()=>{
        const send=async(command,maxBytes=8192,expectData=true,quiet=false)=>{
          try{
            // Consume one complete response for every Ethernet command, including UL and DE.
            const response=await tcp.exchange({sessionId:targetId,base64:btoa(command),responseTerminator:'nul',
              readTimeoutMs:settings?.timeoutMs||5000,idleTimeoutMs:expectData?120:30,maxBytes,noReply:false});
            if(connection?.sessionId!==targetId)throw Error('连接已切换，模块查询已作废');
            const raw=decodeKxciFrame(response?.base64);
            if(!quiet)trace.push({command:command.slice(0,-1),response:raw});
            if(!expectData&&raw.toUpperCase()!=='ACK')
              throw Error('KXCI 模式切换未收到 ACK：'+command.slice(0,-1));
            return raw;
          }catch(error){
            trace.push({command:command.slice(0,-1),error:String(error.message||error)});
            throw error;
          }
        };
        // The runtime always injects the host (Core DOM) wait. Without one (unit
        // fixtures) polling continues immediately; plugins never own raw timers.
        const pause=delay||(()=>Promise.resolve());
        // Over Ethernet, the EX status (ACK/0) only means the module was accepted.
        // The module keeps running (instrumentinfo takes ~1 s on a real 4200A), and
        // GN/GP/DE sent meanwhile are rejected with -980 "Command not valid during
        // test execution". Poll SP until the busy bit (16) clears, as in Keithley's
        // KXCI examples, before reading outputs or leaving user-library mode.
        const waitIdle=async(label)=>{
          const seen=[];
          try{
            for(let i=0;i<150;i++){
              const raw=String(await send(protocol.SP_REQUEST,256,true,true)).trim().replace(/,+$/,'');
              if(seen.at(-1)!==raw)seen.push(raw);
              if(!/^\d{1,3}$/.test(raw)||Number(raw)>255)throw Error('KXCI SP 回包无效：'+raw);
              if(!(Number(raw)&16))return;
              await pause(100);
            }
            throw Error(label+' 等待超时：SP 持续 Busy');
          }finally{trace.push({command:'SP',response:seen.join(' → ')||'∅'});}
        };
        // DE ACK only acknowledges the Ethernet command. Keep inventory
        // unverified until the instrument also reports idle and no last error.
        let deSent=false;
        const leaveUserLibrary=async()=>{
          await waitIdle('DE');
          deSent=true;
          await send(protocol.DE_REQUEST,1024,false);
          for(let i=0;i<30;i++){
            const raw=String(await send(protocol.SP_REQUEST,256)).trim().replace(/,+$/,'');
            if(!/^\d{1,3}$/.test(raw)||Number(raw)>255)throw Error('DE 后 SP 回包无效：'+raw);
            const flags=Number(raw);
            if(flags&2){
              const last=await send(':ERROR:LAST:GET\0',8192);
              throw Error('DE 后 KXCI 指令错误：SP='+raw+'；'+last);
            }
            if(!(flags&16)){
              const last=String(await send(':ERROR:LAST:GET\0',8192)).trim();
              if(!/^ACK$/i.test(last)&&!/^no\s+errors?(?:\s*\(0\))?\.?$/i.test(last))
                throw Error('DE 后错误队列未确认：'+(last||'空回包'));
              return;
            }
            if(i<29)await pause(100);
          }
          throw Error('DE 后 SP 持续 Busy');
        };
        const readSystemUtil=async(command,parse)=>{
          const reply=await send(command);
          // EX can return a status or the output directly. GN and GP read the
          // first output argument of the completed module by name or position.
          if(!/^(?:ACK|OK|[+]?0+)$/i.test(reply))return {raw:reply,value:parse(reply)};
          await waitIdle(command.slice(3,-1));
          const named=await send(protocol.GN_RESULT_REQUEST);
          try{return {raw:named,value:parse(named)};}catch(namedError){
            if(/序列号不匹配/.test(namedError.message))throw namedError;
            const positional=await send(protocol.GP_RESULT_REQUEST);
            try{return {raw:positional,value:parse(positional)};}catch(positionError){
              if(/序列号不匹配/.test(positionError.message))throw positionError;
              throw Error(namedError.message+'（GN result、GP 1 均未返回可解析的数据）');
            }
          }
        };
        let logicalInventory=null,enteredUserLibrary=false;
        try{
          const optionsRaw=await send(protocol.OPTIONS_REQUEST,4096);
          logicalInventory=protocol.parseOptions(optionsRaw);
          if(!logicalInventory.logicalModules.length)
            throw Error('KXCI 配置未报告可识别的模块');
          // Do not enter user-library mode while another test (e.g. Clarius) is running.
          const idle=String(await send(protocol.SP_REQUEST,256)).trim().replace(/,+$/,'');
          if(!/^\d{1,3}$/.test(idle)||Number(idle)>255)throw Error('KXCI SP 回包无效：'+idle);
          if(Number(idle)&16)throw Error('仪器已有测量正在运行，暂不扫描实装模块');
          enteredUserLibrary=true;
          await send(protocol.UL_REQUEST,1024,false);
          const instrument=await readSystemUtil(protocol.INSTRUMENT_INFO_REQUEST,protocol.parseInstrumentInfo);
          logicalInventory=Object.freeze({...logicalInventory,instrumentInfoRecords:instrument.value,
            instrumentInfoStatus:'verified'});
          const remote=await readSystemUtil(protocol.REMOTE_MODULE_INFO_REQUEST,protocol.parseRemoteModuleInfo);
          logicalInventory=Object.freeze({...logicalInventory,remoteModuleInfoRecords:remote.value,
            remoteModuleInfoStatus:'verified'});
          let systemInfo=null,systemInfoError='';
          try{
            systemInfo=(await readSystemUtil(protocol.SYSTEM_INFO_REQUEST,raw=>protocol.parseSystemInfo(raw,identity.serial))).value;
          }catch(error){
            systemInfoError=String(error.message||error);
            if(/序列号不匹配/.test(systemInfoError))throw error;
          }
          await leaveUserLibrary();
          enteredUserLibrary=false;
          const parsed=protocol.parseHardwareInventory(optionsRaw,instrument.raw,remote.raw);
          inventory=Object.freeze({...parsed,systemInfo,systemInfoError,ports:Object.freeze(protocol.portCatalog(parsed))});
          inventoryError='';
        }catch(error){
          let reason=String(error?.message||error).slice(0,300);
          if(enteredUserLibrary&&connection?.sessionId===targetId){
            // An ambiguous DE must not be replayed as if it had not been sent.
            if(deSent)reason+='；DE 已发送但未获确认，请核查仪器模式';
            else try{await leaveUserLibrary();enteredUserLibrary=false;}
            catch(restoreError){reason+='；恢复 KXCI 系统模式失败：'+String(restoreError?.message||restoreError).slice(0,120);}
          }
          if(enteredUserLibrary||/timeout|closed|econnreset|unavailable|not connected|序列号不匹配/i.test(reason)){
            await closeCurrent();phase='error';diagnostic='端口扫描中断：'+reason;
          }
          inventory=logicalInventory;
          inventoryError='实装模块未完成核验：'+reason;
        }finally{
          inventoryTrace=Object.freeze(trace.map(Object.freeze));
        }
      })();
      inventoryPending=request;
      try{await request;}finally{if(inventoryPending===request)inventoryPending=null;}
      return status();
    }
    async function verifyLiveConnection(){assertTransportAdmission();
      if(verificationPending)return verificationPending;
      if(systemProgram?.corunOwner)return status();
      if(pending||inventoryPending||phase!=='connected'||!connection)return status();
      const id=connection.sessionId;
      const request=(async()=>{
        try{
          const answer=await tcp.exchange({sessionId:id,base64:btoa(protocol.IDN_REQUEST),responseTerminator:'nul',
            readTimeoutMs:settings.timeoutMs,idleTimeoutMs:120,maxBytes:8192});
          protocol.parseIdentity(decodeKxciFrame(answer.base64),identity.serial);
        }catch(error){
          await closeCurrent();
          phase='error';diagnostic='连接已失效：'+String(error?.message||error);
        }
      })();
      verificationPending=request;
      try{await request;}finally{if(verificationPending===request)verificationPending=null;}
      return status();
    }
    // Internal measurement-only path. UI receives no raw-command endpoint.
    const trace=[];
    let exchangeSequence=0,inFlight=null;
    let systemProgram=null,lastCorunSerial=null;
    function beginSystemProgram(program){assertTransportAdmission();
      if(systemProgram||corunSerialOwners.has(identity?.serial))throw Error('已有 System Mode 或并行任务');
      const reads=new Set(program.reads);
      if(program.rpmRoutes?.length)reads.add(':PMU:TEST:STATUS?');
      const pulseChannels=program.pulseChannel?(program.channels||[program]):[];
      systemProgram={
        commands:new Set([...program.setup,...reads,...program.cleanup,'ME1','SP',':ERROR:LAST:CLEAR',':ERROR:LAST:GET']),
        reads,rdNames:new Set(program.rdNames),count:program.count,moduleExecute:program.moduleExecute,
        pulseFields:new Map(pulseChannels.map(channel=>[channel.pulseChannel,channel.fields])),
        drainRangeCommand:program.drainRangeCommand||null,drainRangeAttempted:false,
        drainPreTriggerRead:program.drainPreTriggerRead||null,drainReadAttempted:false,pulseTriggerAttempted:false
      };
      if(program.pulseChannel)systemProgram.commands.add(':PMU:EXECUTE');
    }
    function endSystemProgram(){assertTransportAdmission(true);if(systemProgram?.corunOwner)throw Error('并行采集拥有独立执行租约');systemProgram=null;}
    // Only the runtime's verified topology and explicit whole-instrument use
    // authorization create this private lease. No raw command endpoint is exposed.
    function acquireCorun(topology,attemptId){assertTransportAdmission();
      if(systemProgram||pending||inventoryPending||verificationPending||inFlight||phase!=='connected'||!connection||!identity||!inventory?.physicalModelsVerified||!inventory?.hardwareLimitsVerified)
        throw Error('仪器连接未空闲或未核验');
      if(!topology||topology.serial!==identity.serial||topology.sessionId!==connection.sessionId||topology.verified!==true||!attemptId)throw Error('缺少并行采集接线确认');
      const wire=typeof module!=='undefined'&&module.exports?require('./corun-wire.js'):window.DKDSPluginModules.require('com.dkts.keithley-4200','dkts-corun-wire');
      const owner=Symbol('corun-owner'),id=connection.sessionId,serial=identity.serial;
      if(corunSerialOwners.has(serial))throw Error('此仪器已有并行采集或输出未确认');
      corunSerialOwners.set(serial,owner);lastCorunSerial=serial;
      const lease={active:true,exclusive:true,id,serial};
      const active=()=>lease.active&&systemProgram?.corunOwner===owner&&connection?.sessionId===id&&identity?.serial===serial;
      const state={corunOwner:owner,commands:new Set(['SP',':PMU:TEST:STATUS?','UL','DE']),reads:new Set(['SP',':PMU:TEST:STATUS?']),rdNames:new Set(),count:0,pulseFields:new Map(),moduleExecute:null};
      systemProgram=state;
      return Object.freeze({
        evidence:()=>({lease:{...lease,active:active()},topology,attemptId}),
        bindPlan(plan){
          if(!active()||!wire.isPlan(plan)||plan.leaseId!==id||plan.serial!==serial||plan.attemptId!==attemptId||state.plan)throw Error('并行执行计划未绑定或重复');
          state.plan=plan;state.moduleExecute=plan.execute;
          for(const c of [plan.description,plan.execute,plan.metaQuery,plan.receiptQuery])state.commands.add(c);
          for(const c of [plan.description,plan.metaQuery,plan.receiptQuery])state.reads.add(c);
        },
        bindHeader(plan,header){
          if(!active()||state.plan!==plan||!state.exAttempted||state.header||!wire.isHeaderForPlan(plan,header))throw Error('并行结果头未绑定本次执行');
          state.header=header;for(const c of header.queries.filter(Boolean)){state.commands.add(c);state.reads.add(c)}
        },
        exchange:(cmd,reply)=>{
          if(cmd===state.moduleExecute){if(state.exAttempted)throw Error('禁止重复 EX');state.exAttempted=true}
          if(/^GP /.test(cmd)&&!state.exAttempted)throw Error('没有本次 EX，禁止读取旧结果');
          return measurementExchange(cmd,reply,owner);
        },
        async release({uncertain}={}){
          if(systemProgram?.corunOwner!==owner)throw Error('并行执行租约已失效');
          const stale=!active();lease.active=false;systemProgram=null;
          if(uncertain||stale){corunSerialOwners.set(serial,'uncertain');await closeCurrent();phase='error';diagnostic='并行采集连接隔离；输出状态未确认。';}
          else if(corunSerialOwners.get(serial)===owner)corunSerialOwners.delete(serial);
        }
      });
    }
    function acknowledgeCorunShutdown(){assertTransportAdmission();if(lastCorunSerial&&corunSerialOwners.get(lastCorunSerial)==='uncertain')corunSerialOwners.delete(lastCorunSerial);}
    function measurementTrace(){return trace.map(x=>({...x}));}
    function clearMeasurementTrace(){assertTransportAdmission();trace.length=0;exchangeSequence=0;inFlight=null;}
    function exchangeRecords(after=0,limit=40){
      const first=trace[0]?.sequence??exchangeSequence+1;
      const entries=trace.filter(row=>row.sequence>after).slice(0,limit).map(row=>({
        ...row,responseLength:row.response.length,response:row.response.slice(0,2048),truncated:row.response.length>2048
      }));
      return {entries,nextCursor:entries.at(-1)?.sequence??after,firstAvailable:first,missed:after<first-1,
        inFlight:inFlight?{sequence:inFlight.sequence,command:inFlight.command,sentAt:inFlight.sentAt}:null};
    }
    // No-output SystemUtil task that releases the SP busy latch left by
    // :PMU:EXECUTE (verified on 4200A 1498377, 2026-12-01).
    const PMU_LATCH_RELEASE=['UL','EX SystemUtil systeminfo(,2048,)','GN result'];
    // User-mode RPM routing: page commands, PMU output off and RP to SMU (2) or PMU (0) only.
    const USER_RPM_SWITCH=['SS','ZE',':PMU:TEST:STATUS?'],USER_RPM_PATTERN=/^(?:RP PMU[1-9]-[12], [02]|:PMU:OUTPUT:STATE [1-8],0)$/;
    async function measurementExchange(text,expectReply=false,corunOwner=null){assertTransportAdmission(true);
      if(phase!=='connected'||!connection||!identity||inventoryPending||verificationPending||
         inventory?.physicalModelsVerified!==true||
         inventory?.hardwareLimitsVerified!==true)
        throw Error('仪器及物理模块尚未完成身份核验');
      const cmd=String(text||'');
      if(corunSerialOwners.has(identity?.serial)&&corunSerialOwners.get(identity.serial)!==corunOwner)throw Error('此仪器并行采集已独占或关断未确认');
      if(systemProgram?.corunOwner&&(systemProgram.corunOwner!==corunOwner||!systemProgram.commands.has(cmd)))throw Error('并行采集仅允许本次精确指令');
      if(corunOwner&&systemProgram?.corunOwner!==corunOwner)throw Error('并行采集租约已失效');
      if(systemProgram?.pulseFields.size&&/^TI[1-9]$/.test(cmd)&&
         (cmd!==systemProgram.drainPreTriggerRead||systemProgram.drainReadAttempted||systemProgram.pulseTriggerAttempted))
        throw Error('PMU 期间禁止 SMU 电流查询；只允许已规划的一次 D 触发前快照。');
      const rd=/^RD '([A-Z0-9]+)',([1-9][0-9]*)$/.exec(cmd);
      const block=/^:PMU:DATA:GET ([1-8]),(0|[1-9][0-9]*),([1-9][0-9]*),([A-Z,]+)$/.exec(cmd);
      const blockAllowed=Boolean(systemProgram&&block&&systemProgram.pulseFields.get(Number(block[1]))===block[4]&&Number(block[3])<=2048&&Number(block[2])+Number(block[3])<=systemProgram.count);
      const systemAllowed=Boolean(systemProgram&&(systemProgram.commands.has(cmd)||blockAllowed||(rd&&systemProgram.rdNames.has(rd[1])&&Number(rd[2])<=systemProgram.count)));
      const systemRead=Boolean(systemAllowed&&(systemProgram.reads.has(cmd)||rd||blockAllowed));
      const n='(?:0|[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?)';
      const dv=new RegExp('^DV([1-9]),0,('+n+'),('+n+')$').exec(cmd);
      const ri=new RegExp('^RI ([1-9]),('+n+'),('+n+')$').exec(cmd);
      const rg=new RegExp('^RG ([1-9]),('+n+')$').exec(cmd);
      if(systemProgram?.pulseFields.size&&(ri||rg)&&
         (cmd!==systemProgram.drainRangeCommand||systemProgram.drainRangeAttempted||systemProgram.pulseTriggerAttempted))
        throw Error('PMU 仅允许触发前设定一次已规划的漏极 SMU 量程。');
      if(dv&&!(Math.abs(Number(dv[2]))<=210&&Number(dv[3])>0&&Number(dv[3])<=1.05))
        throw Error('KXCI DV 指令值越过绝对硬件边界');
      if(ri&&!(Number(ri[2])>0&&Number(ri[2])<=0.1&&Number(ri[3])>0&&Number(ri[3])<=1.05))
        throw Error('KXCI RI 参数越界');
      if(rg&&!(Number(rg[2])>0&&Number(rg[2])<=1))
        throw Error('KXCI RG 参数越界');
      const ov=new RegExp('^OV ([1-9]), ('+n+')$').exec(cmd);
      if(ov&&!(Number(ov[2])>=0&&Number(ov[2])<=221))throw Error('KXCI OV 参数越界');
      if(!systemAllowed&&!['US','DE','EM 1,0','BC','SP',':ERROR:LAST:CLEAR',':ERROR:LAST:GET',...PMU_LATCH_RELEASE,...USER_RPM_SWITCH].includes(cmd)&&!USER_RPM_PATTERN.test(cmd)&&
         !/^DV[1-9]$/.test(cmd)&&!/^TI[1-9]$/.test(cmd)&&!/^TV(?:[1-4]|[7-9]|10)$/.test(cmd)&&!/^IT[123]$/.test(cmd)&&!dv&&!ri&&!rg&&!ov)
        throw Error('禁止非测量白名单 KXCI 指令');
      if(expectReply&&!(systemRead||/^TI[1-9]$/.test(cmd)||/^TV(?:[1-4]|[7-9]|10)$/.test(cmd)||['SP',':ERROR:LAST:GET','GN result',':PMU:TEST:STATUS?'].includes(cmd)))
        throw Error('此 KXCI 指令没有测量响应');
      if(!expectReply&&(systemRead||/^TI[1-9]$/.test(cmd)||/^TV(?:[1-4]|[7-9]|10)$/.test(cmd)||['SP',':ERROR:LAST:GET','GN result',':PMU:TEST:STATUS?'].includes(cmd)))
        throw Error('数据查询不能丢弃响应');
      if(systemProgram?.pulseFields.size){
        if(ri||rg)systemProgram.drainRangeAttempted=true;
        if(/^TI[1-9]$/.test(cmd))systemProgram.drainReadAttempted=true;
        if(cmd===':PMU:EXECUTE')systemProgram.pulseTriggerAttempted=true;
      }
      const id=connection.sessionId;
      // Ethernet KXCI returns one NUL-terminated response for every command.
      // Always consume it; otherwise ACK from DV/US/RI/RG can poison the next TI.
      const item={sequence:++exchangeSequence,command:cmd,sentAt:new Date().toISOString(),response:'',error:'',durationMs:0},started=Date.now();
      inFlight=item;
      const capture=captureRejectedFrame?.()===true;
      let wire=null,byteCount=null,transport='host-error',hostWrote=false;
      try{
       const answer=await tcp.exchange({sessionId:id,base64:btoa(cmd+'\0'),responseTerminator:'nul',
         noReply:false,readTimeoutMs:settings?.timeoutMs||5000,idleTimeoutMs:expectReply?120:30,maxBytes:systemRead?(systemProgram?.corunOwner?1048576:262144):8192,
         ...(capture?{captureRejectedFrame:'rejected-prefix-v1'}:{})});
       const fault=capture&&answer?.rejectedFrame;
       if(fault){
        if(fault.kind!=='dkds.tcp.rejected-frame.v1')throw Error('未知 TCP 诊断回执');
        transport='rejected-prefix';hostWrote=fault.wrote===true;byteCount=fault.bytesRead;
        if(typeof fault.base64==='string'&&fault.base64){atob(fault.base64);wire=fault.base64;}
        throw Error(String(fault.error||'TCP response rejected; session closed.'));
       }
       const frame=atob(answer.base64||'');item.response=frame;
       transport='unvalidated-frame';wire=answer.base64??null;byteCount=frame.length;hostWrote=true;
       if(connection?.sessionId!==id)throw Error('测量期间仪器连接发生变化');
       const raw=decodeKxciFrame(answer.base64);
       transport='frame';
       if(expectReply){
        if(cmd!==':ERROR:LAST:GET'&&(raw.toUpperCase()==='ACK'||!raw&&!blockAllowed))throw Error('查询未返回数据');
        return raw;
       }
       if(systemProgram?.corunOwner&&cmd===systemProgram.moduleExecute&&/^[+-]?\d+$/.test(raw)&&Number.isInteger(Number(raw))&&Number(raw)<=0&&Number(raw)>=-2147483648)return raw;
       if(raw.toUpperCase()!=='ACK'&&!(cmd===systemProgram?.moduleExecute&&/^[+-]?(?:0+(?:\.0*)?|\.0+)(?:E[+-]?\d+)?$/i.test(raw)))
        throw Error('未收到 ACK 或成功状态：'+raw);
       return '';
      }catch(error){item.error=String(error?.message||error);if(transport==='frame')transport='protocol-rejected';throw Error(cmd+'：'+item.error);}
      finally{
       inFlight=null;item.durationMs=Date.now()-started;trace.push(item);if(trace.length>256)trace.shift();
       if(capture)try{onExchange?.({...item,wire,byteCount,transport,hostWrote});}catch{}
      }
    }
    async function disconnect(){assertTransportAdmission();if(systemProgram?.corunOwner)throw Error('并行采集期间先等待模块完成');if(inventoryPending)await inventoryPending.catch(()=>{});if(pending)await pending.catch(()=>{});if(verificationPending)await verificationPending.catch(()=>{});await closeCurrent();phase='disconnected';diagnostic='';settings=null;return status();}
    async function dispose(){if(transportProtected())return false;await disconnect();tcp.closeAll?.();return true;}
    return Object.freeze({connect,inspectModules,verifyLiveConnection,disconnect,status,dispose,measurementExchange,measurementTrace,exchangeRecords,clearMeasurementTrace,beginSystemProgram,endSystemProgram,acquireCorun,acknowledgeCorunShutdown,canPreflightConnectionAdoption,canPrepareConnectionAdoption,prepareConnectionAdoption,verifyConnectionAdoption:exactSource,retireConnectionAdoption,restoreConnectionAdoption,acknowledgeConnectionAdoption,rollbackConnectionAdoption,hotUpdateCandidatePrepared,pendingConnectionAdoption,hotUpdateTransportProtected:transportProtected,hotUpdateRetired});
  }
  const api=Object.freeze({createIdentityController,normalizeSettings,summarizeError});
  if(typeof window!=='undefined'&&window.DKDSPluginModules)window.DKDSPluginModules.define('com.dkts.keithley-4200','dkts-identity-core',api,{replace:true});
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
