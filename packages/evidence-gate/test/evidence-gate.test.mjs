import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import {
  DEFAULT_EVIDENCE_GATE_LIMITS_V1,
  evidenceSourceDigestV1,
  evidenceSpanTextV1,
  evaluateEvidenceGateV1,
  explainEvidenceGateV1,
  verifyEvidenceGateV1,
} from '../dist/index.js';

const encoder = new TextEncoder();

function fixture() {
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta: { validUntil: '2027-01-01' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 14 days.'),
        meta: { validUntil: '2027-01-01' },
      },
    ],
  });
  return { image, policy };
}

function ref(
  image,
  index,
  relation,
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

function request(
  image,
  claims,
  policy = {
    knowledge: {
      version: 1,
      default: 'deny',
      rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
    },
    onConflict: 'contested',
    requireEvidenceFor: ['fact', 'instruction', 'calculation'],
  }
) {
  return { image, claims, policy, principal: 'support-agent' };
}

test('supported claims produce deterministic, offline-verifiable certificates', () => {
  const { image } = fixture();
  const result = evaluateEvidenceGateV1(
    request(image, [
      {
        id: 'refund-window',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [ref(image, 0, 'supports')],
      },
    ])
  );
  assert.equal(result.claims[0].decision, 'supported');
  assert.equal(result.overall, 'supported');
  assert.match(result.certificateRoot, /^sha256-[0-9a-f]{64}$/);
  assert.match(result.replayHash, /^sha256-[0-9a-f]{64}$/);
  verifyEvidenceGateV1(
    result,
    request(image, [
      {
        id: 'refund-window',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [ref(image, 0, 'supports')],
      },
    ])
  );
});

test('conflicts are preserved and the policy controls the aggregate result', () => {
  const { image } = fixture();
  const claims = [
    {
      id: 'refund-window',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [ref(image, 0, 'supports'), ref(image, 1, 'contradicts')],
    },
  ];
  assert.equal(
    evaluateEvidenceGateV1(request(image, claims)).claims[0].decision,
    'contested'
  );
  assert.equal(
    evaluateEvidenceGateV1(request(image, claims)).overall,
    'contested'
  );
  const abstaining = {
    ...request(image, claims),
    policy: { ...request(image, claims).policy, onConflict: 'abstain' },
  };
  assert.equal(evaluateEvidenceGateV1(abstaining).overall, 'unknown');
});

test('missing, unauthorized, and stale evidence fail closed', () => {
  const { image } = fixture();
  const claims = [
    {
      id: 'refund-window',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [ref(image, 0, 'supports')],
    },
  ];
  const denied = { ...request(image, claims), principal: 'unknown-agent' };
  assert.equal(evaluateEvidenceGateV1(denied).claims[0].decision, 'unknown');
  const stale = {
    ...request(image, claims),
    policy: { ...request(image, claims).policy, asOf: '2028-01-01' },
  };
  assert.equal(evaluateEvidenceGateV1(stale).claims[0].decision, 'unknown');
  const empty = request(image, [
    { id: 'missing', text: 'No evidence.', modality: 'fact', evidence: [] },
  ]);
  assert.equal(evaluateEvidenceGateV1(empty).overall, 'unknown');
});

test('authority thresholds fail closed for missing and nonnumeric metadata', () => {
  const knowledgePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledgePolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta: { authority: 'untrusted' },
      },
    ],
  });
  const policy = {
    knowledge: knowledgePolicy,
    minAuthority: 1,
    onConflict: 'contested',
    requireEvidenceFor: ['fact'],
  };
  const result = evaluateEvidenceGateV1({
    image,
    policy,
    principal: 'support-agent',
    claims: [
      {
        id: 'refund-window',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [ref(image, 0, 'supports')],
      },
    ],
  });
  assert.equal(result.claims[0].decision, 'unknown');
  assert.deepEqual(result.claims[0].reasons, [
    `evidence-not-applicable:${image.objects[0].id}`,
    'no-applicable-evidence',
  ]);
});

test('temporal metadata bounds fail closed for non-string validFrom and validUntil', () => {
  const knowledgePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  for (const meta of [
    { validUntil: 1577836800000 },
    { validUntil: null },
    { validUntil: true },
    { validFrom: 9999999999999 },
    { validFrom: null },
  ]) {
    const image = createKnowledgeImageV5({
      policy: knowledgePolicy,
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode('Refunds are available within 30 days.'),
          meta,
        },
      ],
    });
    const result = evaluateEvidenceGateV1({
      image,
      policy: {
        knowledge: knowledgePolicy,
        asOf: '2026-06-01',
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      principal: 'support-agent',
      claims: [
        {
          id: 'refund-window',
          text: 'Refunds are available within 30 days.',
          modality: 'fact',
          evidence: [ref(image, 0, 'supports')],
        },
      ],
    });
    assert.equal(result.claims[0].decision, 'unknown');
    assert.deepEqual(result.claims[0].reasons, [
      `evidence-not-applicable:${image.objects[0].id}`,
      'no-applicable-evidence',
    ]);
  }
});

