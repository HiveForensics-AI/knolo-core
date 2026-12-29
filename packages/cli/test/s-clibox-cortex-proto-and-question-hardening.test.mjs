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
    writeFileSync(
      protoPolicy,
      '{"__proto__":{"maxCandidatesPerRound":1}}',
      'utf8'
    );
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

test('hasOwnProtoKey catches revoked Proxies, array own __proto__, -0 lengths, and huge sparse arrays in O(populated)', () => {
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable(
    { a: 1 },
    {}
  );
  revokeObj();
  assert.equal(hasOwnProtoKey(revokedObj), true);
  assert.equal(hasOwnProtoKey({ nested: revokedObj }), true);

  const { proxy: revokedArr, revoke: revokeArr } = Proxy.revocable([1, 2], {});
  revokeArr();
  assert.equal(hasOwnProtoKey(revokedArr), true);
  assert.equal(hasOwnProtoKey([revokedArr]), true);

  // Own __proto__ property defined directly on an Array fails closed
  const arrWithOwnProto = [1];
  Object.defineProperty(arrWithOwnProto, '__proto__', {
    value: { polluted: true },
    enumerable: false,
    configurable: true,
  });
  assert.equal(hasOwnProtoKey(arrWithOwnProto), true);

  // Huge sparse array with nested __proto__ completes in O(populated) without hanging
  const hugeSparse = [];
  hugeSparse[50_000_000] = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(hasOwnProtoKey(hugeSparse), true);

  // Proxy array with -0 length fails closed
  const negZeroLenArr = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.equal(hasOwnProtoKey(negZeroLenArr), true);

  // Cyclic benign object completes without infinite recursion
  const cyclic = { ok: [1, { fine: true }] };
  cyclic.self = cyclic;
  assert.equal(hasOwnProtoKey(cyclic), false);
});
