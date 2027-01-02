import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compare,
  makeBaseline,
  makeCases,
  newDivergences,
  signature,
} from '../../../conformance/differential/run.mjs';
import { runTypescript } from '../../../conformance/differential/typescript-runner.mjs';

const families = ['image', 'query', 'kar', 'kite'];
const typescript = (cases) => cases.map(runTypescript);
const ok = (text) => ({ outcome: 'ok', text });
const error = (text) => ({ outcome: 'error', text });
const constant = (result) => (cases) => cases.map(() => result);
const [query] = makeCases({ seed: 1, cases: 1, families: ['query'] });
const everywhere = { ...query, runtimes: ['typescript', 'rust', 'python'] };

test('a seed rebuilds the same cases, whichever families run', () => {
  const all = makeCases({ seed: 9, cases: 5 });
  assert.deepEqual(makeCases({ seed: 9, cases: 5 }), all);
  for (const family of families)
    assert.deepEqual(
      makeCases({ seed: 9, cases: 5, families: [family] }),
      all.filter((item) => item.family === family)
    );
  assert.notDeepEqual(makeCases({ seed: 10, cases: 5 }), all);
});

test('every family makes inputs that TypeScript accepts and rejects', () => {
  for (const family of families) {
    const results = typescript(
      makeCases({ seed: 1, cases: 120, families: [family] })
    );
    const count = (outcome) =>
      results.filter((result) => result.outcome === outcome).length;
    assert.equal(count('crash'), 0, `${family} crashed`);
    assert.ok(count('ok') >= 24, `${family} accepted ${count('ok')} of 120`);
    assert.ok(count('error') >= 6, `${family} rejected ${count('error')}`);
  }
});

test('hand-written VQF-1 bodies are canonical until a twist breaks them', () => {
  const twisted = makeCases({ seed: 1, cases: 1200, families: ['image'] })
    .filter((item) => item.note.startsWith('vqf: '))
    .map((item) => [item.note.slice(5), runTypescript(item).outcome]);
  const outcomes = (match) =>
    new Set(twisted.filter(([name]) => match(name)).map(([, value]) => value));
  // The span flag only allows spans, so a body without one may set it.
  const canonical = /^(none|span flag)$/;
  // With too few rows, these twists can leave the bytes as they were.
  const mayBeUnchanged = /^(unsorted|duplicate|inline|unprofitable)/;
  assert.deepEqual([...outcomes((name) => canonical.test(name))], ['ok']);
  assert.deepEqual(
    [
      ...outcomes(
        (name) => !canonical.test(name) && !mayBeUnchanged.test(name)
      ),
    ],
    ['error']
  );
});

test('compare reports different output, different acceptance and crashes', () => {
  const run = (rust) =>
    compare([everywhere], {
      typescript: constant(ok('a')),
      rust: constant(rust),
      python: constant(ok('a')),
    }).length;
  assert.equal(run(ok('a')), 0);
  assert.equal(run(ok('b')), 1);
  assert.equal(run(error('no')), 1);
  const crash = { outcome: 'crash', text: 'panicked' };
  const crashing = { typescript: constant(crash), rust: constant(crash) };
  assert.equal(compare([everywhere], crashing).length, 1);
});

test('compare ignores error wording and runtimes a case does not cover', () => {
  const runners = {
    typescript: constant(error('Unknown field.')),
    python: constant(error('unknown field')),
    rust: constant(ok('a')),
  };
  const covered = { ...query, runtimes: ['typescript', 'python'] };
  assert.equal(compare([covered], runners).length, 0);
});

test('compare ignores JSON key order but not the digits of a large integer', () => {
  const run = (left, right) =>
    compare([{ ...everywhere, family: 'kar', operation: 'kar' }], {
      typescript: constant(ok(left)),
      rust: constant(ok(right)),
    }).length;
  assert.equal(run('{"a":1,"b":[2]}', '{"b":[2],"a":1}'), 0);
  assert.equal(run('{"a":1}', '{"a":"1"}'), 1);
  assert.equal(run('{"n":9007199254740992}', '{"n":9007199254740993}'), 1);
  const quoted = '{"t":"\\"n\\":9007199254740993,"}';
  assert.equal(run(quoted, quoted), 0);
});

test('a signature groups one cause and drops case-specific values', () => {
  const of = (results) => signature({ family: 'query', note: 'x', results });
  const rejected = (text) =>
    of({ typescript: error(text), rust: ok('a'), python: ok('a') });
  assert.equal(
    rejected('Bad digest sha256-ab at 12: "x"'),
    rejected('Bad digest sha256-cd at 7: "yy"')
  );
  assert.notEqual(rejected('Bad digest'), rejected('Bad limit'));
  assert.notEqual(
    of({ typescript: ok('a'), rust: ok('a'), python: ok('b') }),
    of({ typescript: ok('a'), rust: ok('b'), python: ok('a') })
  );
});

test('a baseline hides known cases, whatever their outcome is now', () => {
  const at = (index, python) =>
    compare([{ ...everywhere, index }], {
      typescript: constant(ok('a')),
      rust: constant(ok('a')),
      python: constant(python),
    });
  const baseline = makeBaseline(at(4, ok('b')), { seed: 1, cases: 9 });
  const report = (found) =>
    newDivergences(found, baseline).map((item) => item.index);
  assert.deepEqual(report(at(4, ok('b'))), []);
  assert.deepEqual(report(at(4, error('no'))), []);
  // The same signature on another case is a new divergence.
  assert.deepEqual(report(at(5, ok('b'))), [5]);
});
