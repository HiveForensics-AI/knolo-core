import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  fixtureRoot,
  frontierIds,
  materializeScenario,
  normalizedCase,
  runScenarioCase,
  selectedIds,
  writeFixtures,
} from '../materialize.mjs';
import { SCENARIOS } from '../scenarios.mjs';

test('writeFixtures rejects path traversal, control chars, reserved normalized id, and duplicate ids/names', () => {
  const base = SCENARIOS[0];
  const badScenarioId = { ...base, id: '../escape-scenario' };
  assert.throws(() => writeFixtures([badScenarioId]), /invalid scenario id/i);

  const badControlChar = { ...base, id: 'bad\nname' };
  assert.throws(() => writeFixtures([badControlChar]), /invalid scenario id/i);

  const badBackslash = { ...base, id: 'bad\\name' };
  assert.throws(() => writeFixtures([badBackslash]), /invalid scenario id/i);

  const reservedId = { ...base, id: 'normalized' };
  assert.throws(() => writeFixtures([reservedId]), /reserved/i);

  const dupScenarioA = {
    ...base,
    id: 'dup-scenario-id',
    cases: [{ ...base.cases[0], name: 'dup-sc-case-a' }],
  };
  const dupScenarioB = {
    ...base,
    id: 'dup-scenario-id',
    cases: [{ ...base.cases[0], name: 'dup-sc-case-b' }],
  };
  assert.throws(
    () => writeFixtures([dupScenarioA, dupScenarioB]),
    /duplicate scenario id/i
  );

  const dupCaseWithinScenario = {
    ...base,
    id: 'dup-case-scenario',
    cases: [
      { ...base.cases[0], name: 'same-case' },
      { ...base.cases[0], name: 'same-case' },
    ],
  };
  assert.throws(
    () => writeFixtures([dupCaseWithinScenario]),
    /duplicate case name/i
  );

  const badCaseName = {
    ...base,
    id: 'safe-id',
    cases: [{ ...base.cases[0], name: '../../escape-case' }],
  };
  assert.throws(() => writeFixtures([badCaseName]), /invalid case name/i);
  assert.throws(() => writeFixtures('not-an-array'), TypeError);
});

test('writeFixtures allows valid ..v1 single-segment names and prevents TOCTOU getter mutations', () => {
  const base = SCENARIOS[0];
  const dotPrefixId = '..v1-test-scenario';
  const dotPrefixCase = '..v1-test-case';
  const targetDir = path.join(fixtureRoot, dotPrefixId);
  const targetNormalized = path.join(
    fixtureRoot,
    'normalized',
    `${dotPrefixCase}.json`
  );

  try {
    let idReads = 0;
    let docLabelReads = 0;
    const toctouDoc0 = { ...base.documents[0] };
    Object.defineProperty(toctouDoc0, 'label', {
      enumerable: true,
      get() {
        docLabelReads += 1;
        return docLabelReads === 1 ? base.documents[0].label : 'mutated-label';
      },
    });
    const toctouSpec = {
      ...base,
      documents: [toctouDoc0, ...base.documents.slice(1)],
      cases: [{ ...base.cases[0], name: dotPrefixCase }],
    };
    Object.defineProperty(toctouSpec, 'id', {
      enumerable: true,
      get() {
        idReads += 1;
        return idReads === 1 ? dotPrefixId : '../escaped-after-check';
      },
    });

    const written = writeFixtures([toctouSpec]);
    assert.equal(idReads, 1);
    assert.equal(docLabelReads, 1);
    assert.equal(written.length, 1);
    assert.equal(written[0].built.spec.id, dotPrefixId);
    assert.equal(fs.existsSync(path.join(targetDir, 'knowledge.knolo')), true);
    assert.equal(fs.existsSync(targetNormalized), true);
  } finally {
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.rmSync(targetNormalized, { force: true });
  }
});

test('materializeScenario rejects duplicate labels, missing evidence labels, malformed specs, sparse arrays, and revoked proxies', () => {
  const base = SCENARIOS[0];
  const revoked = Proxy.revocable(base, {});
  revoked.revoke();

  assert.throws(() => materializeScenario(null), TypeError);
  assert.throws(() => materializeScenario(revoked.proxy), TypeError);

  const dupLabels = {
    ...base,
    documents: [
      { label: 'dup', source: 'a', text: 'first' },
      { label: 'dup', source: 'b', text: 'second' },
    ],
  };
  assert.throws(
    () => materializeScenario(dupLabels),
    /duplicate document label/i
  );

  const missingEvidence = {
    ...base,
    bindings: [
      {
        id: 'b-missing',
        nodeId: base.nodes[0],
        evidence: 'nonexistent-label',
        requirements: ['r1'],
      },
    ],
  };
  assert.throws(
    () => materializeScenario(missingEvidence),
    /unknown evidence label/i
  );

  const sparseNodes = new Array(2);
  sparseNodes[0] = base.nodes[0];
  assert.throws(
    () => materializeScenario({ ...base, nodes: sparseNodes }),
    /sparse array/i
  );
});

