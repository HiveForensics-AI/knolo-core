// Skill parity test for plugins/knolo-code.
// The knolo-code skill must document exactly the code_image tools the
// workspace tool registry serves, and its mcp.json must pin the workspace
// @knolo/code version. Runs offline; part of root npm test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);

const skill = readFileSync(
  path.join(repoRoot, 'plugins/knolo-code/skills/knolo-code/SKILL.md'),
  'utf8'
);
const manifest = JSON.parse(
  readFileSync(path.join(repoRoot, 'plugins/knolo-code/plugin.json'), 'utf8')
);
const mcp = JSON.parse(
  readFileSync(path.join(repoRoot, 'plugins/knolo-code/.mcp.json'), 'utf8')
);
const codePackage = JSON.parse(
  readFileSync(path.join(repoRoot, 'packages/code/package.json'), 'utf8')
);
const toolsSource = readFileSync(
  path.join(repoRoot, 'packages/code/src/tools.ts'),
  'utf8'
);

test('knolo-code skill front matter matches the plugin manifest', () => {
  assert.match(skill, /^---\nname: knolo-code\n/u);
  assert.match(
    skill,
    /^description: Retrieve workspace code from the local Knolo code image/mu
  );
  assert.match(skill, /^user-invocable: true\n---/mu);
  assert.equal(manifest.name, 'knolo-code');
  assert.match(manifest.description, /^Structure-first code retrieval/u);
});

test('knolo-code mcp.json pins the workspace code version and the mcp command', () => {
  const server = mcp.mcpServers['knolo-code'];
  assert.ok(server, 'mcp.json must define mcpServers.knolo-code');
  assert.equal(server.command, 'npx');
  const args = server.args.join(' ');
  assert.match(args, /(^| )-y( |$)/u, 'the sample must keep npx -y');
  const version = codePackage.version.replace(/\./gu, '\\.');
  assert.match(
    args,
    new RegExp(`@knolo/code@${version}( |$)`, 'u'),
    `the sample must pin the workspace @knolo/code version (${codePackage.version})`
  );
  assert.equal(server.args[server.args.length - 1], 'mcp');
});

test('the skill documents exactly the code_image tools the registry serves', () => {
  const registry = new Set();
  for (const match of toolsSource.matchAll(/'code_image_[a-z_]+'/gu)) {
    registry.add(match[0].slice(1, -1));
  }
  assert.ok(
    registry.size >= 5,
    'packages/code/src/tools.ts must keep naming its code_image tools'
  );
  const documented = new Set();
  for (const match of skill.matchAll(/`?code_image_[a-z_]+`?/gu)) {
    documented.add(match[0].replace(/`/gu, ''));
  }
  for (const tool of documented) {
    assert.ok(
      registry.has(tool),
      `the skill documents ${tool}, which the tool registry does not serve`
    );
  }
  for (const tool of registry) {
    assert.ok(
      documented.has(tool),
      `the tool registry serves ${tool}, which the skill does not document`
    );
  }
});
