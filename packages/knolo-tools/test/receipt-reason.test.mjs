import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVerifiedAnswer, citeReceiptBundle } from '../dist/receipt.js';

const HEX_64 = 'a'.repeat(64);
const STATE_ROOT = `sha256-${'b'.repeat(64)}`;

function validBundle(extra = {}) {
  return {
    version: 'knolo-receipt-bundle-v1',
    pack: {
      byteSha256: HEX_64,
      stateRoot: STATE_ROOT,
      reference: 'acme/handbook@v1',
    },
    ...extra,
  };
}

function bytesOf(value) {
  return new TextEncoder().encode(JSON.stringify(value));
}

test('buildVerifiedAnswer names the offending field path and reason for bundle structure and pack pins', () => {
  assert.throws(
    () => buildVerifiedAnswer(null, new Uint8Array()),
    /Knolo receipt bundle must be an object with a pack\. bundle must be an object, got null\./
  );
  assert.throws(
    () => buildVerifiedAnswer([], new Uint8Array()),
    /Knolo receipt bundle must be an object with a pack\. bundle must be an object, got array\./
  );
  assert.throws(
    () => buildVerifiedAnswer({ pack: 'nope' }, new Uint8Array()),
    /Knolo receipt bundle must be an object with a pack\. pack must be an object, got string\./
  );

  assert.throws(
    () =>
      buildVerifiedAnswer(
        { pack: { byteSha256: 42, stateRoot: STATE_ROOT } },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack pin is invalid\. pack\.byteSha256 must be a string, got number\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        { pack: { byteSha256: 'XYZ', stateRoot: STATE_ROOT } },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack pin is invalid\. pack\.byteSha256 must be 64 lowercase hex characters\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        { pack: { byteSha256: HEX_64, stateRoot: 99 } },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack pin is invalid\. pack\.stateRoot must be a string, got number\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        { pack: { byteSha256: HEX_64, stateRoot: 'bad-root' } },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack pin is invalid\. pack\.stateRoot must match "sha256-<64 lowercase hex>"\./
  );

  assert.throws(
    () =>
      buildVerifiedAnswer(
        { pack: { byteSha256: HEX_64, stateRoot: STATE_ROOT, reference: 7 } },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack reference is invalid\. pack\.reference must be a string, got number\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        {
          pack: {
            byteSha256: HEX_64,
            stateRoot: STATE_ROOT,
            reference: 'invalid-ref',
          },
        },
        new Uint8Array()
      ),
    /Knolo receipt bundle pack reference is invalid\. pack\.reference must match "<owner>\/<name>@<version>"\./
  );
});

test('buildVerifiedAnswer names the JSON path for non-finite numbers, sparse arrays, cycles, non-JSON values, and non-plain objects', () => {
  const withNaN = validBundle({ meta: { score: Number.NaN } });
  assert.throws(
    () => buildVerifiedAnswer(withNaN, bytesOf(validBundle())),
    /Knolo receipt bundle contains a non-finite number\. bundle\.meta\.score is NaN\./
  );

  const withBigInt = validBundle({ meta: { count: 1n } });
  assert.throws(
    () => buildVerifiedAnswer(withBigInt, bytesOf(validBundle())),
    /Knolo receipt bundle contains a non-JSON value\. bundle\.meta\.count has unsupported type bigint\./
  );

  const sparse = [];
  sparse[2] = 'x';
  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ items: sparse }),
        bytesOf(validBundle())
      ),
    /Knolo receipt bundle contains a sparse array\. bundle\.items\[0\] is missing\./
  );

  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ items: ['ok', undefined] }),
        bytesOf(validBundle())
      ),
    /Knolo receipt bundle contains a non-JSON value\. bundle\.items\[1\] is undefined\./
  );

  const cyclic = validBundle({ nested: {} });
  cyclic.nested.self = cyclic;
  assert.throws(
    () => buildVerifiedAnswer(cyclic, bytesOf(validBundle())),
    /Knolo receipt bundle contains a circular reference\. bundle\.nested\.self references an ancestor object\./
  );

  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ createdAt: new Date(0) }),
        bytesOf(validBundle())
      ),
    /Knolo receipt bundle contains a non-plain object\. bundle\.createdAt must be a plain object, got Date\./
  );

  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ custom: { toJSON: () => ({}) } }),
        bytesOf(validBundle())
      ),
    /Knolo receipt bundle contains a non-plain object\. bundle\.custom defines a custom toJSON\(\) method\./
  );

  let deep = {};
  let cursor = deep;
  for (let i = 0; i < 66; i += 1) {
    cursor.a = {};
    cursor = cursor.a;
  }
  assert.throws(
    () => buildVerifiedAnswer(validBundle({ deep }), bytesOf(validBundle())),
    /Raw receipt bundle exceeds maximum nesting depth\. .* exceeds 64 levels\./
  );
});

