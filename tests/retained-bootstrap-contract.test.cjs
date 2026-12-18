'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const actionPath = '.github/actions/preserve-4200-bootstrap';
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

test('Pages keeps exactly the immutable .106 to .206 ZIP, without changing the Core or either live feed', () => {
  const workflow = read('.github/workflows/core-pages.yml');
  const action = read(actionPath + '/action.yml');
  const use = 'uses: ./' + actionPath;
  assert.equal(workflow.split(use).length, 2, 'exactly one bootstrap call');
  assert.ok(workflow.indexOf('node tools/publish-plugin-channel.cjs') < workflow.indexOf(use));
  assert.ok(workflow.indexOf(use) < workflow.indexOf('node tools/publish-app-channel.cjs'));
  assert.equal(action.split('uses: actions/checkout@').length, 2, 'only the old DKTS plugin source is checked out');
  assert.doesNotMatch(action, /^\s*(?:repository|token):/m);
  assert.match(action, /ref: 185170b62a63c4bd73ba2eef3813364fc9a3646f\s+path: compat\/dkts-bootstrap-206\s+persist-credentials: false/);
  assert.match(action, /env -u DKTS_DKDS_SOURCE -u DKTS_LOCAL_CORE_PREVIEW node compat\/dkts-bootstrap-206\/tools\/build-dkds-native-plugin.cjs/);
  assert.match(action, /file=DKTS-4200A-native-v0\.8\.206\.dkplugin/);
  assert.ok(action.includes('test "$(wc -c < "$archive")" -eq 1502122'));
  assert.ok(action.includes('59187efc28be8d90a0fdb83e053be6679bc57db8782d7a287c4c9c46dc06fc83  $archive" | sha256sum --check -'));
  const commands = action.split('run: |')[1];
  assert.ok(commands.includes('install -m 0644 "$archive" "dist/web-ui-demo/plugin-2/$file"'));
  assert.doesNotMatch(commands, /latest\.json|releases\.json|dkds-pin\.json|publish-plugin-channel|publish-app-channel/);
});
