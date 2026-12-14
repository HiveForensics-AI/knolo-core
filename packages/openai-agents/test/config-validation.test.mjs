import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { parseKnoloOpenAIAgentsConfig } from '../dist/config.js';

const HEX64 = 'a'.repeat(64);
const STATE_ROOT = `sha256-${'b'.repeat(64)}`;
const ABS = path.resolve('knolo-test-root');

function baseConfig(overrides = {}) {
  return {
    agentId: 'agent-1',
    auditDir: path.join(ABS, 'audit'),
    mounts: [
      {
        id: 'mount-1',
        path: path.join(ABS, 'pack.knolo'),
        sha256: HEX64,
        stateRoot: STATE_ROOT,
        policyPath: path.join(ABS, 'policy.json'),
        agents: ['agent-1'],
        principal: 'principal-1',
      },
    ],
    ...overrides,
  };
}

test('parseKnoloOpenAIAgentsConfig rejects "." and ".." in mount.id, agentId, and agents', () => {
  for (const bad of ['.', '..']) {
    assert.throws(
      () =>
        parseKnoloOpenAIAgentsConfig(
          baseConfig({
            mounts: [{ ...baseConfig().mounts[0], id: bad }],
          })
        ),
      /identifier must not be "\." or "\.\."\./
    );
    assert.throws(
      () => parseKnoloOpenAIAgentsConfig(baseConfig({ agentId: bad })),
      /identifier must not be "\." or "\.\."\./
    );
    assert.throws(
      () =>
        parseKnoloOpenAIAgentsConfig(
          baseConfig({
            mounts: [{ ...baseConfig().mounts[0], agents: [bad] }],
          })
        ),
      /identifier must not be "\." or "\.\."\./
    );
  }
});

test('parseKnoloOpenAIAgentsConfig rejects duplicate mount IDs', () => {
  const mount = baseConfig().mounts[0];
  assert.throws(
    () =>
      parseKnoloOpenAIAgentsConfig(
        baseConfig({
          mounts: [mount, { ...mount }],
        })
      ),
    /duplicate mount id "mount-1"\./
  );
});
