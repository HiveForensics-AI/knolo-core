import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDomainDirectory } from '../../cli/bin/kar-produce.mjs';
import * as authoring from '../dist/experimental/kar/authoring/index.js';
import {
  renderDomainTest,
  testDomainFixtures,
} from '../dist/experimental/kar/authoring/domain-test.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

function loadContracts() {
  const loaded = loadDomainDirectory(authoring, `${repo}/domains/contracts`);
  assert.equal(loaded.ok, true);
  return loaded;
}

test('testDomainFixtures snapshots fixture fields once and avoids comma/pipe delimiter collisions', () => {
  const { pack, fixtures } = loadContracts();
  const base = fixtures.find(
    (f) => f.expect?.concepts && f.expect.concepts.length >= 2
  );
  assert.ok(base);

  // Comma-joined concepts expectation must NOT falsely match multiple separate concepts!
  const joinedConcepts = [...base.expect.concepts].sort().join(',');
  const collided = testDomainFixtures(pack, [
    {
      ...base,
      id: 'delimiter-collision-check',
      expect: { concepts: [joinedConcepts] },
    },
  ]);
  assert.equal(collided.ok, false);

  // Fixture getters read once (no TOCTOU).
  let idReads = 0;
  let docsReads = 0;
  let expectReads = 0;
  const tracked = {};
  Object.defineProperty(tracked, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return base.id;
    },
  });
  Object.defineProperty(tracked, 'documents', {
    enumerable: true,
    get() {
      docsReads += 1;
      return base.documents;
    },
  });
  Object.defineProperty(tracked, 'expect', {
    enumerable: true,
    get() {
      expectReads += 1;
      return base.expect;
    },
  });
  const res = testDomainFixtures(pack, [tracked]);
  assert.equal(res.ok, true);
  assert.equal(idReads, 1);
  assert.equal(docsReads, 1);
  assert.equal(expectReads, 1);
});

test('testDomainFixtures and renderDomainTest reject exotic built-ins, sparse arrays, and inherited expect fields', () => {
  const { pack, fixtures } = loadContracts();
  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();

  for (const exotic of [strippedError, argsObj, new Date(), new Map(), null]) {
    assert.throws(() => testDomainFixtures(exotic, fixtures), TypeError);
    assert.throws(() => testDomainFixtures(pack, exotic), TypeError);
    assert.throws(() => testDomainFixtures(pack, [exotic]), TypeError);
    assert.throws(() => renderDomainTest(exotic), TypeError);
  }

  // Sparse fixtures array rejected without mutating Array.prototype.
  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = fixtures[0];
  // eslint-disable-next-line no-sparse-arrays
  const sparseFixtures = Object.setPrototypeOf([fixtures[0], ,], sparseProto);
  assert.throws(() => testDomainFixtures(pack, sparseFixtures), TypeError);

  // Inherited expect via local prototype rejected.
  const inheritedFixture = Object.assign(
    Object.create({ expect: { concepts: ['fake'] } }),
    { id: 'inh', documents: fixtures[0].documents }
  );
  assert.throws(() => testDomainFixtures(pack, [inheritedFixture]), TypeError);
});
