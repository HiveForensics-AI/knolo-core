import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkModuleConfig, parseJson5 } from './check-module.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

test('json5 parsing tolerates comments and trailing commas', () => {
  const parsed = parseJson5(
    '{ // note\n  "a": [1, 2,], /* block */ "b": "http://x", }'
  );
  assert.deepEqual(parsed, { a: [1, 2], b: 'http://x' });
});

test('json5 parsing tolerates unquoted keys', () => {
  const parsed = parseJson5('{ module: { name: "entry", abilities: [], }, }');
  assert.deepEqual(parsed, { module: { name: 'entry', abilities: [] } });
});

test('fixture summary matches the hand-counted buckets', () => {
  const summary = checkModuleConfig(
    readFileSync(path.join(here, 'fixtures/module.json5'), 'utf8')
  );
  assert.deepEqual(summary, {
    moduleName: 'entry',
    moduleType: 'entry',
    deviceTypes: 2,
    abilities: 2,
    mainElementOk: true,
    missingSrcEntry: 1,
    permissions: 5,
    duplicatePermissions: ['ohos.permission.CAMERA'],
    malformedPermissionNames: 1,
    userGrantMissingReason: 1,
    userGrantMissingUsedScene: 0,
  });
});

test('a clean module reports no problems', () => {
  const summary = checkModuleConfig(
    JSON.stringify({
      module: {
        name: 'entry',
        type: 'entry',
        mainElement: 'EntryAbility',
        deviceTypes: ['phone'],
        abilities: [
          { name: 'EntryAbility', srcEntry: './ets/EntryAbility.ets' },
        ],
        requestPermissions: [
          { name: 'ohos.permission.INTERNET' },
          {
            name: 'ohos.permission.CAMERA',
            reason: '$string:camera_reason',
            usedScene: { abilities: ['EntryAbility'], when: 'inuse' },
          },
        ],
      },
    })
  );
  assert.equal(summary.mainElementOk, true);
  assert.equal(summary.missingSrcEntry, 0);
  assert.deepEqual(summary.duplicatePermissions, []);
  assert.equal(summary.malformedPermissionNames, 0);
  assert.equal(summary.userGrantMissingReason, 0);
  assert.equal(summary.userGrantMissingUsedScene, 0);
});

test('a mainElement that names no ability is flagged', () => {
  const summary = checkModuleConfig(
    JSON.stringify({
      module: {
        name: 'entry',
        type: 'entry',
        mainElement: 'GhostAbility',
        deviceTypes: ['phone'],
        abilities: [
          { name: 'EntryAbility', srcEntry: './ets/EntryAbility.ets' },
        ],
        requestPermissions: [],
      },
    })
  );
  assert.equal(summary.mainElementOk, false);
});

test('a missing module object is a structural error', () => {
  assert.throws(() => checkModuleConfig('{}'), /missing top-level/);
});

test('user-grant permission without usedScene is flagged', () => {
  const summary = checkModuleConfig(
    JSON.stringify({
      module: {
        name: 'entry',
        type: 'entry',
        mainElement: 'EntryAbility',
        deviceTypes: ['phone'],
        abilities: [
          { name: 'EntryAbility', srcEntry: './ets/EntryAbility.ets' },
        ],
        requestPermissions: [
          { name: 'ohos.permission.MICROPHONE', reason: '$string:mic' },
        ],
      },
    })
  );
  assert.equal(summary.userGrantMissingReason, 0);
  assert.equal(summary.userGrantMissingUsedScene, 1);
});
