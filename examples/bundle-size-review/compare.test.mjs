import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compare, reviewNotes } from './compare.mjs';

const sample = JSON.parse(
  readFileSync(new URL('measurements.json', import.meta.url))
);

test('root and subpaths are separate comparisons', () => {
  const rows = compare(sample);
  const root = rows.find((row) => row.name === sample.entry);
  assert.deepEqual(root.gzip, {
    alone: [50, 24, 28],
    sum: 102,
    measured: 104,
    interaction: 2,
  });
  assert.equal(root.parsed.interaction, 0);
  assert.equal(root.parsed.measured, 516);
  const menu = rows.find((row) => row.name === '@base-ui/react/menu');
  assert.deepEqual(menu.gzip.alone, [23, 0, 0]);
  assert.equal(menu.gzip.measured, 23);
  assert.deepEqual(compare(sample), rows);
});

test('growth stays visible even when both individual changes saved bytes', () => {
  const build = (gzip) => ({ demo: { parsed: 150, gzip } });
  const other = {
    entry: 'demo',
    base: build(100),
    isolated: [build(95), build(90)],
    combined: build(102),
  };
  const [delta] = compare(other);
  assert.deepEqual(delta.gzip, {
    alone: [5, 10],
    sum: 15,
    measured: -2,
    interaction: -17,
  });
  assert.match(
    reviewNotes(other)[0].markdown,
    /Combined gzip savings for demo total -2 bytes/
  );
});

test('mismatched imports and invalid measurements stop the build', () => {
  const input = structuredClone(sample);
  delete input.isolated[1]['@base-ui/react/menu'];
  assert.throws(() => compare(input), /different import sets/);
  assert.throws(
    () => compare({ ...sample, entry: 'absent' }),
    /missing root import/
  );
  assert.throws(() => compare({ ...sample, isolated: [] }), /isolated builds/);
  for (const n of [-1, 0.5, null, '102', NaN, Infinity, 2 ** 53]) {
    const changed = structuredClone(sample);
    changed.combined[changed.entry].gzip = n;
    assert.throws(() => compare(changed), /integer gzip bytes/);
  }
});

test('out-of-range intermediate totals fail even if later growth would offset them', () => {
  const build = (gzip) => ({ demo: { parsed: 10, gzip } });
  const base = build(2 ** 52);
  assert.throws(
    () =>
      compare({
        entry: 'demo',
        base,
        isolated: [build(0), build(0), build(2 ** 52 + 1)],
        combined: base,
      }),
    /byte total out of range/
  );
});

test('Base UI tracks the import list separately from measured sizes', () => {
  const input = structuredClone(sample);
  for (const build of [input.base, ...input.isolated, input.combined]) {
    build._metadata = { trackedBundles: [input.entry] };
  }
  assert.deepEqual(compare(input), compare(sample));
  assert.deepEqual(reviewNotes(input), reviewNotes(sample));
  input.combined._metadata.trackedBundles.push('extra');
  assert.throws(() => compare(input), /different snapshot metadata/);
  delete input.combined._metadata;
  assert.throws(() => compare(input), /different import sets/);
  input.base._metadata = null;
  assert.throws(() => compare(input), /invalid snapshot metadata/);
});
