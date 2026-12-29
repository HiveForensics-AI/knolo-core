import assert from 'node:assert/strict';
import { existsSync, lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/cline-knolo');

test('the Cline plugin pins the published stdio server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const settings = JSON.parse(
    readFileSync(path.join(pluginRoot, 'cline_mcp_settings.json'), 'utf8')
  );
  const server = settings.mcpServers.knolo;
  assert.deepEqual(server, {
    command: 'npx',
    args: [
      '-y',
      `@knolo/mcp@${pkg.version}`,
      '--config',
      '/absolute/path/to/knolo-mcp.json',
    ],
    disabled: false,
    autoApprove: [],
  });

  const encoded = JSON.stringify(settings);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('url'), false);
  assert.equal(encoded.includes('port'), false);
  assert.equal(encoded.includes('${'), false);

  const readme = readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  assert.match(readme, /@knolo\/mcp@0\.2\.4/);
  assert.match(readme, /does not listen\non a port\./);
  assert.match(readme, /A missing config fails closed/);
  assert.match(readme, /cline_mcp_settings\.json/);
  assert.match(readme, /plugins\/knolo\/skills\/knolo\/SKILL\.md/);
  assert.equal(readme.includes('second copy'), true);
});

test('the Cline rule file keeps the citation contract', () => {
  const rules = readFileSync(
    path.join(pluginRoot, '.clinerules/knolo.md'),
    'utf8'
  );
  for (const tool of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]) {
    assert.match(rules, new RegExp(tool));
  }
  assert.match(rules, /`imageId`, `objectId`, and `stateRoot`/);
  assert.match(rules, /It does not mean a claim is\s+proven/);
  assert.match(rules, /fails\s+closed/);
  assert.match(rules, /Do not pass a caller or an image path/);
});

test('the skill directory is a link, not a copy', () => {
  const skillLink = path.join(pluginRoot, 'skills/knolo');
  assert.equal(lstatSync(skillLink).isSymbolicLink(), true);
  assert.equal(readlinkSync(skillLink), '../../knolo/skills/knolo');
  const skill = readFileSync(path.join(skillLink, 'SKILL.md'), 'utf8');
  const source = readFileSync(
    path.join(repoRoot, 'plugins/knolo/skills/knolo/SKILL.md'),
    'utf8'
  );
  assert.equal(skill, source);
});

test('the Cline listing and the MCP readme point at this plugin', () => {
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/cline/README.md'),
    'utf8'
  );
  assert.match(listing, /Live listing:\n\nnot submitted/);
  assert.match(listing, /Plugin: `plugins\/cline-knolo`/);
  assert.match(listing, /@knolo\/mcp@0\.2\.4/);
  assert.match(listing, /A missing config fails closed\./);

  const readme = readFileSync(
    path.join(repoRoot, 'packages/mcp/README.md'),
    'utf8'
  );
  assert.match(readme, /plugins\/cline-knolo/);
  assert.equal(existsSync(path.join(pluginRoot, 'cline_mcp_settings.json')), true);
});
