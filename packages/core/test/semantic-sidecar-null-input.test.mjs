import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSidecar } from '../dist/index.js';

// Every rejection is the sidecar Error with exactly this message, never a TypeError.
function rejectsWith(raw, message) {
  assert.throws(
    () => parseSidecar(raw),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      error.message === message,
    raw
  );
}

test('a sidecar file that holds JSON null is rejected with the sidecar error', () => {
  for (const raw of ['null', ' null \n']) {
    rejectsWith(raw, 'Invalid semantic sidecar: expected a plain object.');
  }
});

test('a version or metric that cannot be turned into text is rejected with the sidecar error', () => {
  rejectsWith(
    '{"version":{"toString":1}}',
    'Unsupported semantic sidecar version: {"toString":1}'
  );
  rejectsWith(
    '{"version":{"toString":1,"valueOf":1}}',
    'Unsupported semantic sidecar version: {"toString":1,"valueOf":1}'
  );
  rejectsWith(
    '{"version":1,"metric":{"toString":1}}',
    'Unsupported semantic metric: {"toString":1}'
  );
});

test('a field that cannot be written as text or as JSON gets a generic description', () => {
  // An array that holds an object without a usable toString.
  rejectsWith(
    '{"version":[{"toString":1}]}',
    'Unsupported semantic sidecar version: [{"toString":1}]'
  );
  // Nesting so deep that JSON.stringify overflows the stack. The array has no
  // usable toString, so String fails on it too.
  const depth = 100000;
  const deepArray = '['.repeat(depth) + ']'.repeat(depth);
  rejectsWith(
    '{"version":' + deepArray + '}',
    'Unsupported semantic sidecar version: [object Array]'
  );
  // The object has no usable toString either, so String fails and JSON.stringify
  // is tried; it overflows the stack because of the nesting.
  const deepObject =
    '{"toString":1,"a":' +
    '{"a":'.repeat(depth) +
    '1' +
    '}'.repeat(depth) +
    '}';
  rejectsWith(
    '{"version":1,"metric":' + deepObject + '}',
    'Unsupported semantic metric: [object Object]'
  );
  // JSON.stringify failing for another reason (replaced here) gives the same description.
  const stringify = JSON.stringify;
  JSON.stringify = () => {
    throw new TypeError('stubbed');
  };
  try {
    rejectsWith(
      '{"version":{"toString":1}}',
      'Unsupported semantic sidecar version: [object Object]'
    );
  } finally {
    JSON.stringify = stringify;
  }
  assert.equal(JSON.stringify, stringify);
});

test('other sidecar inputs behave as before', () => {
  for (const raw of ['[]', '42', '"x"', 'true']) {
    rejectsWith(raw, 'Invalid semantic sidecar: expected a plain object.');
  }
  rejectsWith('{}', 'Unsupported semantic sidecar version: undefined');
  rejectsWith('{"version":null}', 'Unsupported semantic sidecar version: null');
  rejectsWith('{"version":2}', 'Unsupported semantic sidecar version: 2');
  rejectsWith('{"version":"1"}', 'Unsupported semantic sidecar version: 1');
  rejectsWith('{"version":[1,2]}', 'Unsupported semantic sidecar version: 1,2');
  rejectsWith(
    '{"version":{}}',
    'Unsupported semantic sidecar version: [object Object]'
  );
  rejectsWith('{"version":1}', 'Unsupported semantic metric: undefined');
  rejectsWith(
    '{"version":1,"metric":"dot"}',
    'Unsupported semantic metric: dot'
  );
  assert.throws(() => parseSidecar('{'), SyntaxError);
  assert.throws(() => parseSidecar(''), SyntaxError);
  const sidecar = {
    version: 1,
    packFingerprint: 'fnv1a-00000000',
    modelId: 'm',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-01-01T00:00:00.000Z',
    blocks: [],
  };
  assert.deepEqual(parseSidecar(JSON.stringify(sidecar)), sidecar);
});
