// Skill parity test for plugins/knolo-box.
// The knolo-box skill must keep the receipt-cite, pack, and mount sections in
// step with the plugins/knolo host skill, its mcp.json must pin the workspace
// @knolo/box version, and every knolo-box command it names must exist in the
// CLI usage. Runs offline; part of root npm test.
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
  path.join(repoRoot, 'plugins/knolo-box/skills/knolo-box/SKILL.md'),
  'utf8'
);
const hostSkill = readFileSync(
  path.join(repoRoot, 'plugins/knolo/skills/knolo/SKILL.md'),
  'utf8'
);
const manifest = JSON.parse(
  readFileSync(path.join(repoRoot, 'plugins/knolo-box/plugin.json'), 'utf8')
);
const mcp = JSON.parse(
  readFileSync(path.join(repoRoot, 'plugins/knolo-box/.mcp.json'), 'utf8')
);
const boxPackage = JSON.parse(
  readFileSync(path.join(repoRoot, 'packages/box/package.json'), 'utf8')
);
const cliSource = readFileSync(
  path.join(repoRoot, 'packages/box/src/cli.ts'),
  'utf8'
);

function paragraphs(text) {
  return text
    .split(/\n\n/u)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

test('knolo-box skill front matter matches the plugin manifest', () => {
  assert.match(skill, /^---\nname: knolo-box\n/u);
  assert.match(
    skill,
    /^description: Retrieve pinned notes, skills, memory, and session text/mu
  );
  assert.match(skill, /^user-invocable: true\n---/mu);
  assert.equal(manifest.name, 'knolo-box');
  assert.match(
    manifest.description,
    /^Pinned skills, notes, memory, and session text/u
  );
});

test('knolo-box mcp.json pins the workspace box version and the mcp command', () => {
  const server = mcp.mcpServers['knolo-box'];
  assert.ok(server, 'mcp.json must define mcpServers.knolo-box');
  assert.equal(server.command, 'npx');
  const args = server.args.join(' ');
  assert.match(args, /(^| )-y( |$)/u, 'the sample must keep npx -y');
  const version = boxPackage.version.replace(/\./gu, '\\.');
  assert.match(
    args,
    new RegExp(`@knolo/box@${version}( |$)`, 'u'),
    `the sample must pin the workspace @knolo/box version (${boxPackage.version})`
  );
  assert.equal(server.args[server.args.length - 1], 'mcp');
});

test('the box skill keeps the host receipt-cite, pack, and mount sections in step', () => {
  const mine = new Set(paragraphs(skill));
  const host = new Set(paragraphs(hostSkill));
  const shared = [
    'When the user requests a portable receipt citation',
    'If verification or citation fails',
    'When someone says "pack this"',
    'When someone says "mount pack <reference>"',
  ];
  for (const prefix of shared) {
    const inSkill = [...mine].find((paragraph) => paragraph.startsWith(prefix));
    const inHost = [...host].find((paragraph) => paragraph.startsWith(prefix));
    assert.ok(
      inSkill,
      `the box skill must keep the paragraph starting "${prefix}"`
    );
    assert.ok(
      inHost,
      `the host skill must keep the paragraph starting "${prefix}"`
    );
    assert.equal(
      inSkill,
      inHost,
      `the paragraph starting "${prefix}" must stay identical to the host skill`
    );
  }
});

test('every knolo-box command the skill names exists in the CLI usage', () => {
  const usage = /knolo-box ((?:[a-z-]+\|)+[a-z-]+)/u.exec(cliSource);
  assert.ok(
    usage,
    'packages/box/src/cli.ts must keep a knolo-box usage string'
  );
  const commands = new Set(usage[1].split('|'));
  for (const command of ['build', 'status', 'export', 'mcp']) {
    assert.ok(commands.has(command), `the CLI usage must list ${command}`);
  }
  const named = new Set();
  for (const match of skill.matchAll(/`knolo-box ([a-z][a-z-]*)`/gu)) {
    named.add(match[1]);
  }
  assert.ok(named.size >= 3, 'the skill must keep naming its commands');
  for (const command of named) {
    assert.ok(
      commands.has(command),
      `the skill names knolo-box ${command}, which the CLI usage does not list`
    );
  }
});
