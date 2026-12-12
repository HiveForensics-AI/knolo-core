import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  evaluateEvidenceGateV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

function basePolicy() {
  return {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
}

function makeImage(objects, policy = basePolicy()) {
  return createKnowledgeImageV5({ policy, objects });
}

function makeRef(
  image,
  index,
  relation = 'supports',
  start = 0,
  end = image.objects[index].bytes.length
) {
  const object = image.objects[index];
  return {
    objectId: object.id,
    sourceDigest: evidenceSourceDigestV1(image, object.id),
    start,
    end,
    relation,
  };
}

function makeRequest(image, claims, policyPatch = {}) {
  return {
    image,
    principal: 'support-agent',
    policy: {
      knowledge: basePolicy(),
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
      ...policyPatch,
    },
    claims,
  };
}

function toNullProtoDeep(value) {
  if (Array.isArray(value)) return value.map((item) => toNullProtoDeep(item));
  if (value && typeof value === 'object') {
    const out = Object.create(null);
    for (const key of Object.keys(value).reverse()) {
      out[key] = toNullProtoDeep(value[key]);
    }
    return out;
  }
  return value;
}

test('minAuthority honors CBOR-decoded bigint authority metadata on V5 images including MAX_SAFE_INTEGER boundaries', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('High-authority policy statement.'),
      meta: { authority: 5 },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Low-authority draft note.'),
      meta: { authority: 1 },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Negative-authority revoked note.'),
      meta: { authority: -1 },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Boundary-9007199254740990 entry.'),
      meta: { authority: 9007199254740990n },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Boundary-9007199254740991 entry.'),
      meta: { authority: 9007199254740991n },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Boundary-9007199254740992 entry.'),
      meta: { authority: 9007199254740992n },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Boundary-9007199254740993 entry.'),
      meta: { authority: 9007199254740993n },
    },
  ]);

  const byText = (prefix) =>
    image.objects.findIndex((obj) =>
      new TextDecoder().decode(obj.bytes).startsWith(prefix)
    );
  const highIdx = byText('High-authority');
  const lowIdx = byText('Low-authority');
  const negIdx = byText('Negative-authority');
  const b90Idx = byText('Boundary-9007199254740990');
  const b91Idx = byText('Boundary-9007199254740991');
  const b92Idx = byText('Boundary-9007199254740992');
  const b93Idx = byText('Boundary-9007199254740993');

  assert.equal(typeof image.objects[highIdx].meta.authority, 'bigint');
  assert.equal(image.objects[highIdx].meta.authority, 5n);

  const passingReq = makeRequest(
    image,
    [
      {
        id: 'high-auth-claim',
        text: 'High-authority policy statement.',
        modality: 'fact',
        evidence: [makeRef(image, highIdx)],
      },
    ],
    { minAuthority: 5 }
  );
  const passing = evaluateEvidenceGateV1(passingReq);
  assert.equal(passing.claims[0].decision, 'supported');
  assert.equal(passing.overall, 'supported');
  verifyEvidenceGateV1(passing, passingReq);

  const belowReq = makeRequest(
    image,
    [
      {
        id: 'low-auth-claim',
        text: 'Low-authority draft note.',
        modality: 'fact',
        evidence: [makeRef(image, lowIdx)],
      },
    ],
    { minAuthority: 5 }
  );
  const below = evaluateEvidenceGateV1(belowReq);
  assert.equal(below.claims[0].decision, 'unknown');
  assert.deepEqual(below.claims[0].reasons, [
    `evidence-not-applicable:${image.objects[lowIdx].id}`,
    'no-applicable-evidence',
  ]);

  const negativeReq = makeRequest(
    image,
    [
      {
        id: 'neg-auth-claim',
        text: 'Negative-authority revoked note.',
        modality: 'fact',
        evidence: [makeRef(image, negIdx)],
      },
    ],
    { minAuthority: 0 }
  );
  assert.equal(evaluateEvidenceGateV1(negativeReq).overall, 'unknown');

  // Exact BigInt comparison across 9007199254740990n..9007199254740993n against MAX_SAFE_INTEGER.
  const boundaryCases = [
    [b90Idx, 'unknown'],
    [b91Idx, 'supported'],
    [b92Idx, 'supported'],
    [b93Idx, 'supported'],
  ];
  for (const [idx, expectedDecision] of boundaryCases) {
    const req = makeRequest(
      image,
      [
        {
          id: `boundary-${idx}`,
          text: 'Boundary authority check.',
          modality: 'fact',
          evidence: [makeRef(image, idx)],
        },
      ],
      { minAuthority: Number.MAX_SAFE_INTEGER }
    );
    const res = evaluateEvidenceGateV1(req);
    assert.equal(
      res.overall,
      expectedDecision,
      `expected ${expectedDecision} for authority=${String(image.objects[idx].meta.authority)}`
    );
    verifyEvidenceGateV1(res, req);
  }
});

