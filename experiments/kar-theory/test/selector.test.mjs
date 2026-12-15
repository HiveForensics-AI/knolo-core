import test from 'node:test';
import assert from 'node:assert/strict';
import { isApplicable, maskOf, selfTestSelectors } from '../src/selector.mjs';

test('maskOf fails closed instead of wrapping modulo 32 when required exceeds 31 facts', () => {
  const required = Array.from({ length: 33 }, (_, i) => `f${i}`);
  assert.throws(
    () => maskOf(['f32'], required),
    /at most 31 required facts/i
  );
  assert.equal(maskOf(['f0', 'f30'], required.slice(0, 31)), (1 << 0) | (1 << 30));
});

test('isApplicable rejects NaN/non-finite authority and missing asOf on time-bounded passages', () => {
  assert.equal(
    isApplicable({ authority: Number.NaN }, { minAuthority: 5, asOf: '2024-06-15' }),
    false
  );
  assert.equal(
    isApplicable({ authority: 10 }, { minAuthority: Number.NaN, asOf: '2024-06-15' }),
    false
  );
  assert.equal(
    isApplicable({ validFrom: '2024-01-01' }, { minAuthority: null, asOf: undefined }),
    false
  );
  assert.equal(
    isApplicable({ validTo: '2024-01-01' }, { minAuthority: null, asOf: null }),
    false
  );
  assert.equal(
    isApplicable({ validFrom: '2024-01-01', validTo: '2025-01-01', authority: 5 }, { minAuthority: 5, asOf: '2024-06-15' }),
    true
  );
});

test('built-in selector self-tests remain green', () => {
  selfTestSelectors();
});
