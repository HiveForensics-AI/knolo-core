import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import {
  acceptKnowledgeExchangeTransferWithEd25519,
  applyKnowledgeKeyRotationWithEd25519,
  authorityEnvelopePayloadV1,
  canonicalCbor,
  compressKnowledgeImageV5,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  createKnowledgeImageV5,
  createKnowledgeRunV1,
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  createKnowledgeSyncSummaryV1,
  decodeCanonicalCbor,
  delegationPayloadV1,
  describeKnowledgeExchangeArtifactV1,
  digestBytes,
  digestDomain,
  encodeKnowledgeSyncResponseV1,
  evaluateKnowledgeQueryPolicyV5,
  exchangeKnowledgeSyncOverTransportWithEd25519,
  exchangeOfferPayloadV1,
  inspectKnowledgeImageV5,
  isKnowledgeImageV5,
  knowledgeCommitStateV1,
  knowledgePolicyRootV5,
  KnowledgeSyncReplayCacheV1,
  mountKnowledgeImageV5,
  openKnowledgeImageV5,
  queryKnowledgeImageV5,
  runAuthorityPayloadV1,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  signKnowledgeKeyRotationWithEd25519,
  signKnowledgeRunAuthorityWithEd25519,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
  stateRoot,
  syncRequestPayloadV1,
  syncResponsePayloadV1,
  V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  verifyKnowledgeExchangeDecisionWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeImageV5,
  verifyKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeSyncResponseWithEd25519,
} from '../dist/index.js';
import { sha256Hex } from '../dist/utils/sha256.js';

const encoder = new TextEncoder();

function encodeSegmentRaw(kind, payload, schema = 1, flags = 0) {
  const out = new Uint8Array(48 + payload.length);
  const view = new DataView(out.buffer);
  out.set(encoder.encode('KSEG'), 0);
  view.setUint8(4, kind);
  view.setUint8(5, schema);
  view.setUint16(6, flags, true);
  view.setBigUint64(8, BigInt(payload.length), true);
  out.set(digestBytes(digestDomain('segment', payload)), 16);
  out.set(payload, 48);
  return out;
}

function encodeSuperblockRaw(
  generation,
  commitOffset,
  commitLength,
  commitDigest,
  root
) {
  const out = new Uint8Array(128);
  const view = new DataView(out.buffer);
  out.set(encoder.encode('KNLOSB1\0'), 0);
  view.setBigUint64(8, generation, true);
  view.setBigUint64(16, BigInt(commitOffset), true);
  view.setBigUint64(24, BigInt(commitLength), true);
  out.set(digestBytes(commitDigest), 32);
  out.set(digestBytes(root), 64);
  out.set(digestBytes(digestDomain('superblock', out.slice(0, 96))), 96);
  return out;
}

function buildCustomV5Image({
  objectsPayload,
  eventsPayload,
  commitPayload,
  headerFlags = 0,
  headerReserved = 0,
}) {
  const objectSegment = encodeSegmentRaw(1, objectsPayload);
  const eventSegment = encodeSegmentRaw(2, eventsPayload);
  const commitSegment = encodeSegmentRaw(3, commitPayload);
  const dataStart = 16 + 128 * 2;
  const commitOffset = dataStart + objectSegment.length + eventSegment.length;
  const out = new Uint8Array(
    dataStart +
      objectSegment.length +
      eventSegment.length +
      commitSegment.length
  );
  out.set(encoder.encode('KNLOV5\0\0'), 0);
  const header = new DataView(out.buffer);
  header.setUint16(8, 5, true);
  header.setUint16(10, headerFlags, true);
  header.setUint16(12, 128, true);
  header.setUint16(14, headerReserved, true);
  out.set(objectSegment, dataStart);
  out.set(eventSegment, dataStart + objectSegment.length);
  out.set(commitSegment, commitOffset);
  const commitDigest = digestDomain('commit', commitPayload);
  const root = digestDomain('state', digestBytes(commitDigest));
  out.set(
    encodeSuperblockRaw(
      1n,
      commitOffset,
      commitSegment.length,
      commitDigest,
      root
    ),
    16
  );
  return out;
}

function extractSegments(image) {
  const objSeg = image.segments.find((s) => s.kind === 1);
  const evtSeg = image.segments.find((s) => s.kind === 2);
  const cmtSeg = image.segments.find((s) => s.kind === 3);
  const objPayload = image.bytes.slice(
    objSeg.offset + 48,
    objSeg.offset + objSeg.length
  );
  const evtPayload = image.bytes.slice(
    evtSeg.offset + 48,
    evtSeg.offset + evtSeg.length
  );
  const cmtPayload = image.bytes.slice(
    cmtSeg.offset + 48,
    cmtSeg.offset + cmtSeg.length
  );
  return {
    objectsPayload: objPayload,
    eventsPayload: evtPayload,
    commitPayload: cmtPayload,
    objects: decodeCanonicalCbor(objPayload),
    events: decodeCanonicalCbor(evtPayload),
    commit: decodeCanonicalCbor(cmtPayload),
  };
}

function makeBaseImage() {
  return createKnowledgeImageV5({
    actor: 'hardening-suite',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('alpha document'),
        meta: { n: 1 },
      },
      {
        kind: 'source',
        bytes: encoder.encode('beta document'),
        meta: { n: 2 },
      },
    ],
  });
}

async function generateEd25519KeyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
  const publicKey = new Uint8Array(
    await webcrypto.subtle.exportKey('raw', pair.publicKey)
  );
  return { pair, publicKey };
}

test('V5 image parser rejects non-zero header flags and reserved bytes (KIP-0001)', () => {
  const image = makeBaseImage();
  assert.equal(verifyKnowledgeImageV5(image.bytes).stateRoot, image.stateRoot);

  for (const [offset, value, label] of [
    [10, 1, 'flags=1'],
    [10, 0x8000, 'flags=0x8000'],
    [14, 1, 'reserved=1'],
    [14, 0xffff, 'reserved=0xffff'],
  ]) {
    const mutated = image.bytes.slice();
    new DataView(mutated.buffer).setUint16(offset, value, true);
    assert.throws(
      () => verifyKnowledgeImageV5(mutated),
      /Unsupported V5 image header/i,
      `verify should reject ${label}`
    );
    assert.throws(
      () => mountKnowledgeImageV5(mutated),
      /Unsupported V5 image header/i,
      `mount should reject ${label}`
    );
    assert.throws(
      () => openKnowledgeImageV5(mutated),
      /Unsupported V5 image header/i,
      `open should reject ${label}`
    );
    assert.throws(
      () => compressKnowledgeImageV5(mutated),
      /Unsupported V5 image header/i,
      `compress should reject ${label}`
    );
  }
});

test('V5 image parser rejects non-canonical uppercase, signed, whitespace, and non-hex digests', () => {
  const base = makeBaseImage();
  const { objectsPayload, eventsPayload, events, commit } =
    extractSegments(base);

  const badDigests = [
    `sha256-${'A'.repeat(64)}`,
    `sha256-${'0!'.repeat(32)}`,
    `sha256-${'-1'.repeat(32)}`,
    `sha256-${' 1'.repeat(32)}`,
    `sha256-${'+a'.repeat(32)}`,
  ];

  for (const bad of badDigests) {
    // Malformed commit digest field (policyRoot)
    const badCommitImage = buildCustomV5Image({
      objectsPayload,
      eventsPayload,
      commitPayload: canonicalCbor({ ...commit, policyRoot: bad }),
    });
    assert.throws(
      () => mountKnowledgeImageV5(badCommitImage),
      /digest/i,
      `commit policyRoot should reject ${bad}`
    );

    // Malformed commit parents entry
    const badParentImage = buildCustomV5Image({
      objectsPayload,
      eventsPayload,
      commitPayload: canonicalCbor({ ...commit, parents: [bad] }),
    });
    assert.throws(
      () => verifyKnowledgeImageV5(badParentImage),
      /digest/i,
      `commit parents should reject ${bad}`
    );

    // Malformed commit view digest
    const badViewImage = buildCustomV5Image({
      objectsPayload,
      eventsPayload,
      commitPayload: canonicalCbor({ ...commit, views: { lexical: bad } }),
    });
    assert.throws(
      () => verifyKnowledgeImageV5(badViewImage),
      /digest/i,
      `commit views should reject ${bad}`
    );

    // Malformed event digest field (target) with recomputed valid event id & root
    const evt = { ...events[0] };
    delete evt.id;
    evt.target = bad;
    const newEventId = digestDomain('event', canonicalCbor(evt));
    const mutatedEvents = [{ ...evt, id: newEventId }];
    const newEventsPayload = canonicalCbor(mutatedEvents);
    const newCommitPayload = canonicalCbor({
      ...commit,
      eventRoot: digestDomain('event-root', canonicalCbor([newEventId])),
      eventSegmentDigest: digestDomain('segment', newEventsPayload),
    });
    const badEventImage = buildCustomV5Image({
      objectsPayload,
      eventsPayload: newEventsPayload,
      commitPayload: newCommitPayload,
    });
    assert.throws(
      () => mountKnowledgeImageV5(badEventImage),
      /digest/i,
      `event target should reject ${bad}`
    );
  }
});

test('V5 image parser rejects smuggled extra CBOR keys in commit, object, and event maps', () => {
  const base = makeBaseImage();
  const { objectsPayload, eventsPayload, objects, events, commit } =
    extractSegments(base);

  // Extra key in commit map (would cause knowledgeCommitStateV1(img.commit).stateRoot !== img.stateRoot)
  const smuggledCommit = buildCustomV5Image({
    objectsPayload,
    eventsPayload,
    commitPayload: canonicalCbor({ ...commit, smuggled: 'extra-field' }),
  });
  assert.throws(
    () => mountKnowledgeImageV5(smuggledCommit),
    /commit|field|key/i
  );

  // Extra key in object map
  const smuggledObjectsPayload = canonicalCbor(
    objects.map((o, i) => (i === 0 ? { ...o, smuggled: 1 } : o))
  );
  const smuggledObjectImage = buildCustomV5Image({
    objectsPayload: smuggledObjectsPayload,
    eventsPayload,
    commitPayload: canonicalCbor({
      ...commit,
      objectSegmentDigest: digestDomain('segment', smuggledObjectsPayload),
    }),
  });
  assert.throws(
    () => mountKnowledgeImageV5(smuggledObjectImage),
    /object|field|key/i
  );

  // Extra key in event map
  const smuggledEventsPayload = canonicalCbor(
    events.map((e, i) => (i === 0 ? { ...e, smuggled: true } : e))
  );
  const smuggledEventImage = buildCustomV5Image({
    objectsPayload,
    eventsPayload: smuggledEventsPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventSegmentDigest: digestDomain('segment', smuggledEventsPayload),
    }),
  });
  assert.throws(
    () => mountKnowledgeImageV5(smuggledEventImage),
    /event|field|key/i
  );

  // Baseline valid commit round-trips cleanly to identical stateRoot
  assert.equal(knowledgeCommitStateV1(base.commit).stateRoot, base.stateRoot);
});

