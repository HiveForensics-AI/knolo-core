import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { verifyKnowledgeKeyRotationWithEd25519 } from '../dist/index.js';

test('verifyKnowledgeKeyRotationWithEd25519 rejects prototype-stripped and cross-realm exotic built-in records', async () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  assert.equal(strippedDate instanceof Date, false);
  await assert.rejects(
    () => verifyKnowledgeKeyRotationWithEd25519(strippedDate, {}, 100),
    /key rotation|keyring|Malformed/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  assert.equal(crossRealmMap instanceof Map, false);
  await assert.rejects(
    () => verifyKnowledgeKeyRotationWithEd25519({}, crossRealmMap, 100),
    /key rotation|keyring|Malformed/i
  );

  const strippedRegExp = /sig/;
  Object.setPrototypeOf(strippedRegExp, null);
  await assert.rejects(
    () => verifyKnowledgeKeyRotationWithEd25519({}, {}, 100, strippedRegExp),
    /WebCrypto|subtle|key rotation|keyring|Malformed/i
  );
});
