import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1,
  KNOLO_REDACTION_MODE_LEGACY,
  buildPack,
  canonicalCbor,
  commitField,
  computeKnoloEvidenceRecordDigestV1,
  computeKnoloQueryRecordDigestV1,
  createKnowledgeImageV5,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  mountPackFromBuffer,
  queryKnowledgeImageV5,
  queryWithReceipt,
  redactField,
  verifyFieldCommitment,
  verifyKnoloReceiptBundleV1,
} from '../dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaDir = path.resolve(here, '../../../schemas/receipts');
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

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) sorted[key] = stable(value[key]);
    }
    return sorted;
  }
  return value;
}

function evidenceDigest(body) {
  return createHash('sha256')
    .update(JSON.stringify(stable(body)))
    .digest('hex');
}

function imageWith(text) {
  return createKnowledgeImageV5({
    actor: 'receipt-test',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

function queryBundle(image, text = 'billing note') {
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';
  const queryResult = queryKnowledgeImageV5(image, expression);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hit = authorization.allowedHits[0];
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId: 'qr_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp', runId: 'run-1' },
    query: expression,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 4,
    queryResult,
    authorization,
    returned: hit
      ? [{ objectId: hit.objectId, start: 0, end: Math.min(7, text.length) }]
      : [],
  };
  const receipt = {
    ...body,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'openclaw-knolo-query-v1',
    pack: {
      byteSha256: receipt.byteSha256,
      stateRoot: receipt.stateRoot,
      reference: 'hiveforensicsai/refund-notes@1.0.0',
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt,
  };
}

function redact(bundle) {
  const receipt = { ...bundle.receipt };
  delete receipt.caller;
  delete receipt.recordDigest;
  return { ...bundle, redacted: { caller: true }, receipt };
}

function withDigest(receipt) {
  const body = { ...receipt };
  delete body.recordDigest;
  return {
    ...receipt,
    recordDigest: digestDomain('openclaw-query-receipt', canonicalCbor(body)),
  };
}

function evidenceBundle(image) {
  const body = {
    version: 'knolo-mcp-evidence-receipt-v1',
    receiptId: 'er_0123456789abcdef01234567',
    createdAt: '2026-12-01T00:00:00.000Z',
    imageId: 'skills',
    byteSha256: sha256(image.bytes),
    stateRoot: image.stateRoot,
    caller: { agentId: 'mcp' },
    tool: 'knolo_kite_verify',
    graphSha256: null,
    outcome: { ok: true, status: 'SATISFIED', code: 'ok' },
  };
  return {
    version: 'knolo-receipt-bundle-v1',
    type: 'knolo-mcp-evidence-receipt-v1',
    pack: {
      byteSha256: body.byteSha256,
      stateRoot: body.stateRoot,
    },
    principal: 'box:reader',
    policy,
    redacted: null,
    receipt: { ...body, recordDigest: evidenceDigest(body) },
  };
}

function loadSchema(name) {
  return JSON.parse(readFileSync(path.join(schemaDir, name), 'utf8'));
}

function pointer(root, fragment) {
  const parts = fragment.split('/').filter(Boolean).map(decodeURIComponent);
  let cursor = root;
  for (const part of parts) cursor = cursor?.[part];
  if (!cursor || typeof cursor !== 'object') {
    throw new Error(`Missing schema pointer ${fragment}`);
  }
  return cursor;
}

function deref(schema, root, file) {
  if (!schema?.$ref) return { schema, root, file };
  const ref = schema.$ref;
  if (ref.startsWith('#/')) {
    return { schema: pointer(root, ref.slice(1)), root, file };
  }
  const hash = ref.indexOf('#');
  const rel = hash === -1 ? ref : ref.slice(0, hash);
  const fragment = hash === -1 ? '' : ref.slice(hash + 1);
  const nextFile = path.resolve(path.dirname(file), rel);
  const nextRoot = JSON.parse(readFileSync(nextFile, 'utf8'));
  return {
    schema: fragment ? pointer(nextRoot, fragment) : nextRoot,
    root: nextRoot,
    file: nextFile,
  };
}

function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isType(value, type) {
  if (type === 'integer')
    return typeof value === 'number' && Number.isInteger(value);
  if (type === 'number')
    return typeof value === 'number' && !Number.isNaN(value);
  if (type === 'null') return value === null;
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }
  return typeof value === type;
}

function matches(
  schema,
  value,
  root = schema,
  file = path.join(schemaDir, 'inline.json')
) {
  const resolved = deref(schema, root, file);
  if (resolved.schema !== schema || resolved.root !== root) {
    return matches(resolved.schema, value, resolved.root, resolved.file);
  }
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((branch) =>
      matches(branch, value, root, file)
    );
    if (hits.length !== 1) return false;
  }
  if (schema.const !== undefined && !same(schema.const, value)) return false;
  if (schema.enum && !schema.enum.some((item) => same(item, value)))
    return false;
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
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
  if (Array.isArray(value) && schema.items) {
    if (value.some((item) => !matches(schema.items, item, root, file)))
      return false;
  }
  if (
    isType(value, 'object') &&
    (schema.required ||
      schema.properties ||
      schema.additionalProperties !== undefined)
  ) {
    if (schema.required?.some((key) => value[key] === undefined)) return false;
    const properties = schema.properties ?? {};
    for (const key of Object.keys(value)) {
      if (value[key] === undefined) continue;
      if (properties[key]) {
        if (!matches(properties[key], value[key], root, file)) return false;
      } else if (schema.additionalProperties === false) {
        return false;
      } else if (
        schema.additionalProperties &&
        typeof schema.additionalProperties === 'object'
      ) {
        if (!matches(schema.additionalProperties, value[key], root, file))
          return false;
      }
    }
  }
  return true;
}