test('V5 image parser rejects missing CBOR fields even when Object.prototype is polluted', () => {
  const base = makeBaseImage();
  const { objectsPayload, eventsPayload, objects, events, commit } =
    extractSegments(base);

  const commitMissingActor = { ...commit };
  delete commitMissingActor.actor;
  const imgMissingActor = buildCustomV5Image({
    objectsPayload,
    eventsPayload,
    commitPayload: canonicalCbor(commitMissingActor),
  });

  const objMissingKind = { ...objects[0] };
  delete objMissingKind.kind;
  const objsMissingKindPayload = canonicalCbor([objMissingKind]);
  const imgMissingObjKind = buildCustomV5Image({
    objectsPayload: objsMissingKindPayload,
    eventsPayload,
    commitPayload: canonicalCbor({
      ...commit,
      objectRoot: digestDomain(
        'object-root',
        canonicalCbor([objMissingKind.id])
      ),
      objectSegmentDigest: digestDomain('segment', objsMissingKindPayload),
    }),
  });

  const evtMissingKind = { ...events[0] };
  delete evtMissingKind.kind;
  const evtsMissingKindPayload = canonicalCbor([evtMissingKind]);
  const imgMissingEvtKind = buildCustomV5Image({
    objectsPayload,
    eventsPayload: evtsMissingKindPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventRoot: digestDomain('event-root', canonicalCbor([evtMissingKind.id])),
      eventSegmentDigest: digestDomain('segment', evtsMissingKindPayload),
    }),
  });

  try {
    Object.defineProperty(Object.prototype, 'actor', {
      value: 'polluted-actor',
      configurable: true,
      writable: true,
    });
    assert.throws(
      () => mountKnowledgeImageV5(imgMissingActor),
      /commit|field|key/i
    );
  } finally {
    delete Object.prototype.actor;
  }

  try {
    Object.defineProperty(Object.prototype, 'kind', {
      value: objects[0].kind,
      configurable: true,
      writable: true,
    });
    assert.throws(
      () => mountKnowledgeImageV5(imgMissingObjKind),
      /object|field|key/i
    );
  } finally {
    delete Object.prototype.kind;
  }

  try {
    Object.defineProperty(Object.prototype, 'kind', {
      value: events[0].kind,
      configurable: true,
      writable: true,
    });
    assert.throws(
      () => mountKnowledgeImageV5(imgMissingEvtKind),
      /event|field|key/i
    );
  } finally {
    delete Object.prototype.kind;
  }
});

test('V5 image parser rejects invalid/uppercase object kinds, empty event kinds, and duplicate event parents', () => {
  const base = makeBaseImage();
  const { objectsPayload, eventsPayload, events, commit } =
    extractSegments(base);

  // Uppercase object kind 'CHUNK' (could bypass lowercase policy deny rules)
  for (const badKind of ['CHUNK', 'unknown-kind', '']) {
    const objBody = {
      kind: badKind,
      bytes: encoder.encode('secret'),
      meta: {},
    };
    const id = digestDomain('object', canonicalCbor(objBody));
    const badObjPayload = canonicalCbor([{ id, ...objBody }]);
    const badObjImg = buildCustomV5Image({
      objectsPayload: badObjPayload,
      eventsPayload,
      commitPayload: canonicalCbor({
        ...commit,
        objectRoot: digestDomain('object-root', canonicalCbor([id])),
        objectSegmentDigest: digestDomain('segment', badObjPayload),
      }),
    });
    assert.throws(
      () => mountKnowledgeImageV5(badObjImg),
      /kind/i,
      `mount should reject object kind ${JSON.stringify(badKind)}`
    );
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [
            { kind: badKind, bytes: encoder.encode('secret'), meta: {} },
          ],
        }),
      /kind/i,
      `create should reject object kind ${JSON.stringify(badKind)}`
    );
  }

  // Empty event kind
  const emptyKindEvt = { ...events[0] };
  delete emptyKindEvt.id;
  emptyKindEvt.kind = '';
  const emptyKindId = digestDomain('event', canonicalCbor(emptyKindEvt));
  const emptyKindPayload = canonicalCbor([
    { ...emptyKindEvt, id: emptyKindId },
  ]);
  const emptyKindImg = buildCustomV5Image({
    objectsPayload,
    eventsPayload: emptyKindPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventRoot: digestDomain('event-root', canonicalCbor([emptyKindId])),
      eventSegmentDigest: digestDomain('segment', emptyKindPayload),
    }),
  });
  assert.throws(() => mountKnowledgeImageV5(emptyKindImg), /event/i);

  // Duplicate parents in event
  const dupParent = `sha256-${'3'.repeat(64)}`;
  const dupParentEvt = { ...events[0] };
  delete dupParentEvt.id;
  dupParentEvt.parents = [dupParent, dupParent];
  const dupParentId = digestDomain('event', canonicalCbor(dupParentEvt));
  const dupParentPayload = canonicalCbor([
    { ...dupParentEvt, id: dupParentId },
  ]);
  const dupParentImg = buildCustomV5Image({
    objectsPayload,
    eventsPayload: dupParentPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventRoot: digestDomain('event-root', canonicalCbor([dupParentId])),
      eventSegmentDigest: digestDomain('segment', dupParentPayload),
    }),
  });
  assert.throws(() => mountKnowledgeImageV5(dupParentImg), /event|parent/i);
});

test('V5 image parser enforces strictly sorted unique object IDs and event IDs (KIP-0002)', () => {
  const base = makeBaseImage();
  const { objectsPayload, eventsPayload, objects, events, commit } =
    extractSegments(base);
  assert.equal(objects.length, 2);
  assert.equal(events.length, 2);

  // Duplicate object IDs
  const dupObjPayload = canonicalCbor([objects[0], objects[0]]);
  const dupObjImg = buildCustomV5Image({
    objectsPayload: dupObjPayload,
    eventsPayload,
    commitPayload: canonicalCbor({
      ...commit,
      objectRoot: digestDomain(
        'object-root',
        canonicalCbor([objects[0].id, objects[0].id])
      ),
      objectSegmentDigest: digestDomain('segment', dupObjPayload),
    }),
  });
  assert.throws(
    () => mountKnowledgeImageV5(dupObjImg),
    /sorted|duplicate|unique/i
  );

  // Unsorted object IDs
  const unsortedObjPayload = canonicalCbor([objects[1], objects[0]]);
  const unsortedObjImg = buildCustomV5Image({
    objectsPayload: unsortedObjPayload,
    eventsPayload,
    commitPayload: canonicalCbor({
      ...commit,
      objectRoot: digestDomain(
        'object-root',
        canonicalCbor([objects[1].id, objects[0].id])
      ),
      objectSegmentDigest: digestDomain('segment', unsortedObjPayload),
    }),
  });
  assert.throws(() => mountKnowledgeImageV5(unsortedObjImg), /sorted|order/i);

  // Duplicate event IDs
  const dupEvtPayload = canonicalCbor([events[0], events[0]]);
  const dupEvtImg = buildCustomV5Image({
    objectsPayload,
    eventsPayload: dupEvtPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventRoot: digestDomain(
        'event-root',
        canonicalCbor([events[0].id, events[0].id])
      ),
      eventSegmentDigest: digestDomain('segment', dupEvtPayload),
    }),
  });
  assert.throws(
    () => mountKnowledgeImageV5(dupEvtImg),
    /sorted|duplicate|unique/i
  );

  // Unsorted event IDs
  const unsortedEvtPayload = canonicalCbor([events[1], events[0]]);
  const unsortedEvtImg = buildCustomV5Image({
    objectsPayload,
    eventsPayload: unsortedEvtPayload,
    commitPayload: canonicalCbor({
      ...commit,
      eventRoot: digestDomain(
        'event-root',
        canonicalCbor([events[1].id, events[0].id])
      ),
      eventSegmentDigest: digestDomain('segment', unsortedEvtPayload),
    }),
  });
  assert.throws(() => mountKnowledgeImageV5(unsortedEvtImg), /sorted|order/i);
});

test('stateRoot() and V5 byte snapshots resist prototype pollution and shadowed Uint8Array hijacks', () => {
  const valid = makeBaseImage();
  const corrupted = valid.bytes.slice();
  corrupted[corrupted.length - 1] ^= 0xff;
  const forgedRoot = `sha256-${'f'.repeat(64)}`;

  // 1. Prototype pollution on Object.prototype.stateRoot must not bypass verification
  try {
    Object.defineProperty(Object.prototype, 'stateRoot', {
      value: forgedRoot,
      configurable: true,
      writable: true,
    });
    assert.throws(() => stateRoot(corrupted));
    assert.equal(stateRoot(valid.bytes), valid.stateRoot);
  } finally {
    delete Object.prototype.stateRoot;
  }

  // 2. Own stateRoot attached to a Uint8Array must not bypass verification; malformed stateRoot object must fail
  const taggedBytes = corrupted.slice();
  Object.defineProperty(taggedBytes, 'stateRoot', { value: forgedRoot });
  assert.throws(() => stateRoot(taggedBytes));
  assert.throws(() => stateRoot({ stateRoot: 'not-a-digest' }));
  assert.equal(stateRoot(valid), valid.stateRoot);

  // 3. Shadowed .slice returning tampered bytes must not poison mounted bytes
  const sliceHijackValid = valid.bytes.slice();
  Object.defineProperty(sliceHijackValid, 'slice', {
    value: () => corrupted.slice(),
  });
  const mounted = mountKnowledgeImageV5(sliceHijackValid);
  assert.deepEqual([...mounted.bytes], [...valid.bytes]);
  assert.equal(
    verifyKnowledgeImageV5(mounted.bytes).stateRoot,
    valid.stateRoot
  );

  // 4. Shadowed .slice returning valid bytes on a corrupted Uint8Array must fail closed
  const sliceHijackCorrupt = corrupted.slice();
  Object.defineProperty(sliceHijackCorrupt, 'slice', {
    value: (start, end) => valid.bytes.slice(start, end),
  });
  assert.throws(() => mountKnowledgeImageV5(sliceHijackCorrupt));
  assert.throws(() => verifyKnowledgeImageV5(sliceHijackCorrupt));
  assert.throws(() => openKnowledgeImageV5(sliceHijackCorrupt));
  assert.throws(() => inspectKnowledgeImageV5(sliceHijackCorrupt));
  assert.throws(() => compressKnowledgeImageV5(sliceHijackCorrupt));

  // 5. Shadowed .slice on magic check & shadowed .length & non-byte inputs
  const fakeMagic = new Uint8Array(32);
  Object.defineProperty(fakeMagic, 'slice', {
    value: () => valid.bytes.slice(0, 8),
  });
  assert.equal(isKnowledgeImageV5(fakeMagic), false);

  const lengthHijack = valid.bytes.slice();
  Object.defineProperty(lengthHijack, 'length', { value: 4 });
  assert.equal(isKnowledgeImageV5(lengthHijack), false);
  assert.throws(() => verifyKnowledgeImageV5(lengthHijack), TypeError);
  assert.throws(() => mountKnowledgeImageV5(lengthHijack), TypeError);
  assert.throws(() => openKnowledgeImageV5(lengthHijack), TypeError);

  const protoLengthHijack = valid.bytes.slice();
  Object.setPrototypeOf(
    protoLengthHijack,
    Object.create(Uint8Array.prototype, { length: { value: 4 } })
  );
  assert.equal(isKnowledgeImageV5(protoLengthHijack), false);
  assert.throws(() => verifyKnowledgeImageV5(protoLengthHijack), TypeError);

  for (const badInput of [
    null,
    undefined,
    128,
    'KNLOV5\0\0',
    { length: 512 },
  ]) {
    assert.throws(() => mountKnowledgeImageV5(badInput));
    assert.equal(isKnowledgeImageV5(badInput), false);
  }
});

test('knowledgePolicyRootV5 rejects malformed/polluted policies and avoids NUL sort collisions', () => {
  // NUL-byte boundary collision between principal and kind must remain canonical regardless of input order
  const ruleA = {
    effect: 'allow',
    action: 'query',
    principal: 'alice\0x',
    kind: 'y',
  };
  const ruleB = {
    effect: 'allow',
    action: 'query',
    principal: 'alice',
    kind: 'x\0y',
  };
  const rootAB = knowledgePolicyRootV5({
    version: 1,
    default: 'deny',
    rules: [ruleA, ruleB],
  });
  const rootBA = knowledgePolicyRootV5({
    version: 1,
    default: 'deny',
    rules: [ruleB, ruleA],
  });
  assert.equal(rootAB, rootBA);

  // Malformed policy & rules inputs must fail closed cleanly
  for (const badPolicy of [
    null,
    undefined,
    'deny',
    { version: 1, default: 'deny', rules: null },
    { version: 1, default: 'deny', rules: 'not-an-array' },
    { version: 1, default: 'deny', rules: [null] },
  ]) {
    assert.throws(() => knowledgePolicyRootV5(badPolicy), /policy/i);
  }

  // Prototype pollution must not supply missing policy or rule fields
  try {
    Object.defineProperty(Object.prototype, 'default', {
      value: 'allow',
      configurable: true,
      writable: true,
    });
    assert.throws(() => knowledgePolicyRootV5({ version: 1 }), /policy/i);
  } finally {
    delete Object.prototype.default;
  }

  try {
    Object.defineProperty(Object.prototype, 'effect', {
      value: 'allow',
      configurable: true,
      writable: true,
    });
    assert.throws(
      () =>
        knowledgePolicyRootV5({
          version: 1,
          default: 'deny',
          rules: [{ action: 'query' }],
        }),
      /policy/i
    );
  } finally {
    delete Object.prototype.effect;
  }
});

