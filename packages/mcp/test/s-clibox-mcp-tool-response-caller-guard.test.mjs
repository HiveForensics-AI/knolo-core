import assert from 'node:assert/strict';
import test from 'node:test';
import { callerFrom } from '../dist/tool-response.js';

test('callerFrom rejects boundary control chars before trimming and guards agentId', () => {
  const emptyServer = {
    server: { getClientVersion: () => ({ name: 'client-1' }) },
  };

  // Trailing/leading CR, LF, NUL in explicit sessionId must be rejected, falling through to clientInfo
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '\nspoofed\r'), {
    agentId: 'agent-a',
    sessionId: 'client-1',
  });
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '\0spoofed'), {
    agentId: 'agent-a',
    sessionId: 'client-1',
  });
  // Regular spaces are still trimmed cleanly
  assert.deepEqual(callerFrom(emptyServer, 'agent-a', '  sess-ok  '), {
    agentId: 'agent-a',
    sessionId: 'sess-ok',
  });

  // Invalid agentId must throw TypeError
  assert.throws(() => callerFrom(emptyServer, ''), TypeError);
  assert.throws(() => callerFrom(emptyServer, 'agent\n1'), TypeError);
  assert.throws(() => callerFrom(emptyServer, 'bad\ud800surrogate'), TypeError);
});

test('callerFrom safely handles revoked/throwing servers and rejects prototype-stripped Error clientInfo', () => {
  const throwingServer = {
    get server() {
      throw new Error('boom');
    },
  };
  assert.deepEqual(callerFrom(throwingServer, 'agent-a'), {
    agentId: 'agent-a',
  });

  const { proxy: revokedServer, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.deepEqual(callerFrom(revokedServer, 'agent-a'), {
    agentId: 'agent-a',
  });

  // Prototype-stripped Error with own name and spoofed Symbol.toStringTag must not spoof sessionId
  const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(strippedErr, 'name', {
    value: 'spoofed-session',
    enumerable: true,
  });
  Object.defineProperty(strippedErr, Symbol.toStringTag, { value: 'Object' });
  const errServer = { server: { getClientVersion: () => strippedErr } };
  assert.deepEqual(callerFrom(errServer, 'agent-a'), { agentId: 'agent-a' });

  // Throwing getter on clientInfo.name must degrade safely
  const getterClient = {
    get name() {
      throw new Error('getter boom');
    },
  };
  const getterServer = { server: { getClientVersion: () => getterClient } };
  assert.deepEqual(callerFrom(getterServer, 'agent-a'), { agentId: 'agent-a' });

  // Revoked Proxy and prototype-stripped WeakRef, FinalizationRegistry, and Promise clientInfo must not spoof sessionId
  const { proxy: revokedClient, revoke: revokeClient } = Proxy.revocable(
    { name: 'spoofed-session' },
    {}
  );
  revokeClient();

  const strippedWeakRef = Object.assign(
    Object.setPrototypeOf(new WeakRef({}), null),
    { name: 'spoofed-session' }
  );
  const strippedRegistry = Object.assign(
    Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
    { name: 'spoofed-session' }
  );
  const strippedPromise = Object.assign(
    Object.setPrototypeOf(Promise.resolve(1), null),
    { name: 'spoofed-session' }
  );
  const strippedRejected = Object.assign(
    Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
    { name: 'spoofed-session' }
  );
  Promise.prototype.then.call(
    strippedRejected,
    () => {},
    () => {}
  );

  for (const exoticClient of [
    revokedClient,
    strippedWeakRef,
    strippedRegistry,
    strippedPromise,
    strippedRejected,
  ]) {
    const server = { server: { getClientVersion: () => exoticClient } };
    assert.deepEqual(callerFrom(server, 'agent-a'), { agentId: 'agent-a' });
  }
});