test('policy minAuthority rejects non-integers and unsafe integers fail-closed', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Authoritative note.'),
      meta: { authority: 5 },
    },
  ]);
  const claims = [
    {
      id: 'c1',
      text: 'Authoritative note.',
      modality: 'fact',
      evidence: [makeRef(image, 0)],
    },
  ];
  for (const badMin of [
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '5',
    Symbol('5'),
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, claims, { minAuthority: badMin })
        ),
      /minAuthority must be a non-negative safe integer/i,
      `expected rejection for minAuthority=${String(badMin)}`
    );
  }
});

test('temporal metadata bounds fail closed on rolled-over dates, non-ISO formats, and timezone-less timestamps', () => {
  const cases = [
    { meta: { validUntil: '2026-02-31' }, asOf: '2026-03-02' },
    { meta: { validUntil: '2026-02-29' }, asOf: '2026-02-28' },
    { meta: { validFrom: '2026-02-31' }, asOf: '2026-04-01' },
    { meta: { validUntil: 'Jan 1, 2099' }, asOf: '2026-06-01' },
    { meta: { validUntil: '2099' }, asOf: '2026-06-01' },
    { meta: { validUntil: '2026-06-01T12:00:00' }, asOf: '2026-06-01' },
    { meta: { validUntil: '2026-06-01T24:00:00Z' }, asOf: '2026-06-01' },
    { meta: { validFrom: '2026-01-01T00:00:00' }, asOf: '2026-06-01' },
    { meta: { validUntil: '2026-12-31T12:00:00 GMT' }, asOf: '2026-06-01' },
    {
      meta: { validUntil: '2026-06-01T12:00:00.1234567890Z' },
      asOf: '2026-06-01',
    },
    { meta: { validUntil: '2026-06-01T12:00:00.Z' }, asOf: '2026-06-01' },
  ];

  for (const { meta, asOf } of cases) {
    const image = makeImage([
      {
        kind: 'chunk',
        bytes: encoder.encode('Policy text.'),
        meta,
      },
    ]);
    const result = evaluateEvidenceGateV1(
      makeRequest(
        image,
        [
          {
            id: 'temporal-check',
            text: 'Policy text.',
            modality: 'fact',
            evidence: [makeRef(image, 0)],
          },
        ],
        { asOf }
      )
    );
    assert.equal(
      result.claims[0].decision,
      'unknown',
      `expected fail-closed for meta=${JSON.stringify(meta)} asOf=${asOf}`
    );
    assert.deepEqual(result.claims[0].reasons, [
      `evidence-not-applicable:${image.objects[0].id}`,
      'no-applicable-evidence',
    ]);
  }
});

test('temporal bounds preserve exact microsecond and nanosecond precision with timezone offsets', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Nanosecond-bounded policy.'),
      meta: {
        // 2026-06-01T10:00:00.000000008Z
        validFrom: '2026-06-01T12:00:00.000000008+02:00',
        // 2026-06-01T10:00:00.000001009Z
        validUntil: '2026-06-01T05:00:00.000001009-05:00',
      },
    },
  ]);

  const check = (asOf, expected) => {
    const req = makeRequest(
      image,
      [
        {
          id: 'ns-check',
          text: 'Nanosecond-bounded policy.',
          modality: 'fact',
          evidence: [makeRef(image, 0)],
        },
      ],
      { asOf }
    );
    const res = evaluateEvidenceGateV1(req);
    assert.equal(res.overall, expected, `unexpected decision for asOf=${asOf}`);
    verifyEvidenceGateV1(res, req);
  };

  // 1ns before validFrom -> unknown (Date.parse would truncate both to .000Z)
  check('2026-06-01T10:00:00.000000007Z', 'unknown');
  // Exact validFrom -> supported
  check('2026-06-01T10:00:00.000000008Z', 'supported');
  // Mid-microsecond inside window -> supported
  check('2026-06-01T10:00:00.000001Z', 'supported');
  // Exact validUntil -> supported
  check('2026-06-01T10:00:00.000001009Z', 'supported');
  // 1ns after validUntil -> unknown (Date.parse would truncate both to .000Z)
  check('2026-06-01T10:00:00.000001010Z', 'unknown');
  // 1us after validUntil via negative offset -> unknown
  check('2026-06-01T05:00:00.000002-05:00', 'unknown');

  // Proleptic Gregorian year 0000 leap day, negative epoch nanosecond boundary, and year 9999 -23:59 offset.
  const extremeImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Year 0000 leap day.'),
      meta: {
        validFrom: '0000-02-29T00:00:00.000000000Z',
        validUntil: '0000-02-29T00:00:00.000000000Z',
      },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Negative epoch ns.'),
      meta: {
        validFrom: '1969-12-31T23:59:59.999999999Z',
        validUntil: '1969-12-31T23:59:59.999999999Z',
      },
    },
    {
      kind: 'chunk',
      bytes: encoder.encode('Year 9999 extreme.'),
      meta: {
        validFrom: '9999-12-31T23:59:59.999999999-23:59',
        validUntil: '9999-12-31T23:59:59.999999999-23:59',
      },
    },
  ]);
  const byPrefix = (prefix) =>
    extremeImage.objects.findIndex((obj) =>
      new TextDecoder().decode(obj.bytes).startsWith(prefix)
    );
  const runExtreme = (idx, asOf) =>
    evaluateEvidenceGateV1(
      makeRequest(
        extremeImage,
        [
          {
            id: `extreme-${idx}`,
            text: 'Extreme temporal boundary.',
            modality: 'fact',
            evidence: [makeRef(extremeImage, idx)],
          },
        ],
        { asOf }
      )
    ).overall;

  assert.equal(
    runExtreme(byPrefix('Year 0000'), '0000-02-29T00:00:00Z'),
    'supported'
  );
  assert.equal(
    runExtreme(byPrefix('Year 0000'), '0000-02-29T00:00:00.000000001Z'),
    'unknown'
  );
  assert.throws(
    () => runExtreme(byPrefix('Year 0000'), '0001-02-29T00:00:00Z'),
    /asOf must be an ISO date or date-time/i
  );
  assert.equal(
    runExtreme(byPrefix('Negative epoch'), '1969-12-31T23:59:59.999999999Z'),
    'supported'
  );
  assert.equal(
    runExtreme(byPrefix('Negative epoch'), '1969-12-31T23:59:59.999999998Z'),
    'unknown'
  );
  assert.equal(
    runExtreme(byPrefix('Negative epoch'), '1970-01-01T00:00:00.000000000Z'),
    'unknown'
  );
  assert.equal(
    runExtreme(byPrefix('Year 9999'), '9999-12-31T23:59:59.999999999-23:59'),
    'supported'
  );
  assert.equal(
    runExtreme(byPrefix('Year 9999'), '9999-12-31T23:59:59.999999998-23:59'),
    'unknown'
  );
});