test('Ed25519 verifiers reject negative now, -0, NaN/float now, and -0 key timestamps (blocking revokedAt=0 bypass)', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );

  // 1. Authority envelope with negative window against key revoked at epoch 0
  const negAuthEnvelope = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: -10,
    expiresAt: 100,
    algorithm: 'Ed25519',
    keyId: 'root-revoked-0',
    delegations: [],
    signature: new Uint8Array(),
  };
  negAuthEnvelope.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(negAuthEnvelope)
    )
  );
  const revokedAtZeroKeyring = {
    keys: [
      { principal: 'root', keyId: 'root-revoked-0', publicKey, revokedAt: 0 },
    ],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        negAuthEnvelope,
        revokedAtZeroKeyring,
        -1,
        webcrypto
      ),
    /time|now|window/i
  );

  // 2. Run authority envelope with negative now against key revoked at epoch 0
  const run = createKnowledgeRunV1({
    agentId: 'alice',
    imageStateRoot: image.stateRoot,
    input: { task: 'run' },
    createdAt: 1,
  });
  const unsignedNegRunEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: image.stateRoot,
    issuedAt: -10,
    expiresAt: 100,
    algorithm: 'Ed25519',
    keyId: 'root-revoked-0',
    signature: new Uint8Array(),
  };
  await assert.rejects(
    () =>
      signKnowledgeRunAuthorityWithEd25519(
        unsignedNegRunEnv,
        pair.privateKey,
        webcrypto
      ),
    /window/i
  );
  const negRunEnv = {
    ...unsignedNegRunEnv,
    signature: new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        runAuthorityPayloadV1(unsignedNegRunEnv)
      )
    ),
  };
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityWithEd25519(
        run,
        negRunEnv,
        revokedAtZeroKeyring,
        -1,
        webcrypto
      ),
    /time|now|window/i
  );

  // 3. Sync request with negative now against key revoked at epoch 0
  const summary = createKnowledgeSyncSummaryV1(image);
  const unsignedNegSyncReq = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'root',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'root-revoked-0',
    nonce: new Uint8Array([1, 2, 3, 4]),
    issuedAt: -10,
    expiresAt: 100,
  });
  await assert.rejects(
    () =>
      signKnowledgeSyncRequestWithEd25519(
        unsignedNegSyncReq,
        pair.privateKey,
        webcrypto
      ),
    /window/i
  );
  const negSyncReq = {
    ...unsignedNegSyncReq,
    signature: new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        syncRequestPayloadV1(unsignedNegSyncReq)
      )
    ),
  };
  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestWithEd25519(
        negSyncReq,
        revokedAtZeroKeyring,
        -1,
        webcrypto
      ),
    /time|now|window/i
  );

  // 4. -0 in now and -0 in key timestamps must fail closed across authority and exchange
  const validAuthEnv = {
    ...negAuthEnvelope,
    issuedAt: 0,
    expiresAt: 100,
    keyId: 'root-0',
    signature: new Uint8Array(),
  };
  validAuthEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(validAuthEnv)
    )
  );
  const epochZeroKeyring = {
    keys: [
      {
        principal: 'root',
        keyId: 'root-0',
        publicKey,
        notBefore: 0,
        revokedAt: 1,
      },
    ],
  };
  // Positive control: +0 is valid when notBefore=0 and revokedAt=1
  const verifiedZero = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    validAuthEnv,
    epochZeroKeyring,
    0,
    webcrypto
  );
  assert.equal(verifiedZero.valid, true);

  for (const badNow of [-0, -1, Number.NaN, Number.POSITIVE_INFINITY, 0.5]) {
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          validAuthEnv,
          epochZeroKeyring,
          badNow,
          webcrypto
        ),
      /time|now|window/i
    );
  }

  for (const field of ['notBefore', 'notAfter', 'revokedAt']) {
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          validAuthEnv,
          {
            keys: [
              {
                principal: 'root',
                keyId: 'root-0',
                publicKey,
                [field]: -0,
              },
            ],
          },
          0,
          webcrypto
        ),
      new RegExp(`keyring ${field} is malformed`)
    );
  }

  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-0',
      nonce: new Uint8Array([9, 8, 7, 6]),
      issuedAt: 0,
      expiresAt: 100,
    }),
    pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        epochZeroKeyring,
        -0,
        webcrypto,
        'alice'
      ),
    /time|now|window/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        {
          keys: [
            { principal: 'root', keyId: 'root-0', publicKey, notBefore: -0 },
          ],
        },
        0,
        webcrypto,
        'alice'
      ),
    /keyring notBefore is malformed/
  );
});

test('Ed25519 key rotation adapters reject non-32-byte target public keys, invalid algorithm, and invalid now', async () => {
  const issuer = await generateEd25519KeyPair();
  const next = await generateEd25519KeyPair();
  const keyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-old',
        algorithm: 'Ed25519',
        publicKey: issuer.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };

  for (const badPub of [new Uint8Array(16), new Uint8Array(64)]) {
    const unsignedBad = {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      previousKeyId: 'root-old',
      keyId: 'root-bad',
      algorithm: 'Ed25519',
      publicKey: badPub,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    };
    await assert.rejects(
      () =>
        signKnowledgeKeyRotationWithEd25519(
          unsignedBad,
          issuer.pair.privateKey,
          webcrypto
        ),
      /public key|32/i
    );

    // Manually sign a malformed 16-byte/64-byte rotation record to test verify & apply independently
    const rawPayload = canonicalCbor({
      algorithm: unsignedBad.algorithm,
      expiresAt: unsignedBad.expiresAt,
      issuedAt: unsignedBad.issuedAt,
      issuer: unsignedBad.issuer,
      issuerKeyId: unsignedBad.issuerKeyId,
      keyId: unsignedBad.keyId,
      kind: unsignedBad.kind,
      notBefore: unsignedBad.notBefore,
      previousKeyId: unsignedBad.previousKeyId,
      principal: unsignedBad.principal,
      publicKey: unsignedBad.publicKey,
      version: unsignedBad.version,
    });
    const forgedSig = new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        issuer.pair.privateKey,
        rawPayload
      )
    );
    const badRecord = { ...unsignedBad, signature: forgedSig };
    await assert.rejects(
      () =>
        verifyKnowledgeKeyRotationWithEd25519(
          keyring,
          badRecord,
          150,
          webcrypto
        ),
      /public key|32/i
    );
    await assert.rejects(
      () =>
        applyKnowledgeKeyRotationWithEd25519(
          keyring,
          badRecord,
          150,
          webcrypto
        ),
      /public key|32/i
    );
  }

  // Shadowed .length on target publicKey must also fail closed
  const shadowedPub = new Uint8Array(16);
  Object.defineProperty(shadowedPub, 'length', { value: 32 });
  await assert.rejects(
    () =>
      signKnowledgeKeyRotationWithEd25519(
        {
          version: 1,
          kind: 'key-rotation',
          issuer: 'root',
          issuerKeyId: 'root-old',
          principal: 'root',
          keyId: 'root-shadow',
          algorithm: 'Ed25519',
          publicKey: shadowedPub,
          notBefore: 100,
          issuedAt: 100,
          expiresAt: 500,
        },
        issuer.pair.privateKey,
        webcrypto
      ),
    /public key|32/i
  );

  // Valid 32-byte rotation succeeds at valid now, rejects -0
  const validRecord = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-old',
      principal: 'root',
      previousKeyId: 'root-old',
      keyId: 'root-2027',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 0,
      issuedAt: 0,
      expiresAt: 500,
    },
    issuer.pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        keyring,
        validRecord,
        -0,
        webcrypto
      ),
    /time|now|window/i
  );
  const rotated = await applyKnowledgeKeyRotationWithEd25519(
    keyring,
    validRecord,
    0,
    webcrypto
  );
  assert.equal(rotated.sequence, 1);
});

test('Ed25519 adapters reject non-canonical keyringRoot, prototype pollution, and shadowed Uint8Array hijacks', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const attacker = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );

  // 1. Non-canonical keyringRoot accepted when matching on both envelope/offer and keyring
  for (const badRoot of [
    `sha256-${'A'.repeat(64)}`,
    `sha256-${'0!'.repeat(32)}`,
    `sha256-${'-1'.repeat(32)}`,
  ]) {
    const badRootEnv = {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot: authorization.authorizationRoot,
      keyringRoot: badRoot,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      delegations: [],
      signature: new Uint8Array(),
    };
    badRootEnv.signature = new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        authorityEnvelopePayloadV1(badRootEnv)
      )
    );
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          badRootEnv,
          {
            keyringRoot: badRoot,
            keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
          },
          150,
          webcrypto
        ),
      /keyringRoot|digest/i
    );

    const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
    const unsignedBadRootOffer = createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      keyringRoot: badRoot,
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    });
    await assert.rejects(
      () =>
        signKnowledgeExchangeOfferWithEd25519(
          unsignedBadRootOffer,
          pair.privateKey,
          webcrypto
        ),
      /keyringRoot|digest/i
    );
    const badRootOffer = {
      ...unsignedBadRootOffer,
      signature: new Uint8Array(
        await webcrypto.subtle.sign(
          { name: 'Ed25519' },
          pair.privateKey,
          exchangeOfferPayloadV1(unsignedBadRootOffer)
        )
      ),
    };
    await assert.rejects(
      () =>
        verifyKnowledgeExchangeOfferWithEd25519(
          badRootOffer,
          {
            keyringRoot: badRoot,
            keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
          },
          150,
          webcrypto,
          'alice'
        ),
      /keyringRoot|digest/i
    );
  }

  // 2. Object.prototype pollution on keyringRoot and keyId must not hijack verification
  const unpinnedEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  unpinnedEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(unpinnedEnv)
    )
  );
  const forgedKeyringRoot = `sha256-${'9'.repeat(64)}`;
  const forgedRootEnv = {
    ...unpinnedEnv,
    keyringRoot: forgedKeyringRoot,
    signature: new Uint8Array(),
  };
  forgedRootEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(forgedRootEnv)
    )
  );
  try {
    Object.defineProperty(Object.prototype, 'keyringRoot', {
      value: forgedKeyringRoot,
      configurable: true,
      writable: true,
    });
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          forgedRootEnv,
          { keys: [{ principal: 'root', keyId: 'root-2026', publicKey }] },
          150,
          webcrypto
        ),
      /keyring root mismatch/i
    );
  } finally {
    delete Object.prototype.keyringRoot;
  }

  try {
    Object.defineProperty(Object.prototype, 'keyId', {
      value: 'root-2026',
      configurable: true,
      writable: true,
    });
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          unpinnedEnv,
          { keys: [{ principal: 'root', publicKey }] },
          150,
          webcrypto
        ),
      /signature verification failed/i
    );
  } finally {
    delete Object.prototype.keyId;
  }

  // 3. Shadowed .slice / .length on publicKey and signature must not substitute keys or forge verification
  const attackerEnv = {
    ...unpinnedEnv,
    signature: new Uint8Array(),
  };
  attackerEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      attacker.pair.privateKey,
      authorityEnvelopePayloadV1(attackerEnv)
    )
  );
  const hijackedPub = publicKey.slice();
  Object.defineProperty(hijackedPub, 'slice', {
    value: () => attacker.publicKey.slice(),
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        attackerEnv,
        {
          keys: [
            { principal: 'root', keyId: 'root-2026', publicKey: hijackedPub },
          ],
        },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );

  const hijackedSig = new Uint8Array(64);
  Object.defineProperty(hijackedSig, 'slice', {
    value: () => unpinnedEnv.signature.slice(),
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        { ...unpinnedEnv, signature: hijackedSig },
        { keys: [{ principal: 'root', keyId: 'root-2026', publicKey }] },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );

  // 4. Positive control: legitimate non-zero byteOffset subarray view of publicKey works cleanly
  const padded = new Uint8Array(64);
  padded.set(publicKey, 16);
  const pubSubarray = padded.subarray(16, 48);
  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([4, 5, 6, 7]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const replayCache = new KnowledgeSyncReplayCacheV1();
  const accepted = await acceptKnowledgeExchangeTransferWithEd25519(
    offer,
    image.bytes,
    {
      keys: [{ principal: 'root', keyId: 'root-2026', publicKey: pubSubarray }],
    },
    replayCache,
    150,
    webcrypto,
    'alice'
  );
  assert.equal(accepted.stateRoot, image.stateRoot);
});

test('acceptKnowledgeExchangeTransferWithEd25519 blocks shadowed imageBytes.length SHA-256/size bypasses and accepts cross-realm bytes', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const image = makeBaseImage();
  const paddedFull = new Uint8Array(image.bytes.length + 4);
  paddedFull.set(image.bytes);
  const paddedOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: sha256Hex(paddedFull),
      stateRoot: image.stateRoot,
      sizeBytes: paddedFull.length,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );

  // Larger shadowed .length on imageBytes previously fooled sha256Hex + sizeBytes while mount mounted unpadded bytes
  const forgedLargerLength = image.bytes.slice();
  Object.defineProperty(forgedLargerLength, 'length', {
    value: paddedFull.length,
  });
  const cache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      acceptKnowledgeExchangeTransferWithEd25519(
        paddedOffer,
        forgedLargerLength,
        { keys: [{ principal: 'root', keyId: 'root-2026', publicKey }] },
        cache,
        150,
        webcrypto,
        'alice'
      ),
    /artifact|bytes|size|digest/i
  );
  assert.equal(cache.size, 0);

  // Positive control: cross-realm Uint8Array imageBytes & publicKey work cleanly
  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const realOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([5, 6, 7, 8]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const crossRealmBytes = vm.runInNewContext('Uint8Array.from(arr)', {
    arr: [...image.bytes],
  });
  const crossRealmPub = vm.runInNewContext('Uint8Array.from(arr)', {
    arr: [...publicKey],
  });
  const accepted = await acceptKnowledgeExchangeTransferWithEd25519(
    realOffer,
    crossRealmBytes,
    {
      keys: [
        { principal: 'root', keyId: 'root-2026', publicKey: crossRealmPub },
      ],
    },
    cache,
    150,
    webcrypto,
    'alice'
  );
  assert.equal(accepted.stateRoot, image.stateRoot);
});

