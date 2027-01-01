import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  fastForwardKnowledgeImageV5,
} from '../dist/index.js';

function imageWith(text, baseImage) {
  return createKnowledgeImageV5({
    baseImage,
    actor: text,
    objects: [{ kind: 'metadata', bytes: new TextEncoder().encode(text), meta: {} }],
  });
}

test('fastForwardKnowledgeImageV5 still fast-forwards a direct remote-ahead image', () => {
  const base = imageWith('base');
  const remote = imageWith('remote', base);
  const result = fastForwardKnowledgeImageV5(base, remote);
  assert.equal(result.image.commitDigest, remote.commitDigest);
  assert.equal(result.plan.relation, 'remote-ahead');
});

test('fastForwardKnowledgeImageV5 rejects accessor-backed remote image bytes', () => {
  const local = imageWith('local');
  const remote = imageWith('remote');
  const accessorImage = {
    stateRoot: remote.stateRoot,
    objects: remote.objects,
    commitDigest: remote.commitDigest,
    get bytes() {
      return remote.bytes;
    },
  };
  assert.throws(
    () => fastForwardKnowledgeImageV5(local, accessorImage),
    /Malformed V5 remote knowledge image bytes/
  );
});

test('fastForwardKnowledgeImageV5 rejects Proxy-wrapped remote image bytes', () => {
  const local = imageWith('local');
  const remote = imageWith('remote');
  const proxyImage = {
    stateRoot: remote.stateRoot,
    objects: remote.objects,
    commitDigest: remote.commitDigest,
    bytes: new Proxy(remote.bytes, { get: () => 0 }),
  };
  assert.throws(
    () => fastForwardKnowledgeImageV5(local, proxyImage),
    /Malformed V5 remote knowledge image bytes/
  );
});