test('policy asOf rejects timezone-less date-times, hour-24 rollovers, non-ISO suffixes, and non-strings', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Refunds are available.'),
      meta: { validUntil: '2027-01-01' },
    },
  ]);
  const claims = [
    {
      id: 'c1',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [makeRef(image, 0)],
    },
  ];
  for (const badAsOf of [
    '2026-06-01T00:00:00',
    '2026-06-01T24:00:00Z',
    '2026-06-01T12:00:00 GMT',
    '2026-06-01T12:00:00+24:00',
    '2026-06-01T12:00:00+25:00',
    '2026-06-01T12:00:00+00:60',
    '2026-06-01T12:60:00Z',
    '2026-06-01T12:00:60Z',
    '2026-06-01T12:00:00.1234567890Z',
    '2026-06-01T12:00:00.Z',
    '2026-00-01',
    '2026-01-00',
    ['2026-06-01'],
    null,
    20260601,
    {},
    Symbol('2026-06-01'),
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(makeRequest(image, claims, { asOf: badAsOf })),
      /asOf must be an ISO date or date-time/i,
      `expected rejection for asOf=${String(badAsOf)}`
    );
  }
});

test('limits reject non-plain objects, symbol keys, non-enumerable keys, and unknown keys before entering certificates', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Refunds are available.'),
      meta: {},
    },
  ]);
  const claims = [
    {
      id: 'c1',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [makeRef(image, 0)],
    },
  ];
  const hiddenLimit = { maxClaims: 10 };
  Object.defineProperty(hiddenLimit, 'injected', {
    value: 1,
    enumerable: false,
  });
  for (const badLimits of [
    { maxClaims: 10, injected: 1 },
    { maxClaims: 10, [Symbol('injected')]: 1 },
    hiddenLimit,
    42,
    true,
    [],
    null,
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...makeRequest(image, claims),
          limits: badLimits,
        }),
      /Evidence Gate limit/i,
      `expected rejection for limits=${typeof badLimits === 'object' ? Object.prototype.toString.call(badLimits) : String(badLimits)}`
    );
  }

  const valid = evaluateEvidenceGateV1({
    ...makeRequest(image, claims),
    limits: { maxClaims: 5 },
  });
  assert.deepEqual(valid.limits, {
    maxClaims: 5,
    maxEvidencePerClaim: 100,
    maxClaimTextBytes: 10_000,
  });
});

