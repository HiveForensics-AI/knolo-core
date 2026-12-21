import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  evaluateEvidenceGateV1,
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

function makeDenyFixture() {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'deny', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Confidential internal margin policy.'),
        meta: {
          validFrom: '2026-01-01',
          validUntil: '2027-01-01',
          authority: 5,
        },
      },
    ],
  });
  return { image, knowledge };
}

function makeAllowFixture() {
  const knowledge = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledge,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta: {
          validFrom: '2026-01-01',
          validUntil: '2027-01-01',
          authority: 5,
        },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 14 days.'),
        meta: {
          validFrom: '2026-01-01',
          validUntil: '2027-01-01',
          authority: 5,
        },
      },
    ],
  });
  return { image, knowledge };
}

function makeRef(image, idx = 0, relation = 'supports') {
  const obj = image.objects[idx];
  return {
    objectId: obj.id,
    sourceDigest: evidenceSourceDigestV1(image, obj.id),
    start: 0,
    end: obj.bytes.length,
    relation,
  };
}

test('snapshots policy.knowledge once to prevent TOCTOU authorization bypass', () => {
  const { image, knowledge } = makeDenyFixture();
  let knowledgeReads = 0;
  const policy = {
    onConflict: 'contested',
    requireEvidenceFor: ['fact'],
    get knowledge() {
      knowledgeReads += 1;
      return knowledgeReads === 1
        ? knowledge
        : {
            version: 1,
            default: 'allow',
            rules: [
              { effect: 'allow', action: 'read', principal: 'support-agent' },
            ],
          };
    },
  };

  const result = evaluateEvidenceGateV1({
    image,
    principal: 'support-agent',
    policy,
    claims: [
      {
        id: 'secret-claim',
        text: 'Confidential internal margin policy.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  });

  assert.equal(knowledgeReads, 1);
  assert.equal(result.claims[0].decision, 'unknown');
  assert.ok(
    result.claims[0].reasons.includes(
      `evidence-not-authorized:${image.objects[0].id}`
    )
  );
});

test('snapshots nested knowledge policy rule properties once to prevent rule-flipping TOCTOU', () => {
  const { image } = makeDenyFixture();
  let effectReads = 0;
  const mutatingRule = {
    action: 'read',
    principal: 'support-agent',
    get effect() {
      effectReads += 1;
      return effectReads === 1 ? 'deny' : 'allow';
    },
  };
  const policy = {
    knowledge: {
      version: 1,
      default: 'deny',
      rules: [mutatingRule],
    },
    onConflict: 'contested',
    requireEvidenceFor: ['fact'],
  };

  const result = evaluateEvidenceGateV1({
    image,
    principal: 'support-agent',
    policy,
    claims: [
      {
        id: 'rule-flip-claim',
        text: 'Confidential internal margin policy.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  });

  assert.equal(effectReads, 1);
  assert.equal(result.claims[0].decision, 'unknown');
});

test('snapshots request, policy, limits, and claims in a single pass', () => {
  const { image, knowledge } = makeAllowFixture();
  let policyReads = 0;
  let onConflictReads = 0;
  let asOfReads = 0;
  let minAuthReads = 0;
  let limitsReads = 0;
  let maxClaimsReads = 0;
  let claimsReads = 0;

  const claimsValue = [
    {
      id: 'claim-1',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [
        makeRef(image, 0, 'supports'),
        makeRef(image, 1, 'contradicts'),
      ],
    },
  ];
  const limitsObj = {
    get maxClaims() {
      maxClaimsReads += 1;
      return 10;
    },
  };
  const policyObj = {
    knowledge,
    requireEvidenceFor: ['fact'],
    get onConflict() {
      onConflictReads += 1;
      return onConflictReads === 1 ? 'abstain' : 'contested';
    },
    get asOf() {
      asOfReads += 1;
      return asOfReads === 1 ? '2026-06-01' : '2029-01-01';
    },
    get minAuthority() {
      minAuthReads += 1;
      return minAuthReads === 1 ? 1 : 99;
    },
  };
  const req = {
    image,
    principal: 'support-agent',
    get policy() {
      policyReads += 1;
      return policyObj;
    },
    get limits() {
      limitsReads += 1;
      return limitsObj;
    },
    get claims() {
      claimsReads += 1;
      return claimsValue;
    },
  };

  const result = evaluateEvidenceGateV1(req);
  assert.equal(policyReads, 1);
  assert.equal(onConflictReads, 1);
  assert.equal(asOfReads, 1);
  assert.equal(minAuthReads, 1);
  assert.equal(limitsReads, 1);
  assert.equal(maxClaimsReads, 1);
  assert.equal(claimsReads, 1);
  assert.equal(result.overall, 'unknown');
  assert.equal(result.asOf, '2026-06-01');
});

test('explainEvidenceGateV1 snapshots request and result once so getters cannot diverge after verification', () => {
  const { image, knowledge } = makeAllowFixture();
  const baseClaims = [
    {
      id: 'claim-1',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [makeRef(image, 0, 'supports')],
    },
  ];
  const validReq = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: baseClaims,
  };
  const validResult = evaluateEvidenceGateV1(validReq);

  let reqClaimsReads = 0;
  let resultOverallReads = 0;
  const mutatingReq = {
    ...validReq,
    get claims() {
      reqClaimsReads += 1;
      return reqClaimsReads === 1
        ? baseClaims
        : [
            {
              id: 'spoofed-claim',
              text: 'Spoofed.',
              modality: 'fact',
              evidence: [],
            },
          ];
    },
  };
  const mutatingResult = {
    ...validResult,
    get overall() {
      resultOverallReads += 1;
      return resultOverallReads === 1 ? validResult.overall : 'refuted';
    },
  };

  const explanation = explainEvidenceGateV1(mutatingResult, mutatingReq);
  assert.equal(reqClaimsReads, 1);
  assert.equal(resultOverallReads, 1);
  assert.equal(explanation.overall, 'supported');
  assert.equal(explanation.claims[0].id, 'claim-1');
  assert.equal(
    explanation.claims[0].evidence[0].text,
    new TextDecoder().decode(image.objects[0].bytes)
  );
});

test('rejects -0 in minAuthority, span start/end, limits, and result numbers', () => {
  const { image, knowledge } = makeAllowFixture();
  const base = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-1',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  };

  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, minAuthority: -0 },
      }),
    /minAuthority must be a non-negative number/
  );

  const negZeroSpan = {
    ...base,
    claims: [
      {
        ...base.claims[0],
        evidence: [{ ...makeRef(image, 0, 'supports'), start: -0 }],
      },
    ],
  };
  assert.throws(
    () => evaluateEvidenceGateV1(negZeroSpan),
    /span must be non-empty/
  );
  assert.throws(
    () => evidenceSpanTextV1(image.objects[0], -0, 7),
    /span must be non-empty/
  );

  const valid = evaluateEvidenceGateV1(base);
  const badResult = { ...valid, limits: { ...valid.limits, maxClaims: -0 } };
  assert.throws(() => verifyEvidenceGateV1(badResult, base), /invalid number/);
});

test('rejects sparse arrays in requireEvidenceFor, claims, evidence, and result', () => {
  const { image, knowledge } = makeAllowFixture();
  const base = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-1',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  };

  const sparseReq = new Array(2);
  sparseReq[0] = 'fact';
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        policy: { ...base.policy, requireEvidenceFor: sparseReq },
      }),
    /unsupported or duplicate modality/
  );

  const sparseClaims = new Array(2);
  sparseClaims[0] = base.claims[0];
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: sparseClaims }),
    /claim must be an object/
  );

  const sparseEvidence = new Array(2);
  sparseEvidence[0] = makeRef(image, 0, 'supports');
  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        ...base,
        claims: [{ ...base.claims[0], evidence: sparseEvidence }],
      }),
    /reference must be an object/
  );
});