test('a query bundle verifies on image bytes alone', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  assert.ok(bundle.receipt.queryResult.hits.length > 0);
  const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');
  assert.equal(report.redactedCaller, false);
  assert.equal(report.principal, 'box:reader');
});

test('a caller-redacted query bundle still replays the result', () => {
  const image = imageWith('billing note');
  const bundle = redact(queryBundle(image));
  assert.equal(bundle.receipt.caller, undefined);
  assert.equal(bundle.receipt.recordDigest, undefined);
  assert.match(bundle.receipt.query, /billing/);
  const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.equal(report.redactedCaller, true);
  assert.equal(report.decision, 'allow');
});

test('a changed chunk, plan, or stateRoot fails', () => {
  const image = imageWith('billing note');
  const bundle = queryBundle(image);
  const other = imageWith('shipping note');
  assert.throws(
    () => verifyKnoloReceiptBundleV1(bundle, other.bytes),
    /byte digest mismatch/
  );

  const replanned = structuredClone(bundle);
  replanned.receipt.queryResult.plan = {
    ...replanned.receipt.queryResult.plan,
    search: 'shipping',
  };
  replanned.receipt = withDigest(replanned.receipt);
  assert.throws(
    () => verifyKnoloReceiptBundleV1(replanned, image.bytes),
    /query result mismatch/
  );

  const moved = structuredClone(bundle);
  const flipped = 'sha256-' + 'ab'.repeat(32);
  moved.pack.stateRoot = flipped;
  moved.receipt.stateRoot = flipped;
  moved.receipt = withDigest(moved.receipt);
  assert.throws(
    () => verifyKnoloReceiptBundleV1(moved, image.bytes),
    /state root mismatch/
  );
});

test('evidence verify checks the digest and pins and does not replay the tool', () => {
  const image = imageWith('billing note');
  const bundle = evidenceBundle(image);
  const report = verifyKnoloReceiptBundleV1(bundle, image.bytes);
  assert.equal(report.integrity, 'record-and-pins');
  assert.equal(report.toolReplayed, false);
  assert.equal(report.tool, 'knolo_kite_verify');

  const changed = structuredClone(bundle);
  changed.receipt.outcome = { ...changed.receipt.outcome, ok: false };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(changed, image.bytes),
    /record digest mismatch/
  );

  const redacted = redact(bundle);
  const redactedReport = verifyKnoloReceiptBundleV1(redacted, image.bytes);
  assert.equal(redactedReport.redactedCaller, true);
  assert.equal(redactedReport.toolReplayed, false);
});