test('zero-length evidence spans are rejected', () => {
  const { image } = fixture();
  assert.throws(
    () =>
      evaluateEvidenceGateV1(
        request(image, [
          {
            id: 'empty-span',
            text: 'Refunds',
            modality: 'fact',
            evidence: [ref(image, 0, 'supports', 0, 0)],
          },
        ])
      ),
    /non-empty/
  );
  assert.throws(() => evidenceSpanTextV1(image.objects[0], 0, 0), /non-empty/);
});

test('tampering with evidence or the result is rejected', () => {
  const { image } = fixture();
  const claims = [
    {
      id: 'refund-window',
      text: 'Refunds are available.',
      modality: 'fact',
      evidence: [ref(image, 0, 'supports')],
    },
  ];
  const req = request(image, claims);
  const result = evaluateEvidenceGateV1(req);
  const tampered = structuredClone(result);
  tampered.claims[0].decision = 'refuted';
  assert.throws(
    () => verifyEvidenceGateV1(tampered, req),
    /certificate|replay/i
  );
  const changedClaim = structuredClone(req);
  changedClaim.claims[0].text = 'Refunds are never available.';
  assert.throws(
    () => verifyEvidenceGateV1(result, changedClaim),
    /certificate|replay/i
  );
  const bad = structuredClone(req);
  bad.claims[0].evidence[0].end -= 1;
  assert.throws(() => verifyEvidenceGateV1(result, bad), /certificate|replay/i);
});

test('certificate verification ignores JSON object key order', () => {
  const { image } = fixture();
  const req = request(image, [
    {
      id: 'refund-window',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [ref(image, 0, 'supports')],
    },
  ]);
  const result = evaluateEvidenceGateV1(req);
  const reordered = {
    replayHash: result.replayHash,
    certificateRoot: result.certificateRoot,
    overall: result.overall,
    claims: result.claims,
    limits: result.limits,
    principal: result.principal,
    evaluationRoot: result.evaluationRoot,
    policyRoot: result.policyRoot,
    stateRoot: result.stateRoot,
    version: result.version,
  };
  verifyEvidenceGateV1(reordered, req);
});

test('explanation returns verified source text and byte spans', () => {
  const { image } = fixture();
  const evidence = ref(image, 0, 'supports', 0, 7);
  const req = request(image, [
    {
      id: 'refund-window',
      text: 'Refunds',
      modality: 'fact',
      evidence: [evidence],
    },
  ]);
  const result = evaluateEvidenceGateV1(req);
  const explanation = explainEvidenceGateV1(result, req);
  assert.equal(explanation.claims[0].evidence[0].text, 'Refunds');
  assert.equal(evidenceSpanTextV1(image.objects[0], 0, 7), 'Refunds');
  assert.equal(DEFAULT_EVIDENCE_GATE_LIMITS_V1.maxClaims, 1000);
});

test('unparseable or invalid calendar asOf dates are rejected fail-closed', () => {
  const { image } = fixture();
  const claims = [
    {
      id: 'refund-window',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [ref(image, 0, 'supports')],
    },
  ];
  for (const badAsOf of [
    '2026-99-99',
    '2026-01-01Tnot-a-time',
    '2026-02-31',
    '2026-02-29T12:00:00Z',
  ]) {
    const req = {
      ...request(image, claims),
      policy: { ...request(image, claims).policy, asOf: badAsOf },
    };
    assert.throws(
      () => evaluateEvidenceGateV1(req),
      /asOf must be an ISO date or date-time/i,
      `expected rejection for asOf=${badAsOf}`
    );
  }
  const leapReq = {
    ...request(image, claims),
    policy: { ...request(image, claims).policy, asOf: '2024-02-29T12:00:00Z' },
  };
  assert.equal(evaluateEvidenceGateV1(leapReq).overall, 'supported');
});

