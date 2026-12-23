import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hasOwnProtoKey, runCortexCli } from '../bin/cortex.mjs';

test('runCortexCli rejects own __proto__ keys in policy and answer JSON and non-string trace.question', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-hardening-'));
  try {
    const protoPolicy = path.join(dir, 'proto-policy.json');
    writeFileSync(protoPolicy, '{"__proto__":{"maxCandidatesPerRound":1}}', 'utf8');
    const dummyImg = path.join(dir, 'dummy.knolo');
    writeFileSync(dummyImg, 'not-even-reached', 'utf8');

    await assert.rejects(
      () =>
        runCortexCli([
          'find',
          dummyImg,
          '--question',
          'what is x',
          '--policy',
          protoPolicy,
        ]),
      /must not contain an own __proto__ key/
    );

    const nestedProtoAnswer = path.join(dir, 'proto-answer.json');
    writeFileSync(
      nestedProtoAnswer,
      '{"question":"q","nested":{"__proto__":{"polluted":true}}}',
      'utf8'
    );
    await assert.rejects(
      () => runCortexCli(['explain', nestedProtoAnswer]),
      /must not contain an own __proto__ key/
    );

    const badQuestionAnswer = path.join(dir, 'bad-q-answer.json');
    writeFileSync(badQuestionAnswer, '{"question":12345}', 'utf8');
    await assert.rejects(
      () =>
        runCortexCli([
          'verify',
          '--image',
          dummyImg,
          '--answer',
          badQuestionAnswer,
        ]),
      /question must be a string/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('hasOwnProtoKey catches revoked-Proxy Array.isArray traps and fails closed', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({ a: 1 }, {});
  revokeObj();
  assert.equal(hasOwnProtoKey(revokedObj), true);
  assert.equal(hasOwnProtoKey({ nested: revokedObj }), true);

  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([1, 2], {});
  revokeArr();
  assert.equal(hasOwnProtoKey(revokedArr), true);
  assert.equal(hasOwnProtoKey([revokedArr]), true);

  assert.equal(hasOwnProtoKey({ ok: [1, { fine: true }] }), false);
});
