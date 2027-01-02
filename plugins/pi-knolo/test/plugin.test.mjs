import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/pi-knolo');

test('pi-knolo plugin pins published stdio MCP server and fails closed', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8')
  );
  assert.equal(manifest.name, 'pi-knolo');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.license, 'Apache-2.0');
  assert.equal(manifest.skills, './skills/');
  assert.equal(manifest.mcpConfig, './mcp.json');
  assert.deepEqual(manifest.variables.required, ['KNOLO_MCP_CONFIG']);

  const mcp = JSON.parse(
    readFileSync(path.join(pluginRoot, 'mcp.json'), 'utf8')
  );
  assert.deepEqual(mcp.mcpServers.knolo, {
    command: 'npx',
    args: [
      '-y',
      `@knolo/mcp@${pkg.version}`,
      '--config',
      '${KNOLO_MCP_CONFIG}',
    ],
  });

  // Must remain strictly stdio-only (no HTTP URLs or open ports)
  const encoded = JSON.stringify(mcp);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('url'), false);
  assert.equal(encoded.includes('port'), false);

  // Skill must symlink to the single canonical SKILL.md without duplicating it
  const skillLink = path.join(pluginRoot, 'skills/knolo');
  assert.equal(lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(readlinkSync(skillLink), '../../knolo/skills/knolo');
  const skill = readFileSync(path.join(skillLink, 'SKILL.md'), 'utf8');
  const canonical = readFileSync(
    path.join(repoRoot, 'plugins/knolo/skills/knolo/SKILL.md'),
    'utf8'
  );
  assert.equal(skill, canonical);

  const readme = readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  assert.match(readme, new RegExp(`@knolo/mcp@${pkg.version}`));
  assert.match(readme, /fails closed/i);
  assert.match(readme, /knolo_verify/);
});
