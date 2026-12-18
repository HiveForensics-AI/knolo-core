import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2,
  canonicalCbor,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  queryKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const schemaDir = path.join(repo, 'schemas/receipts');
const V1 = 'openclaw-knolo-query-v1';
const V2 = 'openclaw-knolo-query-v2';

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

const image = createKnowledgeImageV5({
  actor: 'receipt-query-v2-test',
  policy,
  objects: [
    {
      kind: 'chunk',
      bytes: new TextEncoder().encode('Le cafe\u0301 ouvre.'),
      meta: { path: 'menu.md' },
    },
  ],
});

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// A query bundle whose record version and plan matcher are chosen freely,
// with a correct record digest, so only the version binding can reject it.
function bundle({ version = V2, matcher = 'unicode-nfkc-v2' } = {}) {
  const plan = {
    version: matcher === 'unicode-nfkc-v2' ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: {
      mode: 'all',
      terms: [{ text: 'caf\u00e9', phrase: false }],
      rank: 'relevance',
      ...(matcher === null ? {} : { matcher }),
    },
  };
  const queryResult = queryKnowledgeImageV5(image, plan);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const body = {
    version,
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-12T00:00:00.000Z',
    imageId: 'menu',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    query: 'caf\u00e9',
    match: authorization.allowedHits.length ? 'all' : 'none',
    hitCount: authorization.allowedHits.length,
    queryResult,
    authorization,
    returned: [],
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: version,
    pack: { byteSha256: body.byteSha256, stateRoot: body.stateRoot },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: {
      ...body,
      recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
    },
  };
}

// Recomputes the record digest of a full (unredacted) bundle after its
// receipt was mutated, so verification reaches the query-result checks
// instead of stopping at the recordDigest comparison. Redacted bundles
// carry no recordDigest and are returned unchanged.
function redigest(b) {
  // The plan inside queryResult was mutated: re-execute it when it is still
  // executable and refresh planRoot/resultRoot/hits, the authorization and
  // the derived match/hitCount, so verification judges the mutated plan
  // itself instead of stopping at a stale planRoot (V5 query result root
  // mismatch) or a stale authorization. A plan that core rejects on
  // execution is left as is; the replay then reports that rejection.
  const queryResult = b.receipt.queryResult;
  let replayed;
  try {
    replayed = queryKnowledgeImageV5(image, structuredClone(queryResult.plan));
  } catch {
    replayed = undefined;
  }
  if (replayed !== undefined) {
    queryResult.planRoot = replayed.planRoot;
    queryResult.resultRoot = replayed.resultRoot;
    queryResult.hits = replayed.hits;
    const authorization = evaluateKnowledgeQueryPolicyV5(
      image,
      replayed,
      b.policy,
      b.principal,
      'query'
    );
    b.receipt.authorization = authorization;
    if (b.receipt.match !== undefined) {
      b.receipt.match = authorization.allowedHits.length ? 'all' : 'none';
    }
    if (b.receipt.hitCount !== undefined) {
      b.receipt.hitCount = authorization.allowedHits.length;
    }
  }
  if (b.receipt.recordDigest === undefined) return b;
  const body = { ...b.receipt };
  delete body.recordDigest;
  b.receipt.recordDigest = digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(body)
  );
  return b;
}

function redact(value) {
  const receipt = { ...value.receipt };
  delete receipt.caller;
  delete receipt.recordDigest;
  return { ...value, redacted: { caller: true }, receipt };
}

