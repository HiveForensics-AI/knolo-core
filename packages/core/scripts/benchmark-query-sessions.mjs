import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  createKnowledgeImageV5,
  createKnowledgeQueryIndexV5,
  createKnowledgeQuerySessionV5,
  queryKnowledgeImageV5,
} from '../dist/index.js';

const encoder = new TextEncoder();
const image = createKnowledgeImageV5({
  objects: Array.from({ length: 512 }, (_, i) => ({
    kind: 'chunk',
    bytes: encoder.encode(
      `Document ${i}. ${'Shared project notes and release information. '.repeat(20)}`
    ),
    meta: { bucket: i % 16 },
  })),
});
const index = createKnowledgeQueryIndexV5(image);
const expression = 'FROM chunk WHERE meta.bucket = 3 LIMIT 8';
const expected = queryKnowledgeImageV5(image, expression);
const start = performance.now();
const session = createKnowledgeQuerySessionV5(image);
const setupMs = performance.now() - start;
const indexedStart = performance.now();
const indexedSession = createKnowledgeQuerySessionV5(image, index);
const indexedSetupMs = performance.now() - indexedStart;
const cases = [
  ['ordinary', () => queryKnowledgeImageV5(image, expression)],
  ['ordinaryIndexed', () => queryKnowledgeImageV5(image, expression, index)],
  ['session', () => session.query(expression)],
  ['sessionIndexed', () => indexedSession.query(expression)],
];
const samples = new Map(cases.map(([name]) => [name, []]));
for (let i = 0; i < 11; i++) {
  // Alternate order to reduce warmup and scheduling bias.
  const ordered = i % 2 === 0 ? cases : [...cases].reverse();
  for (const [name, query] of ordered) {
    const start = performance.now();
    const result = query();
    const elapsed = performance.now() - start;
    assert.deepEqual(result, expected);
    if (i >= 2) samples.get(name).push(elapsed);
  }
}
const results = {};
for (const [name, query] of cases) {
  const original = Uint8Array.prototype.slice;
  let fullImageCopies = 0;
  Uint8Array.prototype.slice = function (...args) {
    const result = Reflect.apply(original, this, args);
    if (result.byteLength === image.bytes.length) fullImageCopies++;
    return result;
  };
  try {
    assert.deepEqual(query(), expected);
  } finally {
    Uint8Array.prototype.slice = original;
  }
  const sorted = samples.get(name).sort((a, b) => a - b);
  results[name] = {
    medianMs: Number(sorted[4].toFixed(3)),
    fullImageSlicesPerQuery: fullImageCopies,
  };
}
console.log(
  JSON.stringify(
    {
      runtime: process.version,
      platform: process.platform,
      objects: image.objects.length,
      imageBytes: image.bytes.length,
      hits: expected.hits.length,
      samples: 9,
      sessionSetupMs: Number(setupMs.toFixed(3)),
      indexedSessionSetupMs: Number(indexedSetupMs.toFixed(3)),
      results,
    },
    null,
    2
  )
);
