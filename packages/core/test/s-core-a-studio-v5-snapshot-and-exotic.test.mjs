import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  inspectKnowledgeStudioManagementV5,
  verifyKnowledgeStudioManagementV5,
} from '../dist/index.js';

function makeImage() {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('studio-hardening'),
        meta: { owner: 'ops' },
      },
    ],
  });
}

test('inspectKnowledgeStudioManagementV5 snapshots input once and rejects inherited or exotic inputs', () => {
  const image = makeImage();
  const queryIndex = createKnowledgeQueryIndexV5(image);

  let queryIndexReads = 0;
  const toctouInput = {
    image,
    get queryIndex() {
      queryIndexReads += 1;
      return queryIndexReads === 1 ? undefined : queryIndex;
    },
  };
  const snap = inspectKnowledgeStudioManagementV5(toctouInput);
  assert.equal(queryIndexReads, 1);
  assert.equal(snap.capabilities.inspectQueryIndex, false);

  const inheritedBase = Object.assign(Object.create(null), { queryIndex });
  const inheritedInput = Object.create(inheritedBase);
  inheritedInput.image = image;
  const inheritedSnap = inspectKnowledgeStudioManagementV5(inheritedInput);
  assert.equal(inheritedSnap.capabilities.inspectQueryIndex, false);

  const strippedError = Object.assign(new Error('x'), { image });
  Object.setPrototypeOf(strippedError, null);
  const tagSpoofedError = Object.assign(new Error('x'), { image });
  Object.setPrototypeOf(tagSpoofedError, null);
  Object.defineProperty(tagSpoofedError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const argsObj = Object.assign(
    (function () {
      return arguments;
    })(),
    { image }
  );
  const weakRefObj = Object.assign(new WeakRef({}), { image });
  Object.setPrototypeOf(weakRefObj, null);
  const dateObj = Object.assign(new Date(), { image });
  Object.setPrototypeOf(dateObj, null);

  for (const exotic of [
    strippedError,
    tagSpoofedError,
    argsObj,
    weakRefObj,
    dateObj,
  ]) {
    assert.throws(
      () => inspectKnowledgeStudioManagementV5(exotic),
      /malformed/i
    );
  }

  const crossRealmInput = vm.runInNewContext('({ image: null })');
  crossRealmInput.image = image;
  const crossSnap = inspectKnowledgeStudioManagementV5(crossRealmInput);
  assert.equal(crossSnap.diagnostics.image.stateRoot, image.stateRoot);
});

test('verifyKnowledgeStudioManagementV5 snapshots snapshot once and rejects exotic built-ins, toJSON, and undefined extras', () => {
  const image = makeImage();
  const input = { image };
  const valid = inspectKnowledgeStudioManagementV5(input);

  let readOnlyReads = 0;
  const toctouSnap = {
    ...valid,
    get readOnly() {
      readOnlyReads += 1;
      return readOnlyReads === 1 ? true : false;
    },
  };
  verifyKnowledgeStudioManagementV5(input, toctouSnap);
  assert.equal(readOnlyReads, 1);

  const strippedSnapError = Object.assign(new Error('x'), valid);
  Object.setPrototypeOf(strippedSnapError, null);
  const tagSpoofedSnapError = Object.assign(new Error('x'), valid);
  Object.setPrototypeOf(tagSpoofedSnapError, null);
  Object.defineProperty(tagSpoofedSnapError, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  const toJsonSnap = { ...valid, toJSON: () => valid };
  const extraUndefinedSnap = { ...valid, extra: undefined };

  for (const bad of [
    strippedSnapError,
    tagSpoofedSnapError,
    toJsonSnap,
    extraUndefinedSnap,
  ]) {
    assert.throws(
      () => verifyKnowledgeStudioManagementV5(input, bad),
      /malformed/i
    );
  }
});
