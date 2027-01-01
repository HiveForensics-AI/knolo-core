import assert from 'node:assert/strict';
import test from 'node:test';
import { previewKnoloQueryReceiptSharing } from '../dist/index.js';
import {
  syntheticCallerRedactedBundle,
  syntheticCommittedBundle,
  syntheticQueryBundle,
  withDifferentValues,
} from './receipt-share-preview.fixture.mjs';

test('returns only the documented categories, states and counts', () => {
  const bundle = syntheticQueryBundle();
  bundle.receipt['fictional-private-file.md'] = '/fictional/private/path';
  bundle.receipt.authorization.extra = 'fictional-credential-marker';
  assert.deepEqual(previewKnoloQueryReceiptSharing(bundle), {
    status: 'recognized',
    callerRedaction: 'none',
    redactionConsistency: 'matches',
    queryReview: 'do-not-share-private-queries',
    fields: {
      caller: 'present',
      callerSalt: 'absent',
      callerCommitment: 'absent',
      recordDigest: 'present',
      queryText: 'present',
      queryPlan: 'present',
      planSearch: 'null',
      planTerms: { status: 'present', count: 2 },
      planFilters: { status: 'present', count: 0 },
      principal: 'present',
      policy: 'present',
      authorization: 'present',
      authorizationPrincipal: 'present',
      packMetadata: 'present',
      packReference: 'present',
      receiptId: 'present',
      imageId: 'present',
      createdAt: 'present',
      queryHits: { status: 'present', count: 1 },
      returnedSpans: { status: 'present', count: 1 },
    },
  });
});

test('fixtures differ only by the documented redaction', () => {
  const before = syntheticQueryBundle();
  const after = syntheticCallerRedactedBundle();
  const { caller, recordDigest, ...retained } = before.receipt;
  assert.ok(caller && recordDigest);
  assert.deepEqual(after, {
    ...before,
    receipt: retained,
    redacted: { caller: true },
  });
});

test('redaction retains query text, terms and principals', () => {
  const before = previewKnoloQueryReceiptSharing(syntheticQueryBundle());
  const after = previewKnoloQueryReceiptSharing(
    syntheticCallerRedactedBundle()
  );
  assert.deepEqual(after, {
    ...before,
    callerRedaction: 'declared',
    fields: {
      ...before.fields,
      caller: 'absent',
      recordDigest: 'absent',
    },
  });
  assert.equal(after.fields.queryText, 'present');
  assert.equal(after.fields.queryPlan, 'present');
  assert.deepEqual(after.fields.planTerms, { status: 'present', count: 2 });
  assert.equal(after.fields.principal, 'present');
});

test('private values do not affect legacy or committed previews', () => {
  const bundles = [
    syntheticQueryBundle(),
    syntheticCallerRedactedBundle(),
    syntheticCommittedBundle(),
    syntheticCommittedBundle({ redacted: true }),
  ];
  for (const bundle of bundles) {
    const plan = bundle.receipt.queryResult.plan;
    plan.filters = [{ field: 'meta.shelf', op: '=', value: 'fictional-a' }];
    const original = JSON.stringify(previewKnoloQueryReceiptSharing(bundle));
    const changed = withDifferentValues(bundle);
    assert.notEqual(changed.receipt.query, bundle.receipt.query);
    changed['fictional-extension.md'] = { extra: 'private extension data' };
    const output = JSON.stringify(previewKnoloQueryReceiptSharing(changed));
    assert.equal(output, original);
  }
});

test('reports plan search independently of query text and terms', () => {
  const bundle = syntheticCallerRedactedBundle();
  const plan = bundle.receipt.queryResult.plan;
  delete bundle.receipt.query;
  delete plan.textQuery;
  plan.search = 'fictional-search';
  plan.filters = [{ field: 'meta.shelf', op: '=', value: 'fictional-shelf' }];
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(preview.fields.queryText, 'absent');
  assert.equal(preview.fields.planSearch, 'present');
  assert.deepEqual(preview.fields.planTerms, { status: 'absent' });
  assert.deepEqual(preview.fields.planFilters, { status: 'present', count: 1 });
  assert.equal(preview.queryReview, 'do-not-share-private-queries');
  assert.doesNotMatch(JSON.stringify(preview), /fictional/);
});