test('buildVerifiedAnswer names the raw-bytes mismatch path, UTF-8/JSON failure, and buffer type/size', () => {
  const b = validBundle({ claims: ['a', 'b'] });
  assert.throws(
    () => buildVerifiedAnswer(b, 'not-bytes'),
    /Raw receipt bundle must be a Uint8Array or ArrayBuffer\. Got string\./
  );
  assert.throws(
    () => buildVerifiedAnswer(b, new Uint8Array([0xff, 0xfe])),
    /Raw receipt bundle is not valid UTF-8 JSON\. Invalid UTF-8 encoding\./
  );
  assert.throws(
    () => buildVerifiedAnswer(b, new TextEncoder().encode('{bad json')),
    /Raw receipt bundle is not valid UTF-8 JSON\. JSON parse failed\./
  );
  assert.throws(
    () => buildVerifiedAnswer(b, new TextEncoder().encode('[1, 2]')),
    /Raw receipt bundle must decode to a JSON object\. Got array\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        b,
        bytesOf(validBundle({ claims: ['a', 'different'] }))
      ),
    /Raw receipt bundle bytes do not match the parsed bundle\. bundle\.claims\[1\] value differs\./
  );
  assert.throws(
    () => buildVerifiedAnswer(b, bytesOf(validBundle({ claims: ['a'] }))),
    /Raw receipt bundle bytes do not match the parsed bundle\. bundle\.claims array length differs \(raw 1 vs parsed 2\)\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(validBundle({ extra: 1 }), bytesOf(validBundle())),
    /Raw receipt bundle bytes do not match the parsed bundle\. bundle\.extra is present in parsed bundle but missing from raw bytes\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(validBundle(), bytesOf(validBundle({ rogue: 1 }))),
    /Raw receipt bundle bytes do not match the parsed bundle\. bundle\.rogue is present in raw bytes but missing from parsed bundle\./
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ n: -0 }),
        new TextEncoder().encode(JSON.stringify(validBundle({ n: 0 })))
      ),
    /Raw receipt bundle bytes do not match the parsed bundle\. bundle\.n differs between -0 and 0\./
  );
});

test('buildVerifiedAnswer sanitizes hostile keys in diagnostic paths', () => {
  const hostileKey = `\n\x1b[31mINJECT\x1b[0m${'k'.repeat(50000)}`;
  const bundle = validBundle({ [hostileKey]: Number.POSITIVE_INFINITY });
  assert.throws(
    () => buildVerifiedAnswer(bundle, bytesOf(validBundle())),
    (err) => {
      assert.ok(err instanceof Error);
      assert.match(
        err.message,
        /Knolo receipt bundle contains a non-finite number\./
      );
      assert.match(err.message, /Infinity\./);
      assert.equal(err.message.includes('\n'), false);
      assert.equal(err.message.includes('\x1b'), false);
      assert.ok(err.message.length < 300);
      return true;
    }
  );
});

test('buildVerifiedAnswer and citeReceiptBundle fail closed on revoked Proxy inputs without throwing TypeError', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.throws(
    () => buildVerifiedAnswer(revoked, bytesOf(validBundle())),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Knolo receipt bundle must be an object with a pack\. bundle must be an object, got object\./.test(
        err.message
      )
  );
  assert.throws(
    () => buildVerifiedAnswer(validBundle(), revoked),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Raw receipt bundle must be a Uint8Array or ArrayBuffer\. Got object\./.test(
        err.message
      )
  );
  assert.throws(
    () =>
      buildVerifiedAnswer(
        validBundle({ nested: revoked }),
        bytesOf(validBundle())
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Knolo receipt bundle contains a non-plain object\. bundle\.nested must be a plain object, got object\./.test(
        err.message
      )
  );
  assert.throws(
    () => buildVerifiedAnswer({ pack: revoked }, bytesOf(validBundle())),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Knolo receipt bundle contains a non-plain object\. bundle\.pack must be a plain object, got object\./.test(
        err.message
      )
  );
  assert.throws(
    () => citeReceiptBundle(validBundle(), revoked, bytesOf(validBundle())),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /Image must be a Uint8Array or ArrayBuffer\. Got object\./.test(
        err.message
      )
  );
});
