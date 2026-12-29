import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/continue-knolo');

test('the Continue block pins the published stdio server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const config = readFileSync(path.join(pluginRoot, 'config.yaml'), 'utf8');
  const expected = [
    'mcpServers:',
    '  - name: Knolo',
    '    type: stdio',
    '    command: npx',
    '    args:',
    '      - "-y"',
    `      - "@knolo/mcp@${pkg.version}"`,
    '      - "--config"',
    '      - "/absolute/path/to/knolo-mcp.json"',
    '',
  ].join('\n');
  assert.equal(config, expected);

  for (const token of ['http', 'url', 'port', '${', 'sse']) {
    assert.equal(config.includes(token), false, `config must not carry ${token}`);
  }

  const readme = readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  assert.match(readme, /~\/\.continue\/config\.yaml/);
  assert.match(readme, /\.continue\/mcpServers\//);
  assert.match(readme, /@knolo\/mcp@0\.2\.4/);
  assert.match(readme, /does not listen\non a port\./);
  assert.match(readme, /A missing config fails closed/);
  assert.match(readme, /plugins\/knolo\/skills\/knolo\/SKILL\.md/);
});

test('the Continue rule keeps the citation contract', () => {
  const rule = readFileSync(
    path.join(pluginRoot, '.continue/rules/knolo.md'),
    'utf8'
  );
  assert.match(rule, /^---\nname: Knolo context\n/);
  assert.match(rule, /^description: .+$/m);
  for (const tool of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]) {
    assert.match(rule, new RegExp(tool));
  }
  assert.match(rule, /`imageId`, `objectId`, and `stateRoot`/);
  assert.match(rule, /It does not mean a claim is proven/);
  assert.match(rule, /fails\s+closed/);
  assert.match(rule, /Do not pass a caller or an image path/);
});

test('the skill directory is a link, not a copy', () => {
  const skillLink = path.join(pluginRoot, 'skills/knolo');
  assert.equal(lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(readlinkSync(skillLink), '../../knolo/skills/knolo');
  assert.equal(
    readFileSync(path.join(skillLink, 'SKILL.md'), 'utf8'),
    readFileSync(path.join(repoRoot, 'plugins/knolo/skills/knolo/SKILL.md'), 'utf8')
  );
});

test('the existing Continue listing and the MCP readme agree with the plugin', () => {
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/continue/knolo.yaml'),
    'utf8'
  );
  assert.match(listing, /- "@knolo\/mcp@0\.2\.4"/);
  assert.match(listing, /type: stdio/);
  assert.equal(listing.includes('url:'), false);

  const readme = readFileSync(path.join(repoRoot, 'packages/mcp/README.md'), 'utf8');
  assert.match(readme, /plugins\/continue-knolo/);
});
