import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { assessFitment } from './fitment.mjs';

const fixture = JSON.parse(
  await readFile(new URL('./fixtures/demo.json', import.meta.url), 'utf8')
);
const decide = (
  request = fixture.request,
  records = fixture.records,
  policy = {}
) => assessFitment(request, records, { asOf: fixture.asOf, ...policy });

test('an exact current positive returns its provenance', () => {
  const result = decide();
  assert.equal(result.status, 'supported');
  assert.deepEqual(
    result.evidence.map((item) => item.sourceId),
    ['DEMO-CATALOG-01']
  );
});
test('an explicit matching exclusion differs from an absent entry', () => {
  assert.equal(decide({ ...fixture.request, year: 2021 }).status, 'excluded');
  assert.equal(decide({ ...fixture.request, year: 2020 }).status, 'unknown');
});
test('a side, body, model, or SKU mismatch never confirms', () => {
  for (const change of [
    { side: 'right' },
    { body: 'sedan' },
    { model: 'Model Two' },
    { sku: 'other' },
  ]) {
    assert.equal(decide({ ...fixture.request, ...change }).status, 'unknown');
  }
});
test('a missing or ambiguous required field fails closed', () => {
  for (const change of [
    { side: '' },
    { year: null },
    { make: null },
    { sku: ' ' },
  ]) {
    assert.equal(
      decide({ ...fixture.request, ...change }).reason,
      'incomplete-request'
    );
  }
});
test('disagreement preserves both sources and requires escalation', () => {
  const conflict = {
    ...fixture.records[0],
    sourceId: 'DEMO-CONFLICT',
    assertion: 'excludes',
  };
  const result = decide(fixture.request, [...fixture.records, conflict]);
  assert.equal(result.status, 'conflict');
  assert.deepEqual(
    result.evidence.map((item) => item.sourceId),
    ['DEMO-CATALOG-01', 'DEMO-CONFLICT']
  );
});
test('stale and future-dated records do not support a decision', () => {
  assert.equal(
    decide(fixture.request, [
      { ...fixture.records[0], reviewedOn: '2025-01-01' },
    ]).status,
    'unknown'
  );
  assert.equal(
    decide(fixture.request, [
      { ...fixture.records[0], reviewedOn: '2027-01-01' },
    ]).status,
    'unknown'
  );
});
test('the freshness threshold is explicit and inclusive', () => {
  const oneDay = [{ ...fixture.records[0], reviewedOn: '2026-12-10' }];
  assert.equal(
    decide(fixture.request, oneDay, { maxAgeDays: 1 }).status,
    'supported'
  );
  assert.equal(
    decide(fixture.request, oneDay, { maxAgeDays: 0 }).status,
    'unknown'
  );
});
test('malformed records and policy cannot silently yield a positive result', () => {
  assert.equal(
    decide(fixture.request, [
      ...fixture.records,
      { ...fixture.records[0], reviewedOn: '2026-02-30' },
    ]).reason,
    'malformed-evidence'
  );
  assert.equal(
    decide(fixture.request, [{ ...fixture.records[0], assertion: 'maybe' }])
      .reason,
    'malformed-evidence'
  );
  assert.equal(
    decide(fixture.request, fixture.records, { maxAgeDays: -1 }).reason,
    'invalid-policy'
  );
  assert.equal(
    decide(fixture.request, fixture.records, { asOf: '2026-02-30' }).reason,
    'invalid-policy'
  );
});
test('ordinary case and surrounding whitespace do not alter descriptors', () => {
  assert.equal(
    decide({ ...fixture.request, make: ' ASTER DEMO ', side: 'LEFT' }).status,
    'supported'
  );
  assert.equal(
    decide({ ...fixture.request, sku: 'demo-panel-l1' }).status,
    'unknown'
  );
});