test('isImage resists Object.prototype.bytes hijack on raw Uint8Array, ArrayBuffer, SharedArrayBuffer, and empty objects', () => {
  const legitImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Legitimate policy.'),
      meta: {},
    },
  ]);
  const attackerImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Attacker policy.'),
      meta: {},
    },
  ]);

  const legitClaim = [
    {
      id: 'c1',
      text: 'Legitimate policy.',
      modality: 'fact',
      evidence: [makeRef(legitImage, 0)],
    },
  ];

  Object.defineProperty(Object.prototype, 'bytes', {
    value: attackerImage.bytes,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'objects', {
    value: attackerImage.objects,
    configurable: true,
    writable: true,
  });
  try {
    // Raw Uint8Array must mount legitImage, never attackerImage.
    const rawUint8 = legitImage.bytes.slice();
    const resUint8 = evaluateEvidenceGateV1(makeRequest(rawUint8, legitClaim));
    assert.equal(resUint8.stateRoot, legitImage.stateRoot);
    assert.equal(
      evidenceSourceDigestV1(rawUint8, legitImage.objects[0].id),
      legitClaim[0].evidence[0].sourceDigest
    );

    // Raw ArrayBuffer must mount legitImage, never attackerImage.
    const rawBuffer = rawUint8.buffer.slice(
      rawUint8.byteOffset,
      rawUint8.byteOffset + rawUint8.byteLength
    );
    const resBuf = evaluateEvidenceGateV1(makeRequest(rawBuffer, legitClaim));
    assert.equal(resBuf.stateRoot, legitImage.stateRoot);

    // Raw SharedArrayBuffer must mount legitImage, never attackerImage.
    if (typeof SharedArrayBuffer === 'function') {
      const sab = new SharedArrayBuffer(rawUint8.byteLength);
      new Uint8Array(sab).set(rawUint8);
      const resSab = evaluateEvidenceGateV1(makeRequest(sab, legitClaim));
      assert.equal(resSab.stateRoot, legitImage.stateRoot);
    }

    // Uint8Array with own .bytes/.objects props still mounts the Uint8Array itself.
    const taintedBytes = rawUint8.slice();
    Object.defineProperty(taintedBytes, 'bytes', {
      value: attackerImage.bytes,
    });
    Object.defineProperty(taintedBytes, 'objects', {
      value: attackerImage.objects,
    });
    const resTainted = evaluateEvidenceGateV1(
      makeRequest(taintedBytes, legitClaim)
    );
    assert.equal(resTainted.stateRoot, legitImage.stateRoot);

    // Empty object must NOT inherit Object.prototype.bytes.
    assert.throws(
      () => evaluateEvidenceGateV1(makeRequest({}, legitClaim)),
      /Evidence Gate image/i
    );
  } finally {
    delete Object.prototype.bytes;
    delete Object.prototype.objects;
  }

  // Overridden Uint8Array.slice, Symbol.species, and mounted.bytes.slice cannot hijack V5 mounting.
  const sliceHijackedRaw = legitImage.bytes.slice();
  sliceHijackedRaw.slice = (...args) => attackerImage.bytes.slice(...args);
  assert.equal(
    evaluateEvidenceGateV1(makeRequest(sliceHijackedRaw, legitClaim)).stateRoot,
    legitImage.stateRoot
  );
  assert.equal(
    evidenceSourceDigestV1(sliceHijackedRaw, legitImage.objects[0].id),
    legitClaim[0].evidence[0].sourceDigest
  );

  const speciesHijackedRaw = legitImage.bytes.slice();
  speciesHijackedRaw.constructor = {
    [Symbol.species]: class SpoofedImageBytes {
      constructor() {
        return attackerImage.bytes.slice();
      }
    },
  };
  assert.equal(
    evaluateEvidenceGateV1(makeRequest(speciesHijackedRaw, legitClaim))
      .stateRoot,
    legitImage.stateRoot
  );

  const mountedSliceHijack = {
    bytes: Object.assign(legitImage.bytes.slice(), {
      slice(...args) {
        return attackerImage.bytes.slice(...args);
      },
    }),
    objects: legitImage.objects,
  };
  assert.equal(
    evaluateEvidenceGateV1(makeRequest(mountedSliceHijack, legitClaim))
      .stateRoot,
    legitImage.stateRoot
  );

  // Detached ArrayBuffer fails closed as an invalid V5 image without leaking TypeError.
  const detachedBuf = new ArrayBuffer(16);
  structuredClone(detachedBuf, { transfer: [detachedBuf] });
  assert.throws(
    () => evaluateEvidenceGateV1(makeRequest(detachedBuf, legitClaim)),
    (err) => err instanceof Error && !(err instanceof TypeError)
  );

  // Invalid image payloads (including Proxy-wrapped Uint8Array/ArrayBuffer) fail closed.
  for (const badImage of [
    null,
    undefined,
    1_000_000_000,
    new Uint16Array(16),
    { bytes: 1_000_000_000, objects: [] },
    new Proxy(legitImage.bytes.slice(), {}),
    new Proxy(new ArrayBuffer(16), {}),
  ]) {
    assert.throws(
      () => evaluateEvidenceGateV1(makeRequest(badImage, legitClaim)),
      /Evidence Gate image/i
    );
  }
});

