import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const plugin = 'plugins/vibe-knolo';
const skill = `${plugin}/skills/cite`;
const helper = `${skill}/scripts/check-hit.mjs`;
const cli = 'packages/cli/bin/knolo.mjs';
const fixture = 'examples/windows-node-ci-pack/verification';
const bundle = `${fixture}/search.receipt.json`;
const pack = `${fixture}/skills.v5`;
const read = (file) => readFileSync(path.join(repo, file), 'utf8');
const { receipt } = JSON.parse(read(bundle));
const hit = [
  receipt.receiptId,
  receipt.imageId,
  receipt.returned[1].objectId,
  receipt.stateRoot,
];

function run(...args) {
  const result = spawnSync(process.execPath, args, {
    cwd: repo,
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.ifError(result.error);
  return result;
}

function json(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('Vibe declares an Agent Plugins 1.0 skill and a pinned stdio server', () => {
  const schema = 'https://agent-plugins.org/schemas/1.0.0';
  const manifest = JSON.parse(read(`${plugin}/plugin.json`));
  assert.equal(manifest.$schema, `${schema}/plugin.schema.json`);
  assert.equal(manifest.name, 'knolo');
  const pkg = JSON.parse(read('packages/mcp/package.json'));
  assert.deepEqual(JSON.parse(read(`${plugin}/mcp.json`)), {
    $schema: `${schema}/mcp.schema.json`,
    mcpServers: {
      knolo: {
        type: 'stdio',
        command: 'npx',
        args: [
          '-y',
          `@knolo/mcp@${pkg.version}`,
          '--config',
          '/absolute/knolo-mcp.json',
        ],
      },
    },
  });
});

test('knolo skill check accepts the frontmatter and searches the receipt note', () => {
  const check = json(
    cli,
    'skill',
    'check',
    skill,
    '--query',
    'receipt',
    '--json'
  );
  assert.equal(check.ok, true);
  assert.equal(check.name, 'cite');
  assert.equal(check.hits, 1);
  assert.match(check.receiptId, /^sr_[a-f0-9]{24}$/);
  assert.match(check.stateRoot, /^sha256-[a-f0-9]{64}$/);
});

test('the skill requires verification and a hit match before citing the same pair', () => {
  const text = read(`${skill}/SKILL.md`);
  assert.match(text, /knolo_search[\s\S]+knolo_get[\s\S]+stateRoot/);
  assert.deepEqual(text.match(/^(?:knolo |node ).+$/gm), [
    'knolo receipt verify bundle.json --pack pack.v5',
    'node scripts/check-hit.mjs bundle.json RECEIPT_ID IMAGE_ID OBJECT_ID STATE_ROOT',
    'knolo receipt cite bundle.json --pack pack.v5',
  ]);
  assert.match(text, /If any check fails[\s\S]+omit the portable citation/);
  assert.match(text, /knolo-verified-answer-v1[\s\S]+beneath the answer/);
  assert.match(text, /cannot establish the truth of the sentence/);
});

test('a non-first hit matches the bundle bytes and pin used by receipt cite', () => {
  const check = json(cli, 'receipt', 'verify', bundle, '--pack', pack);
  assert.equal(check.decision, 'allow');
  const match = json(helper, bundle, ...hit);
  const cite = json(cli, 'receipt', 'cite', bundle, '--pack', pack);
  assert.deepEqual(cite, { version: 'knolo-verified-answer-v1', ...match });
});

test('a replayable zero-hit receipt cannot support a citation', () => {
  const empty = 'examples/ci-receipt-verify/query.receipt.json';
  const check = json(
    cli,
    'receipt',
    'verify',
    empty,
    '--pack',
    'examples/glama/demo.v5'
  );
  assert.equal(check.ok, true);
  const { imageId } = JSON.parse(read(empty)).receipt;
  const result = run(
    helper,
    empty,
    check.receiptId,
    imageId,
    hit[2],
    check.stateRoot
  );
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
});

test('changing any one hit identifier suppresses the citation match', () => {
  const wrong = [
    'qr_' + '0'.repeat(24),
    'another-image',
    'sha256-' + '0'.repeat(64),
    'sha256-' + '1'.repeat(64),
  ];
  for (const [i, value] of wrong.entries()) {
    const result = run(helper, bundle, ...hit.with(i, value));
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
  }
});
