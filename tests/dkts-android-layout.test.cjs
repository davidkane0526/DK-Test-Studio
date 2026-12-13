'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const css=fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native','ui-shell.css'),'utf8');
test('Android tablet layout keeps panels on one row (R-20261213-001)',()=>{
 // −/+ stay at the compact field height, not the 44 px touch minimum.
 assert.match(css,/\.dkts-row-actions\{align-self:end;justify-content:end;min-block-size:28px\}/);
 assert.doesNotMatch(css,/\.dkts-row-actions\{[^}]*--dkds-field-control-min-height/);
 // Switch: 26 px in the 34 px header.
 assert.match(css,/\.dkts-view-switch\{[^}]*--dkds-field-control-min-height:22px/);
 // Timing table and preview share a row from 600 px.
 assert.match(css,/@container dkts-dc-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-bias-step-layout\[data-dkts-bias-timing=true\]\{/);
 assert.match(css,/@container dkts-dc-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-time-workspace\{grid-template-columns:minmax\(0,1\.4fr\)/);
 assert.match(css,/@container dkts-pulse-page \(min-width:600px\)\{\n #dktsKeithley4200Page \.dkts-arb-workspace\{grid-template-columns:minmax\(0,1\.65fr\)/);
 // Fields go down to 96 px (88 px in a program / erase card, 92 px for PMU channel settings).
 assert.match(css,/\.dkts-timing-fields:not\([^)]*\.dkts-endurance-fields\)\{grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,96px\),1fr\)\)\}/);
 assert.match(css,/>\.dkts-endurance-fields\{\n grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,88px\),1fr\)\)/);
 assert.match(css,/\.dkts-pulse-channel-panel \.dkts-pulse-channel-fields\{\n grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,92px\),1fr\)\)/);
 assert.doesNotMatch(css,/minmax\(min\(100%,155px\),1fr\)/);
 // The bias-step table keeps its column header until its own 330 px breakpoint.
 assert.match(css,/\.dkts-time-column-head:not\(\.dkts-bias-step-header\)\{display:none\}/);
});
test('cycle timing rows show disabled − / + and disabled buttons are dimmed (R-20261213-002)',()=>{
 const read=f=>fs.readFileSync(path.join(__dirname,'..','integrations','dkds-native',f),'utf8');
 const waveform=read('panel-waveform.js'),controls=read('panel-controls.js');
 assert.doesNotMatch(waveform,/if\(cycleSeries\)return;/);
 assert.equal((waveform.match(/canRemove:false,canAdd:false/g)||[]).length,2);
 assert.match(controls,/late\.dcLayout\(actions,'dkts-row-action-cell'\)/);
 assert.match(css,/\.dkts-row-action-cell:has\(>button:disabled\)\{opacity:\.4\}/);
});
