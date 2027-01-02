import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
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
    -0,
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
      `expected rejection for minAuthority=${Object.is(badMin, -0) ? '-0' : String(badMin)}`
    );
  }
  const zeroReq = makeRequest(image, claims, { minAuthority: 0 });
  const zeroRes = evaluateEvidenceGateV1(zeroReq);
  assert.equal(zeroRes.overall, 'supported');
  verifyEvidenceGateV1(zeroRes, zeroReq);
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

test('isImage resists inherited bytes/objects hijack on raw Uint8Array, ArrayBuffer, SharedArrayBuffer, and prototype-inheriting objects', () => {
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

  // Object inheriting bytes/objects via prototype must NOT satisfy isImage.
  const inheritedImage = Object.create({
    bytes: attackerImage.bytes,
    objects: attackerImage.objects,
  });
  assert.throws(
    () => evaluateEvidenceGateV1(makeRequest(inheritedImage, legitClaim)),
    /Evidence Gate image/i
  );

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

  const rejectedPromise = Promise.reject(new Error('silent'));
  rejectedPromise.catch(() => {});
  const exoticInstances = [
    new Date(),
    /a/,
    new Uint8Array(0),
    new Error('stripped'),
    new Map(),
    new Map().entries(),
    new Set().values(),
    [1][Symbol.iterator](),
    'a'[Symbol.iterator](),
    'a'.matchAll(/a/g),
    new Event('x'),
    new ReadableStream(),
    new Intl.DateTimeFormat(),
    new DOMException('x'),
    new WeakRef({}),
    new FinalizationRegistry(() => {}),
    Promise.resolve(1),
    rejectedPromise,
  ];
  for (const exotic of exoticInstances) {
    const disguised = Object.assign(exotic, structuredClone(result));
    Object.setPrototypeOf(disguised, Object.prototype);
    assert.throws(
      () => verifyEvidenceGateV1(disguised, req),
      /Evidence Gate certificate or replay hash mismatch/i
    );
    Object.setPrototypeOf(disguised, null);
    assert.throws(
      () => verifyEvidenceGateV1(disguised, req),
      /Evidence Gate certificate or replay hash mismatch/i
    );
  }
  const { proxy: revokedResultProxy, revoke: revokeResult } = Proxy.revocable(
    structuredClone(result),
    {}
  );
  revokeResult();
  assert.throws(
    () => verifyEvidenceGateV1(revokedResultProxy, req),
    /Evidence Gate/i
  );

  const tagSpoofedErrLimits = Object.assign(new Error('spoofed'), {
    maxClaims: 5,
  });
  Object.defineProperty(tagSpoofedErrLimits, Symbol.toStringTag, {
    value: 'Object',
    configurable: true,
  });
  Object.setPrototypeOf(tagSpoofedErrLimits, null);
  const { proxy: revokedLimitsProxy, revoke: revokeLimits } = Proxy.revocable(
    { maxClaims: 5 },
    {}
  );
  revokeLimits();
  const rejectedLimitsPromise = Promise.reject(new Error('silent-limits'));
  rejectedLimitsPromise.catch(() => {});
  for (const badExoticLimits of [
    Object.setPrototypeOf(
      Object.assign(new Date(), { maxClaims: 5 }),
      Object.prototype
    ),
    Object.setPrototypeOf(
      Object.assign(new Error('stripped'), { maxClaims: 5 }),
      null
    ),
    tagSpoofedErrLimits,
    Object.setPrototypeOf(
      Object.assign(new WeakRef({}), { maxClaims: 5 }),
      null
    ),
    Object.setPrototypeOf(
      Object.assign(new FinalizationRegistry(() => {}), { maxClaims: 5 }),
      null
    ),
    Object.setPrototypeOf(
      Object.assign(Promise.resolve(1), { maxClaims: 5 }),
      null
    ),
    Object.setPrototypeOf(
      Object.assign(rejectedLimitsPromise, { maxClaims: 5 }),
      null
    ),
    revokedLimitsProxy,
  ]) {
    assert.throws(
      () => evaluateEvidenceGateV1({ ...req, limits: badExoticLimits }),
      /Evidence Gate limits must be a plain object/i
    );
  }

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

  // Sparse requireEvidenceFor fails closed even when a local array prototype defines index 1.
  const sparseReqFor = [];
  sparseReqFor[0] = 'fact';
  sparseReqFor.length = 2;
  const sparseArrayProto = Object.create(Array.prototype);
  sparseArrayProto[1] = 'fact';
  Object.setPrototypeOf(sparseReqFor, sparseArrayProto);
  assert.throws(
    () =>
      evaluateEvidenceGateV1(
        makeRequest(image, validClaims, { requireEvidenceFor: sparseReqFor })
      ),
    /requireEvidenceFor/i
  );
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

  // Inherited prototype.bytes must not satisfy evidenceSpanTextV1.
  const inheritedSpanObj = Object.create({ bytes: new Uint8Array([0x58]) });
  assert.throws(
    () => evidenceSpanTextV1(inheritedSpanObj, 0, 1),
    /Uint8Array/i
  );

  const euroImage = makeImage([
    {
      kind: 'chunk',
      bytes: encoder.encode('\u20AC30 refund'),
      meta: {},
    },
  ]);
  assert.equal(evidenceSpanTextV1(euroImage.objects[0], 0, 3), '\u20AC');
  assert.throws(
    () => evidenceSpanTextV1(euroImage.objects[0], 0, 2),
    /valid UTF-8/i
  );

  const splitReq = makeRequest(euroImage, [
    {
      id: 'split-utf8',
      text: '\u20AC30 refund',
      modality: 'fact',
      evidence: [makeRef(euroImage, 0, 'supports', 0, 2)],
    },
  ]);
  assert.throws(
    () => evaluateEvidenceGateV1(splitReq),
    /Evidence Gate span bytes must be valid UTF-8\./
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

test('optional request/policy/rule fields ignore inherited prototype properties without mutating globals', () => {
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
  const wildcardRule = Object.assign(
    Object.create({ principal: 'wrong-principal', kind: 'never-matches' }),
    { effect: 'allow', action: 'read' }
  );
  const wildcardPolicy = {
    version: 1,
    default: 'deny',
    rules: [wildcardRule],
  };
  const wildcardImage = makeImage(
    [
      {
        kind: 'chunk',
        bytes: encoder.encode('Wildcard note.'),
        meta: {},
      },
    ],
    {
      version: 1,
      default: 'deny',
      rules: [{ effect: 'allow', action: 'read' }],
    }
  );

  // Omitted optional limits, asOf, minAuthority must ignore inherited prototype fields.
  const inheritedPolicy = Object.assign(
    Object.create({ asOf: 'not-a-date', minAuthority: 999 }),
    {
      knowledge: basePolicy(),
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    }
  );
  const cleanReq = Object.assign(Object.create({ limits: { injected: 1 } }), {
    image: allowImage,
    principal: 'support-agent',
    policy: inheritedPolicy,
    claims: [
      {
        id: 'proto-optional',
        text: 'Allowed note.',
        modality: 'fact',
        evidence: [makeRef(allowImage, 0)],
      },
    ],
  });
  const cleanRes = evaluateEvidenceGateV1(cleanReq);
  assert.equal(cleanRes.overall, 'supported');
  verifyEvidenceGateV1(cleanRes, cleanReq);

  // Omitted knowledge.rules must ignore inherited prototype.rules (stay denied).
  const inheritedKnowledge = Object.assign(
    Object.create({
      rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
    }),
    { version: 1, default: 'deny' }
  );
  const deniedReq = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge: inheritedKnowledge,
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

  // Wildcard rule without own principal/kind must ignore inherited prototype principal/kind.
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
});

test('Wave-12 guards: stripped Web/generator exotics, unhandled rejected Promise, forged Object ctor, O(1) sparse, 0 -> -0 mutLen, shrunk resizable buffer, and revoked Proxy', async () => {
  let unhandledCount = 0;
  const onUnhandled = () => {
    unhandledCount += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const image = makeImage([
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available.'),
        meta: {},
      },
    ]);
    const validRef = makeRef(image, 0);
    const baseReq = makeRequest(image, [
      {
        id: 'c1',
        text: 'Refunds are available.',
        modality: 'fact',
        evidence: [validRef],
      },
    ]);
    const baseline = evaluateEvidenceGateV1(baseReq);

    // Cross-realm plain limits are accepted; cross-realm custom class limits are rejected.
    const crossRealmLimits = vm.runInNewContext('({ maxClaims: 7 })');
    const crossRealmRes = evaluateEvidenceGateV1({
      ...baseReq,
      limits: crossRealmLimits,
    });
    assert.equal(crossRealmRes.limits.maxClaims, 7);
    verifyEvidenceGateV1(crossRealmRes, {
      ...baseReq,
      limits: crossRealmLimits,
    });
    const crossRealmClassLimits = vm.runInNewContext(
      'new (class ForeignLimits { constructor() { this.maxClaims = 7; } })()'
    );
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...baseReq,
          limits: crossRealmClassLimits,
        }),
      /Evidence Gate limits must be a plain object/i
    );

    // Forged function Object() constructor and Object.create(new Date()) fail closed on both limits and result.
    function ForgedObject() {}
    Object.defineProperty(ForgedObject, 'name', { value: 'Object' });
    const forgedProto = Object.create(null);
    Object.defineProperty(forgedProto, 'constructor', {
      value: ForgedObject,
      enumerable: false,
    });
    const forgedLimits = Object.assign(Object.create(forgedProto), {
      maxClaims: 5,
    });
    const dateDerivedLimits = Object.assign(Object.create(new Date()), {
      maxClaims: 5,
    });
    const genLimits = (function* () {
      yield 1;
    })();
    Object.setPrototypeOf(genLimits, null);
    Object.assign(genLimits, { maxClaims: 5 });

    // Rejected Promise fixtures attach immediate .catch(() => {}) so failed assertions never leak async activity.
    const rawRejectedLimits = Promise.reject(new Error('unhandled-limits'));
    rawRejectedLimits.catch(() => {});
    const unhandledRejectedLimits = Object.assign(
      Object.setPrototypeOf(rawRejectedLimits, null),
      { maxClaims: 5 }
    );
    const rawRejectedResult = Promise.reject(new Error('unhandled-result'));
    rawRejectedResult.catch(() => {});
    const unhandledRejectedResult = Object.assign(
      Object.setPrototypeOf(rawRejectedResult, null),
      structuredClone(baseline)
    );

    const strippedWebLimits = [
      new Map().entries(),
      new Set().values(),
      [1][Symbol.iterator](),
      'a'[Symbol.iterator](),
      'a'.matchAll(/a/g),
      new Event('x'),
      new ReadableStream(),
      new Intl.DateTimeFormat(),
      new DOMException('x'),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['x']),
      new TextEncoder(),
      new TextDecoder(),
    ].map((instance) =>
      Object.assign(Object.setPrototypeOf(instance, null), { maxClaims: 5 })
    );

    for (const badLimits of [
      forgedLimits,
      dateDerivedLimits,
      genLimits,
      unhandledRejectedLimits,
      ...strippedWebLimits,
    ]) {
      assert.throws(
        () => evaluateEvidenceGateV1({ ...baseReq, limits: badLimits }),
        /Evidence Gate limits must be a plain object/i
      );
    }

    assert.throws(
      () => verifyEvidenceGateV1(unhandledRejectedResult, baseReq),
      /Evidence Gate certificate or replay hash mismatch/i
    );

    // Explicit regressions for stripped DOMException, Headers, Intl.Segmenter, Intl.DisplayNames,
    // EventTarget, FormData, Response, and Request (both null & Object.prototype, direct & prototype-derived).
    const exoticFactories = [
      () => new DOMException('x'),
      () => new Headers(),
      () => new Intl.Segmenter('en-US'),
      () => new Intl.DisplayNames('en-US', { type: 'region' }),
      () => new EventTarget(),
      () => new FormData(),
      () => new Response('ok'),
      () => new Request('https://example.com'),
    ];
    for (const makeExotic of exoticFactories) {
      for (const proto of [null, Object.prototype]) {
        const strippedLimits = Object.assign(
          Object.setPrototypeOf(makeExotic(), proto),
          { maxClaims: 5 }
        );
        assert.throws(
          () => evaluateEvidenceGateV1({ ...baseReq, limits: strippedLimits }),
          /Evidence Gate limits must be a plain object/i
        );
        const strippedResult = Object.assign(
          Object.setPrototypeOf(makeExotic(), proto),
          structuredClone(baseline)
        );
        assert.throws(
          () => verifyEvidenceGateV1(strippedResult, baseReq),
          /Evidence Gate certificate or replay hash mismatch/i
        );
      }
      const derivedLimits = Object.assign(
        Object.create(Object.setPrototypeOf(makeExotic(), null)),
        { maxClaims: 5 }
      );
      assert.throws(
        () => evaluateEvidenceGateV1({ ...baseReq, limits: derivedLimits }),
        /Evidence Gate limits must be a plain object/i
      );
    }

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandledCount, 0);

    // Shrunk out-of-bounds resizable ArrayBuffer Uint8Array view fails closed without leaking raw RangeError/TypeError.
    if (typeof ArrayBuffer === 'function') {
      let rab;
      try {
        rab = new ArrayBuffer(64, { maxByteLength: 128 });
      } catch {
        rab = null;
      }
      if (rab && typeof rab.resize === 'function') {
        const view = new Uint8Array(rab, 32, 16);
        rab.resize(8);
        assert.throws(
          () => evaluateEvidenceGateV1(makeRequest(view, baseReq.claims)),
          (err) =>
            err instanceof Error &&
            !(err instanceof TypeError) &&
            !(err instanceof RangeError) &&
            /Evidence Gate image/i.test(err.message)
        );
        assert.throws(
          () => evidenceSpanTextV1({ bytes: view }, 0, 1),
          (err) =>
            err instanceof Error &&
            !(err instanceof TypeError) &&
            !(err instanceof RangeError) &&
            /Uint8Array/i.test(err.message)
        );
      }
    }

    // O(1) huge sparse arrays fail fast without hanging.
    const hugeSparse = new Array(10_000_000);
    const startMs = Date.now();
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...baseReq,
          limits: { maxClaims: 20_000_000 },
          claims: hugeSparse,
        }),
      /Evidence Gate claim must be an object/i
    );
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, baseReq.claims, {
            requireEvidenceFor: hugeSparse,
          })
        ),
      /requireEvidenceFor/i
    );
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, baseReq.claims, {
            knowledge: { version: 1, default: 'deny', rules: hugeSparse },
          })
        ),
      /Evidence Gate knowledge policy rules/i
    );
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...baseReq,
          limits: { maxEvidencePerClaim: 20_000_000 },
          claims: [
            {
              id: 'c1',
              text: 'Refunds are available.',
              modality: 'fact',
              evidence: hugeSparse,
            },
          ],
        }),
      /Evidence Gate evidence reference must be an object/i
    );
    assert.ok(Date.now() - startMs < 2000, 'huge sparse checks must be O(1)');

    // 0 -> -0 mutating length Proxy fails closed.
    let lenReads = 0;
    const mutLenRules = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        evaluateEvidenceGateV1(
          makeRequest(image, baseReq.claims, {
            knowledge: { version: 1, default: 'deny', rules: mutLenRules },
          })
        ),
      /Evidence Gate knowledge policy rules/i
    );

    // Revoked Proxy image or policy fails closed with Evidence Gate domain Error.
    const revokedImg = Proxy.revocable({}, {});
    revokedImg.revoke();
    assert.throws(
      () =>
        evaluateEvidenceGateV1(makeRequest(revokedImg.proxy, baseReq.claims)),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Evidence Gate image/i.test(err.message)
    );
    const revokedReq = Proxy.revocable({}, {});
    revokedReq.revoke();
    assert.throws(
      () => evaluateEvidenceGateV1(revokedReq.proxy),
      (err) =>
        err instanceof Error &&
        !(err instanceof TypeError) &&
        /Evidence Gate/i.test(err.message)
    );
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
