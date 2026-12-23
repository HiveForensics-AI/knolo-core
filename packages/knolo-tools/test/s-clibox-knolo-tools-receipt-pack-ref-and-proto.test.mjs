import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVerifiedAnswer } from '../dist/receipt.js';

const BASE_PACK = {
  byteSha256: 'a'.repeat(64),
  stateRoot: `sha256-${'b'.repeat(64)}`,
};

test('buildVerifiedAnswer rejects traversal, control chars, reserved keys, and trailing-dot versions in pack.reference', () => {
  for (const badRef of [
    'acme/guide@1.0/../2',
    'acme/guide@1.0/beta',
    'acme/guide@1.0\\beta',
    'acme/guide@1.0.',
    'acme/guide@1.0\r\n',
    'constructor/guide@1.0.0',
    'acme/prototype@1.0.0',
    'acme/guide@constructor',
    '-acme/guide@1.0.0',
  ]) {
    const bundle = { pack: { ...BASE_PACK, reference: badRef } };
    const raw = new TextEncoder().encode(JSON.stringify(bundle));
    assert.throws(
      () => buildVerifiedAnswer(bundle, raw),
      /pack reference is invalid/
    );
  }

  const validBundle = { pack: { ...BASE_PACK, reference: 'acme/guide@1.2.3-rc.1' } };
  const validRaw = new TextEncoder().encode(JSON.stringify(validBundle));
  const answer = buildVerifiedAnswer(validBundle, validRaw);
  assert.equal(answer.pack.reference, 'acme/guide@1.2.3-rc.1');
});

test('buildVerifiedAnswer rejects own __proto__ keys in bundle objects', () => {
  const rawStr = `{"pack":{"byteSha256":"${BASE_PACK.byteSha256}","stateRoot":"${BASE_PACK.stateRoot}"},"__proto__":{"polluted":true}}`;
  const bundle = JSON.parse(rawStr);
  const raw = new TextEncoder().encode(rawStr);
  assert.throws(
    () => buildVerifiedAnswer(bundle, raw),
    /own __proto__ key/
  );
});
