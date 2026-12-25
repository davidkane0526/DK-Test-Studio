'use strict';
// Pin-specific product adaptation in DKTS's disposable source stage only.
// No user/renderer supplied package identity, helper path or native account.
const CORE='7b4976ea0e5cf591cddaa0afd8456bf1fa1babcf';
const NATIVE='c584467bb6dc54cacb20d51c5a70481ab7f90366';
const APP_ID='studio.dk.test',NAME='DK Test Studio',FAMILY='dkts';
function applyPairedNative(replace,product,corePin){
 if(corePin.commit!==CORE)return false;
 if(corePin.version!=='3.72.104'||product.appId!==APP_ID||product.name!==NAME)
  throw Error('Exact paired native DKTS product pin required');
 const launcher='desktop/main-modules/paired-native-launcher.js';
 replace(launcher,
  "const MAX_BINARY=512*1024*1024;",
  "const NATIVE_PRODUCT=require('../../src/core/host/product-profile');\nconst MAX_BINARY=512*1024*1024;");
 replace(launcher,
  "if(process.platform!=='win32'||!app.isPackaged)return null;",
  "if(process.platform!=='win32'||!app.isPackaged||NATIVE_PRODUCT.appId!=='studio.dk.test'||NATIVE_PRODUCT.name!=='DK Test Studio'||app.getName()!=='DK Test Studio')return null;");
 replace(launcher,
  "path.basename(exe)!=='DK Data Studio.exe'",
  "path.basename(exe)!=='DK Test Studio.exe'");
 const prep='tools/windows/prepare-paired-helper-package.js';
 replace(prep,
  "const PARENT='DK Data Studio.exe',HELPER=",
  "const FAMILY='dkts',APP_ID='studio.dk.test',PRODUCT='DK Test Studio';\nconst PARENT='DK Test Studio.exe',HELPER=");
 replace(prep,
  "Object.freeze({schema:1,productVersion,parentExe:PARENT,",
  "Object.freeze({schema:2,productFamily:FAMILY,appId:APP_ID,productVersion,parentExe:PARENT,");
 replace(prep,
  "shape(seal,['schema','productVersion','parentExe','parentSha256','appAsar','asarSha256','helperRelative','signerThumbprint'])",
  "shape(seal,['schema','productFamily','appId','productVersion','parentExe','parentSha256','appAsar','asarSha256','helperRelative','signerThumbprint'])");
 replace(prep,
  "seal.schema!==1||!version(seal.productVersion)",
  "seal.schema!==2||seal.productFamily!==FAMILY||seal.appId!==APP_ID||!version(seal.productVersion)");
 replace(prep,
  "function verifyStage(unpacked,record){",
  `function verifyEmbeddedSeal(helper,seal){
 const result=spawnSync(helper,['--verify-package-seal'],{encoding:'utf8',timeout:10000,maxBuffer:4096,windowsHide:true,shell:false});
 if(result.error||result.status!==0)throw Error('Native DKTS embedded package seal rejected');
 let receipt;try{receipt=JSON.parse(result.stdout);}catch{throw Error('Native DKTS embedded package seal malformed');}
 if(!shape(receipt,['schema','productFamily','appId','productVersion','parentSha256','asarSha256'])||
    receipt.schema!==2||receipt.productFamily!==FAMILY||receipt.appId!==APP_ID||receipt.productVersion!==seal.productVersion||
    receipt.parentSha256!==seal.parentSha256||receipt.asarSha256!==seal.asarSha256)throw Error('Native DKTS embedded package seal mismatch');
 return true;
}
function verifyStage(unpacked,record){`);
 replace(prep,
  "const pkg=readJson(path.join(root,'package.json'));",
  "const pkg=readJson(path.join(root,'package.json'));\n if(pkg.productName!==PRODUCT||pkg.build?.productName!==PRODUCT||pkg.build?.appId!==APP_ID||pkg.build?.win?.executableName!==PRODUCT)throw Error('Exact DKTS staged package identity required');");
 replace(prep,
  "await verifyPinnedSignature(dest);\n  if(hashFile(dest)",
  "await verifyPinnedSignature(dest);\n  verifyEmbeddedSeal(dest,seal);\n  if(hashFile(dest)");
 replace(prep,
  "await verifyPinnedSignature(verifyStage(unpacked,record));",
  "const finalHelper=verifyStage(unpacked,record);\n await verifyPinnedSignature(finalHelper);\n verifyEmbeddedSeal(finalHelper,seal);");
 replace(prep,
  "module.exports=Object.freeze({makeSeal,verifyParent,copyHelperBytes,verifyStage,hashFile,rejectSigningEnv});",
  "module.exports=Object.freeze({makeSeal,verifyParent,copyHelperBytes,verifyStage,verifyEmbeddedSeal,hashFile,rejectSigningEnv});");
 const smoke='tools/windows/test-paired-native-owner.ps1';
 replace(smoke,'dist\\win-unpacked\\DK Data Studio.exe','dist\\win-unpacked\\DK Test Studio.exe');
 replace(smoke,'DKDS-Paired-Project\\dkds-v1','DKDS-Paired-Project\\dkts-v1');
 const pin='tools/windows/paired-native-source-pin.json';
 replace(pin,'"commit": "2459dff41507832d8c88d2d2bd58deac438829e6"','"commit": "'+NATIVE+'"');
 replace(pin,'"tree": "efcabd3267915d6fea528704845dccfb08889766"','"tree": "a044c331fe314f48fb5186a2640d72f1f0ee0791"');
 return true;
}
module.exports=Object.freeze({applyPairedNative,CORE,NATIVE,FAMILY});