test('Ed25519 verifiers reject shadowed signature.length forged-root attacks across authority, delegations, run authority, key rotation, and sync', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const next = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );
  const keyring = {
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  };

  // 1. Authority envelope with shadowed signature.length = 1
  const delegation = {
    version: 1,
    delegator: 'root',
    delegatee: 'alice',
    action: 'query',
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    signature: new Uint8Array(),
  };
  delegation.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      delegationPayloadV1(delegation)
    )
  );
  const authEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [delegation],
    signature: new Uint8Array(),
  };
  authEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(authEnv)
    )
  );

  const zeroSliceAuthSig = new Uint8Array(64);
  Object.defineProperty(zeroSliceAuthSig, 'slice', {
    value: () => authEnv.signature.slice(),
  });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        { ...authEnv, signature: zeroSliceAuthSig },
        keyring,
        150,
        webcrypto
      ),
    /signature/i
  );

  const shadowedAuthSig = authEnv.signature.slice();
  Object.defineProperty(shadowedAuthSig, 'length', { value: 1 });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        { ...authEnv, signature: shadowedAuthSig },
        keyring,
        150,
        webcrypto
      ),
    /signature/i
  );

  const shadowedDelegSig = delegation.signature.slice();
  Object.defineProperty(shadowedDelegSig, 'length', { value: 1 });
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        {
          ...authEnv,
          delegations: [{ ...delegation, signature: shadowedDelegSig }],
        },
        keyring,
        150,
        webcrypto
      ),
    /signature/i
  );

  // 2. Run authority with shadowed signature.length = 1
  const run = createKnowledgeRunV1({
    agentId: 'alice',
    imageStateRoot: image.stateRoot,
    input: { task: 'run' },
    createdAt: 1,
  });
  const runEnv = await signKnowledgeRunAuthorityWithEd25519(
    {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      runId: run.runId,
      runRoot: run.runRoot,
      imageStateRoot: image.stateRoot,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      signature: new Uint8Array(),
    },
    pair.privateKey,
    webcrypto
  );
  const shadowedRunSig = runEnv.signature.slice();
  Object.defineProperty(shadowedRunSig, 'length', { value: 1 });
  await assert.rejects(
    () =>
      verifyKnowledgeRunAuthorityWithEd25519(
        run,
        { ...runEnv, signature: shadowedRunSig },
        keyring,
        150,
        webcrypto
      ),
    /signature/i
  );

  // 3. Key rotation with shadowed signature.length = 1
  const rotKeyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-2026',
        algorithm: 'Ed25519',
        publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const rotRecord = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-2026',
      principal: 'root',
      previousKeyId: 'root-2026',
      keyId: 'root-2027',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    pair.privateKey,
    webcrypto
  );
  const shadowedRotSig = rotRecord.signature.slice();
  Object.defineProperty(shadowedRotSig, 'length', { value: 1 });
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        rotKeyring,
        { ...rotRecord, signature: shadowedRotSig },
        150,
        webcrypto
      ),
    /signature/i
  );
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationWithEd25519(
        rotKeyring,
        { ...rotRecord, signature: shadowedRotSig },
        150,
        webcrypto
      ),
    /signature/i
  );
});

test('Ed25519 verifiers resist TOCTOU getters, sparse-array prototype forgery, non-string keyringRoot, and cross-algorithm key confusion', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const attacker = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );

  const makeSignedEnv = async (signingKey, overrides = {}) => {
    const env = {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot: authorization.authorizationRoot,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      delegations: [],
      signature: new Uint8Array(),
      ...overrides,
    };
    env.signature = new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        signingKey,
        authorityEnvelopePayloadV1(env)
      )
    );
    return env;
  };

  // 1. TOCTOU getter on keyring.keyringRoot returning non-canonical digest on read #1 and undefined on read #2
  const badUpperRoot = `sha256-${'A'.repeat(64)}`;
  const badRootEnv = await makeSignedEnv(pair.privateKey, {
    keyringRoot: badUpperRoot,
  });
  let rootReads = 0;
  const toctouKeyring = {
    get keyringRoot() {
      rootReads += 1;
      return rootReads === 1 ? badUpperRoot : undefined;
    },
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        badRootEnv,
        toctouKeyring,
        150,
        webcrypto
      ),
    /keyringRoot is malformed/i
  );
  assert.equal(rootReads, 1);

  // 2. Non-string keyringRoot values (null, 123, {}) must fail closed (both unmatched and matched)
  const goodEnv = await makeSignedEnv(pair.privateKey);
  for (const badNonStringRoot of [null, 123, {}]) {
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          goodEnv,
          {
            keyringRoot: badNonStringRoot,
            keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
          },
          150,
          webcrypto
        ),
      /keyring root mismatch|keyringRoot is malformed/i
    );
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          { ...goodEnv, keyringRoot: badNonStringRoot },
          {
            keyringRoot: badNonStringRoot,
            keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
          },
          150,
          webcrypto
        ),
      /keyringRoot is malformed/i
    );
  }

  // 3. TOCTOU getter on key.revokedAt returning valid revoked timestamp on read #1 and NaN on read #2
  let revokedReads = 0;
  const toctouRevokedKey = {
    principal: 'root',
    keyId: 'root-2026',
    publicKey,
    get revokedAt() {
      revokedReads += 1;
      return revokedReads === 1 ? 50 : Number.NaN;
    },
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        goodEnv,
        { keys: [toctouRevokedKey] },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
  assert.equal(revokedReads, 1);

  // 4. Sparse keyring.keys array + Object.prototype[0] forgery must fail closed
  const attackerEnv = await makeSignedEnv(attacker.pair.privateKey);
  try {
    Object.defineProperty(Object.prototype, '0', {
      value: {
        principal: 'root',
        keyId: 'root-2026',
        algorithm: 'Ed25519',
        publicKey: attacker.publicKey,
      },
      configurable: true,
      writable: true,
    });
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          attackerEnv,
          { keys: new Array(1) },
          150,
          webcrypto
        ),
      /signature verification failed/i
    );
  } finally {
    delete Object.prototype['0'];
  }

  // 5. Cross-algorithm key confusion (HMAC-SHA256 32-byte key must not be used as Ed25519)
  const noKeyIdEnv = await makeSignedEnv(pair.privateKey, { keyId: undefined });
  const hmacKeyring = {
    keys: [
      {
        principal: 'root',
        keyId: 'root-2026',
        algorithm: 'HMAC-SHA256',
        publicKey,
      },
    ],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        goodEnv,
        hmacKeyring,
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        noKeyIdEnv,
        hmacKeyring,
        150,
        webcrypto
      ),
    /signature verification failed/i
  );

  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  await assert.rejects(
    () =>
      verifyKnowledgeExchangeOfferWithEd25519(
        offer,
        hmacKeyring,
        150,
        webcrypto,
        'alice'
      ),
    /signature verification failed/i
  );
});

test('stateRoot() and V5 image APIs block cross-realm/DataView bypasses while accepting valid cross-realm buffers', () => {
  const valid = makeBaseImage();
  const forgedRoot = `sha256-${'f'.repeat(64)}`;

  const crossCorrupt = vm.runInNewContext('new Uint8Array(300)');
  Object.defineProperty(crossCorrupt, 'stateRoot', { value: forgedRoot });
  assert.throws(() => stateRoot(crossCorrupt));

  const crossABCorrupt = vm.runInNewContext('new ArrayBuffer(300)');
  Object.defineProperty(crossABCorrupt, 'stateRoot', { value: forgedRoot });
  assert.throws(() => stateRoot(crossABCorrupt));

  const dataViewCorrupt = new DataView(new ArrayBuffer(16));
  Object.defineProperty(dataViewCorrupt, 'stateRoot', { value: forgedRoot });
  assert.throws(() => stateRoot(dataViewCorrupt));

  const arrayCorrupt = [];
  Object.defineProperty(arrayCorrupt, 'stateRoot', { value: forgedRoot });
  assert.throws(() => stateRoot(arrayCorrupt));

  // Valid cross-realm Uint8Array & ArrayBuffer round-trip cleanly
  const crossValidU8 = vm.runInNewContext('Uint8Array.from(arr)', {
    arr: [...valid.bytes],
  });
  assert.equal(isKnowledgeImageV5(crossValidU8), true);
  assert.equal(stateRoot(crossValidU8), valid.stateRoot);
  assert.equal(mountKnowledgeImageV5(crossValidU8).stateRoot, valid.stateRoot);

  const crossValidAB = vm.runInNewContext('Uint8Array.from(arr).buffer', {
    arr: [...valid.bytes],
  });
  assert.equal(isKnowledgeImageV5(crossValidAB), true);
  assert.equal(stateRoot(crossValidAB), valid.stateRoot);
  assert.equal(verifyKnowledgeImageV5(crossValidAB).stateRoot, valid.stateRoot);
});

