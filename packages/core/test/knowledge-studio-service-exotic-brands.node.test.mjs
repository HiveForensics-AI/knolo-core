import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeStudioServiceV5 } from '../dist/node.js';

test('createKnowledgeStudioServiceV5 rejects prototype-stripped and cross-realm exotic built-ins as options', () => {
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.load = async () => ({ image: new Uint8Array() });
  assert.throws(
    () => createKnowledgeStudioServiceV5(strippedDate),
    /options must be a plain object/i
  );

  const crossRealmMap = vm.runInNewContext('new Map()');
  Object.setPrototypeOf(crossRealmMap, Object.prototype);
  crossRealmMap.load = async () => ({ image: new Uint8Array() });
  assert.throws(
    () => createKnowledgeStudioServiceV5(crossRealmMap),
    /options must be a plain object/i
  );
});
