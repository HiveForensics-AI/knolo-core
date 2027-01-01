import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  CompositionError,
  createCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();

function isCompositionError(code) {
  return (error) => error instanceof CompositionError && error.code === code;
}

test('createCompositionRecord reports an unprintable member kind as CompositionError', () => {
  assert.throws(
    () =>
      createCompositionRecord({
        members: [{ alias: 'a', kind: Object.create(null) }],
      }),
    isCompositionError('COMPOSITION_INVALID')
  );
});

test('createCompositionRecord reports an unprintable KAR binder throw as CompositionError', () => {
  const image = createKnowledgeImageV5({
    actor: 'unprintable-binder',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: encoder.encode('evidence'), meta: {} }],
  });
  assert.throws(
    () =>
      createCompositionRecord({
        host: { bytes: image.bytes },
        members: [
          {
            alias: 'graph',
            kind: 'kar-sidecar',
            bytes: encoder.encode('{}'),
            bindsTo: 'host',
          },
        ],
        karBinder: () => {
          throw Object.create(null);
        },
      }),
    isCompositionError('COMPOSITION_KAR_UNBOUND')
  );
});
