import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { findLowestByteOffset } from '../dist/compression/vqf1/byte_factor.js';

const distUrl = new URL('../dist/', import.meta.url).href;

function naiveLowestOffset(source, target) {
  outer: for (
    let offset = 0;
    offset + target.length <= source.length;
    offset++
  ) {
    for (let i = 0; i < target.length; i++) {
      if (source[offset + i] !== target[i]) continue outer;
    }
    return offset;
  }
  return undefined;
}

function seededBytes(seed) {
  let state = seed >>> 0;
  return (length, alphabet) => {
    const bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      bytes[i] = (state >>> 24) % alphabet;
    }
    return bytes;
  };
}

// Synchronous work cannot be interrupted in-thread, so run it in a worker
// and fail the test if it does not finish well inside the deadline.
function runWithDeadline(source, deadlineMs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(source, {
      eval: true,
      workerData: { distUrl },
    });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error(`VQF byte factoring exceeded ${deadlineMs} ms.`));
    }, deadlineMs);
    worker.once('message', (value) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(value);
    });
    worker.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

test('findLowestByteOffset matches a naive scan on seeded inputs', () => {
  const random = seededBytes(294);
  for (const alphabet of [1, 2, 3, 256]) {
    for (let round = 0; round < 400; round++) {
      const source = random(round % 48, alphabet);
      const length = round % 7;
      const start = source.length === 0 ? 0 : round % source.length;
      const targets = [
        random(length, alphabet),
        source.slice(start, start + length),
        source.slice(start),
      ];
      for (const target of targets) {
        assert.equal(
          findLowestByteOffset(source, target),
          naiveLowestOffset(source, target)
        );
      }
    }
  }
  const empty = new Uint8Array(0);
  assert.equal(findLowestByteOffset(empty, empty), 0);
  assert.equal(findLowestByteOffset(Uint8Array.of(1), empty), 0);
  assert.equal(findLowestByteOffset(empty, Uint8Array.of(1)), undefined);
  assert.equal(
    findLowestByteOffset(Uint8Array.of(1, 2, 1, 2, 3), Uint8Array.of(1, 2, 3)),
    2
  );
});

test('findLowestByteOffset stays linear on repetitive near-miss bytes', async () => {
  const result = await runWithDeadline(
    `
      const { parentPort, workerData } = require('node:worker_threads');
      import(workerData.distUrl + 'compression/vqf1/byte_factor.js').then(
        ({ findLowestByteOffset }) => {
          const source = new Uint8Array(2 * 1024 * 1024).fill(0x61);
          const target = new Uint8Array(1024 * 1024 + 1).fill(0x61);
          target[target.length - 1] = 0x62;
          const miss = findLowestByteOffset(source, target);
          target[target.length - 1] = 0x61;
          const hit = findLowestByteOffset(source, target);
          parentPort.postMessage({ miss, hit });
        }
      );
    `,
    15_000
  );
  assert.deepEqual(result, { miss: undefined, hit: 0 });
});

test('VQF object source-span selection decodes repetitive near-miss chunks promptly', async () => {
  const result = await runWithDeadline(
    `
      const { parentPort, workerData } = require('node:worker_threads');
      Promise.all([
        import(workerData.distUrl + 'index.js'),
        import(workerData.distUrl + 'compression/vqf1/object_codec.js'),
      ]).then(([core, codec]) => {
        const { canonicalCbor, digestDomain } = core;
        const id = (kind, bytes, meta) =>
          digestDomain('object', canonicalCbor({ kind, bytes, meta }));
        const source = new Uint8Array(512 * 1024).fill(0);
        const chunk = new Uint8Array(256 * 1024).fill(0);
        chunk[chunk.length - 1] = 1;
        const sourceId = id('source', source, {});
        const meta = { sourceObject: sourceId };
        const logical = canonicalCbor([
          { id: sourceId, kind: 'source', bytes: source, meta: {} },
          { id: id('chunk', chunk, meta), kind: 'chunk', bytes: chunk, meta },
        ]);
        const encoded = codec.encodeVqfObjectPayload(logical, {
          sourceSpans: true,
        });
        const decoded = codec.decodeVqfObjectPayload(encoded.bytes);
        parentPort.postMessage({
          equal:
            decoded.logicalPayload.length === logical.length &&
            decoded.logicalPayload.every((byte, i) => byte === logical[i]),
          sourceSpanCount: decoded.statistics.sourceSpanCount,
        });
      });
    `,
    15_000
  );
  assert.deepEqual(result, { equal: true, sourceSpanCount: 0 });
});
