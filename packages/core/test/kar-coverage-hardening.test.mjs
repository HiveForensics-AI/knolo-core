import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  compileCegSource,
  validateCegSource,
} from '../dist/kar/authoring/index.js';
import {
  createKarCoverage,
  renderKarCoverage,
  verifyKarCoverage,
} from '../dist/kar/index.js';

const bounds = {
  maxAnchorNodes: 8,
  maxClosureNodes: 32,
  maxClosureEdges: 32,
  maxFrontierEvidence: 8,
  maxRequirementsPerFrontier: 4,
  maxEvidenceBindings: 8,
  maxCoverVisits: 256,
};

const sourceText = `format: ceg-source-1
concepts:
  procedure:
    label: Procedure
  valve:
    label: Valve
evidence:
  step:
    source: step.txt
relations:
  - from: procedure
    type: requires
    to: valve
bindings:
  - concept: valve
    evidence: step
    requirements:
      - close-valve
requirements:
  - close-valve
`;

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-coverage-hardening',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The operator must close the valve.'),
        meta: { source: 'step.txt' },
      },
    ],
  });
  const parsed = validateCegSource(sourceText);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const nodeId = compiled.sidecar.graph.relations[0].from;
  const plan = {
    version: 1,
    anchor: { mode: 'supplied', witness: [{ nodeId, queryTerm: 'valve' }] },
    frontierMap: { requires: 'F_S', prohibits: 'F_O' },
    depth: 2,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: { F_S: ['close-valve'], F_O: [], F_Q: [], F_T: [], F_A: [] },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: { ...bounds },
    lexical: null,
  };
  return {
    image: image.bytes,
    graph: compiled.sidecar,
    cases: [{ id: 'c1', proposition: 'Is valve closed?', plan }],
  };
}

test('createKarCoverage rejects non-plain input, sparse cases, inherited fields, and hostile getters', () => {
  const fixture = makeFixture();

  assert.throws(
    () => createKarCoverage(null),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Sparse cases array
  const sparse = [fixture.cases[0]];
  sparse.length = 2;
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: sparse,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Non-plain domainPack (Date with own keys)
  const dateDomainPack = new Date();
  dateDomainPack.id = 'pack';
  dateDomainPack.version = '1.0.0';
  dateDomainPack.root = 'sha256-' + 'a'.repeat(64);
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: fixture.cases,
        domainPack: dateDomainPack,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Hostile TOCTOU getter on case.id
  let reads = 0;
  const toctouCase = {
    proposition: 'Is valve closed?',
    plan: fixture.cases[0].plan,
  };
  Object.defineProperty(toctouCase, 'id', {
    enumerable: true,
    get() {
      reads += 1;
      return reads <= 2 ? 'ok-id' : 'bad\nid';
    },
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: [toctouCase],
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Inherited case fields from prototype
  const inheritedCase = Object.create(fixture.cases[0]);
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: [inheritedCase],
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );
});

test('verifyKarCoverage fails closed on null input, non-canonical manifest/report, and hostile rendering getter', () => {
  const fixture = makeFixture();
  const report = createKarCoverage(fixture);

  // Null input must return structured failure, not throw TypeError
  const nullVerdict = verifyKarCoverage(null);
  assert.equal(nullVerdict.ok, false);
  assert.equal(nullVerdict.code, 'KAR_COVERAGE_INVALID');

  // Manifest containing BigInt must fail closed, not throw from canonicalize()
  const bigintVerdict = verifyKarCoverage({
    ...fixture,
    manifest: { bad: 1n },
    report,
  });
  assert.equal(bigintVerdict.ok, false);
  assert.equal(bigintVerdict.code, 'KAR_RESULT_MISMATCH');

  // Report containing circular reference must fail closed, not throw
  const circular = {};
  circular.self = circular;
  const circVerdict = verifyKarCoverage({
    ...fixture,
    manifest: report.manifest,
    report: circular,
  });
  assert.equal(circVerdict.ok, false);
  assert.equal(circVerdict.code, 'KAR_RESULT_MISMATCH');

  // Hostile getter on rendering (undefined on 1st read, garbage on 2nd)
  let rReads = 0;
  const inputWithGetter = {
    ...fixture,
    manifest: report.manifest,
    report,
  };
  Object.defineProperty(inputWithGetter, 'rendering', {
    enumerable: true,
    get() {
      rReads += 1;
      return rReads === 1 ? undefined : 'FORGED';
    },
  });
  const getterVerdict = verifyKarCoverage(inputWithGetter);
  assert.equal(getterVerdict.ok, false);
  assert.equal(getterVerdict.code, 'KAR_COVERAGE_INVALID');

  // Valid verification still succeeds
  const okVerdict = verifyKarCoverage({
    ...fixture,
    manifest: report.manifest,
    report,
    rendering: renderKarCoverage(report),
  });
  assert.equal(okVerdict.ok, true);
});

test('createKarCoverage rejects negative/throwing/oversized Proxy cases length, revoked Proxy, and Symbol/non-enumerable domainPack keys', () => {
  const fixture = makeFixture();

  // Proxy cases with length: -1
  const negativeLengthCases = new Proxy(fixture.cases, {
    get(target, prop, receiver) {
      if (prop === 'length') return -1;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: negativeLengthCases,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Proxy cases whose length getter throws
  const throwingLengthCases = new Proxy(fixture.cases, {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('boom-length');
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: throwingLengthCases,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Proxy cases with length > KAR_COVERAGE_MAX_CASES
  const oversizedCases = new Proxy(fixture.cases, {
    get(target, prop, receiver) {
      if (prop === 'length') return 33;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: oversizedCases,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Revoked Proxy passed to createKarCoverage (as input and as cases)
  const revokedInput = Proxy.revocable(fixture, {});
  revokedInput.revoke();
  assert.throws(
    () => createKarCoverage(revokedInput.proxy),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  const revokedCases = Proxy.revocable(fixture.cases, {});
  revokedCases.revoke();
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: revokedCases.proxy,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // domainPack with extra Symbol key
  const symPack = {
    id: 'pack',
    version: '1.0.0',
    root: 'sha256-' + 'a'.repeat(64),
    [Symbol('extra')]: true,
  };
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: fixture.cases,
        domainPack: symPack,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // domainPack with extra non-enumerable key
  const nonEnumExtraPack = {
    id: 'pack',
    version: '1.0.0',
    root: 'sha256-' + 'a'.repeat(64),
  };
  Object.defineProperty(nonEnumExtraPack, 'hidden', {
    value: 'x',
    enumerable: false,
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: fixture.cases,
        domainPack: nonEnumExtraPack,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );

  // domainPack with non-enumerable id property
  const nonEnumIdPack = {
    version: '1.0.0',
    root: 'sha256-' + 'a'.repeat(64),
  };
  Object.defineProperty(nonEnumIdPack, 'id', {
    value: 'pack',
    enumerable: false,
  });
  assert.throws(
    () =>
      createKarCoverage({
        image: fixture.image,
        graph: fixture.graph,
        cases: fixture.cases,
        domainPack: nonEnumIdPack,
      }),
    (err) => err && err.code === 'KAR_COVERAGE_INVALID'
  );
});
