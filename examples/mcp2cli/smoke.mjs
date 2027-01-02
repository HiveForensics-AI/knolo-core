// A fresh mcp2cli process discovers and invokes each command over local stdio.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const demo = join(repo, 'examples/glama');
const pins = JSON.parse(await readFile(join(demo, 'pins.json'), 'utf8'));
const source = await readFile(join(demo, 'docs/refunds.md'));
const query = 'monthly plans';
const imageId = 'glama-demo';
const modern = '2026-07-28';
const temp = await mkdtemp(join(tmpdir(), 'knolo mcp2cli '));
const auditDir = join(temp, 'audit');
const config = join(temp, 'mount.json');

function cli(protocol, args, expectedExit = 0) {
  const proc = spawnSync(
    'mcp2cli',
    [
      '--mcp-stdio',
      'node packages/mcp/bin/knolo-mcp.mjs',
      '--env',
      'KNOLO_MCP_CONFIG=' + config,
      '--json',
      '--refresh',
      '--protocol',
      protocol,
      ...args,
    ],
    {
      cwd: repo,
      timeout: 30000,
      encoding: 'utf8',
      windowsHide: true,
      env: {
        ...process.env,
        MCP2CLI_CACHE_DIR: join(temp, 'cache'),
        MCP2CLI_CONFIG_DIR: join(temp, 'client'),
      },
    }
  );
  if (proc.error) throw proc.error;
  assert.equal(
    proc.status,
    expectedExit,
    [protocol, args[0], proc.stderr, proc.stdout].join(' ')
  );
  return JSON.parse(proc.stdout);
}

function call(protocol, ...args) {
  const result = cli(protocol, args);
  assert.equal(result.isError, false);
  if (protocol === modern) assert.equal(result.resultType, 'complete');
  assert.deepEqual(
    JSON.parse(result.content[0].text),
    result.structuredContent
  );
  return result.structuredContent;
}

async function handoff(from, to) {
  const tools = cli(from, ['--list', '--compact']);
  for (const tool of [
    'knolo-search',
    'knolo-get',
    'knolo-status',
    'knolo-verify',
  ]) {
    assert.ok(tools.includes(tool), 'mcp2cli did not expose ' + tool);
  }
  const { mounts } = call(from, 'knolo-status');
  assert.equal(mounts[0].imageId, imageId);
  assert.equal(mounts[0].status, 'ready');
  assert.equal(mounts[0].stateRoot, pins.stateRoot);
  const { results } = call(from, 'knolo-verify', '--image-id', imageId);
  assert.equal(results[0].imageId, imageId);
  assert.equal(results[0].valid, true);
  assert.equal(results[0].byteSha256, pins.sha256);
  assert.equal(results[0].stateRoot, pins.stateRoot);

  const { hits } = call(
    from,
    'knolo-search',
    '--image-ids',
    JSON.stringify([imageId]),
    '--query',
    query,
    '--limit',
    '1'
  );
  assert.equal(hits.length, 1);
  const hit = hits[0];
  assert.equal(hit.match, 'all');
  assert.equal(hit.imageId, imageId);
  assert.equal(hit.stateRoot, pins.stateRoot);
  assert.equal(hit.start, 0);
  assert.equal(hit.end, 66);
  assert.equal(Buffer.byteLength(hit.excerpt), hit.end);
  assert.match(hit.excerpt, /30 days/);
  assert.doesNotMatch(hit.excerpt, /monthly/i);

  assert.match(hit.receiptId, /^qr_[0-9a-f]{24}$/);
  const receipt = JSON.parse(
    await readFile(join(auditDir, hit.receiptId + '.json'), 'utf8')
  );
  assert.equal(receipt.imageId, hit.imageId);
  assert.equal(receipt.query, query);
  assert.equal(receipt.receiptId, hit.receiptId);
  assert.equal(receipt.byteSha256, pins.sha256);
  assert.equal(receipt.stateRoot, hit.stateRoot);
  assert.equal(receipt.queryResult.resultRoot, hit.resultRoot);
  assert.equal(receipt.queryResult.hits[0].objectId, hit.objectId);

  // Resume the same object in a fresh process, without rerunning the search.
  const get = (root) => [
    'knolo-get',
    '--image-id',
    hit.imageId,
    '--object-id',
    hit.objectId,
    '--state-root',
    root,
    '--start',
    String(hit.end),
  ];
  const page = call(to, ...get(hit.stateRoot));
  assert.equal(page.imageId, hit.imageId);
  assert.equal(page.stateRoot, hit.stateRoot);
  assert.equal(page.objectId, hit.objectId);
  assert.equal(page.start, hit.end);
  assert.equal(page.end, source.length);
  assert.deepEqual(Buffer.from(hit.excerpt + page.content), source);
  const days = /Monthly plans are available within (\d+) days\./.exec(
    page.content
  )?.[1];
  assert.equal(days, '14');

  // A missing executable or CLI parse error cannot pass this negative control.
  const wrongRoot = 'sha256-' + '0'.repeat(64);
  const rejected = cli(to, get(wrongRoot), 1);
  assert.equal(rejected.isError, true);
  assert.match(rejected.content[0].text, /^STATE_ROOT_MISMATCH:/);
  return {
    from,
    to,
    monthlyDays: Number(days),
    cursor: hit.end,
    bytes: page.end,
    receiptId: hit.receiptId,
    wrongRootRejected: true,
  };
}

try {
  await mkdir(auditDir);
  await writeFile(
    config,
    JSON.stringify({
      agentId: 'mcp2cli',
      auditDir,
      maxExcerptBytes: 66,
      mounts: [
        {
          id: imageId,
          path: join(demo, 'demo.v5'),
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: join(demo, 'policy.json'),
          agents: ['mcp2cli'],
          principal: 'mcp:reader',
        },
      ],
    })
  );
  const forward = await handoff('legacy', modern);
  const reverse = await handoff(modern, 'legacy');
  console.log(
    JSON.stringify(
      { ok: true, host: 'mcp2cli', query, forward, reverse },
      null,
      2
    )
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}
