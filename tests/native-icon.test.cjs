'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
test('one branded multi-resolution icon is generated from the product icon generator',()=>{
  execFileSync(process.execPath,['tools/generate-app-icons.cjs'],{cwd:root,stdio:'pipe'});
  const ico=fs.readFileSync(path.join(root,'build/icon.ico'));
  assert.equal(ico.readUInt16LE(0),0);
  assert.equal(ico.readUInt16LE(2),1);
  assert(ico.readUInt16LE(4)>=7,'icon must have at least 7 resolutions');
  const iconSize=ico.readUInt32LE(6+8);
  const iconOffset=ico.readUInt32LE(6+12);
  assert(iconSize>100,'Small 16px PNG may compress very efficiently');
  assert.equal(ico.subarray(iconOffset,iconOffset+8).toString('hex'),'89504e470d0a1a0a');
  const lastEntry=6+16*(ico.readUInt16LE(4)-1);
  assert.equal(ico[lastEntry],0,'256px ICO directory entry must encode width 0');
  const mainSize=ico.readUInt32LE(lastEntry+8);
  const mainOffset=ico.readUInt32LE(lastEntry+12);
  assert(mainSize>1000,'256px branded app icon should contain full artwork');
  assert.equal(ico.subarray(mainOffset,mainOffset+8).toString('hex'),'89504e470d0a1a0a');
  // The staged Core build takes its icon from the same generator (product.json).
  assert.equal(require('../product.json').icon,'tools/generate-app-icons.cjs');
});
