import assert from 'node:assert/strict';
import test from 'node:test';
import {
  interpretDomainPack,
  renderDomainTest,
  testDomainFixtures,
} from '../dist/experimental/kar/authoring/index.js';

function makeTestPack() {
  const interpreted = interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'collision-pack',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'alpha' }, { name: 'beta' }],
    relations: ['supports'],
    rules: [
      {
        id: 'r-alpha',
        kind: 'phrase',
        pattern: 'alpha clause',
        autoAccept: true,
        binding: { concept: 'alpha', requirements: ['req-a'] },
      },
      {
        id: 'r-beta',
        kind: 'phrase',
        pattern: 'beta clause',
        autoAccept: true,
        binding: { concept: 'beta', requirements: ['req-b'] },
      },
    ],
    planTemplates: {},
  });
  assert.equal(interpreted.ok, true);
  return interpreted.pack;
}

test('testDomainFixtures snapshots fixture documents, expect, and pack rules once to block getter TOCTOU', () => {
  const pack = makeTestPack();

  let sourceReads = 0;
  let textReads = 0;
  let expectReads = 0;
  let bindingsReads = 0;

  const doc = { meta: { tag: 'v1' } };
  Object.defineProperty(doc, 'source', {
    enumerable: true,
    get() {
      sourceReads += 1;
      return sourceReads === 1 ? 'doc-a.md' : 'doc-tampered.md';
    },
  });
  Object.defineProperty(doc, 'text', {
    enumerable: true,
    get() {
      textReads += 1;
      return textReads === 1 ? 'This has an alpha clause.' : 'unrelated text';
    },
  });

  const expectObj = { concepts: ['alpha'] };
  Object.defineProperty(expectObj, 'bindings', {
    enumerable: true,
    get() {
      bindingsReads += 1;
      return bindingsReads === 1
        ? [{ concept: 'alpha', source: 'doc-a.md', requirements: ['req-a'] }]
        : [{ concept: 'beta', source: 'missing.md', requirements: ['req-b'] }];
    },
  });

  const fixture = { id: 'toctou-fixture', documents: [doc] };
  Object.defineProperty(fixture, 'expect', {
    enumerable: true,
    get() {
      expectReads += 1;
      return expectReads === 1 ? expectObj : { concepts: ['beta'] };
    },
  });

  const report = testDomainFixtures(pack, [fixture]);
  assert.equal(report.ok, true, report.fixtures[0]?.message);
  assert.equal(sourceReads, 1);
  assert.equal(textReads, 1);
  assert.equal(expectReads, 1);
  assert.equal(bindingsReads, 1);
  assert.deepEqual(report.matchedRules, ['r-alpha']);
  assert.deepEqual(report.unmatchedRules, ['r-beta']);
});

test('testDomainFixtures rejects delimiter collisions in concepts and bindings instead of joining with comma/space', () => {
  const pack = makeTestPack();
  const baseDocs = [{ source: 'a.md', text: 'alpha clause and beta clause' }];

  // Actual concepts are ['alpha', 'beta']; expecting ['alpha,beta'] must FAIL (not collide on ',').
  const conceptCollision = testDomainFixtures(pack, [
    {
      id: 'concept-comma-collision',
      documents: baseDocs,
      expect: { concepts: ['alpha,beta'] },
    },
  ]);
  assert.equal(conceptCollision.ok, false);
  assert.match(conceptCollision.fixtures[0].message, /concepts alpha,beta/);

  // Actual binding has requirements ['req-a'] on concept 'alpha'; expecting a forged single
  // comma-joined requirement or space-shifted field must fail cleanly.
  const bindingCollision = testDomainFixtures(pack, [
    {
      id: 'binding-delimiter-collision',
      documents: [{ source: 'a.md', text: 'alpha clause' }],
      expect: {
        bindings: [
          { concept: 'alpha', source: 'a.md', requirements: ['req-a', ''] },
        ],
      },
    },
  ]);
  assert.equal(bindingCollision.ok, false);
  assert.match(bindingCollision.fixtures[0].message, /^bindings /);
});

test('testDomainFixtures and renderDomainTest reject malformed, sparse, inherited, and exotic inputs', () => {
  const pack = makeTestPack();

  // Sparse fixtures / documents arrays must throw.
  const sparseFixtures = [];
  sparseFixtures[1] = { id: 'f1', documents: [] };
  assert.throws(
    () => testDomainFixtures(pack, sparseFixtures),
    /sparse holes/i
  );

  const sparseDocs = [];
  sparseDocs[1] = { source: 'a.md', text: 'alpha clause' };
  assert.throws(
    () => testDomainFixtures(pack, [{ id: 'f1', documents: sparseDocs }]),
    /sparse holes/i
  );

  // Non-string document.text must throw instead of silently encoding 'undefined'.
  assert.throws(
    () =>
      testDomainFixtures(pack, [
        { id: 'bad-text', documents: [{ source: 'a.md', text: undefined }] },
      ]),
    /string source and text/i
  );

  // Inherited prototype objects on fixture/report must fail closed.
  const inheritedFixture = Object.create({
    id: 'proto-id',
    documents: [{ source: 'a.md', text: 'alpha clause' }],
  });
  assert.throws(
    () => testDomainFixtures(pack, [inheritedFixture]),
    /plain object/i
  );

  // Exotic built-ins and prototype-stripped built-ins must fail closed.
  const strippedMap = Object.setPrototypeOf(new Map(), null);
  Object.assign(strippedMap, pack);
  const argsObj = (function () {
    return arguments;
  })();
  Object.assign(argsObj, pack);
  for (const badPack of [
    null,
    [],
    new Date(),
    new Map(),
    strippedMap,
    argsObj,
  ]) {
    assert.throws(() => testDomainFixtures(badPack, []), /plain object/i);
  }

  // -0 authority in expect.bindings must fail closed.
  assert.throws(
    () =>
      testDomainFixtures(pack, [
        {
          id: 'neg-zero-auth',
          documents: [{ source: 'a.md', text: 'alpha clause' }],
          expect: {
            bindings: [
              {
                concept: 'alpha',
                source: 'a.md',
                requirements: ['req-a'],
                authority: -0,
              },
            ],
          },
        },
      ]),
    /authority/i
  );

  // renderDomainTest validates report shape and renders valid reports cleanly.
  const validReport = testDomainFixtures(pack, [
    { id: 'ok', documents: [{ source: 'a.md', text: 'alpha clause' }] },
  ]);
  const rendered = renderDomainTest(validReport);
  assert.match(rendered, /CEG DOMAIN PASS/);
  assert.match(rendered, /pass  ok  pass/);
  assert.throws(() => renderDomainTest(null), /plain object/i);
  assert.throws(
    () => renderDomainTest(Object.create(validReport)),
    /plain object/i
  );
});

function strippedWeak(extra = {}) {
  return [new WeakRef({}), new FinalizationRegistry(() => {})].map((value) =>
    Object.assign(Object.setPrototypeOf(value, Object.prototype), extra)
  );
}

function revokedProxy() {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

test('rejects prototype-stripped weak built-ins and revoked proxies', () => {
  for (const bad of [...strippedWeak(makeTestPack()), revokedProxy()]) {
    assert.throws(() => testDomainFixtures(bad, []), /plain object/i);
  }
});
