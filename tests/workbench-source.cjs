'use strict';
// The 4200A workbench as one text: plugin.js plus the panel files it attaches.
// "ws." (shared workbench state) is dropped, so a text check does not depend on the owning file.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../integrations/dkds-native');
const files=()=>JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8')).scripts
 .filter(name=>name.startsWith('panel-')||name==='framework-unit.js'||name==='framework-update.js'||name==='plugin-update.js'||name==='plugin.js');
const workbenchSource=()=>files().map(name=>fs.readFileSync(path.join(root,name),'utf8')).join('\n')
 .replace(/\r\n/g,'\n').replace(/(?<![\w.$'"])ws\./g,'');
module.exports={workbenchSource,files,root};
