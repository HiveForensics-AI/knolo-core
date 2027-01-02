import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';
import { runEvidenceGate } from '../bin/evidence-gate.mjs';

function makeFixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-eg-cli-guards-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Refunds are available.'),
        meta: {},
      },
    ],
  });
  const object = image.objects[0];
  const imagePath = path.join(dir, 'knowledge.v5');
  const requestPath = path.join(dir, 'request.json');
  writeFileSync(imagePath, image.bytes);
  writeFileSync(
    requestPath,
    JSON.stringify({
      principal: 'support-agent',
      policy: {
        knowledge: policy,
        onConflict: 'contested',
        requireEvidenceFor: ['fact'],
      },
      claims: [
        {
          id: 'refunds',
          text: 'Refunds are available.',
          modality: 'fact',
          evidence: [
            {
              objectId: object.id,
              sourceDigest: evidenceSourceDigestV1(image, object.id),
              start: 0,
              end: object.bytes.length,
              relation: 'supports',
            },
          ],
        },
      ],
    })
  );
  return { dir, imagePath, requestPath };
}

test('runEvidenceGate rejects non-array, sparse, non-string, NUL-byte, lone-surrogate, and whitespace flag args', () => {
  assert.throws(() => runEvidenceGate(null), /must be an array of strings/);
  assert.throws(() => runEvidenceGate('check'), /must be an array of strings/);

  const { proxy: revokedArgs, revoke: revokeArgs } = Proxy.revocable(
    ['help'],
    {}
  );
  revokeArgs();
  assert.throws(
    () => runEvidenceGate(revokedArgs),
    (err) =>
      err instanceof Error &&
      !(err instanceof TypeError) &&
      /must be an array of strings/.test(err.message)
  );

  const sparseProto = Object.create(Array.prototype);
  sparseProto[1] = '--help';
  const sparseArgs = Object.setPrototypeOf(['check', ,], sparseProto);
  assert.throws(() => runEvidenceGate(sparseArgs), /must not be sparse/);

  assert.throws(() => runEvidenceGate(['check', 123]), /valid strings/);
  assert.throws(
    () => runEvidenceGate(['check', '--image', 'a.v5\0']),
    /valid strings/
  );
  assert.throws(
    () => runEvidenceGate(['check', '--image', 'a\uD800.v5']),
    /valid strings/
  );
  assert.throws(
    () => runEvidenceGate(['check', '--image', '   ']),
    /--image requires a value/
  );
});

test('runEvidenceGate rejects __proto__ keys in request/result JSON and non-object result JSON', (t) => {
  const { dir, imagePath, requestPath } = makeFixture(t);

  const protoReq = path.join(dir, 'proto-request.json');
  writeFileSync(
    protoReq,
    '{"__proto__":{"polluted":true},"principal":"support-agent"}'
  );
  assert.throws(
    () =>
      runEvidenceGate(['check', '--image', imagePath, '--request', protoReq]),
    /__proto__/
  );

  for (const badResult of [
    'null',
    '[]',
    '"str"',
    '42',
    '{"__proto__":{"polluted":true}}',
  ]) {
    const badResultPath = path.join(dir, 'bad-result.json');
    writeFileSync(badResultPath, badResult);
    assert.throws(
      () =>
        runEvidenceGate([
          'explain',
          '--image',
          imagePath,
          '--request',
          requestPath,
          '--result',
          badResultPath,
        ]),
      /result JSON must be an object|__proto__/
    );
  }

  const ok = runEvidenceGate([
    'check',
    '--image',
    imagePath,
    '--request',
    requestPath,
  ]);
  assert.equal(typeof ok.value, 'object');
  assert.notEqual(ok.value, null);
});

test('runEvidenceGate rejects huge sparse args in O(1) and 0->-0 mutating length', () => {
  const hugeSparse = new Array(10_000_000);
  const start = performance.now();
  assert.throws(() => runEvidenceGate(hugeSparse), /must not be sparse/);
  assert.ok(performance.now() - start < 200);

  let lenReads = 0;
  const negZeroMut = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(() => runEvidenceGate(negZeroMut), /mutated during read/);
});
