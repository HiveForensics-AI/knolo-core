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

test('callerFrom trims whitespace-only clientInfo.name and bounds length without splitting UTF-16 surrogates', () => {
  assert.deepEqual(callerFrom(fakeServer('claude-desktop'), 'mcp'), {
    agentId: 'mcp',
    sessionId: 'claude-desktop',
  });
  assert.deepEqual(callerFrom(fakeServer('   \t\n  '), 'mcp'), {
    agentId: 'mcp',
  });
  assert.deepEqual(callerFrom(fakeServer('  trimmed  '), 'mcp'), {
    agentId: 'mcp',
    sessionId: 'trimmed',
  });

  // 10,000-char client name must be capped at 256 chars (matching config.ts sessionId cap).
  const huge = callerFrom(fakeServer('a'.repeat(10_000)), 'mcp');
  assert.equal(huge.sessionId.length, 256);

  // Surrogate pair straddling index 255/256 must not leave a lone high surrogate.
  const surrogateBoundary = callerFrom(
    fakeServer(`${'a'.repeat(255)}😀tail`),
    'mcp'
  );
  assert.equal(surrogateBoundary.sessionId.length, 255);
  assert.equal(surrogateBoundary.sessionId, 'a'.repeat(255));

  // Explicit pinned sessionId still takes precedence.
  assert.deepEqual(callerFrom(fakeServer('ignored'), 'mcp', 'pinned-1'), {
    agentId: 'mcp',
    sessionId: 'pinned-1',
  });
});
