import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compressKnowledgeImageV5,
  createKnowledgeImageV5,
  digestDomain,
  mountKnowledgeImageV5,
} from '../dist/index.js';

const HEADER = 16;
const SUPERBLOCK = 128;

// Rebuild one superblock slot exactly as the reader expects it:
// magic | generation | commitOffset | commitLength | commitDigest | stateRoot | checksum.
function writeSuperblock(imageBytes, slotIndex, fields) {
  const raw = new Uint8Array(SUPERBLOCK);
  const view = new DataView(raw.buffer);
  raw.set(new TextEncoder().encode('KNLOSB1\0'), 0);
  view.setBigUint64(8, fields.generation, true);
  view.setBigUint64(16, BigInt(fields.commitOffset), true);
  view.setBigUint64(24, BigInt(fields.commitLength), true);
  raw.set(Buffer.from(fields.commitDigest.slice(7), 'hex'), 32);
  raw.set(Buffer.from(fields.stateRoot.slice(7), 'hex'), 64);
  raw.set(
    Buffer.from(digestDomain('superblock', raw.slice(0, 96)).slice(7), 'hex'),
    96
  );
  const out = new Uint8Array(imageBytes);
  out.set(raw, HEADER + slotIndex * SUPERBLOCK);
  return out;
}

test('compression does not let a stale higher-generation superblock take over', () => {
  const image = createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha '.repeat(200)),
        meta: {},
      },
    ],
  });
  const mounted = mountKnowledgeImageV5(image.bytes);
  const commit = mounted.segments.find((segment) => segment.kind === 3);
  // Compress once to learn where the commit lands.
  const relocated = compressKnowledgeImageV5(image.bytes);
  const newCommit = relocated.segments.find((segment) => segment.kind === 3);
  assert.notEqual(newCommit.offset, commit.offset, 'the commit must relocate');

  // Slot B is a valid superblock pointing at the relocated commit, with a
  // higher generation, but it is not the active slot because that commit does
  // not exist at that offset yet.
  const crafted = writeSuperblock(image.bytes, 1, {
    generation: 2n,
    commitOffset: newCommit.offset,
    commitLength: newCommit.length,
    commitDigest: mounted.commitDigest,
    stateRoot: mounted.stateRoot,
  });
  assert.equal(mountKnowledgeImageV5(crafted).activeSuperblock, 'A');

  // After compression the stale slot now points at the real commit.
  const compressed = compressKnowledgeImageV5(crafted);
  assert.equal(compressed.activeSuperblock, 'A');
});