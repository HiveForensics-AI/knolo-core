import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  digestDomain,
  mountKnowledgeImageV5,
} from '../dist/index.js';

// The superblocks are a fixed two-block tail; segments live before them.
const SUPERBLOCK_TAIL = 2 * 128;
const SEGMENT_HEADER = 48;
const OPTIONAL_KIND = 128;

function withOptionalSegment(imageBytes, schema = 2) {
  const mounted = mountKnowledgeImageV5(imageBytes);
  const commit = mounted.segments.find((segment) => segment.kind === 3);
  assert.ok(commit, 'the image must have a commit segment');
  const insertAt = commit.offset + commit.length;
  const payload = new TextEncoder().encode('future optional payload');
  const segment = new Uint8Array(SEGMENT_HEADER + payload.length);
  const view = new DataView(segment.buffer);
  segment.set(new TextEncoder().encode('KSEG'), 0);
  view.setUint8(4, OPTIONAL_KIND);
  view.setUint8(5, schema);
  view.setUint16(6, 0, true);
  view.setBigUint64(8, BigInt(payload.length), true);
  segment.set(Buffer.from(digestDomain('segment', payload).slice(7), 'hex'), 16);
  segment.set(payload, SEGMENT_HEADER);

  const crafted = new Uint8Array(imageBytes.length + segment.length);
  crafted.set(imageBytes.subarray(0, insertAt), 0);
  crafted.set(segment, insertAt);
  crafted.set(imageBytes.subarray(insertAt), insertAt + segment.length);
  return crafted;
}

test('compression preserves an optional segment schema', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha beta gamma'),
        meta: {},
      },
    ],
  });
  const crafted = withOptionalSegment(image.bytes);
  const mounted = mountKnowledgeImageV5(crafted);
  const before = mounted.segments.find(
    (segment) => segment.kind === OPTIONAL_KIND
  );
  assert.equal(before?.schema, 2);

  const compressed = compressKnowledgeImageV5(crafted, {
    objects: false,
    events: false,
  });
  const after = mountKnowledgeImageV5(compressed.bytes).segments.find(
    (segment) => segment.kind === OPTIONAL_KIND
  );
  assert.equal(after?.schema, 2);
});