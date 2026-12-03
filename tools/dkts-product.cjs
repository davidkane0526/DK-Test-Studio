'use strict';
// Everything the framework code needs to know about DKTS: names and addresses.
module.exports=Object.freeze({
 name: "DK Test Studio",
 // Plugins up to 0.8.106 answer only this name; unsaved results and outputs depend on it.
 olderCloseEvents: Object.freeze(['dkts:prepare-to-close']),
 update:Object.freeze({
  repository:'davidkane0526/DK-Test-Studio',
  channel:'https://davidkane0526.github.io/DK-Test-Studio/app/',
  channelHost:'davidkane0526.github.io',
  channelPath:'/DK-Test-Studio/app/',
  tag:'dkts-v',
  windowsAsset:'DKTS-Windows-V',
  androidAsset:'DKTS-Android-V',
  fileName:'DKTS',
  buildIdField:'dktsBuildId',
  hotStyles:'src/plugins/dkts-4200a/ui-shell.css'
 })
});
