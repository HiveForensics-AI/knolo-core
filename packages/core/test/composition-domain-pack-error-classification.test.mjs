import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CompositionError,
  createCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();
const sampleFiles = [
  { path: 'manifest.json', bytes: encoder.encode('{"id":"vocab"}') },
];

test('createCompositionRecord classifies throwing domainPackRoot as COMPOSITION_DOMAIN_PACK_UNVERIFIED with member alias path', () => {
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'vocab', kind: 'domain-pack', files: sampleFiles }],
        domainPackRoot: () => {
          throw new SyntaxError('corrupt domain manifest');
        },
      }),
    (err) => {
      assert.ok(err instanceof CompositionError);
      assert.equal(err.code, 'COMPOSITION_DOMAIN_PACK_UNVERIFIED');
      assert.equal(err.path, 'vocab');
      assert.match(err.message, /corrupt domain manifest/);
      return true;
    }
  );

  // Also handles unprintable null-prototype thrown values without crashing String().
  assert.throws(
    () =>
      createCompositionRecord({
        availability: 'material',
        members: [{ alias: 'vocab', kind: 'domain-pack', files: sampleFiles }],
        domainPackRoot: () => {
          throw Object.create(null);
        },
      }),
    (err) => {
      assert.ok(err instanceof CompositionError);
      assert.equal(err.code, 'COMPOSITION_DOMAIN_PACK_UNVERIFIED');
      assert.equal(err.path, 'vocab');
      return true;
    }
  );
});

test('verifyCompositionRecord classifies throwing domainPackRoot as COMPOSITION_DOMAIN_PACK_UNVERIFIED with member alias path', () => {
  const validRoot = `sha256-${'a'.repeat(64)}`;
  const { record } = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'vocab', kind: 'domain-pack', files: sampleFiles }],
    domainPackRoot: () => ({
      id: 'vocab-pack',
      version: '1.0.0',
      root: validRoot,
    }),
  });

  const verification = verifyCompositionRecord(record, {
    members: { vocab: { files: sampleFiles } },
    domainPackRoot: () => {
      throw new Error('corrupt manifest during verify');
    },
  });

  assert.equal(verification.ok, false);
  assert.equal(verification.code, 'COMPOSITION_DOMAIN_PACK_UNVERIFIED');
  assert.equal(verification.path, 'vocab');
});