test('createKnowledgeImageV5, knowledgePolicyRootV5, and compressKnowledgeImageV5 resist prototype pollution, sparse arrays, and getter TOCTOU', () => {
  const denyRoot = knowledgePolicyRootV5({ version: 1, default: 'deny' });
  const allowRoot = knowledgePolicyRootV5({ version: 1, default: 'allow' });

  // 1. Object.prototype.policy must not downgrade default-deny images to default-allow
  try {
    Object.defineProperty(Object.prototype, 'policy', {
      value: { version: 1, default: 'allow' },
      configurable: true,
      writable: true,
    });
    const created = createKnowledgeImageV5({ objects: [] });
    assert.equal(created.commit.policyRoot, denyRoot);
  } finally {
    delete Object.prototype.policy;
  }

  // 2. knowledgePolicyRootV5 must snapshot policy.default and rule fields once (no getter TOCTOU)
  let defaultReads = 0;
  const toctouPolicy = {
    version: 1,
    get default() {
      defaultReads += 1;
      return defaultReads === 1 ? 'allow' : 'EVIL_UNVALIDATED';
    },
  };
  assert.equal(knowledgePolicyRootV5(toctouPolicy), allowRoot);
  assert.equal(defaultReads, 1);

  // 3. Sparse rules array must not inherit Object.prototype[0]
  try {
    Object.defineProperty(Object.prototype, '0', {
      value: { effect: 'allow', action: 'query' },
      configurable: true,
      writable: true,
    });
    assert.throws(
      () =>
        knowledgePolicyRootV5({
          version: 1,
          default: 'deny',
          rules: new Array(1),
        }),
      /policy/i
    );
  } finally {
    delete Object.prototype['0'];
  }

  // 4. Object.prototype.mode must not break compressKnowledgeImageV5 default options
  const base = makeBaseImage();
  try {
    Object.defineProperty(Object.prototype, 'mode', {
      value: 'invalid-polluted-mode',
      configurable: true,
      writable: true,
    });
    assert.equal(
      compressKnowledgeImageV5(base.bytes).stateRoot,
      base.stateRoot
    );
  } finally {
    delete Object.prototype.mode;
  }
});

test('compressKnowledgeImageV5 preserves unknown optional segment schema and never promotes an invalid superblock slot (KIP-0027)', () => {
  const ordinary = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      {
        kind: 'metadata',
        bytes: encoder.encode('hello'),
        meta: { version: 1 },
      },
    ],
  });

  // 1. Unknown optional segment with schema = 2 must preserve schema = 2 verbatim
  const optPayload = encoder.encode('future-schema-v2');
  const optSeg = encodeSegmentRaw(128, optPayload, 2, 0);
  const extended = new Uint8Array(ordinary.bytes.length + optSeg.length);
  extended.set(ordinary.bytes);
  extended.set(optSeg, ordinary.bytes.length);
  const compressedExtended = compressKnowledgeImageV5(extended);
  const seg128 = compressedExtended.segments.find((s) => s.kind === 128);
  assert.ok(seg128);
  assert.equal(seg128.schema, 2);
  assert.deepEqual(
    compressedExtended.bytes.slice(
      seg128.offset + 48,
      seg128.offset + seg128.length
    ),
    optPayload
  );

  // 2. Stale/invalid higher-generation superblock pointing at the post-compression commitOffset must NOT become active
  const preview = compressKnowledgeImageV5(ordinary.bytes);
  const relocatedCommit = preview.segments.find((s) => s.kind === 3);
  const origCommit = ordinary.segments.find((s) => s.kind === 3);
  assert.notEqual(relocatedCommit.offset, origCommit.offset);

  const torn = ordinary.bytes.slice();
  torn.set(
    encodeSuperblockRaw(
      2n,
      relocatedCommit.offset,
      relocatedCommit.length,
      ordinary.commitDigest,
      ordinary.stateRoot
    ),
    144
  );
  assert.equal(mountKnowledgeImageV5(torn).activeSuperblock, 'A');
  const compressedTorn = compressKnowledgeImageV5(torn);
  assert.equal(compressedTorn.activeSuperblock, 'A');
  assert.equal(compressedTorn.stateRoot, ordinary.stateRoot);
});

test('Ed25519 adapters reject negative/-0 message windows at now=0, non-canonical sync digests, and polluted algorithm', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );
  const keyring = {
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  };

  // 1. Negative issuedAt at valid now = 0 must fail closed
  for (const badIssuedAt of [-10, -0]) {
    const env = {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      authorizationRoot: authorization.authorizationRoot,
      issuedAt: badIssuedAt,
      expiresAt: 100,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      delegations: [],
      signature: new Uint8Array(),
    };
    env.signature = new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        authorityEnvelopePayloadV1(env)
      )
    );
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          env,
          keyring,
          0,
          webcrypto
        ),
      /window|time/i
    );
  }

  // 2. Non-canonical uppercase digest in sync wantObjectIds must fail closed on both sign and verify
  const summary = createKnowledgeSyncSummaryV1(image);
  const unsignedBadSyncReq = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'root',
    summary,
    wantObjectIds: [`sha256-${'A'.repeat(64)}`],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    nonce: new Uint8Array([1, 2, 3, 4]),
    issuedAt: 100,
    expiresAt: 300,
  });
  await assert.rejects(
    () =>
      signKnowledgeSyncRequestWithEd25519(
        unsignedBadSyncReq,
        pair.privateKey,
        webcrypto
      ),
    /digest/i
  );
  const badSyncReq = {
    ...unsignedBadSyncReq,
    signature: new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        syncRequestPayloadV1(unsignedBadSyncReq)
      )
    ),
  };
  await assert.rejects(
    () =>
      verifyKnowledgeSyncRequestWithEd25519(
        badSyncReq,
        keyring,
        150,
        webcrypto
      ),
    /digest/i
  );

  // 3. Transport returning a sync response with non-canonical objectIds must fail BEFORE admitting replayCache
  const goodSyncReq = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'root',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([5, 6, 7, 8]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const unsignedBadSyncResp = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request: goodSyncReq,
    responder: 'root',
    summary,
    relation: 'equal',
    objectIds: [`sha256-${'B'.repeat(64)}`],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    issuedAt: 100,
    expiresAt: 300,
  });
  await assert.rejects(
    () =>
      signKnowledgeSyncResponseWithEd25519(
        unsignedBadSyncResp,
        pair.privateKey,
        webcrypto
      ),
    /digest/i
  );
  const badSyncResp = {
    ...unsignedBadSyncResp,
    signature: new Uint8Array(
      await webcrypto.subtle.sign(
        { name: 'Ed25519' },
        pair.privateKey,
        syncResponsePayloadV1(unsignedBadSyncResp)
      )
    ),
  };
  const badRespWire = encodeKnowledgeSyncResponseV1(badSyncResp);
  const replayCache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportWithEd25519(
        goodSyncReq,
        keyring,
        replayCache,
        { request: () => badRespWire },
        150,
        webcrypto
      ),
    /digest/i
  );
  assert.equal(replayCache.size, 0);

  // 4. Object.prototype.algorithm must not bypass Ed25519 signing adapter checks
  try {
    Object.defineProperty(Object.prototype, 'algorithm', {
      value: 'Ed25519',
      configurable: true,
      writable: true,
    });
    const missingAlgReq = { ...goodSyncReq };
    delete missingAlgReq.algorithm;
    await assert.rejects(
      () =>
        signKnowledgeSyncRequestWithEd25519(
          missingAlgReq,
          pair.privateKey,
          webcrypto
        ),
      /algorithm must be Ed25519/i
    );
  } finally {
    delete Object.prototype.algorithm;
  }
});

test('exchangeKnowledgeSyncOverTransportWithEd25519 snapshots all allowed transport byte containers and rejects iterables, Proxies, and shadowed buffers before replayCache', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const image = makeBaseImage();
  const summary = createKnowledgeSyncSummaryV1(image);
  const keyring = {
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  };
  const request = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'root',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([11, 12, 13, 14]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const validResponse = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      version: 1,
      kind: 'sync-response',
      request,
      responder: 'root',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const validWire = encodeKnowledgeSyncResponseV1(validResponse);

  // 1. Iterable TOCTOU response must be rejected before replayCache admission
  let iterCalls = 0;
  const evilIterable = {
    [Symbol.iterator]() {
      iterCalls += 1;
      return validWire[Symbol.iterator]();
    },
  };
  const cache = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportWithEd25519(
        request,
        keyring,
        cache,
        { request: () => evilIterable },
        150,
        webcrypto
      ),
    TypeError
  );
  assert.equal(iterCalls, 0);
  assert.equal(cache.size, 0);

  // 2. Proxy wrapping Uint8Array or ArrayBuffer must be rejected before replayCache
  for (const proxied of [
    new Proxy(validWire, {}),
    new Proxy(validWire.buffer.slice(0), {}),
  ]) {
    await assert.rejects(
      () =>
        exchangeKnowledgeSyncOverTransportWithEd25519(
          request,
          keyring,
          cache,
          { request: () => proxied },
          150,
          webcrypto
        ),
      TypeError
    );
    assert.equal(cache.size, 0);
  }

  // 3. Shadowed ArrayBuffer / SharedArrayBuffer (own or subclass getter) must be rejected
  const shadowedAB = validWire.buffer.slice(0);
  Object.defineProperty(shadowedAB, 'byteLength', { value: validWire.length });
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportWithEd25519(
        request,
        keyring,
        cache,
        { request: () => shadowedAB },
        150,
        webcrypto
      ),
    TypeError
  );
  assert.equal(cache.size, 0);

  let abGetterReads = 0;
  class EvilAB extends ArrayBuffer {
    get byteLength() {
      abGetterReads += 1;
      return super.byteLength;
    }
  }
  const evilAB = new EvilAB(validWire.length);
  new Uint8Array(evilAB).set(validWire);
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportWithEd25519(
        request,
        keyring,
        cache,
        { request: () => evilAB },
        150,
        webcrypto
      ),
    TypeError
  );
  assert.equal(abGetterReads, 0);
  assert.equal(cache.size, 0);

  if (typeof SharedArrayBuffer === 'function') {
    const shadowedSAB = new SharedArrayBuffer(validWire.length);
    new Uint8Array(shadowedSAB).set(validWire);
    Object.defineProperty(shadowedSAB, 'byteLength', {
      value: validWire.length,
    });
    await assert.rejects(
      () =>
        exchangeKnowledgeSyncOverTransportWithEd25519(
          request,
          keyring,
          cache,
          { request: () => shadowedSAB },
          150,
          webcrypto
        ),
      TypeError
    );
    assert.equal(cache.size, 0);

    // Valid SharedArrayBuffer succeeds and snapshots cleanly
    const validSAB = new SharedArrayBuffer(validWire.length);
    new Uint8Array(validSAB).set(validWire);
    const sabCache = new KnowledgeSyncReplayCacheV1();
    const sabResult = await exchangeKnowledgeSyncOverTransportWithEd25519(
      request,
      keyring,
      sabCache,
      { request: () => validSAB },
      150,
      webcrypto
    );
    assert.equal(sabCache.size, 1);
    assert.equal(Object.getPrototypeOf(sabResult.request), Object.prototype);
    assert.equal(Object.getPrototypeOf(sabResult.response), Object.prototype);
    new Uint8Array(validSAB).fill(0);
    assert.deepEqual([...sabResult.responseBytes], [...validWire]);
  }

  // 4. Valid ArrayBuffer and cross-realm ArrayBuffer succeed cleanly
  const validAB = validWire.buffer.slice(0);
  const abCache = new KnowledgeSyncReplayCacheV1();
  const abResult = await exchangeKnowledgeSyncOverTransportWithEd25519(
    request,
    keyring,
    abCache,
    { request: () => validAB },
    150,
    webcrypto
  );
  assert.equal(abCache.size, 1);
  assert.equal(Object.getPrototypeOf(abResult.request), Object.prototype);
  assert.equal(Object.getPrototypeOf(abResult.response), Object.prototype);
});