test('receipt schemas accept the bundles and reject a tampered version', async () => {
  const image = imageWith('billing note');
  const query = queryBundle(image);
  const evidence = evidenceBundle(image);
  const bundleSchema = loadSchema('knolo-receipt-bundle-v1.schema.json');
  const bundleFile = path.join(
    schemaDir,
    'knolo-receipt-bundle-v1.schema.json'
  );
  assert.equal(
    matches(bundleSchema, query, bundleSchema, bundleFile),
    true,
    'query bundle'
  );
  assert.equal(
    matches(bundleSchema, redact(query), bundleSchema, bundleFile),
    true,
    'redacted query bundle'
  );
  assert.equal(
    matches(bundleSchema, evidence, bundleSchema, bundleFile),
    true,
    'evidence bundle'
  );
  const extra = { ...query, badge: true };
  assert.equal(matches(bundleSchema, extra, bundleSchema, bundleFile), false);

  const bytes = await buildPack([{ id: 'a', text: 'hello knolo billing' }]);
  const copy = bytes.slice();
  const pack = mountPackFromBuffer(copy.buffer);
  const v4 = JSON.parse(
    JSON.stringify(queryWithReceipt(pack, 'billing').receipt)
  );
  const v4Schema = loadSchema('receipt-v1.schema.json');
  assert.equal(v4.version, 'receipt-v1');
  assert.equal(
    matches(
      v4Schema,
      v4,
      v4Schema,
      path.join(schemaDir, 'receipt-v1.schema.json')
    ),
    true
  );
  assert.equal(
    matches(
      v4Schema,
      { ...v4, version: 'receipt-v2' },
      v4Schema,
      path.join(schemaDir, 'receipt-v1.schema.json')
    ),
    false
  );
});

test('the verified answer schema accepts a pointer and rejects an extra field', () => {
  const schema = loadSchema('knolo-verified-answer-v1.schema.json');
  const file = path.join(schemaDir, 'knolo-verified-answer-v1.schema.json');
  const pointer = {
    version: 'knolo-verified-answer-v1',
    bundleSha256: `sha256-${'ab'.repeat(32)}`,
    pack: {
      byteSha256: 'cd'.repeat(32),
      stateRoot: `sha256-${'ef'.repeat(32)}`,
      reference: 'hiveforensicsai/refund-notes@1.0.0',
    },
  };
  assert.equal(matches(schema, pointer, schema, file), true);
  const bare = {
    version: pointer.version,
    bundleSha256: pointer.bundleSha256,
    pack: {
      byteSha256: pointer.pack.byteSha256,
      stateRoot: pointer.pack.stateRoot,
    },
  };
  assert.equal(matches(schema, bare, schema, file), true);
  assert.equal(
    matches(schema, { ...pointer, sentence: 'paid' }, schema, file),
    false
  );
});

