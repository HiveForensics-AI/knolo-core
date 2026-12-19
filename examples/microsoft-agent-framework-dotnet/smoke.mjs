import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const dotnet = process.env.KNOLO_DOTNET_COMMAND || 'dotnet';
const assembly = path.join(here, 'bin/Release/net10.0/Knolo.Agent.dll');
const root = await mkdtemp(path.join(tmpdir(), 'knolo-dotnet-agent-'));
const marker = 'PRIVATE_CONTEXT_MUST_NOT_REACH_MODEL';
const expected =
  'Operations restart approval requires an approved change ticket and an assigned incident owner.';

after(async () => {
  assert.equal(path.dirname(path.resolve(root)), path.resolve(tmpdir()));
  assert.ok(path.basename(root).startsWith('knolo-dotnet-agent-'));
  await rm(root, { recursive: true, force: true });
});

async function run(
  name,
  { scenario = 'allow', query = 'restart approval', proxy } = {}
) {
  const dir = path.join(root, name);
  await execute(
    process.execPath,
    [path.join(here, 'prepare-fixture.mjs'), dir],
    { timeout: 30_000 }
  );
  const env = {
    ...process.env,
    DOTNET_CLI_TELEMETRY_OPTOUT: '1',
    DOTNET_NOLOGO: '1',
  };
  for (const key of Object.keys(env))
    if (key.startsWith('KNOLO_')) delete env[key];
  env.NODE_OPTIONS = `--require "${path.join(here, 'test/offline.cjs').replaceAll('\\', '/')}"`;
  if (proxy) env.KNOLO_DOTNET_TEST_PROXY = proxy;
  const receipts = path.join(dir, 'receipts');
  const args = [
    assembly,
    '--config',
    path.join(dir, scenario, 'knolo-mcp.json'),
    '--repo',
    repo,
    '--node',
    process.execPath,
    '--receipts',
    receipts,
    '--query',
    query,
  ];
  if (proxy) args.push('--server', path.join(here, 'test/proxy.mjs'));
  const { stdout } = await execute(dotnet, args, {
    cwd: repo,
    env,
    timeout: 150_000,
    maxBuffer: 1024 * 1024,
  });
  const result = JSON.parse(stdout);
  assert.equal(result.framework, 'Microsoft.Agents.AI');
  assert.equal(result.provider, 'scripted');
  assert.equal(
    result.providerCalls,
    2,
    'The framework must call the function and return its result to the provider.'
  );
  assert.ok(
    !stdout.includes(marker),
    'Restricted or injected text reached the model result.'
  );
  return { result, receipts, dir };
}

test('native Agent Framework loop returns an allowed quote and a real replayed citation', async () => {
  const { result, receipts, dir } = await run('verified');
  assert.equal(result.evidence.status, 'verified');
  assert.equal(result.answer, expected);
  assert.equal(result.evidence.quotes[0].text, expected);
  assert.equal(result.evidence.citation.version, 'knolo-verified-answer-v1');
  const [folder] = await readdir(receipts);
  const bundlePath = path.join(receipts, folder, 'receipt.bundle.json');
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.deepEqual(bundle.redacted, { caller: true });
  assert.equal(bundle.receipt.caller, undefined);
  const { stdout } = await execute(
    process.execPath,
    [
      path.join(repo, 'packages/cli/bin/knolo.mjs'),
      'receipt',
      'verify',
      bundlePath,
      '--pack',
      path.join(dir, 'allow/operations.v5'),
    ],
    { timeout: 30_000 }
  );
  const report = JSON.parse(stdout);
  assert.equal(report.ok, true);
  assert.equal(report.integrity, 'record-and-replay');
  assert.equal(report.decision, 'allow');
});

for (const [name, options, reason] of [
  ['denied policy', { scenario: 'deny' }, 'MCP_REJECTED'],
  [
    'partially authorized replay',
    { query: 'operations', proxy: 'partial-authorization' },
    'POLICY_NOT_ALLOW',
  ],
  ['audit storage failure', { scenario: 'audit-blocked' }, 'MCP_REJECTED'],
  ['no matching content', { query: 'zzqnonexistent' }, 'NO_MATCH'],
  [
    'partial lexical match',
    { query: 'restart approval zzqnonexistent' },
    'MATCH_NOT_ALL',
  ],
  ['blank query', { query: '   ' }, 'INVALID_QUERY'],
  [
    'valid receipt for another query',
    { proxy: 'query-substitution' },
    'SUBJECT_MISMATCH',
  ],
  ['changed receipt', { proxy: 'receipt-tampering' }, 'RECEIPT_REJECTED'],
  [
    'changed image after search',
    { proxy: 'image-tampering' },
    'RECEIPT_REJECTED',
  ],
  [
    'unrelated result object',
    { proxy: 'unrelated-object' },
    'SUBJECT_MISMATCH',
  ],
  ['stale result root', { proxy: 'stale-root' }, 'SUBJECT_MISMATCH'],
  ['wrong receipt ID', { proxy: 'wrong-receipt' }, 'SUBJECT_MISMATCH'],
  [
    'same-length altered object text',
    { proxy: 'poisoned-get' },
    'SUBJECT_MISMATCH',
  ],
  [
    'malformed result range',
    { proxy: 'malformed-range' },
    'EVIDENCE_UNAVAILABLE',
  ],
  [
    'error flag with otherwise valid content',
    { proxy: 'error-flag' },
    'MCP_REJECTED',
  ],
]) {
  test(`withholds evidence for ${name}`, async () => {
    const { result, receipts, dir } = await run(
      name.replaceAll(' ', '-'),
      options
    );
    assert.equal(result.evidence.status, 'unavailable');
    assert.equal(result.evidence.reason, reason);
    assert.deepEqual(result.evidence.quotes, []);
    assert.equal(result.evidence.citation, null);
    assert.equal(result.evidence.receiptId, null);
    assert.ok(!result.answer.includes(expected));
    if (reason === 'POLICY_NOT_ALLOW') {
      const [folder] = await readdir(receipts);
      const { stdout } = await execute(
        process.execPath,
        [
          path.join(repo, 'packages/cli/bin/knolo.mjs'),
          'receipt',
          'verify',
          path.join(receipts, folder, 'receipt.bundle.json'),
          '--pack',
          path.join(dir, 'allow/operations.v5'),
        ],
        { timeout: 30_000 }
      );
      const report = JSON.parse(stdout);
      assert.equal(report.ok, true);
      assert.equal(report.decision, 'partial');
    }
  });
}

test('ignores poisoned search excerpts and reads the authorized object instead', async () => {
  const { result } = await run('poisoned-excerpt', {
    proxy: 'poisoned-excerpt',
  });
  assert.equal(result.evidence.status, 'verified');
  assert.equal(result.answer, expected);
});

test('binds the normalized query without rejecting whitespace and Unicode normalization', async () => {
  const { result } = await run('normalized-query', {
    query: '  ｒｅｓｔａｒｔ   approval  ',
  });
  assert.equal(result.evidence.status, 'verified');
  assert.equal(result.answer, expected);
});

test('rejects a wrong image pin before exposing any agent tools', async () => {
  await assert.rejects(run('bad-pin', { scenario: 'bad-pin' }), (error) => {
    assert.equal(error.code, 1);
    assert.ok(!error.stdout.includes(expected));
    assert.ok(!error.stdout.includes(marker));
    return true;
  });
});