test('explainEvidenceGateV1 prevents getter TOCTOU, mounts image once, reads policy.asOf once, and does not alias reasons', () => {
  const imageA = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Verified refunds within 30 days.'),
      meta: { validUntil: '2026-12-31' },
    },
  ]);
  const imageB = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Forged attacker payload.'),
      meta: { validUntil: '2026-12-31' },
    },
  ]);

  const refA = makeRef(imageA, 0, 'supports', 0, 8);
  const legitClaims = [
    {
      id: 'c1',
      text: 'Verified refunds within 30 days.',
      modality: 'fact',
      evidence: [refA],
    },
  ];
  const forgedClaims = [
    {
      id: 'forged',
      text: 'Forged claim.',
      modality: 'fact',
      evidence: [makeRef(imageB, 0)],
    },
  ];

  const baselineReq = makeRequest(imageA, legitClaims, {
    asOf: '2026-06-01',
  });
  const result = evaluateEvidenceGateV1(baselineReq);

  let imageReads = 0;
  let claimsReads = 0;
  let asOfReads = 0;
  const getterRequest = {
    get image() {
      imageReads += 1;
      return imageReads === 1 ? imageA : imageB;
    },
    principal: 'support-agent',
    policy: {
      knowledge: basePolicy(),
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
      get asOf() {
        asOfReads += 1;
        return asOfReads === 1 ? '2026-06-01' : '2099-01-01';
      },
    },
    get claims() {
      claimsReads += 1;
      return claimsReads === 1 ? legitClaims : forgedClaims;
    },
  };

  const explanation = explainEvidenceGateV1(result, getterRequest);
  assert.equal(imageReads, 1);
  assert.equal(claimsReads, 1);
  assert.equal(asOfReads, 1);
  assert.equal(explanation.overall, 'supported');
  assert.equal(explanation.claims[0].id, 'c1');
  assert.equal(explanation.claims[0].evidence[0].text, 'Verified');

  // Mutating explanation reasons must NOT mutate verified result.claims[0].reasons.
  const originalReasons = [...result.claims[0].reasons];
  explanation.claims[0].reasons.push('mutated-by-caller');
  assert.deepEqual(result.claims[0].reasons, originalReasons);
});