test('the runtime entry exports bundle verify without node file APIs', async () => {
  const source = await readFile(path.resolve(here, '../dist/index.js'), 'utf8');
  assert.equal(source.includes('verifyKnoloReceiptBundleV1'), true);
  assert.equal(source.includes('node:fs'), false);
  assert.equal(source.includes('fs/promises'), false);
  assert.equal(source.includes('node:path'), false);
  assert.equal(source.includes('node:crypto'), false);
  const page = await readFile(
    path.resolve(here, '../../../examples/receipt-bundle/verify.html'),
    'utf8'
  );
  assert.match(page, /verifyKnoloReceiptBundleV1/);
  assert.match(page, /\.\.\/\.\.\/packages\/core\/dist\/index\.js/);
  assert.doesNotMatch(page, /https?:\/\//);
});

function textQueryBundle(image, query, terms, { mode = 'all' } = {}) {
  const plan = {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit: 8,
    textQuery: { mode, terms, rank: 'relevance' },
  };
  const queryResult = queryKnowledgeImageV5(image, plan);
  const authorization = evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const bundle = queryBundle(image);
  const match = authorization.allowedHits.length === 0 ? 'none' : mode;
  const receipt = {
    ...bundle.receipt,
    query,
    match,
    hitCount: authorization.allowedHits.length,
    queryResult,
    authorization,
    returned: authorization.allowedHits.map((hit) => ({
      objectId: hit.objectId,
      start: 0,
      end: 3,
    })),
  };
  return redact({ ...bundle, receipt });
}

const billing = [{ text: 'billing', phrase: false }];

test('a caller-redacted bundle cannot name a different search than its plan', () => {
  const image = imageWith('billing note');
  const honest = textQueryBundle(image, 'Billing', billing);
  assert.equal(verifyKnoloReceiptBundleV1(honest, image.bytes).ok, true);

  // A redacted bundle has no record digest, so the display text was free to
  // change while the plan and its roots still replayed cleanly.
  for (const lie of ['shipping policy', 'billin', 'refunds']) {
    const forged = structuredClone(honest);
    forged.receipt.query = lie;
    assert.throws(
      () => verifyKnoloReceiptBundleV1(forged, image.bytes),
      /query text does not match its plan/,
      lie
    );
  }
});

test('query text may carry words the search drops, quotes, escapes and case', () => {
  const image = imageWith('billing note');
  for (const query of [
    'the BILLING of it',
    'billing OR shipping',
    '  billing   ',
    '"billing"',
  ]) {
    const bundle = textQueryBundle(image, query, billing);
    assert.equal(
      verifyKnoloReceiptBundleV1(bundle, image.bytes).ok,
      true,
      query
    );
  }
  const phrase = [{ text: 'say "billing"', phrase: true }];
  const quoted = textQueryBundle(
    imageWith('say "billing" now'),
    '"say \\"billing\\""',
    phrase
  );
  assert.equal(
    verifyKnoloReceiptBundleV1(quoted, imageWith('say "billing" now').bytes).ok,
    true
  );
});

test('match must agree with the replayed result', () => {
  const image = imageWith('billing note');
  const found = textQueryBundle(image, 'billing', billing);
  const saysNone = structuredClone(found);
  saysNone.receipt.match = 'none';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(saysNone, image.bytes),
    /match does not agree with its result/
  );

  const rewritten = structuredClone(found);
  rewritten.receipt.match = 'partial';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(rewritten, image.bytes),
    /match does not agree with its result/
  );

  const missing = textQueryBundle(image, 'shipping', [
    { text: 'shipping', phrase: false },
  ]);
  assert.equal(missing.receipt.match, 'none');
  assert.equal(verifyKnoloReceiptBundleV1(missing, image.bytes).ok, true);
  const claimsAll = structuredClone(missing);
  claimsAll.receipt.match = 'all';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(claimsAll, image.bytes),
    /match does not agree with its result/
  );
});

test('non-string graphSha256 and match values are rejected instead of coerced', () => {
  const image = imageWith('billing note');
  const query = redact(queryBundle(image));
  query.receipt.match = ['all'];
  assert.throws(
    () => verifyKnoloReceiptBundleV1(query, image.bytes),
    /Query receipt match is invalid/
  );

  const evidence = redact(evidenceBundle(image));
  evidence.receipt.graphSha256 = ['a'.repeat(64)];
  assert.throws(
    () => verifyKnoloReceiptBundleV1(evidence, image.bytes),
    /graph digest is invalid/
  );
});

test('returned spans reject unknown fields and omitted hitCount still enforces match', () => {
  const image = imageWith('billing note');
  const withExtra = redact(queryBundle(image));
  withExtra.receipt.returned = [
    { ...withExtra.receipt.returned[0], claim: 'forged' },
  ];
  assert.throws(
    () => verifyKnoloReceiptBundleV1(withExtra, image.bytes),
    /Query receipt span has unknown field claim/
  );

  const omittedHitCount = redact(queryBundle(image));
  delete omittedHitCount.receipt.hitCount;
  assert.equal(
    verifyKnoloReceiptBundleV1(omittedHitCount, image.bytes).ok,
    true
  );

  const mismatched = structuredClone(omittedHitCount);
  mismatched.receipt.match = 'none';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(mismatched, image.bytes),
    /match does not agree with its result/
  );
});

test('a query bundle with sorted object keys still verifies authorization', () => {
  const image = imageWith('billing note');
  const original = queryBundle(image);
  const sorted = stable(original);

  const report = verifyKnoloReceiptBundleV1(sorted, image.bytes);
  assert.equal(report.ok, true);
  assert.equal(report.decision, 'allow');

  const tampered = stable(original);
  tampered.receipt.authorization = {
    ...tampered.receipt.authorization,
    extra: true,
  };
  tampered.receipt = withDigest(tampered.receipt);
  assert.throws(
    () => verifyKnoloReceiptBundleV1(tampered, image.bytes),
    /Receipt bundle authorization mismatch/
  );
});