// A small JSON Schema 2020-12 subset: $ref (local and relative files), oneOf,
// allOf, not, const, enum, type, required, properties, additionalProperties,
// items, pattern, minLength, minimum and maximum. Enough for schemas/receipts.
function load(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}
function pointer(root, fragment) {
  let cursor = root;
  for (const part of fragment.split('/').filter(Boolean)) cursor = cursor[part];
  assert.ok(cursor && typeof cursor === 'object', 'missing ' + fragment);
  return cursor;
}
function isType(value, type) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object')
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeof value === type;
}
function valid(schema, value, root, file) {
  if (schema.$ref) {
    const [rel, fragment = ''] = schema.$ref.split('#');
    const nextFile = rel ? path.resolve(path.dirname(file), rel) : file;
    const nextRoot = rel ? load(nextFile) : root;
    const target = fragment ? pointer(nextRoot, fragment) : nextRoot;
    if (!valid(target, value, nextRoot, nextFile)) return false;
  }
  if (schema.allOf && !schema.allOf.every((s) => valid(s, value, root, file)))
    return false;
  if (
    schema.oneOf &&
    schema.oneOf.filter((s) => valid(s, value, root, file)).length !== 1
  )
    return false;
  if (schema.not && valid(schema.not, value, root, file)) return false;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if ('const' in schema && !same(schema.const, value)) return false;
  if (schema.enum && !schema.enum.some((item) => same(item, value)))
    return false;
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((type) => isType(value, type))) return false;
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      return false;
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value))
      return false;
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) return false;
    if (schema.maximum !== undefined && value > schema.maximum) return false;
  }
  if (Array.isArray(value) && schema.items)
    if (!value.every((item) => valid(schema.items, item, root, file)))
      return false;
  if (isType(value, 'object')) {
    if (schema.required?.some((key) => !Object.hasOwn(value, key)))
      return false;
    const properties = schema.properties ?? {};
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        if (!valid(properties[key], item, root, file)) return false;
      } else if (schema.additionalProperties === false) return false;
    }
  }
  return true;
}
function validates(name, value) {
  const file = path.join(schemaDir, name);
  return valid(load(file), value, load(file), file);
}

function withTextQuery(receipt, change) {
  const copy = structuredClone(receipt);
  change(copy.queryResult.plan.textQuery);
  return copy;
}

const examples = [
  ['examples/ci-receipt-verify/query.receipt.json', 'examples/glama/demo.v5'],
  [
    'examples/windows-node-ci-pack/verification/search.receipt.json',
    'examples/windows-node-ci-pack/verification/skills.v5',
  ],
  [
    'examples/solana-token-2022-security-pack/verification/search.receipt.json',
    'examples/solana-token-2022-security-pack/verification/skills.v5',
  ],
];

test('the committed example receipt bundles still verify and match the bundle schema', () => {
  for (const [bundlePath, imagePath] of examples) {
    const value = load(path.join(repo, bundlePath));
    const bytes = readFileSync(path.join(repo, imagePath));
    const report = verifyKnoloReceiptBundleV1(value, bytes);
    assert.equal(report.type, V1, bundlePath);
    assert.equal(
      validates('knolo-receipt-bundle-v1.schema.json', value),
      true,
      bundlePath
    );
    // These bundles are redacted (no caller or recordDigest), so the bundle
    // schema's redacted v1 branch is what they must match.
    assert.deepEqual(value.redacted, { caller: true }, bundlePath);
    assert.equal(
      validates('knolo-receipt-bundle-v1.schema.json', {
        ...value,
        type: V2,
      }),
      false,
      bundlePath
    );
    assert.equal(
      'matcher' in (value.receipt.queryResult.plan.textQuery ?? {}),
      false,
      bundlePath
    );
  }
});

test('openclaw-knolo-query-v2 bundles verify, redacted or not', () => {
  assert.equal(OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION, V1);
  assert.equal(OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION_V2, V2);
  const value = bundle();
  assert.equal(value.receipt.queryResult.hits.length, 1);
  assert.equal(verifyKnoloReceiptBundleV1(value, image.bytes).type, V2);
  assert.equal(verifyKnoloReceiptBundleV1(redact(value), image.bytes).type, V2);
  const legacy = bundle({ version: V1, matcher: null });
  assert.equal(legacy.receipt.queryResult.hits.length, 0);
  assert.equal(verifyKnoloReceiptBundleV1(legacy, image.bytes).type, V1);
});

