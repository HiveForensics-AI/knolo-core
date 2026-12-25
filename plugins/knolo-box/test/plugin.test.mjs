import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/knolo-box');

test('the knolo-box plugin pins the local package version for stdio', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/box/package.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8')
  );
  assert.equal(manifest.name, 'knolo-box');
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
  const server = mcp.mcpServers['knolo-box'];
  assert.equal(server.command, 'npx');
  assert.deepEqual(server.args, ['-y', `${pkg.name}@${pkg.version}`, 'mcp']);
  for (const key of ['http', 'url', 'port']) {
    assert.equal(Object.hasOwn(server, key), false, key);
  }
  for (const key of ['type', 'transport']) {
    if (key in server) assert.equal(server[key], 'stdio');
  }

  const skill = path.join(pluginRoot, 'skills/knolo-box/SKILL.md');
  assert.ok(statSync(skill).isFile(), 'SKILL.md must be a real file');
  assert.ok(readFileSync(skill, 'utf8').trim().length > 0);
});

test('the Grok Build marketplace entry tracks the knolo-box manifest', () => {
  const marketplace = JSON.parse(
    readFileSync(path.join(repoRoot, '.grok-plugin/marketplace.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8')
  );
  assert.match(manifest.version, /\S/);
  const entries = marketplace.plugins.filter((p) => p.name === 'knolo-box');
  assert.equal(entries.length, 1, 'expected one knolo-box listing');
  const [entry] = entries;
  assert.equal(entry.version, manifest.version);
  assert.equal(entry.source.type, 'local');
  assert.equal(entry.source.path, './plugins/knolo-box');
});
