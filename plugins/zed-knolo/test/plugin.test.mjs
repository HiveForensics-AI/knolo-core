import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/zed-knolo');

test('the Zed plugin registers the published server as a context server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const settings = JSON.parse(
    readFileSync(path.join(pluginRoot, 'settings.json'), 'utf8')
  );
  assert.deepEqual(settings, {
    context_servers: {
      knolo: {
        command: {
          path: 'npx',
          args: [
            '-y',
            `@knolo/mcp@${pkg.version}`,
            '--config',
            '/absolute/path/to/knolo-mcp.json',
          ],
          env: {},
        },
        settings: {},
      },
    },
  });

  const encoded = JSON.stringify(settings);
  for (const token of ['http', 'url', 'port', '${']) {
    assert.equal(encoded.includes(token), false, `settings must not carry ${token}`);
  }

  const readme = readFileSync(path.join(pluginRoot, 'README.md'), 'utf8');
  assert.match(readme, /context_servers/);
  assert.match(readme, /@knolo\/mcp@0\.2\.4/);
  assert.match(readme, /does not listen\non a port\./);
  assert.match(readme, /Zed does not expand shell variables/);
  assert.match(readme, /A missing config fails closed/);
  assert.match(readme, /plugins\/knolo\/skills\/knolo\/SKILL\.md/);
});

test('the project rule file keeps the citation contract', () => {
  const rules = readFileSync(path.join(pluginRoot, '.rules'), 'utf8');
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

test('the Zed listing and the MCP readme point at this plugin', () => {
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/zed/README.md'),
    'utf8'
  );
  assert.match(listing, /Live listing:\n\nnot submitted/);
  assert.match(listing, /Plugin: `plugins\/zed-knolo`/);
  assert.match(listing, /@knolo\/mcp@0\.2\.4/);
  assert.match(listing, /A missing config fails closed\./);

  const readme = readFileSync(path.join(repoRoot, 'packages/mcp/README.md'), 'utf8');
  assert.match(readme, /plugins\/zed-knolo/);
});