test('counts arrays without reading their entries or trusting hitCount', () => {
  const bundle = syntheticQueryBundle();
  bundle.receipt.hitCount = 99;
  const terms = bundle.receipt.queryResult.plan.textQuery.terms;
  const { hits } = bundle.receipt.queryResult;
  for (const items of [terms, hits, bundle.receipt.returned]) {
    Object.defineProperty(items, '0', {
      get() {
        throw new Error('array element was read');
      },
    });
  }
  const { fields } = previewKnoloQueryReceiptSharing(bundle);
  assert.deepEqual(fields.planTerms, { status: 'present', count: 2 });
  assert.deepEqual(fields.queryHits, { status: 'present', count: 1 });
  assert.deepEqual(fields.returnedSpans, { status: 'present', count: 1 });
});

test('reports empty arrays without removing the private-query reminder', () => {
  const bundle = syntheticCallerRedactedBundle();
  bundle.receipt.queryResult.hits = [];
  bundle.receipt.returned = [];
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.deepEqual(preview.fields.queryHits, { status: 'present', count: 0 });
  assert.deepEqual(preview.fields.returnedSpans, {
    status: 'present',
    count: 0,
  });
  assert.equal(preview.queryReview, 'do-not-share-private-queries');
});

test('preserves frozen input including nested data', () => {
  function freezeTree(value) {
    if (value !== null && typeof value === 'object') {
      Object.values(value).forEach(freezeTree);
      Object.freeze(value);
    }
    return value;
  }
  const bundle = freezeTree(syntheticQueryBundle());
  const snapshot = JSON.stringify(bundle);
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.deepEqual(previewKnoloQueryReceiptSharing(bundle), preview);
  assert.equal(JSON.stringify(bundle), snapshot);
});

test('distinguishes unsupported formats from incomplete envelopes', () => {
  const bundle = syntheticQueryBundle();
  for (const input of [
    undefined,
    null,
    [],
    JSON.stringify(bundle),
    { ...bundle, version: 'future-version' },
    { ...bundle, type: 'knolo-mcp-evidence-receipt-v1' },
    { ...bundle, receipt: { ...bundle.receipt, version: 'future-query' } },
  ]) {
    assert.deepEqual(previewKnoloQueryReceiptSharing(input), {
      status: 'unsupported',
    });
  }
  for (const receipt of [undefined, null, [], {}]) {
    assert.deepEqual(
      previewKnoloQueryReceiptSharing({ ...bundle, receipt }),
      { status: 'incomplete' }
    );
  }
});

test('distinguishes missing fields from unexpected shapes', () => {
  const bundle = syntheticQueryBundle();
  delete bundle.redacted;
  delete bundle.pack.reference;
  delete bundle.receipt.query;
  delete bundle.receipt.queryResult.hits;
  bundle.receipt.queryResult.plan = [];
  bundle.receipt.returned = { length: 0 };
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(preview.callerRedaction, 'absent');
  assert.equal(preview.redactionConsistency, 'unknown');
  assert.equal(preview.fields.packReference, 'absent');
  assert.equal(preview.fields.queryText, 'absent');
  assert.equal(preview.fields.queryPlan, 'unexpected');
  assert.equal(preview.fields.planSearch, 'unexpected');
  assert.deepEqual(preview.fields.planTerms, { status: 'unexpected' });
  assert.deepEqual(preview.fields.queryHits, { status: 'absent' });
  assert.deepEqual(preview.fields.returnedSpans, { status: 'unexpected' });
  delete bundle.receipt.queryResult;
  const partial = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(partial.fields.queryPlan, 'absent');
  assert.deepEqual(partial.fields.queryHits, { status: 'absent' });
  bundle.receipt.queryResult = null;
  const malformed = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(malformed.fields.queryPlan, 'unexpected');
  assert.deepEqual(malformed.fields.queryHits, { status: 'unexpected' });
});

