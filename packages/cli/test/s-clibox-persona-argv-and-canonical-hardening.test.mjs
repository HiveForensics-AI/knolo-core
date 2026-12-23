import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { answerPersona, canonical, runPersonaCli } from '../bin/persona.mjs';

test('runPersonaCli and answerPersona reject non-array, sparse, non-string, and NUL-byte argv', async () => {
  await assert.rejects(() => runPersonaCli(null), /array of strings/);

  const sparse = ['verify', 'img.knolo'];
  delete sparse[1];
  await assert.rejects(() => runPersonaCli(sparse), /must be strings/);

  await assert.rejects(
    () => runPersonaCli(['verify', 'bad\0img.knolo']),
    /NUL bytes/
  );

  await assert.rejects(
    () => answerPersona(['bad\0img.knolo']),
    /NUL bytes/
  );

  const proto = Object.create(Array.prototype);
  proto[0] = '--help';
  const sparseProto = Object.setPrototypeOf([, ], proto);
  await assert.rejects(() => answerPersona(sparseProto), /must be strings/);
});

test('persona.mjs bounds model responses, rejects CRLF/NUL apiKey headers, and guards canonical recursion', () => {
  const source = readFileSync(new URL('../bin/persona.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('MAX_MODEL_RESPONSE_BYTES'), true);
  assert.equal(source.includes('KNOLO_MODEL_API_KEY must not contain CR, LF, or NUL.'), true);
  assert.equal(source.includes('MAX_CANONICAL_DEPTH'), true);
});

test('canonical rejects stripped Error, WeakRef, FinalizationRegistry, Promise, and revoked Proxy values', async () => {
  const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
  const spoofedErr = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedErr, Symbol.toStringTag, { value: 'Object' });
  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedPromise = Object.setPrototypeOf(Promise.resolve(1), null);
  const strippedRejected = Object.setPrototypeOf(
    Promise.reject(new Error('silent')),
    null
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );
  const { proxy: revokedObj, revoke: revokeObj } = Proxy.revocable({ a: 1 }, {});
  revokeObj();

  for (const exotic of [
    strippedErr,
    spoofedErr,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
    revokedObj,
  ]) {
    assert.throws(() => canonical(exotic), /PERSONA_PACK: value is not canonical/);
  }

  assert.equal(canonical({ b: 2, a: 1 }), '{"a":1,"b":2}');
  const nullProto = Object.assign(Object.create(null), { z: true });
  assert.equal(canonical(nullProto), '{"z":true}');

  const { proxy: revokedArgv, revoke: revokeArgv } = Proxy.revocable(['verify'], {});
  revokeArgv();
  await assert.rejects(
    () => runPersonaCli(revokedArgv),
    (error) =>
      error instanceof Error &&
      !(error instanceof TypeError) &&
      /array of strings/.test(error.message)
  );
});