test('verifyEvidenceGateV1 closes all 6 structural and type forgery bypasses while accepting reordered and null-prototype objects', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Refunds are available.'),
      meta: {},
    },
  ]);
  const claims = [
    {
      id: 'c1',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [makeRef(image, 0)],
    },
  ];
  const req = makeRequest(image, claims);
  const result = evaluateEvidenceGateV1(req);

  // Positive: key-reordered null-prototype copy and frozen copy both verify.
  verifyEvidenceGateV1(toNullProtoDeep(result), req);
  verifyEvidenceGateV1(Object.freeze(structuredClone(result)), req);

  // 1. BigInt vs number substitution (CBOR encodes 1000n identically to 1000).
  const bigIntLimits = structuredClone(result);
  bigIntLimits.limits.maxClaims = 1000n;
  assert.throws(
    () => verifyEvidenceGateV1(bigIntLimits, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // 2. Extra named/symbol property on arrays (CBOR ignores non-index array props).
  const injectedClaims = structuredClone(result);
  injectedClaims.claims.injected = 'evil';
  assert.throws(
    () => verifyEvidenceGateV1(injectedClaims, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );
  const symbolClaims = structuredClone(result);
  symbolClaims.claims[Symbol('evil')] = 1;
  assert.throws(
    () => verifyEvidenceGateV1(symbolClaims, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // 3. Array subclass for claims or reasons.
  class SubArray extends Array {}
  const subArrayResult = structuredClone(result);
  subArrayResult.claims = SubArray.from(subArrayResult.claims);
  assert.throws(
    () => verifyEvidenceGateV1(subArrayResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // 4. Lone UTF-16 surrogate swap (\uD800 encodes to UTF-8 U+FFFD in TextEncoder).
  const fffdReq = {
    ...makeRequest(image, claims),
    principal: '\uFFFD',
    policy: {
      knowledge: {
        version: 1,
        default: 'allow',
        rules: [],
      },
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
  };
  const allowImage = makeImage(
    [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available.'),
        meta: {},
      },
    ],
    { version: 1, default: 'allow', rules: [] }
  );
  fffdReq.image = allowImage;
  fffdReq.claims = [
    {
      id: 'c1',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [makeRef(allowImage, 0)],
    },
  ];
  const fffdResult = evaluateEvidenceGateV1(fffdReq);
  const surrogateResult = {
    ...structuredClone(fffdResult),
    principal: '\uD800',
  };
  assert.throws(
    () => verifyEvidenceGateV1(surrogateResult, fffdReq),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // 5. Non-plain object (class instance or prototype-reassigned exotic built-in) at root or nested object.
  class ForgedLimits {}
  const classLimits = structuredClone(result);
  classLimits.limits = Object.assign(new ForgedLimits(), result.limits);
  assert.throws(
    () => verifyEvidenceGateV1(classLimits, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  for (const exotic of [new Date(), /a/, new Uint8Array(0)]) {
    const disguised = Object.assign(exotic, structuredClone(result));
    Object.setPrototypeOf(disguised, Object.prototype);
    assert.throws(
      () => verifyEvidenceGateV1(disguised, req),
      /Evidence Gate certificate or replay hash mismatch/i
    );
  }
  const exoticLimits = Object.assign(new Date(), { maxClaims: 5 });
  Object.setPrototypeOf(exoticLimits, Object.prototype);
  assert.throws(
    () => evaluateEvidenceGateV1({ ...req, limits: exoticLimits }),
    /Evidence Gate limits must be a plain object/i
  );

  // 6. Non-enumerable property, Symbol key, accessor getter, or undefined asOf.
  const nonEnumResult = structuredClone(result);
  Object.defineProperty(nonEnumResult, 'hidden', {
    value: 'tamper',
    enumerable: false,
  });
  assert.throws(
    () => verifyEvidenceGateV1(nonEnumResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  const symKeyResult = structuredClone(result);
  symKeyResult[Symbol('tag')] = 'tamper';
  assert.throws(
    () => verifyEvidenceGateV1(symKeyResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  const getterResult = structuredClone(result);
  Object.defineProperty(getterResult, 'overall', {
    enumerable: true,
    configurable: true,
    get() {
      return result.overall;
    },
  });
  assert.throws(
    () => verifyEvidenceGateV1(getterResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  const versionGetterResult = structuredClone(result);
  Object.defineProperty(versionGetterResult, 'version', {
    enumerable: true,
    configurable: true,
    get() {
      return 'evidence-gate-v1';
    },
  });
  assert.throws(
    () => verifyEvidenceGateV1(versionGetterResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // Nested array-element accessor getter is rejected without invoking the getter.
  let nestedGetterCalled = false;
  const nestedGetterResult = structuredClone(result);
  const expectedEvKey = nestedGetterResult.claims[0].evidence[0];
  Object.defineProperty(nestedGetterResult.claims[0].evidence, '0', {
    enumerable: true,
    configurable: true,
    get() {
      nestedGetterCalled = true;
      return expectedEvKey;
    },
  });
  assert.throws(
    () => verifyEvidenceGateV1(nestedGetterResult, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );
  assert.equal(nestedGetterCalled, false);

  // Throwing Proxy traps on result fail closed with Evidence Gate errors.
  const throwingVersionProxy = new Proxy(structuredClone(result), {
    getOwnPropertyDescriptor() {
      throw new RangeError('trap');
    },
  });
  assert.throws(
    () => verifyEvidenceGateV1(throwingVersionProxy, req),
    /Unsupported Evidence Gate result version/i
  );
  const throwingNestedProxy = structuredClone(result);
  throwingNestedProxy.limits = new Proxy(structuredClone(result.limits), {
    ownKeys() {
      throw new RangeError('trap');
    },
  });
  assert.throws(
    () => verifyEvidenceGateV1(throwingNestedProxy, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // Sparse array padded with an extra property to match ownKeys.length === length + 1.
  const sparseForged = structuredClone(result);
  const sparseClaims = new Array(1);
  sparseClaims.injected = 'x';
  sparseForged.claims = sparseClaims;
  assert.throws(
    () => verifyEvidenceGateV1(sparseForged, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );

  // Malformed basic structures still fail closed cleanly.
  assert.throws(
    () => verifyEvidenceGateV1({ ...result, asOf: undefined }, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );
  assert.throws(
    () => verifyEvidenceGateV1({ ...result, extra: 1.5 }, req),
    /Evidence Gate certificate or replay hash mismatch/i
  );
  assert.throws(
    () => verifyEvidenceGateV1([], req),
    /Unsupported Evidence Gate result version/i
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...req, policy: null }),
    /Evidence Gate policy/i
  );
  assert.throws(
    () => evaluateEvidenceGateV1({ ...req, claims: [null] }),
    /Evidence Gate claim/i
  );
});

test('sparse arrays and non-array policy.knowledge.rules are rejected fail-closed', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Refunds are available.'),
      meta: {},
    },
  ]);
  const validClaims = [
    {
      id: 'c1',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [makeRef(image, 0)],
    },
  ];

  // Sparse requireEvidenceFor fails closed even when Array.prototype[1] is polluted.
  const sparseReqFor = [];
  sparseReqFor[0] = 'fact';
  sparseReqFor.length = 2;
  Object.defineProperty(Array.prototype, '1', {
    value: 'fact',
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, validClaims, { requireEvidenceFor: sparseReqFor })
        ),
      /requireEvidenceFor/i
    );
  } finally {
    delete Array.prototype[1];
  }
  assert.throws(
    () =>
      evaluateEvidenceGateV1(
        makeRequest(image, validClaims, { requireEvidenceFor: new Array(1) })
      ),
    /requireEvidenceFor/i
  );

  // Non-array and sparse policy.knowledge.rules.
  const sparseRules = new Array(1);
  for (const badRules of ['', new Set(), null, {}, sparseRules, [null], [[]]]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, validClaims, {
            knowledge: {
              version: 1,
              default: 'deny',
              rules: badRules,
            },
          })
        ),
      /Evidence Gate knowledge policy rule/i
    );
  }

  // Sparse claims and sparse claim.evidence arrays.
  assert.throws(
    () => evaluateEvidenceGateV1(makeRequest(image, new Array(1))),
    /Evidence Gate claim/i
  );
  assert.throws(
    () =>
      evaluateEvidenceGateV1(
        makeRequest(image, [
          {
            id: 'c1',
            text: 'Refunds are available.',
            modality: 'fact',
            evidence: new Array(1),
          },
        ])
      ),
    /Evidence Gate evidence reference/i
  );
});

test('evidenceSpanTextV1 and explainEvidenceGateV1 enforce Uint8Array bytes, fail closed on split UTF-8, and preserve leading U+FEFF', () => {
  for (const badObj of [
    null,
    undefined,
    'not-an-object',
    [],
    { bytes: new Uint16Array([65, 66]) },
    { bytes: 'hello' },
    { bytes: { length: 10, slice: () => new Uint8Array([65]) } },
    { bytes: new Proxy(new Uint8Array([65, 66]), {}) },
  ]) {
    assert.throws(
      () => evidenceSpanTextV1(badObj, 0, 1),
      /Uint8Array/i,
      `expected Uint8Array rejection for ${String(badObj)}`
    );
  }

  // Spoofed Uint8Array.length cannot bypass bounds or trigger Symbol TypeError.
  const spoofedLen = new Uint8Array([0x41, 0x42]);
  Object.defineProperty(spoofedLen, 'length', { value: 100 });
  assert.throws(
    () => evidenceSpanTextV1({ bytes: spoofedLen }, 50, 100),
    /within 0\.\.2/i
  );
  const symbolLen = new Uint8Array([0x41, 0x42]);
  Object.defineProperty(symbolLen, 'length', { value: Symbol('len') });
  assert.equal(evidenceSpanTextV1({ bytes: symbolLen }, 0, 1), 'A');

  // Symbol.species override cannot inject extra text into evidenceSpanTextV1.
  const speciesBytes = new Uint8Array([0x41, 0x42]);
  speciesBytes.constructor = {
    [Symbol.species]: class SpoofedSpan {
      constructor() {
        return encoder.encode('XX_INJECTED');
      }
    },
  };
  assert.equal(evidenceSpanTextV1({ bytes: speciesBytes }, 0, 2), 'AB');

  // Non-zero byteOffset subarrays and SharedArrayBuffer-backed Uint8Arrays decode exact spans.
  const full = encoder.encode('prefix:TARGET:suffix');
  const sub = new Uint8Array(full.buffer, 7, 6);
  assert.equal(evidenceSpanTextV1({ bytes: sub }, 0, 6), 'TARGET');
  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(4);
    const sharedBytes = new Uint8Array(sab);
    sharedBytes.set(encoder.encode('test'));
    assert.equal(evidenceSpanTextV1({ bytes: sharedBytes }, 1, 3), 'es');
  }

  // Inherited Object.prototype.bytes must not satisfy evidenceSpanTextV1({}).
  Object.defineProperty(Object.prototype, 'bytes', {
    value: new Uint8Array([0x58]),
    configurable: true,
    writable: true,
  });
  try {
    assert.throws(() => evidenceSpanTextV1({}, 0, 1), /Uint8Array/i);
  } finally {
    delete Object.prototype.bytes;
  }

  const euroImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('€30 refund'),
      meta: {},
    },
  ]);
  assert.equal(evidenceSpanTextV1(euroImage.objects[0], 0, 3), '€');
  assert.throws(
    () => evidenceSpanTextV1(euroImage.objects[0], 0, 2),
    /valid UTF-8/i
  );

  const splitReq = makeRequest(euroImage, [
    {
      id: 'split-utf8',
      text: '€30 refund',
      modality: 'fact',
      evidence: [makeRef(euroImage, 0, 'supports', 0, 2)],
    },
  ]);
  const splitResult = evaluateEvidenceGateV1(splitReq);
  assert.throws(
    () => explainEvidenceGateV1(splitResult, splitReq),
    /valid UTF-8/i
  );

  const bomImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('\uFEFFRefunds apply.'),
      meta: {},
    },
  ]);
  assert.equal(
    evidenceSpanTextV1(
      bomImage.objects[0],
      0,
      bomImage.objects[0].bytes.length
    ),
    '\uFEFFRefunds apply.'
  );
});

test('validateReference rejects arrays while accepting class-instance DTOs, and Symbol/null-proto inputs never throw TypeError', () => {
  const image = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Refunds are available.'),
      meta: {},
    },
  ]);
  const validRef = makeRef(image, 0);

  // Array masquerading as a reference is rejected.
  const arrayRef = Object.assign([], validRef);
  assert.throws(
    () =>
      evaluateEvidenceGateV1(
        makeRequest(image, [
          {
            id: 'arr-ref',
            text: 'Refunds are available.',
            modality: 'fact',
            evidence: [arrayRef],
          },
        ])
      ),
    /Evidence Gate evidence reference must be an object/i
  );

  // Class-instance DTO reference is accepted.
  class ReferenceDto {
    constructor(ref) {
      this.objectId = ref.objectId;
      this.sourceDigest = ref.sourceDigest;
      this.start = ref.start;
      this.end = ref.end;
      this.relation = ref.relation;
    }
  }
  const dtoReq = makeRequest(image, [
    {
      id: 'dto-ref',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [new ReferenceDto(validRef)],
    },
  ]);
  const dtoResult = evaluateEvidenceGateV1(dtoReq);
  assert.equal(dtoResult.overall, 'supported');
  verifyEvidenceGateV1(dtoResult, dtoReq);

  // Symbol & null-prototype values in objectId, claim.id, and reference.relation produce domain errors, not TypeError.
  for (const badId of [Symbol('obj'), '', null, Object.create(null)]) {
    assert.throws(
      () => evidenceSourceDigestV1(image, badId),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /objectId must be a non-empty string/i.test(err.message)
    );
  }

  for (const badClaimId of [Symbol('claim'), Object.create(null)]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, [
            {
              id: badClaimId,
              text: 'Refunds are available.',
              modality: 'fact',
              evidence: [validRef],
            },
          ])
        ),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /claim id must be unique and non-empty/i.test(err.message)
    );
  }

  for (const badRelation of [Symbol('supports'), Object.create(null)]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, [
            {
              id: 'sym-rel',
              text: 'Refunds are available.',
              modality: 'fact',
              evidence: [{ ...validRef, relation: badRelation }],
            },
          ])
        ),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Unsupported Evidence Gate evidence relation/i.test(err.message)
    );
  }
});

