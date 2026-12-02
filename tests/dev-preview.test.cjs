'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {classify,injectClient,createDevServer}=require('../tools/dev-preview.cjs');

test('only layout CSS edits are swapped without a page reload',()=>{
 assert.equal(classify(['ui-shell.css']),'css');
 assert.equal(classify(['ui-shell.css','plugin.js']),'reload');
 assert.equal(classify(['@theme']),'reload');
 assert.throws(()=>injectClient('<html></html>'));
});

test('dev preview serves current source, live theme and refresh events on loopback',async t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dkts-dev-preview-'));
 fs.mkdirSync(path.join(tmp,'src'));
 fs.writeFileSync(path.join(tmp,'src/index.html'),'<body>host</body>');
 fs.writeFileSync(path.join(tmp,'ui-shell.css'),'layout{}');
 fs.writeFileSync(path.join(tmp,'theme.css'),'theme{}');
 const dev=createDevServer(tmp,{baseAppearance:'base{}',pluginDir:tmp,themeFile:path.join(tmp,'theme.css')});
 t.after(()=>{dev.close();fs.rmSync(tmp,{recursive:true,force:true});});
 await new Promise(resolve=>dev.server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+dev.server.address().port;
 const text=async url=>(await fetch(base+url)).text();
 assert.match(await text('/src/index.html'),/host.*__dev\/client\.js/s);
 assert.equal(await text('/__dev/ui-shell.css'),'layout{}');
 assert.equal(await text('/src/styles/theme/component-appearance.css'),'base{}\ntheme{}');
 const reader=(await fetch(base+'/__dev/events')).body.getReader();
 await reader.read();dev.broadcast('css');
 assert.match(new TextDecoder().decode((await reader.read()).value),/event: css/);
 await reader.cancel();
});
