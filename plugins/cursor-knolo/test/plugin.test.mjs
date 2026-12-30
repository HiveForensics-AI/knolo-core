import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const pluginRoot = path.join(repoRoot, 'plugins/cursor-knolo');

test('the Cursor plugin pins the published stdio server', () => {
  const pkg = JSON.parse(
    readFileSync(path.join(repoRoot, 'packages/mcp/package.json'), 'utf8')
  );
  const manifest = JSON.parse(
    readFileSync(path.join(pluginRoot, '.cursor-plugin/plugin.json'), 'utf8')
  );
  assert.equal(manifest.name, 'knolo');
  assert.equal(manifest.version, '0.1.0');
  assert.equal(manifest.license, 'Apache-2.0');
  assert.equal(manifest.author.name, 'Hive Forensics AI');
  assert.equal(
    manifest.description,
    'Read-only Knolo search over a pinned local Knowledge Image'
  );
  assert.equal(manifest.skills, './skills/');
  assert.deepEqual(manifest.variables.required, ['KNOLO_MCP_CONFIG']);
  assert.equal(
    manifest.logo,
    'https://raw.githubusercontent.com/HiveForensics-AI/knolo-core/main/packages/mcp/listings/cline/logo.png'
  );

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
  const encoded = JSON.stringify(mcp);
  assert.equal(encoded.includes('http'), false);
  assert.equal(encoded.includes('url'), false);
  assert.equal(encoded.includes('port'), false);

  const skillLink = path.join(pluginRoot, 'skills/knolo');
  const expectedTarget = '../../knolo/skills/knolo';
  const skillStat = lstatSync(skillLink);
  let resolvedSkillDir = skillLink;
  if (skillStat.isSymbolicLink()) {
    assert.equal(readlinkSync(skillLink), expectedTarget);
  } else {
    // Windows checkouts with core.symlinks=false materialize git mode 120000
    // entries as plain files containing the exact POSIX link target.
    assert.equal(process.platform, 'win32');
    assert.equal(skillStat.isFile(), true);
    assert.equal(readFileSync(skillLink, 'utf8'), expectedTarget);
    resolvedSkillDir = path.resolve(path.dirname(skillLink), expectedTarget);
  }
  const skill = readFileSync(path.join(resolvedSkillDir, 'SKILL.md'), 'utf8');
  const source = readFileSync(
    path.join(repoRoot, 'plugins/knolo/skills/knolo/SKILL.md'),
    'utf8'
  );
  assert.equal(skill, source);

  const readme = readFileSync(
    path.join(repoRoot, 'packages/mcp/README.md'),
    'utf8'
  );
  assert.match(readme, /plugins\/cursor-knolo/);
  assert.match(readme, /A missing config fails closed\./);
  const listing = readFileSync(
    path.join(repoRoot, 'packages/mcp/listings/cursor/README.md'),
    'utf8'
  );
  assert.match(listing, /Live listing:\n\nnot submitted/);
  assert.match(listing, new RegExp(`@knolo/mcp@${pkg.version}`));
});
