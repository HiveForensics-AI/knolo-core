import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  assertPinnedToCurrentRelease,
  assertRelativeConfigFailsClosed,
  localLaunch,
  prepareFixture,
  runHostLoop,
  startServer,
} from '../mcp-host-smoke/host-smoke.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(path.join(here, 'mcp.json'), 'utf8'));
const declared = config.mcpServers.knolo;

test('LM Studio mcp.json declares only the pinned stdio server', () => {
  assert.deepEqual(Object.keys(config), ['mcpServers']);
  assert.deepEqual(Object.keys(config.mcpServers), ['knolo']);
  assert.equal(declared.url, undefined, 'no remote transport and no port');
  assertPinnedToCurrentRelease(declared);
});

test('LM Studio launches the server it declares, and a host loop returns a verifiable hit', async () => {
  const fixture = prepareFixture();
  const server = startServer(localLaunch(declared, fixture.configPath));
  try {
    const { tools, hit } = await runHostLoop(server, 'lm-studio');
    assert.deepEqual(tools, [
      'knolo_get',
      'knolo_search',
      'knolo_status',
      'knolo_verify',
    ]);
    assert.equal(hit.imageId, 'support-policy');
  } finally {
    await server.close();
    fixture.cleanup();
  }
});

test('LM Studio config with a relative KNOLO_MCP_CONFIG fails closed', async () => {
  const fixture = prepareFixture();
  try {
    await assertRelativeConfigFailsClosed(
      localLaunch(declared, fixture.configPath)
    );
  } finally {
    fixture.cleanup();
  }
});