test('checks all 32 presence combinations against four documented layouts', () => {
  const names = ['caller', 'callerSalt', 'callerCommitment', 'recordDigest'];
  // Each string lists the fields present, in the order above.
  const allowed = {
    original: ['1001', '1111'],
    redacted: ['0000', '0011'],
  };
  for (const [layout, expected] of Object.entries(allowed)) {
    for (let i = 0; i < 16; i++) {
      const pattern = i.toString(2).padStart(4, '0');
      const bundle = syntheticCommittedBundle();
      if (layout === 'redacted') bundle.redacted = { caller: true };
      names.forEach((name, index) => {
        if (pattern[index] === '0') delete bundle.receipt[name];
      });
      const preview = previewKnoloQueryReceiptSharing(bundle);
      assert.equal(
        preview.redactionConsistency,
        expected.includes(pattern) ? 'matches' : 'conflict',
        layout + ' ' + pattern
      );
      names.forEach((name, index) => {
        assert.equal(
          preview.fields[name],
          pattern[index] === '1' ? 'present' : 'absent'
        );
      });
    }
  }
});

test('a committed copy drops only the caller and salt from the receipt', () => {
  const original = syntheticCommittedBundle();
  const copy = syntheticCommittedBundle({ redacted: true });
  const { caller, callerSalt, ...retained } = original.receipt;
  assert.ok(caller && callerSalt);
  assert.deepEqual(copy.receipt, retained);
  const before = previewKnoloQueryReceiptSharing(original);
  assert.deepEqual(previewKnoloQueryReceiptSharing(copy), {
    ...before,
    callerRedaction: 'declared',
    fields: { ...before.fields, caller: 'absent', callerSalt: 'absent' },
  });
});

test('unexpected metadata cannot count as a matching redaction', () => {
  for (const field of ['callerSalt', 'callerCommitment', 'recordDigest']) {
    const bundle = syntheticCommittedBundle({ redacted: true });
    bundle.receipt[field] = null;
    const result = previewKnoloQueryReceiptSharing(bundle);
    assert.equal(result.fields[field], 'unexpected');
    assert.equal(result.redactionConsistency, 'conflict');
  }
});

test('shows a nested principal even if the envelope lacks one', () => {
  const bundle = syntheticCallerRedactedBundle();
  bundle.redacted = { caller: 'fictional-marker' };
  delete bundle.principal;
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(preview.callerRedaction, 'unexpected');
  assert.equal(preview.redactionConsistency, 'unknown');
  assert.equal(preview.fields.principal, 'absent');
  assert.equal(preview.fields.authorizationPrincipal, 'present');
});

test('distinguishes null, missing and unexpected plan values', () => {
  const bundle = syntheticQueryBundle();
  const plan = bundle.receipt.queryResult.plan;
  delete plan.search;
  const missing = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(missing.fields.planSearch, 'absent');
  plan.search = '';
  const empty = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(empty.fields.planSearch, 'empty');
  plan.search = ['fictional-value'];
  plan.textQuery.terms = 'fictional-text';
  plan.filters = null;
  const { fields } = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(fields.planSearch, 'unexpected');
  assert.deepEqual(fields.planTerms, { status: 'unexpected' });
  assert.deepEqual(fields.planFilters, { status: 'unexpected' });
});

test('ignores inherited fields and avoids invoking accessors', () => {
  const bundle = syntheticQueryBundle();
  delete bundle.receipt.query;
  Object.setPrototypeOf(bundle.receipt, { query: 'fictional-inherited-text' });
  Object.defineProperty(bundle.receipt, 'caller', {
    get() {
      throw new Error('caller getter ran');
    },
  });
  const preview = previewKnoloQueryReceiptSharing(bundle);
  assert.equal(preview.fields.queryText, 'absent');
  assert.equal(preview.fields.caller, 'unexpected');
  Object.defineProperty(bundle.receipt, 'version', {
    get() {
      throw new Error('version getter ran');
    },
  });
  assert.deepEqual(previewKnoloQueryReceiptSharing(bundle), {
    status: 'incomplete',
  });
});
