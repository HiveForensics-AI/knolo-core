import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { findHostSha256 } from '../dist/utils/host_sha256.js';
import { portableSha256Hex, sha256Hex } from '../dist/utils/sha256.js';

const hasHost = typeof process.getBuiltinModule === 'function';

test('host and portable SHA-256 agree with node:crypto at every block boundary', () => {
  const backing = crypto.randomBytes(4200);
  const lengths = [...Array(200).keys(), 1023, 1024, 1025, 4096, 4119];
  for (const length of lengths) {
    // Views that start inside a larger buffer must hash only their own bytes.
    const bytes = new Uint8Array(
      backing.buffer,
      backing.byteOffset + 3,
      length
    );
    const expected = crypto.createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha256Hex(bytes), expected, `host, ${length} bytes`);
    assert.equal(
      portableSha256Hex(bytes),
      expected,
      `portable, ${length} bytes`
    );
  }
});

test(
  'sha256Hex uses the SHA-256 of the host',
  { skip: !hasHost },
  async (t) => {
    const createHash = t.mock.fn(crypto.createHash);
    t.mock.method(process, 'getBuiltinModule', () => ({ createHash }));
    // The module looks for a host while it loads, so load another copy of it.
    const counted = await import('../dist/utils/sha256.js?counted');
    const before = createHash.mock.callCount();
    counted.sha256Hex(new Uint8Array([1, 2, 3]));
    assert.equal(createHash.mock.callCount() - before, 1);
  }
);

test(
  'a host without a working SHA-256 is not used',
  { skip: !hasHost },
  (t) => {
    assert.equal(typeof findHostSha256(), 'function');
    const wrongDigest = {
      createHash: () => ({ update: () => ({ digest: () => '00' }) }),
    };
    const disabled = {
      createHash: () => {
        throw new Error('disabled');
      },
    };
    for (const host of [undefined, {}, wrongDigest, disabled]) {
      const lookup = t.mock.method(process, 'getBuiltinModule', () => host);
      assert.equal(findHostSha256(), undefined);
      lookup.mock.restore();
    }
  }
);

test('sha256Hex still rejects a view of a detached buffer', () => {
  const bytes = new Uint8Array([1, 2, 3]);
  structuredClone(bytes, { transfer: [bytes.buffer] });
  assert.throws(() => sha256Hex(bytes), TypeError);
});