test('knowledgePolicyRootV5 rejects lone UTF-16 surrogates, extra own keys, and non-plain objects while preserving valid Unicode', () => {
  // 1. Lone UTF-16 surrogates must fail closed so they can never collide with U+FFFD
  for (const lone of [
    '\uD800',
    '\uDC00',
    'alice-\uD800',
    '\uDFFF-bob',
    '\uDC00\uD800',
  ]) {
    assert.throws(
      () =>
        knowledgePolicyRootV5({
          version: 1,
          default: 'allow',
          rules: [{ effect: 'deny', action: 'query', principal: lone }],
        }),
      /policy principal/i
    );
    assert.throws(
      () =>
        knowledgePolicyRootV5({
          version: 1,
          default: 'allow',
          rules: [{ effect: 'deny', action: 'query', kind: lone }],
        }),
      /policy kind/i
    );
  }

  // Valid surrogate pairs and explicit U+FFFD remain valid
  const pairRoot = knowledgePolicyRootV5({
    version: 1,
    default: 'allow',
    rules: [
      { effect: 'deny', action: 'query', principal: 'user-\uD83D\uDE00' },
    ],
  });
  const replacementRoot = knowledgePolicyRootV5({
    version: 1,
    default: 'allow',
    rules: [{ effect: 'deny', action: 'query', principal: '\uFFFD' }],
  });
  assert.notEqual(pairRoot, replacementRoot);

  // 2. Unknown extra own keys on policy or rules must fail closed
  assert.throws(
    () =>
      knowledgePolicyRootV5({
        version: 1,
        default: 'deny',
        extra: 'smuggled',
      }),
    /policy/i
  );
  assert.throws(
    () =>
      knowledgePolicyRootV5({
        version: 1,
        default: 'deny',
        rules: [{ effect: 'allow', action: 'query', extra: 'smuggled' }],
      }),
    /policy rule/i
  );

  // 3. Non-plain objects (class instances, built-in host objects, byte views) must fail closed
  class CustomPolicy {
    constructor() {
      this.version = 1;
      this.default = 'deny';
    }
  }
  class CustomRule {
    constructor() {
      this.effect = 'allow';
      this.action = 'query';
    }
  }
  for (const nonPlain of [
    new CustomPolicy(),
    Object.assign(new Date(), { version: 1, default: 'deny' }),
    Object.assign(new Map(), { version: 1, default: 'deny' }),
    Object.assign(new Uint8Array(4), { version: 1, default: 'deny' }),
  ]) {
    assert.throws(() => knowledgePolicyRootV5(nonPlain), /policy/i);
  }
  assert.throws(
    () =>
      knowledgePolicyRootV5({
        version: 1,
        default: 'deny',
        rules: [new CustomRule()],
      }),
    /policy rule/i
  );
});

test('compressKnowledgeImageV5 blocks KIP-0027 OOB inactive superblock promotion in both Slot A->B and Slot B->A on expanding transcode', () => {
  const repetitive = 'knolo-v5-compressible-segment-payload-'.repeat(40);
  const ordinary = createKnowledgeImageV5({
    actor: 'fixture',
    objects: [
      { kind: 'chunk', bytes: encoder.encode(repetitive), meta: { idx: 1 } },
      {
        kind: 'chunk',
        bytes: encoder.encode(repetitive + '2'),
        meta: { idx: 2 },
      },
    ],
  });
  const compressed = compressKnowledgeImageV5(ordinary.bytes);
  const expanded = compressKnowledgeImageV5(compressed.bytes, {
    objects: false,
    events: false,
  });
  const expandedCommit = expanded.segments.find((s) => s.kind === 3);
  assert.ok(expandedCommit);
  // Confirm the expanded commit offset+length is genuinely OOB in the compressed image!
  assert.ok(
    expandedCommit.offset + expandedCommit.length > compressed.bytes.length
  );

  const oobHighGenSlot = encodeSuperblockRaw(
    2n,
    expandedCommit.offset,
    expandedCommit.length,
    compressed.commitDigest,
    compressed.stateRoot
  );

  // Direction 1: Slot A active (gen 1), Slot B OOB (gen 2 pointing at expanded commit)
  const tornAB = compressed.bytes.slice();
  tornAB.set(oobHighGenSlot, 144);
  assert.equal(mountKnowledgeImageV5(tornAB).activeSuperblock, 'A');
  const expandedAB = compressKnowledgeImageV5(tornAB, {
    objects: false,
    events: false,
  });
  assert.equal(expandedAB.activeSuperblock, 'A');
  assert.equal(expandedAB.stateRoot, compressed.stateRoot);
  assert.deepEqual(
    [...expandedAB.bytes.slice(144, 272)],
    new Array(128).fill(0)
  );

  // Direction 2: Slot B active (gen 1), Slot A OOB (gen 2 pointing at expanded commit)
  const tornBA = compressed.bytes.slice();
  const slotAGen1 = compressed.bytes.slice(16, 144);
  tornBA.set(oobHighGenSlot, 16);
  tornBA.set(slotAGen1, 144);
  assert.equal(mountKnowledgeImageV5(tornBA).activeSuperblock, 'B');
  const expandedBA = compressKnowledgeImageV5(tornBA, {
    objects: false,
    events: false,
  });
  assert.equal(expandedBA.activeSuperblock, 'B');
  assert.equal(expandedBA.stateRoot, compressed.stateRoot);
  assert.deepEqual(
    [...expandedBA.bytes.slice(16, 144)],
    new Array(128).fill(0)
  );

  // Duplicate kind-129 segments are all preserved when index: false and all validated when index: true
  const withIndex = compressKnowledgeImageV5(ordinary.bytes, {
    objects: false,
    events: false,
    index: true,
  });
  const idxSeg = withIndex.segments.find(
    (s) => s.kind === V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
  );
  assert.ok(idxSeg);
  const idxBytes = withIndex.bytes.slice(
    idxSeg.offset,
    idxSeg.offset + idxSeg.length
  );
  const dupIdx = new Uint8Array(withIndex.bytes.length + idxBytes.length);
  dupIdx.set(withIndex.bytes);
  dupIdx.set(idxBytes, withIndex.bytes.length);
  const preservedDup = compressKnowledgeImageV5(dupIdx, {
    objects: false,
    events: false,
    index: false,
  });
  assert.equal(
    preservedDup.segments.filter(
      (s) => s.kind === V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX
    ).length,
    2
  );
  const bogusIdx = encodeSegmentRaw(
    V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
    encoder.encode('bad-index')
  );
  const withBadSecondIdx = new Uint8Array(
    withIndex.bytes.length + bogusIdx.length
  );
  withBadSecondIdx.set(withIndex.bytes);
  withBadSecondIdx.set(bogusIdx, withIndex.bytes.length);
  assert.throws(
    () =>
      compressKnowledgeImageV5(withBadSecondIdx, {
        objects: false,
        events: false,
        index: true,
      }),
    /query-index/i
  );
});

test('applyKnowledgeKeyRotationWithEd25519 and verifyKnowledgeKeyRotationWithEd25519 normalize keyring in single pass against TOCTOU, sparse arrays, shadowed rotation buffers, and cross-realm keys', async () => {
  const issuer = await generateEd25519KeyPair();
  const next = await generateEd25519KeyPair();
  const third = await generateEd25519KeyPair();
  const baseKeyring = {
    version: 1,
    sequence: 0,
    keys: [
      {
        version: 1,
        principal: 'root',
        keyId: 'root-1',
        algorithm: 'Ed25519',
        publicKey: issuer.publicKey,
        notBefore: 0,
      },
    ],
    rotations: [],
  };
  const rot1 = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-1',
      principal: 'root',
      previousKeyId: 'root-1',
      keyId: 'root-2',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    issuer.pair.privateKey,
    webcrypto
  );
  const keyringAfter1 = await applyKnowledgeKeyRotationWithEd25519(
    baseKeyring,
    rot1,
    150,
    webcrypto
  );
  assert.equal(Object.getPrototypeOf(keyringAfter1), Object.prototype);
  assert.equal(
    Object.getPrototypeOf(keyringAfter1.rotations[0]),
    Object.prototype
  );

  const rot2 = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-2',
      principal: 'root',
      previousKeyId: 'root-2',
      keyId: 'root-3',
      algorithm: 'Ed25519',
      publicKey: third.publicKey,
      notBefore: 200,
      issuedAt: 200,
      expiresAt: 600,
    },
    next.pair.privateKey,
    webcrypto
  );

  // 1. Keyring getters on keys, rotations, key.publicKey, rotation.signature read strictly once (no TOCTOU)
  let keysReads = 0;
  let rotationsReads = 0;
  let pubReads = 0;
  let sigReads = 0;
  const toctouKeyring = {
    version: 1,
    sequence: 1,
    get keys() {
      keysReads += 1;
      if (keysReads > 1) return [];
      return [
        keyringAfter1.keys[0],
        {
          version: 1,
          principal: 'root',
          keyId: 'root-2',
          algorithm: 'Ed25519',
          notBefore: 100,
          get publicKey() {
            pubReads += 1;
            return pubReads === 1 ? next.publicKey : new Uint8Array(32);
          },
        },
      ];
    },
    get rotations() {
      rotationsReads += 1;
      if (rotationsReads > 1) return [];
      return [
        {
          ...keyringAfter1.rotations[0],
          get signature() {
            sigReads += 1;
            return sigReads === 1
              ? keyringAfter1.rotations[0].signature
              : new Uint8Array(64);
          },
        },
      ];
    },
  };
  const verifiedSnapshot = await verifyKnowledgeKeyRotationWithEd25519(
    toctouKeyring,
    rot2,
    250,
    webcrypto
  );
  assert.equal(keysReads, 1);
  assert.equal(rotationsReads, 1);
  assert.equal(pubReads, 1);
  assert.equal(sigReads, 1);
  assert.equal(Object.getPrototypeOf(verifiedSnapshot), Object.prototype);
  assert.equal(
    Object.getPrototypeOf(verifiedSnapshot.keys[0]),
    Object.prototype
  );
  assert.equal(
    Object.getPrototypeOf(verifiedSnapshot.rotations[0]),
    Object.prototype
  );

  // 2. Sparse keyring.keys and keyring.rotations must fail closed even with Object.prototype['0'] polluted
  try {
    Object.defineProperty(Object.prototype, '0', {
      value: keyringAfter1.keys[0],
      configurable: true,
      writable: true,
    });
    await assert.rejects(
      () =>
        applyKnowledgeKeyRotationWithEd25519(
          { version: 1, sequence: 0, keys: new Array(1), rotations: [] },
          rot1,
          150,
          webcrypto
        ),
      /keyring/i
    );
    await assert.rejects(
      () =>
        verifyKnowledgeKeyRotationWithEd25519(
          {
            version: 1,
            sequence: 1,
            keys: keyringAfter1.keys,
            rotations: new Array(1),
          },
          rot2,
          250,
          webcrypto
        ),
      /keyring/i
    );
  } finally {
    delete Object.prototype['0'];
  }

  // 3. Shadowed rotations[0].signature.length must fail closed on both verify and apply
  const shadowedHistSig = keyringAfter1.rotations[0].signature.slice();
  Object.defineProperty(shadowedHistSig, 'length', { value: 1 });
  const badHistKeyring = {
    ...keyringAfter1,
    rotations: [{ ...keyringAfter1.rotations[0], signature: shadowedHistSig }],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeKeyRotationWithEd25519(
        badHistKeyring,
        rot2,
        250,
        webcrypto
      ),
    /rotation/i
  );
  await assert.rejects(
    () =>
      applyKnowledgeKeyRotationWithEd25519(
        badHistKeyring,
        rot2,
        250,
        webcrypto
      ),
    /rotation/i
  );

  // 4. Cross-realm keyring.keys array and publicKey Uint8Array succeed cleanly
  const crossKeys = vm.runInNewContext(
    '[{ version: 1, principal: "root", keyId: "root-1", algorithm: "Ed25519", publicKey: Uint8Array.from(pk), notBefore: 0 }]',
    { pk: [...issuer.publicKey] }
  );
  const crossApplied = await applyKnowledgeKeyRotationWithEd25519(
    { version: 1, sequence: 0, keys: crossKeys, rotations: [] },
    rot1,
    150,
    webcrypto
  );
  assert.equal(crossApplied.sequence, 1);
});

