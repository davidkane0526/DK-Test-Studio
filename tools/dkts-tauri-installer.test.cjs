'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {createHash} = require('node:crypto');
const {channel, overlay, signedOverlay} = require('./dkts-tauri-installer.cjs');
const config = {identifier: 'studio.dk.test.tauripreview', productName: 'DK Test Studio', version: '0.3.123'};
const preview = {bundle: {targets: ['nsis'], windows: {nsis: {installMode: 'currentUser'}, allowDowngrades: false}, createUpdaterArtifacts: false}};
const evidence = {identity: config.identifier, appVersion: config.version, nativeAcceptance: true, dkdsCandidate: '2d5e2dff7afcf7eb2297b14265c7061dba9baf54', dkdsTreeDigest: '059ac7aa400a0ac0c182ff96332471c80fbaf034dc26de22a9d7afc74e1650d2', coreVersion: '3.72.126'};
const publicKey = Buffer.from('untrusted comment: minisign public key: test fixture\nRWRmaXh0dXJl\n').toString('base64');
const publicKeySha256 = createHash('sha256').update(publicKey).digest('hex');
const spec = {version: '0.3.124', publicKey, publicKeySha256};
test('unsigned installer is isolated, current-user, and requires the native proof', () => {
  const result = overlay(config, preview, evidence);
  assert.equal(result.productName, 'DK Test Studio Tauri Preview');
  assert.equal(result.bundle.active, true);
  assert.equal(result.bundle.createUpdaterArtifacts, false);
  assert.equal(result.plugins, undefined);
  for (const [cfg, prev, proof] of [
    [{...config, identifier: 'studio.dk.test'}, preview, evidence],
    [{...config, plugins: {updater: {}}}, preview, evidence],
    [config, preview, {...evidence, nativeAcceptance: false}],
    [config, preview, {...evidence, appVersion: '0.3.122'}],
    [config, {bundle: {...preview.bundle, targets: ['msi']}}, evidence],
    [config, {bundle: {...preview.bundle, windows: {...preview.bundle.windows, allowDowngrades: true}}}, evidence],
  ]) assert.throws(() => overlay(cfg, prev, proof));
});
test('signed configuration is scoped to DKTS shadow; sign the exact tested NSIS separately', () => {
  const pin = require('./dkds-tauri-candidate.json');
  assert.deepEqual([pin.commit,pin.sourceTreeSha256,pin.version], [evidence.dkdsCandidate,evidence.dkdsTreeDigest,evidence.coreVersion], 'The stage pin must match the exact reviewed signed overlay tuple.');
  const result = signedOverlay(config, preview, evidence, spec, publicKeySha256);
  assert.equal(result.bundle.createUpdaterArtifacts, false);
  assert.deepEqual(result.build.features, ['preview-updater']);
  assert.deepEqual(result.plugins.updater.endpoints, ['https://raw.githubusercontent.com/davidkane0526/DK-Test-Studio/refs/heads/feat/tauri-windows-shadow/updates/tauri-preview/latest.json']);
  assert.equal(result.plugins.updater.requireSignedVersion, true);
  assert.deepEqual(result.plugins.updater.windows,{installMode:'quiet'});
  assert.equal(result.bundle.windows.nsis.installMode,'currentUser');
  assert.equal(channel.releaseTagPrefix, 'dkts-tauri-preview-v');
  for (const [proof, metadata, fingerprint] of [
    [{...evidence, dkdsCandidate: 'unreviewed'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '5e7dc679d317b8fba69ae109082e9d888c1d9166', dkdsTreeDigest: '305593d65de4aee601a1f2805d72fe9038a62328f4e4aae19f3a059caac44dd0', coreVersion: '3.72.87'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '713b7c7bc978ba00b53051e550d4343fad33e7cb', dkdsTreeDigest: 'd588c550eeced01becdbcd21b895dbde164405c39f4b187ce0df8f3c4c48f315', coreVersion: '3.72.87'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'f47b0ed1e501b39e4db52d237acc12e72cc19c8f', dkdsTreeDigest: '1955a7f16f36fa8cefbd345f61cb9c56960d12ae979469303e6f7909b1f0c665', coreVersion: '3.72.87'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'e490f9c120c2315a1a464beb444de9188a5f29f1', dkdsTreeDigest: '70b0a344d0feb429ac412b456f90b576758176fad25b3ce1ecc0d0aabdb1686a'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '2c0d573ba610a067dbb5c2252ea894836e8087da', dkdsTreeDigest: '4243abd579419296239414d05ebeef882ed3941f932b64163ecfd972083799e5'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '1da79f18591206d061674d6b6dd2150db6cb1acb', dkdsTreeDigest: 'd882b25845c84502b88a96058ce49da0cc0b26f30651d0363503ef87e323503b'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '9bc8e92a7930ea02aff65264bb6aa0f0050302d9', dkdsTreeDigest: 'b97ff7630c6172cd95d3619948262a09f5ca19a0d7762bd411a97c2424d7e537'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'a10e78ab86aca1406e2b28f207f3ebed0e84d646', dkdsTreeDigest: '31eda0d139b3322cfbc02795ffa0a783a658ecf719005cd8dbc2515f765a2905'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '739b6429e7afe2c7d9a08c1b9694908b76649542', dkdsTreeDigest: 'c6cee1a38fa2e62a5d1daa2181768b90784f7ad3f6e009fa2046249681eaf761'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'c088395f75c5efeaee9dcf2e5af070a575126ed6', dkdsTreeDigest: 'a7b026d4ce986e219a85d88ace921f3d50167b93e3c8e6c59ab4e3c1e3f83851'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '78ad06d0dda6c6518a794d9dd8f0eb85b7286e34', dkdsTreeDigest: 'f39960a12a84d4390ec860f473d53a3fb6418ccd2b8c27a7359d14efb4165818'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '25a373a659e8f904fcbcea05fd5b1eec9e7eb75f', dkdsTreeDigest: '3d769173cb5604a54c504175e5d9a3b3544f4fa96c51c1de9b005cbfe1566101'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'd8c31e777eb11166d7ac7400b9667e5863c6ba9f', dkdsTreeDigest: '6734bd4e009b0afbd7da9b1fe392063c255b023f39f4c63c831b31fe611023ad'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'ff200b97809428025b304b8196e4cd60f9592da2', dkdsTreeDigest: '526b53ecd9648797aee87c7a330375fa45375eed46ebd8b5735cfd683f5a024a'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '9a37c1222b0f49c747376fbe056c92d6ccbd1842', dkdsTreeDigest: '13c7b87bdbd0d1e10c6a192b51e32673455779bd205c1d2a66700db0778666ed'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '8284ddca2159cc3c08c95d66ea0fa930a658b999', dkdsTreeDigest: '698e5cba1f7749207866420a8c9ad08a11838557f2f8861b77d2b6feb2c0e285'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '7de991c75a7a5bc7e9b011255e923bc025aae466', dkdsTreeDigest: '315e51e9fe8f594ee08917141f1a61bbb5b6dac6c19f64472f34505d0b0faab6'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '3bf07120707d201c3d8e4e2faa880c2ba87605dd', dkdsTreeDigest: 'db4b7c3c22b3efd712e6faf5f740e013af9b8661b724bbcdffebbad4fa5173f4'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '445a5babaa3adf5e64f5a73b40bd8801e266db15', dkdsTreeDigest: '9020bea9ae084c5bf06540ab25709050bfca54627ef127c8f3d1991da583940c'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '9d0ad6858cfdd1d7088045194a8af952965ae668', dkdsTreeDigest: '8d64247b062bae8106b73a94cee7268e538079efc1a15e06d919b82842bde249'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'ee56ad2336b6f3215a4472d2151c02bce1e804d3', dkdsTreeDigest: '6f1935d6fa743939408d80dc8f0c2d277f170e7bf6f9eb3e38c6310b5b82f8ea'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'fb8e2165afb67a17b96581732b77a4b57e669be7', dkdsTreeDigest: '366cae6211ff7b66fa3220203920af8fab3b89938486e72255e9c9677fb7f46c'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: 'f79a0887eac214cc6d98d549b4b6ac28a7db6978', dkdsTreeDigest: 'c64cc7cf5b927ad14c44fd4c8eca60918be7a879689ba4268d74d4bee82b322f'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '671585e587d1b767bd2124d49e1a1098f83eb481', dkdsTreeDigest: '79c9edd21f0822661859e10d7493a3cbfb912711d793a575e84ee8d62f0ffa11'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '6c87f4883b8c3073e24af365b194baa96345e61b', dkdsTreeDigest: 'dbcad1a7b2f9af5d5fc2a839aa957d2c934507666d1f748746377f645c371649'}, spec, publicKeySha256],
    [{...evidence, dkdsCandidate: '409688d48abb26d3d136d587ef1b6e6d29ea9567'}, spec, publicKeySha256],
    [{...evidence, dkdsTreeDigest: '0'.repeat(64)}, spec, publicKeySha256],
    [{...evidence, dkdsTreeDigest: undefined}, spec, publicKeySha256],
    [{...evidence, coreVersion: '3.72.88'}, spec, publicKeySha256],
    [evidence, {...spec, version: config.version}, publicKeySha256],
    [evidence, {...spec, version: '0.3.122'}, publicKeySha256],
    [evidence, spec, undefined],
    [evidence, {...spec, publicKeySha256: '0'.repeat(64)}, '0'.repeat(64)],
  ]) assert.throws(() => signedOverlay(config, preview, proof, metadata, fingerprint));
});
test('exact shadow workflow only uploads artifacts; no credentials or release writes', () => {
  const workflow = readFileSync(require.resolve('../.github/workflows/dkts-tauri-windows-shadow.yml'), 'utf8');
  assert.match(workflow, /^    branches: \[feat\/tauri-windows-shadow\]$/m);
  assert.match(workflow, /^    if: github\.ref == 'refs\/heads\/feat\/tauri-windows-shadow'$/m);
  assert.match(workflow, /^permissions:\r?\n  contents: read$/m);
  assert.match(workflow, /cargo \+stable build --locked --release .*--features custom-protocol,experimental-top/);
  assert.match(workflow, /tauri bundle --ci --no-sign --no-binary-patching .*--bundles nsis/);
  assert.match(workflow, /name: DKTS-Tauri-Windows-shadow-installer/);
  assert.doesNotMatch(workflow, /secrets\.|contents: write|tauri build|signedOverlay|gh release/i);
});

test('DKTS shadow permits only the official plugin update directory in connect-src', () => {
  const {withPluginUpdateCsp}=require('./dkts-tauri-shadow.cjs');
  const base="default-src 'self'; script-src 'self' http://dkds-plugin.localhost/; connect-src 'self' ipc: http://ipc.localhost; object-src 'none'";
  const official="https://davidkane0526.github.io/DK-Test-Studio/plugin-2/";
  const fixed=withPluginUpdateCsp(base);
  assert.equal(fixed,base.replace("connect-src 'self' ipc: http://ipc.localhost","connect-src 'self' ipc: http://ipc.localhost "+official));
  assert.equal(withPluginUpdateCsp(fixed),fixed);
  for(const bad of [null, "default-src 'self'", "connect-src *", base+"; connect-src https:"]) assert.throws(()=>withPluginUpdateCsp(bad));
  assert.match(readFileSync(require.resolve('./dkts-tauri-shadow.cjs'),'utf8'),/config\.app\.security\.csp=withPluginUpdateCsp\(config\.app\.security\.csp\)/);
});