function saltedQueryBundle(image, saltByte = 0x11) {
  const base = queryBundle(image);
  const salt = new Uint8Array(32).fill(saltByte);
  const committed = commitField('caller', base.receipt.caller, salt);
  const receiptBody = {
    ...base.receipt,
    digestMode: KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1,
    callerCommitment: committed.commitment,
    callerSalt: committed.disclosure.salt,
  };
  const receipt = {
    ...receiptBody,
    recordDigest: computeKnoloQueryRecordDigestV1(receiptBody),
  };
  return { ...base, receipt };
}

function saltedEvidenceBundle(image, saltByte = 0x22) {
  const base = evidenceBundle(image);
  const salt = new Uint8Array(32).fill(saltByte);
  const committed = commitField('caller', base.receipt.caller, salt);
  const receiptBody = {
    ...base.receipt,
    digestMode: KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1,
    callerCommitment: committed.commitment,
    callerSalt: committed.disclosure.salt,
  };
  const receipt = {
    ...receiptBody,
    recordDigest: computeKnoloEvidenceRecordDigestV1(receiptBody),
  };
  return { ...base, receipt };
}

function redactSalted(bundle) {
  const receipt = { ...bundle.receipt };
  delete receipt.caller;
  delete receipt.callerSalt;
  return {
    ...bundle,
    redacted: { caller: true, mode: KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1 },
    receipt,
  };
}

test('commitField, redactField, and verifyFieldCommitment enforce 32-byte salts and tamper detection', () => {
  const caller = { agentId: 'mcp', runId: 'run-42' };
  const salt = new Uint8Array(32).fill(0x5a);
  const committed = commitField('caller', caller, salt);
  assert.match(committed.commitment, /^sha256-[a-f0-9]{64}$/);
  assert.equal(committed.disclosure?.salt, '5a'.repeat(32));
  assert.deepEqual(committed.disclosure?.value, caller);
  verifyFieldCommitment('caller', committed);

  const redacted = redactField(committed);
  assert.deepEqual(redacted, { commitment: committed.commitment });
  assert.equal('disclosure' in redacted, false);
  verifyFieldCommitment('caller', redacted);

  assert.throws(
    () => commitField('caller', caller, new Uint8Array(16)),
    /32-byte Uint8Array/
  );
  assert.throws(
    () => commitField('Caller!', caller, salt),
    /lowercase ASCII token/
  );
  assert.throws(
    () =>
      verifyFieldCommitment('caller', {
        commitment: committed.commitment,
        disclosure: {
          salt: committed.disclosure.salt,
          value: { agentId: 'evil' },
        },
      }),
    /Disclosed caller commitment mismatch/
  );
});

