import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  KITE_CONTRACT_FORMAT,
  KITE_RULES_FORMAT,
  KiteError,
  createKiteSession,
  evaluateKiteSession,
  namedRetrieval,
  verifyKiteCertificate,
} from '../dist/kite/index.js';
import { discoverObligation, mountKiteImage } from '../dist/kite/discover.js';

const enc = new TextEncoder();

test('discoverObligation omits whitespace-only meta.source so evaluateKiteSession certificates pass verifyKiteCertificate', async () => {
  const image = createKnowledgeImageV5({
    actor: 'kite-discover-roundtrip-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: enc.encode('Release approval recorded for milestone alpha.'),
        meta: { source: '   \t\n  ' },
      },
      {
        kind: 'chunk',
        bytes: enc.encode('Release approval archived in docs.'),
        meta: { source: 'docs/release-\uD83D\uDE80.md' },
      },
    ],
  }).bytes;

  const contract = {
    format: KITE_CONTRACT_FORMAT,
    question: 'Is milestone alpha approved?',
    obligations: [{ id: 'ob-alpha', kind: 'evidence', term: 'alpha' }],
  };
  const rules = {
    format: KITE_RULES_FORMAT,
    proposition: 'alpha approved',
    support: ['ob-alpha'],
    oppose: [],
    require: [],
    conflicts: [],
    completeness: [],
  };

  const session = createKiteSession({ image, contract, rules });
  const result = await evaluateKiteSession(session);
  assert.equal(result.verdict, 'WARRANTED_IN_SCOPE');
  assert.deepEqual(result.certificate?.sourcePartitions, []);

  const verified = await verifyKiteCertificate({
    image,
    contract,
    rules,
    certificate: result.certificate,
  });
  assert.equal(verified.ok, true);

  // Valid astral Unicode source partitions still round-trip cleanly.
  const contract2 = {
    format: KITE_CONTRACT_FORMAT,
    question: 'Is release archived?',
    obligations: [{ id: 'ob-arch', kind: 'evidence', term: 'archived' }],
  };
  const rules2 = {
    format: KITE_RULES_FORMAT,
    proposition: 'release archived',
    support: ['ob-arch'],
    oppose: [],
    require: [],
    conflicts: [],
    completeness: [],
  };
  const res2 = await evaluateKiteSession(
    createKiteSession({ image, contract: contract2, rules: rules2 })
  );
  assert.deepEqual(res2.certificate?.sourcePartitions, [
    'docs/release-\uD83D\uDE80.md',
  ]);
  const ver2 = await verifyKiteCertificate({
    image,
    contract: contract2,
    rules: rules2,
    certificate: res2.certificate,
  });
  assert.equal(ver2.ok, true);
});

test('discoverObligation rejects NUL meta.source with KITE_IMAGE_INVALID and wraps throwing getters', async () => {
  const image = createKnowledgeImageV5({
    actor: 'kite-discover-nul-source',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: enc.encode('Corrupted metadata record for gamma.'),
        meta: { source: 'doc\u0000bad' },
      },
    ],
  }).bytes;

  const mounted = mountKiteImage(image);
  await assert.rejects(
    () =>
      discoverObligation(mounted, {
        id: 'ob-gamma',
        kind: 'evidence',
        term: 'gamma',
      }),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_IMAGE_INVALID' &&
      err.path === 'image'
  );

  const throwingMounted = {
    get v5() {
      throw new TypeError('mounted-boom');
    },
  };
  await assert.rejects(
    () =>
      discoverObligation(throwingMounted, {
        id: 'ob-gamma',
        kind: 'evidence',
        term: 'gamma',
      }),
    (err) => err instanceof KiteError && err.code === 'KITE_IMAGE_INVALID'
  );

  const throwingObligation = {
    get id() {
      throw new TypeError('obligation-boom');
    },
    term: 'gamma',
  };
  await assert.rejects(
    () => discoverObligation(mounted, throwingObligation),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_OBLIGATION_UNBOUND' &&
      err.path === 'obligation.id'
  );
});

test('mountKiteImage accepts SharedArrayBuffer and rejects shrunk out-of-bounds ResizableArrayBuffer views', () => {
  const image = createKnowledgeImageV5({
    actor: 'kite-discover-sab-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: enc.encode('Shared buffer evidence.'),
        meta: { source: 'shared.md' },
      },
    ],
  }).bytes;

  const sab = new SharedArrayBuffer(image.byteLength);
  new Uint8Array(sab).set(image);
  assert.ok(mountKiteImage(sab).v5);

  const rab = new ArrayBuffer(image.byteLength + 16, {
    maxByteLength: image.byteLength + 32,
  });
  const view = new Uint8Array(rab, 16, image.byteLength);
  view.set(image);
  rab.resize(8);
  assert.throws(
    () => mountKiteImage(view),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_IMAGE_INVALID' &&
      !/missing legacy header/i.test(err.message)
  );
});

test('namedRetrieval rejects NUL bytes, lone surrogates, duplicate hitIds, and throwing hitIds getters', () => {
  for (const args of [
    ['ob\u00001', 'alpha', 'alpha', []],
    ['ob\uD8001', 'alpha', 'alpha', []],
    ['ob-1', 'alpha\u0000', 'alpha', []],
    ['ob-1', 'alpha', 'alpha\uDC00', []],
    ['ob-1', 'alpha', 'alpha', ['h1\u0000']],
    ['ob-1', 'alpha', 'alpha', ['h1\uD800']],
    ['ob-1', 'alpha', 'alpha', ['h1', 'h1']],
  ]) {
    assert.throws(
      () => namedRetrieval(...args),
      (err) =>
        err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
    );
  }

  const throwingHits = new Array(1);
  Object.defineProperty(throwingHits, 0, {
    enumerable: true,
    get() {
      throw new TypeError('hit-boom');
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'alpha', 'alpha', throwingHits),
    (err) => err instanceof KiteError && err.code === 'KITE_OBLIGATION_UNBOUND'
  );

  // Valid astral Unicode & unique hitIds remain accepted.
  assert.deepEqual(
    namedRetrieval('ob-1', 'alpha \uD83D\uDE80', 'alpha \uD83D\uDE80', [
      'h1',
      'h2',
    ]),
    {
      obligationId: 'ob-1',
      query: 'alpha \uD83D\uDE80',
      normalizedQuery: 'alpha \uD83D\uDE80',
      hitIds: ['h1', 'h2'],
    }
  );
});

test('namedRetrieval rejects a hitIds array proxy whose length is -0', () => {
  const negZeroHits = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => namedRetrieval('ob-1', 'alpha', 'alpha', negZeroHits),
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_OBLIGATION_UNBOUND' &&
      err.path === 'hitIds'
  );
});