test('the record version is bound to the text query matcher', () => {
  const cases = [
    [V1, 'unicode-nfkc-v2'],
    [V1, 'legacy-v1'],
    [V2, null],
    [V2, 'legacy-v1'],
  ];
  for (const [version, matcher] of cases) {
    const value = bundle({ version, matcher });
    for (const candidate of [value, redact(value)])
      assert.throws(
        () => verifyKnoloReceiptBundleV1(candidate, image.bytes),
        /Query receipt version does not match the text query matcher/,
        version + ' ' + matcher
      );
  }
  // An older verifier rejects the new type instead of replaying it.
  const value = bundle();
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(
        { ...value, type: 'openclaw-knolo-query-v3' },
        image.bytes
      ),
    /Unsupported receipt bundle type/
  );
});

test('the v1 receipt schema is unchanged and the v2 schema is strict', () => {
  const v1Text = readFileSync(
    path.join(schemaDir, 'openclaw-knolo-query-v1.schema.json'),
    'utf8'
  );
  assert.equal(v1Text.includes('matcher'), false);
  const v2Schema = load(
    path.join(schemaDir, 'openclaw-knolo-query-v2.schema.json')
  );
  assert.equal(
    v2Schema.$id,
    'https://knolo.dev/schemas/receipts/openclaw-knolo-query-v2.schema.json'
  );
  const v2 = bundle().receipt;
  const v1 = bundle({ version: V1, matcher: null }).receipt;
  assert.equal(validates('openclaw-knolo-query-v2.schema.json', v2), true);
  assert.equal(validates('openclaw-knolo-query-v1.schema.json', v1), true);
  // Full (unredacted) v1 bundle carrying matcher: 'legacy-v1' is rejected by
  // both the bundle schema and the runtime verifier.
  const v1BundleWithMatcher = bundle({ version: V1, matcher: null });
  v1BundleWithMatcher.receipt.queryResult.plan.textQuery.matcher = 'legacy-v1';
  assert.equal(
    validates('knolo-receipt-bundle-v1.schema.json', v1BundleWithMatcher),
    false
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(v1BundleWithMatcher, image.bytes),
    /version does not match the text query matcher|Malformed V5 query plan|record digest mismatch/
  );
  // v2 schema rejects terms containing only Unicode White_Space (U+0085) or
  // default-ignorable U+00AD, matching runtime rejection.
  for (const blank of ['\u0085', '\u00ad']) {
    const badTerm = withTextQuery(v2, (tq) => {
      tq.terms = [{ text: blank, phrase: false }];
    });
    assert.equal(
      validates('openclaw-knolo-query-v2.schema.json', badTerm),
      false
    );
  }
  // v1 never carries matcher; v2 always carries unicode-nfkc-v2.
  assert.equal(validates('openclaw-knolo-query-v1.schema.json', v2), false);
  assert.equal(
    validates('openclaw-knolo-query-v1.schema.json', { ...v2, version: V1 }),
    false
  );
  assert.equal(validates('openclaw-knolo-query-v2.schema.json', v1), false);
  assert.equal(
    validates('openclaw-knolo-query-v2.schema.json', { ...v1, version: V2 }),
    false
  );
  const rejected = {
    'unknown textQuery key': withTextQuery(v2, (tq) => {
      tq.matchr = 'unicode-nfkc-v2';
    }),
    'legacy matcher': withTextQuery(v2, (tq) => {
      tq.matcher = 'legacy-v1';
    }),
    'missing matcher': withTextQuery(v2, (tq) => {
      delete tq.matcher;
    }),
    'unknown top-level key': { ...v2, matcherVersion: 2 },
    'v1 version': { ...v2, version: V1 },
  };
  for (const [label, value] of Object.entries(rejected))
    assert.equal(
      validates('openclaw-knolo-query-v2.schema.json', value),
      false,
      label
    );
});

