'use strict';
// R-20261202-021: draw the AI light over the whole Android screen, not only the web area.
// Applied to the staged DKTS copy only. DKDS itself is never changed.
const fs=require('node:fs'),path=require('node:path');

function stageHtml(){
 const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n?/g,'\n');
 return '<!doctype html><html><head><meta charset="utf-8">'+
  '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">'+
  '<style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}\n'+read('dkts-ai-presence.css')+'</style></head>'+
  '<body><script>window.DKTSAiStageMode=true;</script><script>'+read('dkts-ai-presence.js')+'</script></body></html>';
}

function patchMobileAi(root,replaceExact){
 const folder=path.join(root,'mobile/src/dkts');
 fs.mkdirSync(folder,{recursive:true});
 fs.copyFileSync(path.join(__dirname,'dkts-ai-stage.tsx'),path.join(folder,'AiStage.tsx'));
 fs.writeFileSync(path.join(folder,'aiStageHtml.ts'),'export const AI_STAGE_HTML = '+JSON.stringify(stageHtml())+';\n','utf8');

 const app='mobile/App.tsx';
 replaceExact(app,"import { RendererWorkspace } from","import { AiStage, aiMessage, aiShell } from './src/dkts/AiStage';\nimport { RendererWorkspace } from");
 replaceExact(app,"  const applyVerifiedUiCss=","  aiShell(shell, host.webRef);\n  const applyVerifiedUiCss=");
 replaceExact(app,"onMessage={onMessage}","onMessage={event => { if (!aiMessage(event)) void onMessage(event); }}");
 replaceExact(app,"      </SafeAreaView>\n","      </SafeAreaView>\n      <AiStage />\n");

 const workspace='mobile/src/components/RendererWorkspace.tsx';
 replaceExact(workspace,"import type { Palette }","import { AI_NATIVE_FLAG, aiReset, aiWorkspace } from '../dkts/AiStage';\nimport type { Palette }");
 replaceExact(workspace,"<View style={styles.webContainer}>","<View ref={aiWorkspace} collapsable={false} style={styles.webContainer}>");
 replaceExact(workspace,"        onMessage={onMessage}\n        onLoadStart={() => {\n",
  "        onMessage={onMessage}\n        injectedJavaScriptBeforeContentLoaded={AI_NATIVE_FLAG}\n        injectedJavaScript={AI_NATIVE_FLAG}\n        onLoadStart={() => {\n          aiReset();\n");
 replaceExact(workspace,"onRenderProcessGone={() => setLoadError('Android WebView 渲染进程已退出，请重新载入工作区。')}",
  "onRenderProcessGone={() => { aiReset(); setLoadError('Android WebView 渲染进程已退出，请重新载入工作区。'); }}");

 const importTarget="import { aiTarget } from '../dkts/AiStage';\nimport type { Palette }";
 const tag=(file,before,key)=>replaceExact(file,before,before.replace('<Pressable',()=>'<Pressable ref={aiTarget('+key+')}'));
 const header='mobile/src/components/NativeHeader.tsx';
 replaceExact(header,"import type { Palette }",importTarget);
 tag(header,'<Pressable\n              accessibilityRole="tab"',"'header:projects'");
 tag(header,'<Pressable\n            accessibilityRole="button"\n            accessibilityLabel="新建项目"',"'header:new'");
 tag(header,'<Pressable\n              key={row.id}','`header:${row.id}`');
 tag(header,'<Pressable accessibilityRole="button" accessibilityLabel="更多插件按钮"',"'header:more'");
 tag(header,'<Pressable\n            accessibilityRole="button" accessibilityLabel="撤销"',"'header:undo'");
 tag(header,'<Pressable\n            accessibilityRole="button" accessibilityLabel="恢复"',"'header:redo'");
 tag(header,"<Pressable\n              accessibilityRole=\"button\"\n              accessibilityLabel={dataControlSurface.label || '参数'}",'`surface:${surfaceRequestId(dataControlSurface)}`');
 const measured="<Pressable\n      key={`${measuring";
 tag(header,measured,'measuring ? null : row.kind === \'surface\' ? `surface:${surfaceRequestId(row as ShellSurface)}` : `action:${row.id}`');

 const status='mobile/src/components/NativeStatusBar.tsx';
 replaceExact(status,"import type { Palette }",importTarget);
 tag(status,measured,'measuring ? null : `status:${item.key}`.toLowerCase()');
 tag(status,'<Pressable accessibilityRole="button" accessibilityLabel="更多状态项目"',"'header:status-more'");

 // Sheets and dialogs are separate Android windows, so each carries its own layer.
 const sheet='mobile/src/sheets/ShellActionSheet.tsx',dialog='mobile/src/components/UpdateDialog.tsx';
 replaceExact(sheet,"        </Animated.View>\n      </View>\n    </Modal>","        </Animated.View>\n      </View>\n      <AiStage />\n    </Modal>");
 replaceExact(sheet,"          </ScrollView>\n        </View>\n      </View>\n    </Modal>","          </ScrollView>\n        </View>\n      </View>\n      <AiStage />\n    </Modal>");
 replaceExact(dialog,'animationType="fade" onRequestClose={onClose}>','animationType="fade" onRequestClose={onClose} statusBarTranslucent>');
 replaceExact(dialog,"    </View>\n  </Modal>;","    </View>\n    <AiStage />\n  </Modal>;");
 for(const file of [sheet,dialog])
  replaceExact(file,"import type { Palette }","import { AiStage } from '../dkts/AiStage';\nimport type { Palette }");
}
module.exports={patchMobileAi,stageHtml};