test('CBOR-decoded bigint authority scores satisfy minAuthority thresholds and preserve contradictions', () => {
  const knowledgePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledgePolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are available within 30 days.'),
        meta: { authority: 7 },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Refunds are never available for enterprise.'),
        meta: { authority: 9 },
      },
    ],
  });

  const mounted = mountKnowledgeImageV5(image.bytes);
  const authority7Index = mounted.objects.findIndex(
    (object) => object.meta.authority === 7n
  );
  const authority9Index = mounted.objects.findIndex(
    (object) => object.meta.authority === 9n
  );
  assert.notEqual(authority7Index, -1);
  assert.notEqual(authority9Index, -1);
  assert.equal(
    typeof mounted.objects[authority7Index].meta.authority,
    'bigint'
  );
  assert.equal(mounted.objects[authority7Index].meta.authority, 7n);

  const supportClaim = [
    {
      id: 'refund-window',
      text: 'Refunds are available within 30 days.',
      modality: 'fact',
      evidence: [ref(image, authority7Index, 'supports')],
    },
  ];
  for (const minAuthority of [6, 7]) {
    const req = {
      image,
      principal: 'support-agent',
      policy: {
        knowledge: knowledgePolicy,
        minAuthority,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: supportClaim,
    };
    const result = evaluateEvidenceGateV1(req);
    assert.equal(
      result.claims[0].decision,
      'supported',
      `expected supported for minAuthority=${minAuthority}`
    );
    assert.equal(result.overall, 'supported');
    verifyEvidenceGateV1(result, req);
  }

  for (const invalidMinAuthority of [
    6.5,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    '7',
  ]) {
    assert.throws(
      () =>
        evaluateEvidenceGateV1({
          image,
          principal: 'support-agent',
          policy: {
            knowledge: knowledgePolicy,
            minAuthority: invalidMinAuthority,
            onConflict: 'contested',
            requireEvidenceFor: ['fact'],
          },
          claims: supportClaim,
        }),
      /non-negative safe integer/i,
      `expected rejection for minAuthority=${String(invalidMinAuthority)}`
    );
  }

  const strictReq = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge: knowledgePolicy,
      minAuthority: 8,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: supportClaim,
  };
  const strictResult = evaluateEvidenceGateV1(strictReq);
  assert.equal(strictResult.claims[0].decision, 'unknown');
  assert.deepEqual(strictResult.claims[0].reasons, [
    `evidence-not-applicable:${image.objects[authority7Index].id}`,
    'no-applicable-evidence',
  ]);
  verifyEvidenceGateV1(strictResult, strictReq);

  const refutedReq = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge: knowledgePolicy,
      minAuthority: 7,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'refuted-claim',
        text: 'Enterprise refunds are available.',
        modality: 'fact',
        evidence: [ref(image, authority9Index, 'contradicts')],
      },
    ],
  };
  const refutedResult = evaluateEvidenceGateV1(refutedReq);
  assert.equal(refutedResult.claims[0].decision, 'refuted');
  assert.equal(refutedResult.overall, 'refuted');
  verifyEvidenceGateV1(refutedResult, refutedReq);

  const contestedReq = {
    image,
    principal: 'support-agent',
    policy: {
      knowledge: knowledgePolicy,
      minAuthority: 7,
      onConflict: 'contested',
      requireEvidenceFor: ['fact'],
    },
    claims: [
      {
        id: 'contested-claim',
        text: 'Refunds are available within 30 days.',
        modality: 'fact',
        evidence: [
          ref(image, authority7Index, 'supports'),
          ref(image, authority9Index, 'contradicts'),
        ],
      },
    ],
  };
  const contestedResult = evaluateEvidenceGateV1(contestedReq);
  assert.equal(contestedResult.claims[0].decision, 'contested');
  assert.equal(contestedResult.overall, 'contested');
  verifyEvidenceGateV1(contestedResult, contestedReq);
});

test('non-numeric authority metadata values remain fail-closed', () => {
  const knowledgePolicy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy: knowledgePolicy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('String authority.'),
        meta: { authority: '7' },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Boolean authority.'),
        meta: { authority: true },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Null authority.'),
        meta: { authority: null },
      },
      {
        kind: 'chunk',
        bytes: encoder.encode('Missing authority.'),
        meta: {},
      },
    ],
  });
  for (let index = 0; index < image.objects.length; index += 1) {
    const req = {
      image,
      principal: 'support-agent',
      policy: {
        knowledge: knowledgePolicy,
        minAuthority: 1,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: `invalid-authority-${index}`,
          text: 'Invalid authority metadata.',
          modality: 'fact',
          evidence: [ref(image, index, 'supports')],
        },
      ],
    };
    const result = evaluateEvidenceGateV1(req);
    assert.equal(result.claims[0].decision, 'unknown');
    assert.deepEqual(result.claims[0].reasons, [
      `evidence-not-applicable:${image.objects[index].id}`,
      'no-applicable-evidence',
    ]);
    verifyEvidenceGateV1(result, req);
  }
});
