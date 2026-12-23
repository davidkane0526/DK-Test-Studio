'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const identity = 'studio.dk.test.tauripreview';
const channel = Object.freeze({
  applicationId: identity,
  index: 'https://raw.githubusercontent.com/davidkane0526/DK-Test-Studio/refs/heads/feat/tauri-windows-shadow/updates/tauri-preview/latest.json',
  platform: 'windows-x86_64',
  releaseTagPrefix: 'dkts-tauri-preview-v',
  installerPrefix: 'DK-Test-Studio-Tauri-Preview-Setup-'
});
const numericVersion = /^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/;
function overlay(config, preview, evidence) {
  if (config.identifier !== identity ||
      config.productName !== 'DK Test Studio' ||
      !numericVersion.test(config.version) || config.plugins?.updater ||
      evidence.identity !== identity || evidence.appVersion !== config.version ||
      evidence.nativeAcceptance !== true)
    throw Error('Expected verified, unpublished, unsigned DKTS Tauri shadow identity.');
  if (preview.bundle?.targets?.join(',') !== 'nsis' ||
      preview.bundle?.windows?.nsis?.installMode !== 'currentUser' ||
      preview.bundle?.windows?.allowDowngrades !== false ||
      preview.bundle?.createUpdaterArtifacts !== false)
    throw Error('Unsafe DKTS preview installer config.');
  return { productName: 'DK Test Studio Tauri Preview', bundle: { ...preview.bundle, active: true } };
}
// Release staging only. Do not invoke until the exact upgraded Core pin is
// tested and a dedicated environment supplies the trusted public fingerprint.
function signedOverlay(config, preview, evidence, spec, fingerprint) {
  const base = overlay(config, preview, evidence);
  const reviewedCore = Object.freeze({
    commit: '6327b19253f99970ba631cbcd51e1edd23c6444f',
    sourceTreeSha256: '7bcfc9fc98ce4f355000498ec40e17f5fd57eb9b8880438448a1bd3892095eaa',
    version: '3.72.87'
  });
  const key = typeof spec?.publicKey === 'string' ? spec.publicKey.trim() : '';
  const hash = createHash('sha256').update(key).digest('hex');
  const number = s => s.split('.').map(Number);
  const next = numericVersion.test(spec?.version || '') && number(spec.version);
  const current = number(config.version);
  const diff = next && next.findIndex((part, i) => part !== current[i]);
  if (evidence.dkdsCandidate !== reviewedCore.commit ||
      evidence.dkdsTreeDigest !== reviewedCore.sourceTreeSha256 ||
      evidence.coreVersion !== reviewedCore.version ||
      !next || diff < 0 || next[diff] <= current[diff] ||
      !/^[a-f0-9]{64}$/.test(fingerprint || '') ||
      spec.publicKeySha256 !== fingerprint || hash !== fingerprint ||
      key.length < 8 || key.length > 16384 ||
      Buffer.from(key, 'base64').toString('base64') !== key ||
      !/^untrusted comment: minisign public key: /i.test(Buffer.from(key, 'base64').toString('utf8')))
    throw Error('Reviewed updater-capable DKTS Core, dedicated pinned key and newer version required.');
  return {...base, version: spec.version,
    build: {features: ['preview-updater']},
    bundle: {...base.bundle, createUpdaterArtifacts: false},
    plugins: {updater: {pubkey: key, endpoints: [channel.index],
      requireSignedVersion: true, windows: {installMode: 'passive'}}}
  };
}
module.exports = {channel, overlay, signedOverlay};
if (require.main === module) {
  const [stage, file] = process.argv.slice(2);
  if (!stage || !file || process.env.DKTS_TAURI_SHADOW !== '1' ||
      process.env.DKTS_FINAL_BUILD) throw Error('This installer belongs to the shadow only.');
  const read = name => JSON.parse(fs.readFileSync(path.join(stage, name), 'utf8').replace(/^\uFEFF/, ''));
  const result = overlay(read('src-tauri/tauri.conf.json'),
    read('src-tauri/tauri.preview-installer.json'), read('DKTS_TAURI_SHADOW.json'));
  fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
}
