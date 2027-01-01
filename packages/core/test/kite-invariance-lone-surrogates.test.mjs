import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KiteError,
  deriveKiteWorld,
  invarianceRoot,
} from '../dist/kite/index.js';
import { invarianceValue } from '../dist/kite/invariance.js';

function makeWorld(overrides = {}) {
  return {
    format: 'knolo-kite-world-1',
    question: 'Is payment approved?',
    asOf: '2026-01-15',
    stateRoot: 'sha256-' + 'a'.repeat(64),
    semanticRoot: null,
    obligations: [
      {
        id: 'ob-1',
        kind: 'evidence',
        met: true,
        hitIds: ['hit-1'],
        sources: ['a.txt'],
      },
    ],
    rules: {
      format: 'knolo-kite-rules-1',
      proposition: 'payment approved',
      support: ['ob-1'],
      oppose: [],
      require: ['ob-1'],
      conflicts: [{ left: 'ob-1', right: 'ob-2' }],
      completeness: [
        { id: 'c1', collection: 'approvals', obligationId: 'ob-1' },
      ],
    },
    completeness: {
      format: 'knolo-kite-completeness-1',
      declarations: [{ id: 'c1', collection: 'approvals', signed: true }],
    },
    changes: [{ id: 'chg-1', kind: 'retract', obligationId: 'ob-1' }],
    bounds: {
      maxCounterfactualChanges: 2,
      maxGraphNodes: 5000,
      maxRetrievals: 64,
      maxVariants: 2048,
    },
    ...overrides,
  };
}

function assertLoneSurrogateRejected(fn, expectedPath) {
  assert.throws(
    fn,
    (err) =>
      err instanceof KiteError &&
      err.code === 'KITE_GRAPH_INVALID' &&
      err.path === expectedPath
  );
}

test('invarianceValue and invarianceRoot reject lone surrogates with KiteError and exact path', () => {
  const loneSamples = [
    '\ud800',
    '\udfff',
    'prefix-\ud83d',
    '\ud83d-suffix',
    '\ud83d\ud83d',
    '\ud83d\ude00\udc00',
  ];

  for (const bad of loneSamples) {
    assertLoneSurrogateRejected(
      () => invarianceValue(makeWorld({ question: bad })),
      'world.question'
    );
    assertLoneSurrogateRejected(
      () => invarianceRoot(makeWorld({ question: bad })),
      'world.question'
    );
  }

  assertLoneSurrogateRejected(
    () => invarianceRoot(makeWorld({ asOf: '\ud800' })),
    'world.asOf'
  );
  assertLoneSurrogateRejected(
    () => invarianceRoot(makeWorld({ semanticRoot: '\udc00' })),
    'world.semanticRoot'
  );
  assertLoneSurrogateRejected(
    () =>
      invarianceRoot(
        makeWorld({
          obligations: [
            {
              id: 'ob-1',
              kind: 'evidence',
              met: true,
              hitIds: ['hit-1'],
              sources: ['ok.txt', 'bad-\ud800.txt'],
            },
          ],
        })
      ),
    'world.obligations.0.sources.1'
  );
  assertLoneSurrogateRejected(
    () =>
      invarianceRoot(
        makeWorld({
          rules: {
            ...makeWorld().rules,
            support: ['ob-\udfff'],
          },
        })
      ),
    'world.rules.support.0'
  );
  assertLoneSurrogateRejected(
    () =>
      invarianceRoot(
        makeWorld({
          rules: {
            ...makeWorld().rules,
            conflicts: [{ left: 'ob-1', right: 'ob-\ud800' }],
          },
        })
      ),
    'world.rules.conflicts.0.right'
  );
  assertLoneSurrogateRejected(
    () =>
      invarianceRoot(
        makeWorld({
          completeness: {
            format: 'knolo-kite-completeness-1',
            declarations: [
              { id: 'c1', collection: 'col-\udc00', signed: true },
            ],
          },
        })
      ),
    'world.completeness.declarations.0.collection'
  );
  assertLoneSurrogateRejected(
    () =>
      invarianceRoot(
        makeWorld({
          changes: [
            { id: 'chg-\ud800', kind: 'retract', obligationId: 'ob-1' },
          ],
        })
      ),
    'world.changes.0.id'
  );
});

test('deriveKiteWorld fails closed with KiteError instead of raw CBOR Error on lone surrogates', () => {
  assertLoneSurrogateRejected(
    () => deriveKiteWorld(makeWorld({ question: 'bad-\ud800-question' })),
    'world.question'
  );
});

test('invarianceValue and invarianceRoot accept valid UTF-16 surrogate pairs', () => {
  const world = makeWorld({
    question: 'Is payment \ud83d\ude00 approved \ud83d\ude01?',
    semanticRoot: 'note-\ud83d\ude00',
    obligations: [
      {
        id: 'ob-1',
        kind: 'evidence',
        met: true,
        hitIds: ['hit-\ud83d\ude00'],
        sources: ['doc-\ud83d\ude00.txt'],
      },
    ],
  });
  const value = invarianceValue(world);
  assert.equal(
    value.question,
    'Is payment \ud83d\ude00 approved \ud83d\ude01?'
  );
  assert.match(invarianceRoot(world), /^sha256-[0-9a-f]{64}$/);
});