test('copyOwnRecord preserves own __proto__ key without mutating prototype', () => {
  const base = SCENARIOS[0];
  const protoRelation = Object.defineProperty(
    { ...base.relations[0] },
    '__proto__',
    {
      value: { polluted: true },
      enumerable: true,
      writable: true,
      configurable: true,
    }
  );
  const built = materializeScenario({
    ...base,
    relations: [protoRelation],
  });
  const copied = built.graph.relations[0];
  assert.equal(Object.getPrototypeOf(copied), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(copied, '__proto__'), true);
  assert.deepEqual(copied['__proto__'], { polluted: true });
  assert.equal('polluted' in copied, false);
});

test('selectedIds, frontierIds, and materializeScenario guard Map realms, huge Proxy arrays, empty-string ids, and prototype leakage', () => {
  const fakeBuilt = {
    byLabel: new Map([
      ['b', { id: 'id-b' }],
      ['empty', { id: '' }],
      ['a', { id: 'id-a' }],
    ]),
  };

  // lex-min must preserve an empty-string id rather than dropping it as falsy
  assert.deepEqual(
    selectedIds(fakeBuilt, { kind: 'lex-min', labels: ['b', 'empty'] }),
    ['']
  );
  assert.deepEqual(
    selectedIds(fakeBuilt, { kind: 'set', labels: ['b', 'a'] }),
    ['id-a', 'id-b']
  );
  assert.throws(
    () => selectedIds(fakeBuilt, { kind: 'set', labels: ['missing'] }),
    /unknown evidence label/i
  );

  // Huge Proxy array length must fail fast with RangeError before looping
  const hugeProxyLabels = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 1_000_000_000;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => selectedIds(fakeBuilt, { kind: 'set', labels: hugeProxyLabels }),
    RangeError
  );

  // Cross-realm Map must work via [[MapData]] internal slot, while fake { get } must be rejected
  const crossRealmMap = vm.runInNewContext(
    "new Map([['x', { id: 'id-x' }]])"
  );
  assert.deepEqual(
    selectedIds({ byLabel: crossRealmMap }, { kind: 'set', labels: ['x'] }),
    ['id-x']
  );
  const fakeMapObject = { get: () => ({ id: 'spoofed' }) };
  assert.throws(
    () =>
      selectedIds({ byLabel: fakeMapObject }, { kind: 'set', labels: ['x'] }),
    TypeError
  );

  // frontierIds rejects unknown labels and inherited frontier arrays
  const inheritedFrontiers = Object.create({
    F_S: ['a'],
    F_O: [],
    F_Q: [],
    F_T: [],
    F_A: [],
  });
  assert.throws(() => frontierIds(fakeBuilt, inheritedFrontiers), TypeError);

  assert.throws(
    () =>
      frontierIds(fakeBuilt, {
        F_S: ['missing'],
        F_O: [],
        F_Q: [],
        F_T: [],
        F_A: [],
      }),
    /unknown evidence label/i
  );

  // Inherited binding fields must not leak into materialized graph bindings
  const base = SCENARIOS[0];
  const inheritedBinding = Object.create({
    authority: 999,
    unauthorized: true,
    validFrom: '2020-01-01',
    validUntil: '2099-01-01',
    provenance: 'leaked',
  });
  inheritedBinding.id = 'b-clean';
  inheritedBinding.nodeId = base.nodes[0];
  inheritedBinding.evidence = base.documents[0].label;
  inheritedBinding.requirements = ['r1'];
  const built = materializeScenario({
    ...base,
    bindings: [inheritedBinding],
  });
  const row = built.graph.bindings[0];
  assert.equal('authority' in row, false);
  assert.equal('unauthorized' in row, false);
  assert.equal('validFrom' in row, false);
  assert.equal('validUntil' in row, false);
  assert.equal('provenance' in row, false);

  // runScenarioCase and normalizedCase reject malformed inputs cleanly
  assert.throws(() => runScenarioCase(null, base.cases[0]), TypeError);
  assert.throws(
    () => normalizedCase(built, base.cases[0], {}, null),
    TypeError
  );
});
