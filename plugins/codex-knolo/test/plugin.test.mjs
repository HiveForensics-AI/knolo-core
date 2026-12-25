import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/codex-knolo');

test('codex-knolo tracks the local MCP package version', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8')
  );
  assert.match(manifest.description, /\S/);
  if ('license' in manifest) {
    assert.equal(manifest.license, 'Apache-2.0');
  }
  if ('skills' in manifest) {
    assert.match(manifest.skills, /\S/);
    assert.ok(
      statSync(path.join(pluginRoot, manifest.skills)).isDirectory(),
      'manifest.skills must point at an existing directory'
    );
  }

  const mcp = JSON.parse(
    readFileSync(path.join(pluginRoot, '.mcp.json'), 'utf8')
  );
  assert.match(pkg.version, /\S/);
  // The host-specific arguments and skill are covered in listings.test.mjs.
  assert.equal(mcp.mcpServers.knolo.args[1], `${pkg.name}@${pkg.version}`);
});
