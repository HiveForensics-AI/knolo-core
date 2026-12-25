import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { configPathFromArgs, parseKnoloMcpConfig } from '../dist/config.js';

const ABS_DIR = path.resolve('knolo-mcp-config-test');

function validConfig(overrides = {}) {
  return {
    agentId: 'mcp',
    auditDir: path.join(ABS_DIR, 'audit'),
    mounts: [
      {
        id: 'docs',
        path: path.join(ABS_DIR, 'docs.v5'),
        sha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        policyPath: path.join(ABS_DIR, 'policy.json'),
        agents: ['mcp'],
        principal: 'user',
      },
    ],
    ...overrides,
  };
}

test('parseKnoloMcpConfig rejects dot-segment identifiers in agentId, mount.id, and mount.agents', () => {
  for (const badId of ['.', '..']) {
    assert.throws(
      () => parseKnoloMcpConfig(validConfig({ agentId: badId })),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        error.message.includes('agentId')
    );

    const base = validConfig();
    assert.throws(
      () =>
        parseKnoloMcpConfig(
          validConfig({ mounts: [{ ...base.mounts[0], id: badId }] })
        ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        error.message.includes('mounts.0.id')
    );

    assert.throws(
      () =>
        parseKnoloMcpConfig(
          validConfig({ mounts: [{ ...base.mounts[0], agents: [badId] }] })
        ),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        error.message.includes('mounts.0.agents.0')
    );
  }
});

test('parseKnoloMcpConfig rejects duplicate mount ids', () => {
  const base = validConfig();
  assert.throws(
    () =>
      parseKnoloMcpConfig(
        validConfig({
          mounts: [
            base.mounts[0],
            { ...base.mounts[0], path: path.join(ABS_DIR, 'other.v5') },
          ],
        })
      ),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'IMAGE_INVALID' &&
      error.message.includes('Duplicate mount id "docs"')
  );
});

test('configPathFromArgs rejects duplicate --config flags', () => {
  const first = path.join(ABS_DIR, 'first.json');
  const second = path.join(ABS_DIR, 'second.json');
  assert.throws(
    () => configPathFromArgs(['--config', first, '--config', second], {}),
    (error) =>
      error instanceof KnoloPluginError &&
      error.code === 'QUERY_INVALID' &&
      error.message.includes('--config may only be specified once')
  );
});

test('parseKnoloMcpConfig requires maxExcerptBytes to hold one code point', () => {
  for (const maxExcerptBytes of [1, 2, 3]) {
    assert.throws(
      () => parseKnoloMcpConfig(validConfig({ maxExcerptBytes })),
      (error) =>
        error instanceof KnoloPluginError &&
        error.code === 'IMAGE_INVALID' &&
        error.message.includes('maxExcerptBytes')
    );
  }
  assert.equal(
    parseKnoloMcpConfig(validConfig({ maxExcerptBytes: 4 })).maxExcerptBytes,
    4
  );
});
