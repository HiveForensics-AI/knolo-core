import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const { pack } = loadDomainDirectory(authoring, `${repo}/domains/contracts`);

// The example of the guide, so the guide stays correct too.
const guide = readFileSync(`${repo}/docs/kar/domain-packs.md`, 'utf8');
const [, example] = guide.match(/## Fixtures[^]*?```json\n([^]*?)```/) ?? [];

function run(change) {
  const fixture = JSON.parse(example);
  change(fixture);
  const report = authoring.testDomainFixtures(pack, [fixture]);
  assert.equal(report.ok, report.fixtures[0].ok);
  return report.fixtures[0].message;
}

function rename(object, from, to) {
  object[to] = object[from];
  delete object[from];
}

test('the fixture example of the domain pack guide passes and is compared', () => {
  assert.equal(
    run(() => {}),
    'pass'
  );
  assert.equal(
    run((fixture) => fixture.expect.concepts.pop()),
    'concepts agreement,amendment'
  );
});

test('a domain fixture with a misspelled field fails and names it', () => {
  for (const [field, change] of [
    ['expected', (f) => rename(f, 'expect', 'expected')],
    ['expect.concept', (f) => rename(f.expect, 'concepts', 'concept')],
    ['expect.relation', (f) => rename(f.expect, 'relations', 'relation')],
    ['expect.binding', (f) => rename(f.expect, 'bindings', 'binding')],
    [
      'expect.diagnostics',
      (f) => rename(f.expect, 'diagnosticCodes', 'diagnostics'),
    ],
    ['expect.KAR', (f) => rename(f.expect, 'kar', 'KAR')],
    ['expect.kar.verdict', (f) => (f.expect.kar.verdict = 'GAPPED')],
    ['expect.relations[0].kind', (f) => (f.expect.relations[0].kind = 'x')],
    ['expect.bindings[0].autority', (f) => (f.expect.bindings[0].autority = 2)],
    [
      'documents[0].metadata',
      (f) => (f.documents[0].metadata = { status: 'draft' }),
    ],
  ]) {
    assert.equal(run(change), `unknown field ${field}`);
  }
});

test('a misspelled field does not hide the other problems of the fixture', () => {
  assert.equal(
    run((fixture) => {
      fixture.expect.concepts.pop();
      rename(fixture.expect, 'kar', 'KAR');
    }),
    'unknown field expect.KAR; concepts agreement,amendment'
  );
});

test('a list that is left out as false is still not compared', () => {
  for (const field of ['relations', 'bindings'])
    assert.equal(
      run((fixture) => (fixture.expect[field] = false)),
      'pass'
    );
});

test('a fixture field that cannot be read fails its fixture, not the report', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  const fields = [
    (f) => (f.expect = proxy),
    (f) => (f.expect.concepts = proxy),
    (f) => (f.expect.relations = proxy),
    (f) => (f.expect.relations[0] = proxy),
    (f) => (f.expect.bindings = proxy),
    (f) => (f.expect.bindings[0].requirements = proxy),
    (f) => (f.expect.diagnosticCodes = proxy),
    (f) => (f.expect.kar = proxy),
  ];
  for (const change of fields)
    assert.equal(run(change), 'a field cannot be read');

  const broken = { ...JSON.parse(example), id: 'broken', expect: proxy };
  const report = authoring.testDomainFixtures(pack, [
    broken,
    JSON.parse(example),
  ]);
  assert.deepEqual(
    report.fixtures.map((fixture) => fixture.ok),
    [false, true]
  );
});
