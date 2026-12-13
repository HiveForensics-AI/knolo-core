import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/gemini-cli-knolo');

test('the Gemini CLI plugin allows and pins the published stdio server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const settings = JSON.parse(
    readFileSync(path.join(pluginRoot, 'settings.json'), 'utf8')
  );
  assert.deepEqual(settings, {
    mcp: { allowed: ['knolo'] },
    mcpServers: {
      knolo: {
        command: 'npx',
        args: [
          '-y',
          `@knolo/mcp@${pkg.version}`,
          '--config',
          '/absolute/path/to/knolo-mcp.json',
        ],
        env: {},
        timeout: 30000,
        trust: false,
        includeTools: [
          'knolo_search',
          'knolo_get',
          'knolo_verify',
          'knolo_status',
        ],
      },
    },
  });

  const encoded = JSON.stringify(settings);
  for (const token of ['http', 'url', 'port', '${']) {
    assert.equal(encoded.includes(token), false, `settings must not carry ${token}`);
  }

  const readme = readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  assert.match(readme, /~\/\.gemini\/settings\.json/);
  assert.match(readme, /mcp\.allowed/);
  assert.match(readme, /@knolo\/mcp@0\.2\.4/);
  assert.match(readme, /does not listen\non a port\./);
  assert.match(readme, /A missing config fails closed/);
  assert.match(readme, /plugins\/knolo\/skills\/knolo\/SKILL\.md/);
});

test('the GEMINI.md rule file keeps the citation contract', () => {
  const rules = readFileSync(path.join(pluginRoot, 'GEMINI.md'), 'utf8');
  for (const tool of [
    'knolo_search',
    'knolo_get',
    'knolo_verify',
    'knolo_status',
  ]) {
    assert.match(rules, new RegExp(tool));
  }
  assert.match(rules, /`imageId`, `objectId`, and `stateRoot`/);
  assert.match(rules, /It does not mean a claim is proven/);
  assert.match(rules, /fails\s+closed/);
  assert.match(rules, /Do not pass a caller or an image path/);
  assert.match(rules, /`trust: true`/);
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

test('the Gemini CLI listing and the MCP readme point at this plugin', () => {
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/gemini-cli/README.md'),
    'utf8'
  );
  assert.match(listing, /Live listing:\n\nnot submitted/);
  assert.match(listing, /Plugin: `plugins\/gemini-cli-knolo`/);
  assert.match(listing, /mcp\.allowed/);
  assert.match(listing, /A missing config fails closed\./);

  const readme = readFileSync(path.join(repoRoot, 'packages/mcp/README.md'), 'utf8');
  assert.match(readme, /plugins\/gemini-cli-knolo/);
});