test('salted-v1 query and evidence bundles keep verifiable record digests after redaction and pass schemas', () => {
  const image = imageWith('billing note');
  const unredactedQuery = saltedQueryBundle(image);
  const redactedQuery = redactSalted(unredactedQuery);
  assert.equal(redactedQuery.receipt.caller, undefined);
  assert.equal(redactedQuery.receipt.callerSalt, undefined);
  assert.equal(
    redactedQuery.receipt.recordDigest,
    unredactedQuery.receipt.recordDigest
  );

  const unredactedQueryReport = verifyKnoloReceiptBundleV1(
    unredactedQuery,
    image.bytes,
    { strict: true }
  );
  assert.equal(unredactedQueryReport.redactionMode, 'none');
  assert.equal(unredactedQueryReport.recordDigestVerified, true);

  const redactedQueryReport = verifyKnoloReceiptBundleV1(
    redactedQuery,
    image.bytes,
    { strict: true }
  );
  assert.equal(redactedQueryReport.redactedCaller, true);
  assert.equal(
    redactedQueryReport.redactionMode,
    KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1
  );
  assert.equal(redactedQueryReport.recordDigestVerified, true);

  // Editing durationMs on a redacted salted-v1 query receipt now fails closed.
  const tamperedDuration = structuredClone(redactedQuery);
  tamperedDuration.receipt.durationMs = 999;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(tamperedDuration, image.bytes),
    /Receipt bundle record digest mismatch/
  );

  // Editing callerCommitment or recordDigest fails closed.
  const tamperedCommitment = structuredClone(redactedQuery);
  tamperedCommitment.receipt.callerCommitment = `sha256-${'00'.repeat(32)}`;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(tamperedCommitment, image.bytes),
    /Receipt bundle record digest mismatch/
  );

  // Disclosed caller mismatch, leftover caller/salt, and missing/unknown digestMode fail closed.
  const wrongCaller = structuredClone(unredactedQuery);
  wrongCaller.receipt.caller = { agentId: 'impostor' };
  assert.throws(
    () => verifyKnoloReceiptBundleV1(wrongCaller, image.bytes),
    /Disclosed caller commitment mismatch/
  );

  const leakedSalt = structuredClone(redactedQuery);
  leakedSalt.receipt.callerSalt = unredactedQuery.receipt.callerSalt;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(leakedSalt, image.bytes),
    /still contains callerSalt/
  );

  const leakedCaller = structuredClone(redactedQuery);
  leakedCaller.receipt.caller = unredactedQuery.receipt.caller;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(leakedCaller, image.bytes),
    /still contains caller/
  );

  const missingMode = structuredClone(redactedQuery);
  delete missingMode.receipt.digestMode;
  assert.throws(
    () => verifyKnoloReceiptBundleV1(missingMode, image.bytes),
    /digestMode is missing or unsupported/
  );

  const unknownMode = structuredClone(redactedQuery);
  unknownMode.receipt.digestMode = 'plain-v0';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(unknownMode, image.bytes),
    /digestMode is missing or unsupported/
  );

  // Evidence receipts (er_) behave identically under salted-v1 redaction.
  const unredactedEvidence = saltedEvidenceBundle(image);
  const redactedEvidence = redactSalted(unredactedEvidence);
  assert.equal(redactedEvidence.receipt.caller, undefined);
  assert.equal(redactedEvidence.receipt.callerSalt, undefined);
  assert.equal(
    redactedEvidence.receipt.recordDigest,
    unredactedEvidence.receipt.recordDigest
  );
  const evReport = verifyKnoloReceiptBundleV1(redactedEvidence, image.bytes, {
    strict: true,
  });
  assert.equal(evReport.redactionMode, KNOLO_RECEIPT_DIGEST_MODE_SALTED_V1);
  assert.equal(evReport.recordDigestVerified, true);

  const tamperedCreatedAt = structuredClone(redactedEvidence);
  tamperedCreatedAt.receipt.createdAt = '2026-12-02T00:00:00.000Z';
  assert.throws(
    () => verifyKnoloReceiptBundleV1(tamperedCreatedAt, image.bytes),
    /Receipt bundle record digest mismatch/
  );

  // Legacy redacted v1 bundles are marked legacy-redacted and rejected in strict mode.
  const legacyRedactedQuery = redact(queryBundle(image));
  const legacyReport = verifyKnoloReceiptBundleV1(
    legacyRedactedQuery,
    image.bytes
  );
  assert.equal(legacyReport.redactionMode, KNOLO_REDACTION_MODE_LEGACY);
  assert.equal(legacyReport.recordDigestVerified, false);
  assert.throws(
    () =>
      verifyKnoloReceiptBundleV1(legacyRedactedQuery, image.bytes, {
        strict: true,
      }),
    /Legacy redacted receipt bundle has no verifiable record digest/
  );

  // Schema checks for salted-v1 unredacted and redacted query & evidence bundles.
  const bundleSchema = loadSchema('knolo-receipt-bundle-v1.schema.json');
  const bundleFile = path.join(
    schemaDir,
    'knolo-receipt-bundle-v1.schema.json'
  );
  for (const candidate of [
    unredactedQuery,
    redactedQuery,
    unredactedEvidence,
    redactedEvidence,
    {
      ...legacyRedactedQuery,
      redacted: { caller: true, mode: KNOLO_REDACTION_MODE_LEGACY },
    },
  ]) {
    assert.equal(
      matches(bundleSchema, candidate, bundleSchema, bundleFile),
      true
    );
  }
  assert.equal(
    matches(bundleSchema, leakedSalt, bundleSchema, bundleFile),
    false
  );
});