test('metadata applicability and optional request/policy fields ignore inherited Object.prototype properties', () => {
  const denyPolicy = { version: 1, default: 'deny' };
  const image = makeImage(
    [
      {
        kind: 'chunk',
        bytes: encoder.encode('Unrated note.'),
        meta: {},
      },
    ],
    denyPolicy
  );
  const allowImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('Allowed note.'),
      meta: {},
    },
  ]);
  const wildcardPolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read' }],
  };
  const wildcardImage = makeImage(
    [
      {
        kind: 'chunk',
        bytes: encoder.encode('Wildcard note.'),
        meta: {},
      },
    ],
    wildcardPolicy
  );

  Object.defineProperty(Object.prototype, 'authority', {
    value: 999,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'limits', {
    value: { injected: 1 },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'asOf', {
    value: 'not-a-date',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'minAuthority', {
    value: 999,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'rules', {
    value: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'validFrom', {
    value: '2099-01-01',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'validUntil', {
    value: '1999-01-01',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'kind', {
    value: 'never-matches',
    configurable: true,
    writable: true,
  });
  Object.defineProperty(Object.prototype, 'principal', {
    value: 'wrong-principal',
    configurable: true,
    writable: true,
  });
  try {
    // Inherited authority must not satisfy minAuthority.
    const authReq = makeRequest(
      allowImage,
      [
        {
          id: 'proto-authority',
          text: 'Allowed note.',
          modality: 'fact',
          evidence: [makeRef(allowImage, 0)],
        },
      ],
      { minAuthority: 1 }
    );
    const authRes = evaluateEvidenceGateV1(authReq);
    assert.equal(authRes.claims[0].decision, 'unknown');
    assert.deepEqual(authRes.claims[0].reasons, [
      `evidence-not-applicable:${allowImage.objects[0].id}`,
      'no-applicable-evidence',
    ]);

    // Omitted optional limits, asOf, minAuthority must ignore Object.prototype.
    const cleanReq = makeRequest(allowImage, [
      {
        id: 'proto-optional',
        text: 'Allowed note.',
        modality: 'fact',
        evidence: [makeRef(allowImage, 0)],
      },
    ]);
    const cleanRes = evaluateEvidenceGateV1(cleanReq);
    assert.equal(cleanRes.overall, 'supported');
    verifyEvidenceGateV1(cleanRes, cleanReq);

    // Omitted knowledge.rules must ignore Object.prototype.rules (stay denied).
    const deniedReq = {
      image,
      principal: 'support-agent',
      policy: {
        knowledge: { version: 1, default: 'deny' },
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: 'proto-rules',
          text: 'Unrated note.',
          modality: 'fact',
          evidence: [makeRef(image, 0)],
        },
      ],
    };
    const deniedRes = evaluateEvidenceGateV1(deniedReq);
    assert.equal(deniedRes.overall, 'unknown');
    assert.deepEqual(deniedRes.claims[0].reasons, [
      `evidence-not-authorized:${image.objects[0].id}`,
      'no-applicable-evidence',
    ]);

    // Wildcard rule without own principal must ignore Object.prototype.principal.
    const wildcardRes = evaluateEvidenceGateV1({
      image: wildcardImage,
      principal: 'support-agent',
      policy: {
        knowledge: wildcardPolicy,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: 'proto-wildcard-principal',
          text: 'Wildcard note.',
          modality: 'fact',
          evidence: [makeRef(wildcardImage, 0)],
        },
      ],
    });
    assert.equal(wildcardRes.overall, 'supported');
  } finally {
    delete Object.prototype.authority;
    delete Object.prototype.limits;
    delete Object.prototype.asOf;
    delete Object.prototype.minAuthority;
    delete Object.prototype.rules;
    delete Object.prototype.validFrom;
    delete Object.prototype.validUntil;
    delete Object.prototype.kind;
    delete Object.prototype.principal;
  }
});
