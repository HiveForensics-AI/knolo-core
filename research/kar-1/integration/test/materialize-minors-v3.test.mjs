import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtureRoot, materializeScenario, writeFixtures } from '../materialize.mjs';
import { SCENARIOS } from '../scenarios.mjs';

function scenarioPaths(id, cases) {
  return [
    path.join(fixtureRoot, id),
    ...cases.map((c) => path.join(fixtureRoot, 'normalized', `${c.name}.json`)),
  ];
}

function assertNothingWritten(paths) {
  for (const target of paths) assert.equal(fs.existsSync(target), false, target);
}

test('v3: revoked Proxy floors throws TypeError before any file is written', () => {
  const base = SCENARIOS[0];
  const cases = [{ ...base.cases[0], name: 'v3-revoked-floors-case' }];
  const first = { ...base, id: 'v3-revoked-floors-ok', cases };
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  const cases2 = [{ ...base.cases[0], name: 'v3-revoked-floors-case-2' }];
  const second = { ...base, id: 'v3-revoked-floors-bad', floors: proxy, cases: cases2 };
  const paths = [...scenarioPaths(first.id, cases), ...scenarioPaths(second.id, cases2)];
  assertNothingWritten(paths);
  assert.throws(() => writeFixtures([first, second]), TypeError);
  assertNothingWritten(paths);
});

test('v3: non-plain or array frontierMap/requirements/floors throw TypeError', () => {
  const base = SCENARIOS[0];
  for (const key of ['frontierMap', 'requirements', 'floors']) {
    assert.throws(() => materializeScenario({ ...base, [key]: [] }), TypeError);
    assert.throws(() => materializeScenario({ ...base, [key]: new Map() }), TypeError);
    assert.throws(() => materializeScenario({ ...base, [key]: 'x' }), TypeError);
  }
});

test('v3: unknown binding.evidence in scenario 2 throws before scenario 1 touches disk', () => {
  const base = SCENARIOS[0];
  const cases = [{ ...base.cases[0], name: 'v3-unknown-evidence-case' }];
  const first = { ...base, id: 'v3-unknown-evidence-ok', cases };
  const cases2 = [{ ...base.cases[0], name: 'v3-unknown-evidence-case-2' }];
  const second = {
    ...base,
    id: 'v3-unknown-evidence-bad',
    bindings: [{ ...base.bindings[0], evidence: 'no-such-document-label' }],
    cases: cases2,
  };
  const paths = [...scenarioPaths(first.id, cases), ...scenarioPaths(second.id, cases2)];
  assertNothingWritten(paths);
  assert.throws(() => writeFixtures([first, second]), /unknown evidence label/);
  assertNothingWritten(paths);
});

test('v3: cumulative nested binding.requirements budget overflow throws RangeError', () => {
  const base = SCENARIOS[0];
  const reqs = new Array(90_000).fill('req');
  const bindings = [0, 1, 2].map((i) => ({ ...base.bindings[0], id: `v3-b${i}`, requirements: reqs }));
  assert.throws(() => materializeScenario({ ...base, bindings }), RangeError);
  const specs = [0, 1, 2].map((i) => ({
    ...base,
    id: `v3-budget-${i}`,
    bindings: [{ ...base.bindings[0], requirements: reqs }],
    cases: [{ ...base.cases[0], name: `v3-budget-case-${i}` }],
  }));
  assert.throws(() => writeFixtures(specs), RangeError);
  for (const spec of specs) assertNothingWritten(scenarioPaths(spec.id, spec.cases));
});
