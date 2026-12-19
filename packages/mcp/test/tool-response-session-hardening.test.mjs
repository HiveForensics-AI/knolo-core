import assert from 'node:assert/strict';
import test from 'node:test';
import { callerFrom } from '../dist/tool-response.js';

function fakeServer(name) {
  return {
    server: {
      getClientVersion: () => (name === undefined ? undefined : { name }),
    },
  };
}

test('callerFrom normalizes an explicit sessionId like the client-name path', () => {
  assert.deepEqual(callerFrom(fakeServer('claude'), 'mcp', '  pinned-1  '), {
    agentId: 'mcp',
    sessionId: 'pinned-1',
  });

  // Blank or non-string explicit values fall back to the client name.
  assert.deepEqual(callerFrom(fakeServer('claude'), 'mcp', '   '), {
    agentId: 'mcp',
    sessionId: 'claude',
  });
  assert.deepEqual(callerFrom(fakeServer('claude'), 'mcp', 123), {
    agentId: 'mcp',
    sessionId: 'claude',
  });

  const huge = callerFrom(fakeServer('claude'), 'mcp', 'a'.repeat(500));
  assert.equal(huge.sessionId.length, 256);

  const surrogateBoundary = callerFrom(
    fakeServer('claude'),
    'mcp',
    `${'a'.repeat(255)}\u{1f600}tail`
  );
  assert.equal(surrogateBoundary.sessionId, 'a'.repeat(255));
});

test('callerFrom tolerates a malformed server handle', () => {
  assert.deepEqual(callerFrom(null, 'mcp', 'pinned-1'), {
    agentId: 'mcp',
    sessionId: 'pinned-1',
  });
  assert.deepEqual(callerFrom({}, 'mcp'), { agentId: 'mcp' });
});
