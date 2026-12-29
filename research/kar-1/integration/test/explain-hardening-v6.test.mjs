import assert from 'node:assert/strict';
import test from 'node:test';
import { explainKarResult } from '../explain.mjs';

test('v6: readAnchorOnce charges one shared budget across many keys aliasing a large array', () => {
  const shared = new Array(50_000).fill(1);
  const anchor = { mode: 'supplied' };
  for (let i = 0; i < 50_000; i += 1) anchor['k' + i] = shared;
  const started = performance.now();
  let out;
  assert.doesNotThrow(() => {
    out = explainKarResult(
      { status: 'ABSTAIN', choices: [], witnesses: [] },
      { plan: { anchor } }
    );
  });
  const elapsed = performance.now() - started;
  assert.ok(out && typeof out === 'object');
  assert.ok(elapsed < 500, 'took ' + elapsed + 'ms');
});

test('v6: typed-array plan.anchor is rejected before Object.keys', () => {
  const anchor = new Uint8Array(10_000_000);
  const started = performance.now();
  let out;
  assert.doesNotThrow(() => {
    out = explainKarResult(
      { status: 'ABSTAIN', choices: [], witnesses: [] },
      { plan: { anchor } }
    );
  });
  const elapsed = performance.now() - started;
  assert.ok(out && typeof out === 'object');
  assert.ok(elapsed < 200, 'took ' + elapsed + 'ms');
});

test('v6: typed-array witness rows are rejected before Object.keys', () => {
  const anchor = { mode: 'supplied', witness: [new Uint8Array(10_000_000)] };
  const started = performance.now();
  let out;
  assert.doesNotThrow(() => {
    out = explainKarResult(
      { status: 'ABSTAIN', choices: [], witnesses: [] },
      { plan: { anchor } }
    );
  });
  const elapsed = performance.now() - started;
  assert.ok(out && typeof out === 'object');
  assert.ok(elapsed < 200, 'took ' + elapsed + 'ms');
});

test('v6: boxed-string witness rows are rejected before Object.keys', () => {
  const anchor = {
    mode: 'supplied',
    witness: [new String('a'.repeat(10_000_000))],
  };
  const started = performance.now();
  let out;
  assert.doesNotThrow(() => {
    out = explainKarResult(
      { status: 'ABSTAIN', choices: [], witnesses: [] },
      { plan: { anchor } }
    );
  });
  const elapsed = performance.now() - started;
  assert.ok(out && typeof out === 'object');
  assert.ok(elapsed < 200, 'took ' + elapsed + 'ms');
});
