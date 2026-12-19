import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  assertPinnedToCurrentRelease,
  assertRelativeConfigFailsClosed,
  localLaunch,
  prepareFixture,
  runHostLoop,
  startServer,
} from './host-smoke.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const block = parse(
  readFileSync(
    path.join(here, '../../packages/mcp/listings/continue/knolo.yaml'),
    'utf8'
  )
);
const [declared] = block.mcpServers;

test('The Continue listing is a valid v1 block that starts only the pinned stdio server', () => {
  assert.equal(block.schema, 'v1');
  assert.ok(block.name && block.version);
  assert.equal(block.mcpServers.length, 1);
  assert.equal(declared.name, 'Knolo');
  assert.equal(declared.type, 'stdio');
  assert.equal(declared.url, undefined);
  assertPinnedToCurrentRelease(declared);
});

test('the Continue listing launches the server it declares, and a host loop returns a verifiable hit', async () => {
  const fixture = prepareFixture();
  const server = startServer(localLaunch(declared, fixture.configPath));
  try {
    const { tools, hit } = await runHostLoop(server, 'continue');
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

test('the Continue listing with a relative KNOLO_MCP_CONFIG fails closed', async () => {
  const fixture = prepareFixture();
  try {
    await assertRelativeConfigFailsClosed(
      localLaunch(declared, fixture.configPath)
    );
  } finally {
    fixture.cleanup();
  }
});
