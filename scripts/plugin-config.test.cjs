/**
 * Every plugin's PluginConfig.json, in one root suite (#302): a generated id of its own, the
 * identity a plugin keeps for the tablet's in-place update, and exactly the permissions its
 * features need, each with the reason. It replaces the seven copied __tests__/pluginConfig.test.ts.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const PLUGINS = path.join(__dirname, '..', 'plugins');

/** Each plugin folder's permissions, in PluginConfig.json's order. */
const PERMISSIONS = {
  // INTERNET for the calendar and to-do providers, READ for the settings file, WRITE for Export
  // Logs in EXPORT (#766), DELETE for the sign-in drop file (#83, #116); AGENTS.md › Permissions
  // names each one's user.
  'account-sync': ['INTERNET', 'FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // INTERNET for LocalSend; WRITE for the PNG it renders, READ to send it (#98); DELETE for the
  // text copy saved beside the note, which the host refuses without it (#593).
  'device-link': ['INTERNET', 'FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // The picture states live in shared storage and dropped ones are deleted (#182); no network (#136).
  'image-editing': ['FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // DELETE removes the files older builds left in MyStyle/Probe at start (#148).
  'ink-tools-probe': ['INTERNET', 'FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // INTERNET for Wiktionary and the picture sources, READ for the lasso calls (#115, #128), WRITE
  // for the settings file and the prepared pictures (#142); DELETE for the host copies a merge's
  // lasso read leaves (#712, #641).
  'lasso-actions': ['INTERNET', 'FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // READ and WRITE: every game writes its page background and inserts the page (#377, #379);
  // DELETE: the page picture is deleted once the page is in the note (#541).
  puzzles: ['FILE:READ', 'FILE:WRITE', 'FILE:DELETE'],
  // READ for the page size and the stroke, WRITE for the page change (#148, #170, #253).
  'smart-pen': ['FILE:READ', 'FILE:WRITE'],
};

/** The identity a plugin keeps, so the tablet updates the installed one in place. */
const KEPT = {
  // Smart Pen updates Real-Time Conversion in place: the same pluginID and pluginKey (#305).
  'smart-pen': {pluginID: 'c4f1drtuzuh0f50a', pluginKey: 'RealTimeConversion', name: 'Smart Pen'},
  puzzles: {pluginKey: 'Puzzles', name: 'Puzzles'},
};

function configs(root = PLUGINS) {
  return fs
    .readdirSync(root)
    .filter(name => fs.existsSync(path.join(root, name, 'PluginConfig.json')))
    .map(name => ({name, config: JSON.parse(fs.readFileSync(path.join(root, name, 'PluginConfig.json'), 'utf8'))}));
}

/** The permissions a plugin's AGENTS.md › Permissions list names, or null when it has no such list. */
function justified(folder) {
  const file = path.join(PLUGINS, folder, 'AGENTS.md');
  const guidance = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const start = guidance.indexOf('- **Permissions**');
  if (start < 0) {
    return null;
  }
  const end = guidance.indexOf('\n- **', start + 1);
  const section = guidance.slice(start, end < 0 ? undefined : end);
  return [...section.matchAll(/^ {2}- `(plugin\.permission\.[A-Z:_]+)`: \S/gm)].map(m => m[1]);
}

test('every plugin has a row here, and every row a plugin', () => {
  assert.deepEqual(configs().map(p => p.name).sort(), Object.keys(PERMISSIONS).sort());
});

test('each plugin declares a generated id no other plugin uses (#98)', () => {
  const ids = configs().map(({name, config}) => {
    assert.match(config.pluginID, /^[0-9a-z]{16}$/, name);
    return config.pluginID;
  });
  assert.equal(new Set(ids).size, ids.length);
});

test('each plugin declares exactly the permissions its features need', () => {
  for (const {name, config} of configs()) {
    assert.deepEqual(config['uses-permissions'], PERMISSIONS[name].map(p => `plugin.permission.${p}`), name);
  }
});

test('a plugin that keeps an identity keeps it (#305, #453)', () => {
  const byName = Object.fromEntries(configs().map(p => [p.name, p.config]));
  for (const [name, kept] of Object.entries(KEPT)) {
    for (const [key, value] of Object.entries(kept)) {
      assert.equal(byName[name][key], value, `${name} ${key}`);
    }
  }
});

test('a plugin whose AGENTS.md lists its permissions lists exactly the declared ones (#83)', () => {
  const listed = configs().filter(({name}) => justified(name) !== null);
  assert.ok(listed.some(({name}) => name === 'account-sync'));
  for (const {name, config} of listed) {
    assert.deepEqual([...config['uses-permissions']].sort(), justified(name).sort(), name);
  }
});
