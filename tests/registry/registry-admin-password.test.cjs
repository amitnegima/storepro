'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../scripts/registry-apps-script.js'), 'utf8');
const previousPassword = 'fictional-previous-password';
const nextPassword = 'fictional-next-password';

function loadRegistry(getProperty) {
  const registry = vm.createContext({
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: text => ({ text, setMimeType() { return this; } })
    },
    Logger: { log() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty }) }
  });
  vm.runInContext(source, registry);
  return registry;
}

function verifyOverGet(registry, pwd) {
  return JSON.parse(registry.doGet({ parameter: { action: 'verifyAdmin', pwd } }).text);
}

test('legacy admin password works until the new Script Property exists', () => {
  const registry = loadRegistry(key => key === 'ADMIN_PASSWORD' ? previousPassword : null);

  assert.deepEqual(verifyOverGet(registry, previousPassword), { ok: true, token: previousPassword });
  assert.deepEqual(verifyOverGet(registry, nextPassword), { ok: false });
});

test('the new password replaces the old password and token for GET and POST', () => {
  const properties = { ADMIN_PASSWORD: previousPassword, ADMIN_PASSWORD_V2: nextPassword };
  const registry = loadRegistry(key => properties[key] ?? null);

  assert.deepEqual(verifyOverGet(registry, previousPassword), { ok: false });
  assert.deepEqual(verifyOverGet(registry, nextPassword), { ok: true, token: nextPassword });
  for (const [pwd, expected] of [[previousPassword, { ok: false }], [nextPassword, { ok: true, token: nextPassword }]]) {
    const response = registry.doPost({ postData: { contents: JSON.stringify({ action: 'verifyAdmin', pwd }) } });
    assert.deepEqual(JSON.parse(response.text), expected);
  }

  registry.updateStoreRow = () => {};
  const update = token => registry.doGet({ parameter: { action: 'updateStoreRow', row: '2', token } }).text;
  assert.equal(JSON.parse(update(previousPassword)).error, 'forbidden');
  assert.equal(update(nextPassword), 'Store updated');
});

test('an empty new password disables sign-in and protected actions', () => {
  const registry = loadRegistry(key => key === 'ADMIN_PASSWORD_V2' ? '' : previousPassword);

  assert.deepEqual(verifyOverGet(registry, previousPassword), { ok: false });
  assert.deepEqual(verifyOverGet(registry, ''), { ok: false });
  const response = registry.doGet({ parameter: { action: 'updateStoreRow', row: '2', token: previousPassword } });
  assert.equal(JSON.parse(response.text).error, 'forbidden');
});

test('community profile writes require the admin token', () => {
  const registry = loadRegistry(key => key === 'ADMIN_PASSWORD_V2' ? nextPassword : null);
  registry.saveCommunityProfile_ = () => ({ok:true});
  const submit = token => JSON.parse(registry.doPost({postData:{contents:JSON.stringify({action:'saveCommunityProfile',token})}}).text);
  assert.equal(submit('wrong').error, 'forbidden');
  assert.equal(submit(nextPassword).ok, true);
});

test('sign-in does not return a different password if the property changes mid-request', () => {
  let password = previousPassword;
  const registry = loadRegistry(key => {
    assert.equal(key, 'ADMIN_PASSWORD_V2');
    const current = password;
    password = nextPassword;
    return current;
  });

  assert.deepEqual(verifyOverGet(registry, previousPassword), { ok: true, token: previousPassword });
  assert.deepEqual(verifyOverGet(registry, previousPassword), { ok: false });
});
