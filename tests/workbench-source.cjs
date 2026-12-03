'use strict';
// The 4200A workbench as one text: plugin.js plus the panel files it attaches and the host parts it uses.
// "ws." (shared workbench state) is dropped, so a text check does not depend on the owning file.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../integrations/dkds-native');
const files=()=>JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8')).scripts
 .filter(name=>name.startsWith('panel-')||name==='plugin-update.js'||name==='plugin.js');
const host=['ui/parts-runtime.js','plugins/package-check-runtime.js'].map(name=>path.resolve(__dirname,'../framework/files/src/core',name));
const workbenchSource=()=>[...host,...files().map(name=>path.join(root,name))].map(file=>fs.readFileSync(file,'utf8')).join('\n')
 .replace(/\r\n/g,'\n').replace(/(?<![\w.$'"])ws\./g,'');
module.exports={workbenchSource,files,root};