test('Ed25519 adapters block Object.prototype pollution across stripped envelopes, signKnowledgeKeyRotationWithEd25519 previousKeyId, and single-read getters', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const next = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );
  const run = createKnowledgeRunV1({
    agentId: 'alice',
    imageStateRoot: image.stateRoot,
    input: { task: 'run' },
    createdAt: 1,
  });
  const summary = createKnowledgeSyncSummaryV1(image);
  const keyring = {
    keys: [{ principal: 'root', keyId: 'root-2026', publicKey }],
  };

  // 1. Object.prototype.previousKeyId, notAfter, revokedAt must not leak into signKnowledgeKeyRotationWithEd25519
  const cleanRot = await signKnowledgeKeyRotationWithEd25519(
    {
      version: 1,
      kind: 'key-rotation',
      issuer: 'root',
      issuerKeyId: 'root-2026',
      principal: 'root',
      keyId: 'root-2027',
      algorithm: 'Ed25519',
      publicKey: next.publicKey,
      notBefore: 100,
      issuedAt: 100,
      expiresAt: 500,
    },
    pair.privateKey,
    webcrypto
  );
  try {
    Object.defineProperty(Object.prototype, 'previousKeyId', {
      value: 'root-2026',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'notAfter', {
      value: 9999,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'revokedAt', {
      value: 200,
      configurable: true,
      writable: true,
    });
    const signedUnderPollution = await signKnowledgeKeyRotationWithEd25519(
      {
        version: 1,
        kind: 'key-rotation',
        issuer: 'root',
        issuerKeyId: 'root-2026',
        principal: 'root',
        keyId: 'root-2027',
        algorithm: 'Ed25519',
        publicKey: next.publicKey,
        notBefore: 100,
        issuedAt: 100,
        expiresAt: 500,
      },
      pair.privateKey,
      webcrypto
    );
    assert.equal(
      Object.prototype.hasOwnProperty.call(
        signedUnderPollution,
        'previousKeyId'
      ),
      false
    );
    assert.deepEqual(
      [...signedUnderPollution.signature],
      [...cleanRot.signature]
    );
  } finally {
    delete Object.prototype.previousKeyId;
    delete Object.prototype.notAfter;
    delete Object.prototype.revokedAt;
  }

  // 2. Stripped envelopes must NOT inherit Object.prototype.issuer / subject / authorizationRoot / namespace
  const validAuthEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    delegations: [],
    signature: new Uint8Array(),
  };
  validAuthEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(validAuthEnv)
    )
  );
  const validRunEnv = await signKnowledgeRunAuthorityWithEd25519(
    {
      version: 1,
      issuer: 'root',
      subject: 'alice',
      runId: run.runId,
      runRoot: run.runRoot,
      imageStateRoot: image.stateRoot,
      issuedAt: 100,
      expiresAt: 300,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      signature: new Uint8Array(),
    },
    pair.privateKey,
    webcrypto
  );
  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const validOffer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-2026',
      nonce: new Uint8Array([1, 2, 3, 4]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  try {
    Object.defineProperty(Object.prototype, 'issuer', {
      value: 'root',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'subject', {
      value: 'alice',
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'authorizationRoot', {
      value: authorization.authorizationRoot,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(Object.prototype, 'namespace', {
      value: 'polluted-ns',
      configurable: true,
      writable: true,
    });

    const strippedAuth = { ...validAuthEnv };
    delete strippedAuth.issuer;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          strippedAuth,
          keyring,
          150,
          webcrypto
        ),
      /malformed/i
    );

    const strippedAuthRoot = { ...validAuthEnv };
    delete strippedAuthRoot.authorizationRoot;
    await assert.rejects(
      () =>
        verifyKnowledgeAuthorityEnvelopeWithEd25519(
          image,
          query,
          policy,
          authorization,
          strippedAuthRoot,
          keyring,
          150,
          webcrypto
        ),
      /digest|authorization/i
    );

    const strippedRun = { ...validRunEnv };
    delete strippedRun.issuer;
    await assert.rejects(
      () =>
        verifyKnowledgeRunAuthorityWithEd25519(
          run,
          strippedRun,
          keyring,
          150,
          webcrypto
        ),
      /malformed/i
    );

    // Exchange offer omitting namespace still verifies cleanly under Object.prototype.namespace pollution!
    await verifyKnowledgeExchangeOfferWithEd25519(
      validOffer,
      keyring,
      150,
      webcrypto,
      'alice'
    );
  } finally {
    delete Object.prototype.issuer;
    delete Object.prototype.subject;
    delete Object.prototype.authorizationRoot;
    delete Object.prototype.namespace;
  }

  // 3. Single-read getter assertions (reads === 1) across sign* and verify* adapters
  const trackReads = (obj) => {
    const counts = {};
    const tracked = {};
    for (const [k, v] of Object.entries(obj)) {
      counts[k] = 0;
      Object.defineProperty(tracked, k, {
        enumerable: true,
        configurable: true,
        get() {
          counts[k] += 1;
          return v;
        },
      });
    }
    return { tracked, counts };
  };

  const rotTracked = trackReads({
    version: 1,
    kind: 'key-rotation',
    issuer: 'root',
    issuerKeyId: 'root-2026',
    principal: 'root',
    keyId: 'root-2028',
    algorithm: 'Ed25519',
    publicKey: next.publicKey,
    notBefore: 100,
    issuedAt: 100,
    expiresAt: 500,
  });
  await signKnowledgeKeyRotationWithEd25519(
    rotTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(rotTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeKeyRotation read ${k} ${n} times`);
  }

  const runTracked = trackReads({
    version: 1,
    issuer: 'root',
    subject: 'alice',
    runId: run.runId,
    runRoot: run.runRoot,
    imageStateRoot: image.stateRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
  });
  await signKnowledgeRunAuthorityWithEd25519(
    runTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(runTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeRunAuthority read ${k} ${n} times`);
  }

  const syncReqDraft = createKnowledgeSyncRequestV1({
    version: 1,
    kind: 'sync-request',
    sender: 'root',
    summary,
    wantObjectIds: [],
    wantEventIds: [],
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    nonce: new Uint8Array([21, 22, 23, 24]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const { signature: _ignoredReqSig, ...syncReqNoSig } = syncReqDraft;
  const syncReqTracked = trackReads(syncReqNoSig);
  const signedReq = await signKnowledgeSyncRequestWithEd25519(
    syncReqTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(syncReqTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeSyncRequest read ${k} ${n} times`);
  }

  const syncRespDraft = createKnowledgeSyncResponseV1({
    version: 1,
    kind: 'sync-response',
    request: signedReq,
    responder: 'root',
    summary,
    relation: 'equal',
    objectIds: [],
    eventIds: [],
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    issuedAt: 100,
    expiresAt: 300,
  });
  const { signature: _ignoredRespSig, ...syncRespNoSig } = syncRespDraft;
  const syncRespTracked = trackReads(syncRespNoSig);
  await signKnowledgeSyncResponseWithEd25519(
    syncRespTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(syncRespTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeSyncResponse read ${k} ${n} times`);
  }

  const offerDraft = createKnowledgeExchangeOfferV1({
    sender: 'root',
    recipient: 'alice',
    artifactKind: 'knowledge-image',
    sha256: artifact.sha256,
    stateRoot: artifact.stateRoot,
    sizeBytes: artifact.sizeBytes,
    algorithm: 'Ed25519',
    keyId: 'root-2026',
    nonce: new Uint8Array([31, 32, 33, 34]),
    issuedAt: 100,
    expiresAt: 300,
  });
  const { signature: _ignoredOfferSig, ...offerNoSig } = offerDraft;
  const offerTracked = trackReads(offerNoSig);
  const signedOffer = await signKnowledgeExchangeOfferWithEd25519(
    offerTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(offerTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeExchangeOffer read ${k} ${n} times`);
  }

  const decDraft = createKnowledgeExchangeDecisionV1({
    offer: signedOffer,
    decision: 'accept',
    algorithm: 'Ed25519',
    keyId: 'alice-1',
    nonce: new Uint8Array([41, 42, 43, 44]),
    issuedAt: 110,
    expiresAt: 300,
  });
  const { signature: _ignoredDecSig, ...decNoSig } = decDraft;
  const decTracked = trackReads(decNoSig);
  const signedDec = await signKnowledgeExchangeDecisionWithEd25519(
    decTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(decTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeExchangeDecision read ${k} ${n} times`);
  }

  const recDraft = createKnowledgeExchangeReceiptV1({
    offer: signedOffer,
    role: 'recipient',
    decision: 'accept',
    verification: 'verified',
    policy: 'receive',
    algorithm: 'Ed25519',
    keyId: 'alice-1',
    nonce: new Uint8Array([51, 52, 53, 54]),
    issuedAt: 120,
    expiresAt: 300,
  });
  const { signature: _ignoredRecSig, ...recNoSig } = recDraft;
  const recTracked = trackReads(recNoSig);
  const signedRec = await signKnowledgeExchangeReceiptWithEd25519(
    recTracked.tracked,
    pair.privateKey,
    webcrypto
  );
  for (const [k, n] of Object.entries(recTracked.counts)) {
    assert.equal(n, 1, `signKnowledgeExchangeReceipt read ${k} ${n} times`);
  }

  const signedSyncResp = await signKnowledgeSyncResponseWithEd25519(
    syncRespDraft,
    pair.privateKey,
    webcrypto
  );
  const aliceKeyring = {
    keys: [
      { principal: 'root', keyId: 'root-2026', publicKey },
      { principal: 'alice', keyId: 'alice-1', publicKey },
    ],
  };
  await verifyKnowledgeSyncResponseWithEd25519(
    signedReq,
    signedSyncResp,
    keyring,
    150,
    webcrypto
  );
  await verifyKnowledgeExchangeDecisionWithEd25519(
    signedOffer,
    signedDec,
    aliceKeyring,
    150,
    webcrypto
  );
  await verifyKnowledgeExchangeReceiptWithEd25519(
    signedOffer,
    signedRec,
    aliceKeyring,
    150,
    webcrypto
  );

  const authTracked = trackReads(validAuthEnv);
  await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    authTracked.tracked,
    keyring,
    150,
    webcrypto
  );
  for (const [k, n] of Object.entries(authTracked.counts)) {
    assert.equal(n, 1, `verifyKnowledgeAuthorityEnvelope read ${k} ${n} times`);
  }
});

test('Ed25519 authority and exchange verifiers snapshot key entries once upfront across multi-call async transport and delegations and align validation order', async () => {
  const root = await generateEd25519KeyPair();
  const mid = await generateEd25519KeyPair();
  const peer = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );

  // 1. Multi-call async transport: mutating key bytes or flipping getter mid-flight cannot alter resolved keys
  const summary = createKnowledgeSyncSummaryV1(image);
  const req = await signKnowledgeSyncRequestWithEd25519(
    createKnowledgeSyncRequestV1({
      version: 1,
      kind: 'sync-request',
      sender: 'root',
      summary,
      wantObjectIds: [],
      wantEventIds: [],
      algorithm: 'Ed25519',
      keyId: 'root-1',
      nonce: new Uint8Array([61, 62, 63, 64]),
      issuedAt: 100,
      expiresAt: 300,
    }),
    root.pair.privateKey,
    webcrypto
  );
  const resp = await signKnowledgeSyncResponseWithEd25519(
    createKnowledgeSyncResponseV1({
      version: 1,
      kind: 'sync-response',
      request: req,
      responder: 'peer',
      summary,
      relation: 'equal',
      objectIds: [],
      eventIds: [],
      algorithm: 'Ed25519',
      keyId: 'peer-1',
      issuedAt: 100,
      expiresAt: 300,
    }),
    peer.pair.privateKey,
    webcrypto
  );
  const respWire = encodeKnowledgeSyncResponseV1(resp);

  let peerPubReads = 0;
  const mutableRootPub = root.publicKey.slice();
  const liveKeyring = {
    keys: [
      { principal: 'root', keyId: 'root-1', publicKey: mutableRootPub },
      {
        principal: 'peer',
        keyId: 'peer-1',
        get publicKey() {
          peerPubReads += 1;
          return peerPubReads === 1 ? peer.publicKey : new Uint8Array(32);
        },
      },
    ],
  };
  const cache1 = new KnowledgeSyncReplayCacheV1();
  await exchangeKnowledgeSyncOverTransportWithEd25519(
    req,
    liveKeyring,
    cache1,
    {
      request() {
        mutableRootPub.fill(0);
        liveKeyring.keys[1].revokedAt = 50;
        return respWire;
      },
    },
    150,
    webcrypto
  );
  assert.equal(peerPubReads, 1);
  assert.equal(cache1.size, 1);

  // Conversely, unrevoking a revoked responder key mid-flight cannot bypass upfront revocation snapshot
  const revokedPeerKey = {
    principal: 'peer',
    keyId: 'peer-1',
    publicKey: peer.publicKey,
    revokedAt: 100,
  };
  const cache2 = new KnowledgeSyncReplayCacheV1();
  await assert.rejects(
    () =>
      exchangeKnowledgeSyncOverTransportWithEd25519(
        req,
        {
          keys: [
            { principal: 'root', keyId: 'root-1', publicKey: root.publicKey },
            revokedPeerKey,
          ],
        },
        cache2,
        {
          request() {
            delete revokedPeerKey.revokedAt;
            return respWire;
          },
        },
        150,
        webcrypto
      ),
    /signature verification failed/i
  );
  assert.equal(cache2.size, 0);

  // 2. Delegation chain reads each key entry getter strictly once upfront
  const del1 = {
    version: 1,
    delegator: 'root',
    delegatee: 'mid',
    action: 'query',
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-1',
    signature: new Uint8Array(),
  };
  del1.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      root.pair.privateKey,
      delegationPayloadV1(del1)
    )
  );
  const del2 = {
    version: 1,
    delegator: 'mid',
    delegatee: 'alice',
    action: 'query',
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'mid-1',
    signature: new Uint8Array(),
  };
  del2.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      mid.pair.privateKey,
      delegationPayloadV1(del2)
    )
  );
  const chainEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-1',
    delegations: [del1, del2],
    signature: new Uint8Array(),
  };
  chainEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      root.pair.privateKey,
      authorityEnvelopePayloadV1(chainEnv)
    )
  );
  let rootKeyReads = 0;
  let midKeyReads = 0;
  const chainVerified = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    image,
    query,
    policy,
    authorization,
    chainEnv,
    {
      keys: [
        {
          principal: 'root',
          keyId: 'root-1',
          get publicKey() {
            rootKeyReads += 1;
            return root.publicKey;
          },
        },
        {
          principal: 'mid',
          keyId: 'mid-1',
          get publicKey() {
            midKeyReads += 1;
            return mid.publicKey;
          },
        },
      ],
    },
    150,
    webcrypto
  );
  assert.equal(chainVerified.valid, true);
  assert.equal(chainVerified.delegationDepth, 2);
  assert.equal(rootKeyReads, 1);
  assert.equal(midKeyReads, 1);

  // 3. Timestamp vs publicKey validation order aligned between keyId and no-keyId branches
  const noKeyIdEnv = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    delegations: [],
    signature: new Uint8Array(),
  };
  noKeyIdEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      root.pair.privateKey,
      authorityEnvelopePayloadV1(noKeyIdEnv)
    )
  );
  const withKeyIdEnv = {
    ...noKeyIdEnv,
    keyId: 'root-1',
    signature: new Uint8Array(),
  };
  withKeyIdEnv.signature = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      root.pair.privateKey,
      authorityEnvelopePayloadV1(withKeyIdEnv)
    )
  );
  const bothBadKeyring = {
    keys: [
      {
        principal: 'root',
        keyId: 'root-1',
        publicKey: new Uint8Array(16),
        revokedAt: 'bad',
      },
    ],
  };
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        withKeyIdEnv,
        bothBadKeyring,
        150,
        webcrypto
      ),
    /keyring revokedAt is malformed/i
  );
  await assert.rejects(
    () =>
      verifyKnowledgeAuthorityEnvelopeWithEd25519(
        image,
        query,
        policy,
        authorization,
        noKeyIdEnv,
        bothBadKeyring,
        150,
        webcrypto
      ),
    /keyring revokedAt is malformed/i
  );
});