test('the bundle schema ties the bundle type to the record version', () => {
  const name = 'knolo-receipt-bundle-v1.schema.json';
  const value = bundle();
  assert.equal(validates(name, value), true);
  assert.equal(validates(name, redact(value)), true);
  const legacy = bundle({ version: V1, matcher: null });
  assert.equal(validates(name, legacy), true);
  assert.equal(validates(name, redact(legacy)), true);
  assert.equal(validates(name, { ...value, type: V1 }), false);
  assert.equal(validates(name, { ...redact(value), type: V1 }), false);
  assert.equal(validates(name, { ...redact(legacy), type: V2 }), false);
  // A redacted bundle has no record digest, so the schema itself must tie
  // the record version to the plan's matcher.
  const redactedWith = (source, change) => {
    const value = redact(source);
    return { ...value, receipt: withTextQuery(value.receipt, change) };
  };
  for (const [label, value] of [
    ['v2 without matcher', redactedWith(bundle(), (q) => delete q.matcher)],
    [
      'v2 with legacy-v1',
      redactedWith(bundle(), (q) => (q.matcher = 'legacy-v1')),
    ],
    [
      'v1 with unicode-nfkc-v2',
      redactedWith(legacy, (q) => (q.matcher = 'unicode-nfkc-v2')),
    ],
    [
      'v1 with legacy-v1',
      redactedWith(legacy, (q) => (q.matcher = 'legacy-v1')),
    ],
  ])
    assert.equal(validates(name, value), false, label);
  const noTextQuery = redact(bundle());
  delete noTextQuery.receipt.queryResult.plan.textQuery;
  assert.equal(validates(name, noTextQuery), false, 'v2 without textQuery');
});

test('openclaw-knolo-query-v2 and bundle schemas reject every plan variant that core rejects (full and redacted)', () => {
  const variants = [
    [
      'version 1 with v2 matcher',
      (plan) => {
        plan.version = 1;
      },
      /Receipt bundle query result mismatch: V5 query plan version must be 2 when textQuery\.matcher is 'unicode-nfkc-v2'\.$/,
    ],
    [
      'missing version',
      (plan) => {
        delete plan.version;
      },
      /Receipt bundle query result mismatch: Malformed V5 query plan\.$/,
    ],
    [
      'limit 1001',
      (plan) => {
        plan.limit = 1001;
      },
      /Receipt bundle query result mismatch: V5 query plan limit must be between 1 and 1000\.$/,
    ],
    [
      'non-null search with textQuery',
      (plan) => {
        plan.search = 'café';
      },
      /Receipt bundle query result mismatch: V5 query plan cannot set search and textQuery together\.$/,
    ],
    [
      'empty first term text',
      (plan) => {
        plan.textQuery.terms[0].text = '';
      },
      /Receipt bundle query result mismatch: Malformed V5 text query term\.$/,
    ],
  ];

  for (const redacted of [false, true]) {
    for (const [label, mutate, expected] of variants) {
      const b = redacted ? redact(bundle()) : bundle();
      assert.equal(
        validates('knolo-receipt-bundle-v1.schema.json', b),
        true,
        `baseline valid (${redacted ? 'redacted' : 'full'})`
      );
      assert.doesNotThrow(() => verifyKnoloReceiptBundleV1(b, image.bytes));
      mutate(b.receipt.queryResult.plan);
      redigest(b);
      assert.equal(
        validates('knolo-receipt-bundle-v1.schema.json', b),
        false,
        `bundle schema must reject ${label} (${redacted ? 'redacted' : 'full'})`
      );
      if (!redacted) {
        assert.equal(
          validates('openclaw-knolo-query-v2.schema.json', b.receipt),
          false,
          `v2 receipt schema must reject ${label}`
        );
      }
      assert.throws(
        () => verifyKnoloReceiptBundleV1(b, image.bytes),
        expected,
        `core must reject ${label} (${redacted ? 'redacted' : 'full'})`
      );
    }
  }
});

