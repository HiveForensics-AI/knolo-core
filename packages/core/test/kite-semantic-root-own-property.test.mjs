import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { createKiteSession, KiteError } from '../dist/kite/index.js';

const DIGEST = 'sha256-' + 'ab'.repeat(32);

function input(graph) {
  const image = createKnowledgeImageV5({
    actor: 'kite-semantic-root-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'The security policy forbids unmarked access.\n'
        ),
        meta: { source: 'policy.md' },
      },
    ],
  });
  return {
    image: image.bytes,
    graph,
    contract: {
      format: 'knolo-kite-contract-1',
      question: 'Is approval recorded?',
      obligations: [
        { id: 'policy', kind: 'authority', term: 'security policy' },
        { id: 'approval', kind: 'evidence', term: 'contractor approval' },
      ],
    },
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'approval recorded',
      support: ['policy'],
      oppose: [],
      require: ['approval'],
      conflicts: [],
      completeness: [],
    },
  };
}

function rejected(graph) {
  assert.throws(
    () => createKiteSession(input(graph)),
    (error) =>
      error instanceof KiteError &&
      error.code === 'KITE_GRAPH_INVALID' &&
      error.path === 'graph.semanticRoot'
  );
}

test('a graph needs its own semanticRoot, not one it inherits', () => {
  rejected(Object.create({ semanticRoot: DIGEST }));
  // A null-prototype object has nothing to inherit and nothing of its own.
  rejected(Object.create(null));
  // With a polluted Object.prototype, every graph form is still rejected.
  const had = Object.getOwnPropertyDescriptor(Object.prototype, 'semanticRoot');
  Object.defineProperty(Object.prototype, 'semanticRoot', {
    value: DIGEST,
    configurable: true,
    writable: true,
    enumerable: false,
  });
  try {
    rejected({});
    rejected('{}');
    rejected(new TextEncoder().encode('{}'));
    rejected(JSON.parse('{"other":1}'));
  } finally {
    delete Object.prototype.semanticRoot;
    if (had) Object.defineProperty(Object.prototype, 'semanticRoot', had);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Object.prototype, 'semanticRoot'),
    had
  );
  // The check does not depend on the graph's own hasOwnProperty.
  rejected({ hasOwnProperty: () => true });
});

test('an own semanticRoot is still read, from an object or from JSON', () => {
  assert.equal(
    createKiteSession(input({ semanticRoot: DIGEST })).semanticRoot,
    DIGEST
  );
  assert.equal(
    createKiteSession(input(JSON.stringify({ semanticRoot: DIGEST })))
      .semanticRoot,
    DIGEST
  );
  assert.equal(
    createKiteSession(
      input(new TextEncoder().encode(JSON.stringify({ semanticRoot: DIGEST })))
    ).semanticRoot,
    DIGEST
  );
  const inherited = Object.create({
    semanticRoot: 'sha256-' + 'cd'.repeat(32),
  });
  inherited.semanticRoot = DIGEST;
  assert.equal(createKiteSession(input(inherited)).semanticRoot, DIGEST);
  const bare = Object.create(null);
  bare.semanticRoot = DIGEST;
  assert.equal(createKiteSession(input(bare)).semanticRoot, DIGEST);
  const shadowed = { hasOwnProperty: () => false, semanticRoot: DIGEST };
  assert.equal(createKiteSession(input(shadowed)).semanticRoot, DIGEST);
  rejected({});
  assert.equal(createKiteSession(input(undefined)).semanticRoot, null);
});
