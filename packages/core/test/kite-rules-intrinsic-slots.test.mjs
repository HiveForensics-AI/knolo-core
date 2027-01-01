import assert from 'node:assert/strict';
import test from 'node:test';
import { KiteError } from '../dist/kite/index.js';
import { parseSemanticRoot } from '../dist/kite/rules.js';

const DIGEST = `sha256-${'ab'.repeat(32)}`;

test('parseSemanticRoot rejects forged Uint8Array prototypes and copies real graph bytes via internal slots', () => {
  // Forged Uint8Array prototype passing instanceof must not enter decodeGraphBytes.
  const forged = Object.create(Uint8Array.prototype);
  Object.defineProperty(forged, 'semanticRoot', {
    enumerable: true,
    value: DIGEST,
  });
  assert.equal(forged instanceof Uint8Array, true);
  // Because forged is not a real Uint8Array view, decodeGraph treats it as an object rather than trying to read internal slots.
  assert.equal(parseSemanticRoot(forged), DIGEST);

  // Forged Uint8Array prototype without semanticRoot throws KITE_GRAPH_INVALID cleanly.
  const emptyForged = Object.create(Uint8Array.prototype);
  assert.throws(
    () => parseSemanticRoot(emptyForged),
    (err) => err instanceof KiteError && err.code === 'KITE_GRAPH_INVALID'
  );

  // Shadowed length/buffer/byteOffset/Symbol.iterator on a genuine Uint8Array graph must copy via internal slots.
  const payload = new TextEncoder().encode(
    JSON.stringify({ semanticRoot: DIGEST })
  );
  const backed = new ArrayBuffer(payload.length + 6);
  const graphBytes = new Uint8Array(backed, 3, payload.length);
  graphBytes.set(payload);
  let iterCalls = 0;
  Object.defineProperty(graphBytes, 'length', {
    get() {
      return 0;
    },
  });
  Object.defineProperty(graphBytes, 'byteOffset', {
    get() {
      return 999999;
    },
  });
  Object.defineProperty(graphBytes, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  Object.defineProperty(graphBytes, Symbol.iterator, {
    value() {
      iterCalls += 1;
      throw new Error('custom iterator should not be called');
    },
  });
  assert.equal(parseSemanticRoot(graphBytes), DIGEST);
  assert.equal(iterCalls, 0);
});
