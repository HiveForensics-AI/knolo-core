import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPackFingerprint,
  parseSidecar,
  serializeSidecar,
  validateSidecarForPack,
} from '../dist/index.js';

const basePack = {
  meta: { version: 4 },
  docIds: ['doc-1'],
  blocks: ['hello world'],
};

function makeSidecar(overrides = {}) {
  return {
    version: 1,
    packFingerprint: createPackFingerprint(basePack),
    modelId: 'embed-v1',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-19T00:00:00.000Z',
    blocks: [{ blockId: 0, vector: [0.6, 0.8] }],
    ...overrides,
  };
}

function makeExotics(fields) {
  const strippedError = Object.assign(Object.setPrototypeOf(new Error('x'), null), fields);
  const tagSpoofedError = Object.defineProperty(
    Object.assign(Object.setPrototypeOf(new Error('x'), null), fields),
    Symbol.toStringTag,
    { value: 'Object', configurable: true }
  );
  const argsObj = (function () {
    return Object.assign(arguments, fields);
  })();
  const revoked = Proxy.revocable({ ...fields }, {});
  revoked.revoke();
  return [strippedError, tagSpoofedError, argsObj, revoked.proxy];
}

test('sidecar helpers reject prototype-stripped Errors, tag-spoofed Errors, arguments, and revoked proxies', () => {
  const sidecar = makeSidecar();
  for (const badPack of makeExotics(basePack)) {
    assert.throws(() => createPackFingerprint(badPack), /plain object/i);
  }
  for (const badSidecar of makeExotics(sidecar)) {
    assert.throws(() => serializeSidecar(badSidecar), /plain object/i);
    assert.throws(
      () => validateSidecarForPack({ sidecar: badSidecar, pack: basePack, modelId: 'embed-v1' }),
      /plain object/i
    );
  }
  for (const badInput of makeExotics({ sidecar, pack: basePack, modelId: 'embed-v1' })) {
    assert.throws(() => validateSidecarForPack(badInput), /validation input/i);
  }
});

test('serializeSidecar validates input and blocks toJSON spoofing; validateSidecarForPack reads fields once and handles unprintable version/metric', () => {
  const spoofed = {
    ...makeSidecar(),
    toJSON() {
      return { spoofed: true };
    },
  };
  const serialized = serializeSidecar(spoofed);
  assert.equal(JSON.parse(serialized).modelId, 'embed-v1');
  assert.equal(JSON.parse(serialized).spoofed, undefined);
  assert.throws(() => serializeSidecar(null), /plain object/i);
  assert.throws(() => serializeSidecar(makeSidecar({ dimension: 0 })), /dimension/i);

  // Unprintable version/metric objects (e.g. {"toString": 1}) throw semantic sidecar Error, not raw TypeError.
  assert.throws(
    () => parseSidecar(JSON.stringify({ ...makeSidecar(), version: { toString: 1 } })),
    /Unsupported semantic sidecar version/i
  );
  assert.throws(
    () => parseSidecar(JSON.stringify({ ...makeSidecar(), metric: { toString: 1 } })),
    /Unsupported semantic metric/i
  );

  // Single-read TOCTOU guard on validateSidecarForPack.
  let modelIdReads = 0;
  const toctouInput = { sidecar: makeSidecar(), pack: basePack };
  Object.defineProperty(toctouInput, 'modelId', {
    enumerable: true,
    get() {
      modelIdReads += 1;
      return modelIdReads === 1 ? 'embed-v1' : 'forged-model';
    },
  });
  validateSidecarForPack(toctouInput);
  assert.equal(modelIdReads, 1);

  // Mid-validation mutation of blocks array throws cleanly.
  const mutBlocks = [
    { blockId: 0, vector: [0.6, 0.8] },
    { blockId: 1, vector: [0.8, 0.6] },
  ];
  Object.defineProperty(mutBlocks, 1, {
    enumerable: true,
    get() {
      mutBlocks.length = 1;
      return { blockId: 1, vector: [0.8, 0.6] };
    },
  });
  assert.throws(() => serializeSidecar(makeSidecar({ blocks: mutBlocks })), /mutated/i);
});