test('rejects exotic built-ins, prototype-stripped built-ins, arguments objects, and toStringTag spoofing', () => {
  const { image, knowledge } = makeAllowFixture();
  const base = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-1',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  };

  const protoStrippedDate = new Date();
  Object.setPrototypeOf(protoStrippedDate, null);

  function getArgumentsObject() {
    return arguments;
  }
  const argsObj = getArgumentsObject();

  const tagSpoof = Object.assign(
    { [Symbol.toStringTag]: 'Object' },
    base.claims[0]
  );

  for (const exotic of [
    new Date(),
    new Map(),
    new Set(),
    /abc/,
    new Error('x'),
    protoStrippedDate,
    argsObj,
  ]) {
    assert.throws(
      () => evaluateEvidenceGateV1(exotic),
      /request must be an object/
    );
    assert.throws(
      () => evaluateEvidenceGateV1({ ...base, limits: exotic }),
      /limits must be an object/
    );
    assert.throws(
      () => evaluateEvidenceGateV1({ ...base, claims: [exotic] }),
      /claim must be an object/
    );
  }
  assert.throws(
    () => evaluateEvidenceGateV1({ ...base, claims: [tagSpoof] }),
    /claim must be an object/
  );
});

test('rejects detached ArrayBuffer inputs and snapshots evidenceSpanTextV1 object.bytes once', () => {
  const { image, knowledge } = makeAllowFixture();
  const detached = new ArrayBuffer(16);
  structuredClone(detached, { transfer: [detached] });

  assert.throws(
    () =>
      evaluateEvidenceGateV1({
        image: detached,
        principal: 'support-agent',
        policy: {
          knowledge,
          onConflict: 'contested',
          requireEvidenceFor: ['fact'],
        },
        claims: [
          {
            id: 'c1',
            text: 'x',
            modality: 'fact',
            evidence: [],
          },
        ],
      }),
    /detached/i
  );

  assert.throws(
    () => evidenceSourceDigestV1(new Uint8Array(detached), 'obj-1'),
    /detached/i
  );

  let bytesReads = 0;
  const getterObj = {
    get bytes() {
      bytesReads += 1;
      return bytesReads === 1
        ? encoder.encode('Refunds are available')
        : encoder.encode('Tampered text!!!!!!!!');
    },
  };
  assert.equal(evidenceSpanTextV1(getterObj, 0, 7), 'Refunds');
  assert.equal(bytesReads, 1);

  // Prototype-inherited image bytes/objects must not be accepted as a KnowledgeImageV5.
  const inheritedImage = Object.create(image);
  assert.throws(
    () => evidenceSourceDigestV1(inheritedImage, image.objects[0].id),
    /must be a KnowledgeImageV5/
  );
});

test('rejects timezone-less or malformed ISO datetimes for cross-timezone determinism', () => {
  const { image, knowledge } = makeAllowFixture();
  const base = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'claim-1',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [makeRef(image, 0, 'supports')],
      },
    ],
  };

  for (const bad of [
    '2026-06-15T12:00:00',
    '2026-06-15T12:00:00Z trailing',
    '2026-06-15T25:00:00Z',
    '2026-06-15T12:60:00Z',
    '2026-06-15T12:00:00+24:00',
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          ...base,
          policy: { ...base.policy, asOf: bad },
        }),
      /asOf must be an ISO date or date-time/
    );
  }

  const withOffset = evaluateEvidenceGateV1({
    ...base,
    policy: { ...base.policy, asOf: '2026-06-15T12:00:00+02:00' },
  });
  assert.equal(withOffset.overall, 'supported');
});