test('Prototype-chain byte container getters are rejected without invocation while Node Buffer and Buffer.subarray pass cleanly', async () => {
  const { pair, publicKey } = await generateEd25519KeyPair();
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'query', principal: 'alice' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [{ kind: 'chunk', bytes: encoder.encode('alpha'), meta: {} }],
  });
  const query = queryKnowledgeImageV5(image, 'FROM chunk SEARCH "alpha"');
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    query,
    policy,
    'alice'
  );

  // 1. Subclass prototype getter on Uint8Array length must be rejected with 0 getter reads
  let u8GetterReads = 0;
  class EvilUint8Array extends Uint8Array {
    get length() {
      u8GetterReads += 1;
      return super.length;
    }
  }
  const evilImg = new EvilUint8Array(image.bytes);
  assert.equal(isKnowledgeImageV5(evilImg), false);
  assert.throws(() => mountKnowledgeImageV5(evilImg), TypeError);
  assert.throws(() => stateRoot(evilImg), TypeError);
  assert.equal(u8GetterReads, 0);

  // 2. Replaced null-proto prototype defining custom getters must also be rejected with 0 reads
  let nullProtoGetterReads = 0;
  const swappedU8 = image.bytes.slice();
  const fakeProto = Object.create(null);
  for (const prop of ['length', 'byteLength', 'byteOffset', 'buffer']) {
    Object.defineProperty(fakeProto, prop, {
      get() {
        nullProtoGetterReads += 1;
        return 0;
      },
      configurable: true,
    });
  }
  Object.setPrototypeOf(swappedU8, fakeProto);
  assert.equal(isKnowledgeImageV5(swappedU8), false);
  assert.throws(() => mountKnowledgeImageV5(swappedU8), TypeError);
  assert.equal(nullProtoGetterReads, 0);

  // 3. Subclass ArrayBuffer and SharedArrayBuffer byteLength getters rejected with 0 reads
  let abReads = 0;
  class EvilArrayBuffer extends ArrayBuffer {
    get byteLength() {
      abReads += 1;
      return super.byteLength;
    }
  }
  const evilAB = new EvilArrayBuffer(image.bytes.length);
  new Uint8Array(evilAB).set(image.bytes);
  assert.equal(isKnowledgeImageV5(evilAB), false);
  assert.throws(() => mountKnowledgeImageV5(evilAB), TypeError);
  assert.equal(abReads, 0);

  if (typeof SharedArrayBuffer === 'function') {
    let sabReads = 0;
    class EvilSAB extends SharedArrayBuffer {
      get byteLength() {
        sabReads += 1;
        return super.byteLength;
      }
    }
    const evilSAB = new EvilSAB(image.bytes.length);
    new Uint8Array(evilSAB).set(image.bytes);
    assert.equal(isKnowledgeImageV5(evilSAB), false);
    assert.throws(() => mountKnowledgeImageV5(evilSAB), TypeError);
    assert.equal(sabReads, 0);
  }

  // 4. EvilUint8Array rejected in crypto adapters (signature, publicKey, exchange imageBytes)
  const evilPub = new EvilUint8Array(publicKey);
  await assert.rejects(
    () =>
      signKnowledgeKeyRotationWithEd25519(
        {
          version: 1,
          kind: 'key-rotation',
          issuer: 'root',
          issuerKeyId: 'root-1',
          principal: 'root',
          keyId: 'root-2',
          algorithm: 'Ed25519',
          publicKey: evilPub,
          notBefore: 100,
          issuedAt: 100,
          expiresAt: 500,
        },
        pair.privateKey,
        webcrypto
      ),
    /public key|32/i
  );
  assert.equal(u8GetterReads, 0);

  // 5. Positive: Node Buffer.from(...) and Buffer.subarray(offset) pass cleanly everywhere!
  const imgBuf = Buffer.from(image.bytes);
  const paddedImgBuf = Buffer.concat([
    Buffer.from([0xaa, 0xbb, 0xcc]),
    imgBuf,
    Buffer.from([0xdd]),
  ]).subarray(3, 3 + image.bytes.length);
  for (const buf of [imgBuf, paddedImgBuf]) {
    assert.equal(isKnowledgeImageV5(buf), true);
    assert.equal(stateRoot(buf), image.stateRoot);
    assert.equal(mountKnowledgeImageV5(buf).stateRoot, image.stateRoot);
    assert.equal(compressKnowledgeImageV5(buf).stateRoot, image.stateRoot);
  }

  const env = {
    version: 1,
    issuer: 'root',
    subject: 'alice',
    authorizationRoot: authorization.authorizationRoot,
    issuedAt: 100,
    expiresAt: 300,
    algorithm: 'Ed25519',
    keyId: 'root-1',
    delegations: [],
    signature: new Uint8Array(),
  };
  const rawSig = new Uint8Array(
    await webcrypto.subtle.sign(
      { name: 'Ed25519' },
      pair.privateKey,
      authorityEnvelopePayloadV1(env)
    )
  );
  const subSig = Buffer.concat([
    Buffer.from([0x11, 0x22]),
    Buffer.from(rawSig),
  ]).subarray(2);
  const subPub = Buffer.concat([
    Buffer.from([0x33]),
    Buffer.from(publicKey),
  ]).subarray(1);
  const verifiedBuf = await verifyKnowledgeAuthorityEnvelopeWithEd25519(
    paddedImgBuf,
    query,
    policy,
    authorization,
    { ...env, signature: subSig },
    { keys: [{ principal: 'root', keyId: 'root-1', publicKey: subPub }] },
    150,
    webcrypto
  );
  assert.equal(verifiedBuf.valid, true);

  const artifact = describeKnowledgeExchangeArtifactV1(image.bytes);
  const offer = await signKnowledgeExchangeOfferWithEd25519(
    createKnowledgeExchangeOfferV1({
      sender: 'root',
      recipient: 'alice',
      artifactKind: 'knowledge-image',
      sha256: artifact.sha256,
      stateRoot: artifact.stateRoot,
      sizeBytes: artifact.sizeBytes,
      algorithm: 'Ed25519',
      keyId: 'root-1',
      nonce: Buffer.from([71, 72, 73, 74]).subarray(1),
      issuedAt: 100,
      expiresAt: 300,
    }),
    pair.privateKey,
    webcrypto
  );
  const exCache = new KnowledgeSyncReplayCacheV1();
  const accepted = await acceptKnowledgeExchangeTransferWithEd25519(
    offer,
    paddedImgBuf,
    { keys: [{ principal: 'root', keyId: 'root-1', publicKey: subPub }] },
    exCache,
    150,
    webcrypto,
    'alice'
  );
  assert.equal(accepted.stateRoot, image.stateRoot);
});

test('createKnowledgeImageV5 rejects Object.prototype.provenance, sparse event.parents, polluted preservedEvents, and policy: null/false', () => {
  const base = makeBaseImage();
  const objId = base.objects[0].id;

  // 1. policy: null and policy: false must fail closed instead of falling back to default-deny
  for (const badPolicy of [null, false, 0, '']) {
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [],
          policy: badPolicy,
        }),
      /policy/i
    );
  }

  // 2. Object.prototype.provenance must not satisfy missing own event.provenance or preservedEvent.provenance
  try {
    Object.defineProperty(Object.prototype, 'provenance', {
      value: { injected: true },
      configurable: true,
      writable: true,
    });
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [],
          events: [
            {
              version: 1,
              parents: [],
              actor: 'alice',
              actorCounter: 1,
              kind: 'document.put',
              target: objId,
              payload: objId,
            },
          ],
        }),
      /CBOR map/i
    );

    const strippedPreserved = { ...base.events[0] };
    delete strippedPreserved.provenance;
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [],
          preservedEvents: [strippedPreserved],
        }),
      /CBOR map/i
    );
  } finally {
    delete Object.prototype.provenance;
  }

  // 3. Sparse event.parents and preservedEvent.parents must fail closed even when Object.prototype['0'] is polluted
  try {
    Object.defineProperty(Object.prototype, '0', {
      value: base.commitDigest,
      configurable: true,
      writable: true,
    });
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [],
          events: [
            {
              version: 1,
              parents: new Array(1),
              actor: 'alice',
              actorCounter: 1,
              kind: 'document.put',
              target: objId,
              payload: objId,
              provenance: {},
            },
          ],
        }),
      /parents/i
    );
    assert.throws(
      () =>
        createKnowledgeImageV5({
          objects: [],
          preservedEvents: [{ ...base.events[0], parents: new Array(1) }],
        }),
      /parents/i
    );
  } finally {
    delete Object.prototype['0'];
  }
});