test('Draft 2020-12 receipt schemas and runtime verifier align on malformed fields and runtime-accepted full and redacted receipts', () => {
  // 1. Redacted v2 receipt with malformed authorization or returned span: both schema and runtime reject.
  const badAuth = redact(bundle());
  badAuth.receipt.authorization = {};
  assert.equal(
    validates('knolo-receipt-bundle-v1.schema.json', badAuth),
    false
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(badAuth, image.bytes),
    /Receipt bundle authorization mismatch\./
  );

  const badReturned = redact(bundle());
  badReturned.receipt.returned = ['bad'];
  assert.equal(
    validates('knolo-receipt-bundle-v1.schema.json', badReturned),
    false
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(badReturned, image.bytes),
    /Query receipt span must be an object\./
  );

  // 2. Full v2 receipt with unknown top-level field or unknown caller field: both schema and runtime reject.
  const fullExtra = bundle();
  const extraBody = { ...fullExtra.receipt, extra: 1 };
  delete extraBody.recordDigest;
  fullExtra.receipt = {
    ...extraBody,
    recordDigest: digestDomain(
      'openclaw-query-receipt',
      canonicalCbor(extraBody)
    ),
  };
  assert.equal(
    validates('knolo-receipt-bundle-v1.schema.json', fullExtra),
    false
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(fullExtra, image.bytes),
    /Query receipt has unknown field extra\./
  );

  const fullExtraCaller = bundle();
  const extraCallerBody = {
    ...fullExtraCaller.receipt,
    caller: { agentId: 'mcp', extra: 'x' },
  };
  delete extraCallerBody.recordDigest;
  fullExtraCaller.receipt = {
    ...extraCallerBody,
    recordDigest: digestDomain(
      'openclaw-query-receipt',
      canonicalCbor(extraCallerBody)
    ),
  };
  assert.equal(
    validates('knolo-receipt-bundle-v1.schema.json', fullExtraCaller),
    false
  );
  assert.throws(
    () => verifyKnoloReceiptBundleV1(fullExtraCaller, image.bytes),
    /Receipt caller has unknown field extra\./
  );

  // 3. v2 plan with non-integer filter value or whitespace-only term: both schema and runtime reject.
  // A non-integer filter value cannot be re-encoded canonically, so the full
  // bundle is checked in its redacted form (no recordDigest) to make sure the
  // runtime rejection comes from the query-result verification itself.
  for (const redacted of [false, true]) {
    const floatFilter = redacted ? redact(bundle()) : bundle();
    floatFilter.receipt.queryResult.plan.filters = [
      { field: 'meta.score', op: '=', value: 1.5 },
    ];
    assert.equal(
      validates('knolo-receipt-bundle-v1.schema.json', floatFilter),
      false
    );
    if (!redacted) {
      assert.equal(
        validates('openclaw-knolo-query-v2.schema.json', floatFilter.receipt),
        false
      );
    }
    assert.throws(
      () => verifyKnoloReceiptBundleV1(floatFilter, image.bytes),
      redacted
        ? /Receipt bundle query result mismatch: Malformed V5 version 2 query filter\.$/
        : /V5 CBOR numbers must be safe integers\.$/
    );
  }

  for (const redacted of [false, true]) {
    const wsTerm = redacted ? redact(bundle()) : bundle();
    wsTerm.receipt.queryResult.plan.textQuery.terms = [
      { text: '   ', phrase: false },
    ];
    redigest(wsTerm);
    assert.equal(
      validates('knolo-receipt-bundle-v1.schema.json', wsTerm),
      false
    );
    if (!redacted) {
      assert.equal(
        validates('openclaw-knolo-query-v2.schema.json', wsTerm.receipt),
        false
      );
    }
    assert.throws(
      () => verifyKnoloReceiptBundleV1(wsTerm, image.bytes),
      /Receipt bundle query text does not match its plan\./
    );
  }
});
