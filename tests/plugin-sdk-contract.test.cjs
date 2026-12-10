'use strict';
// The plugin must pass the pinned DKDS SDK validation, including the visual
// ownership rules (Core owns standard control geometry). R-20261210-003.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),{execFileSync}=require('node:child_process');
const {source}=require('../tools/dkds-source.cjs');
test('the 4200A plugin passes the pinned DKDS SDK validation',()=>{
  const root=path.resolve(__dirname,'..');
  const out=execFileSync(process.execPath,[path.join(source(),'sdk/tools/dkds-plugin.js'),'validate','integrations/dkds-native'],
    {cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  assert.match(out,/DKDS SDK validation OK: com\.dkts\.keithley-4200@/);
});
