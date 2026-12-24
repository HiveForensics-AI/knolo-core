import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const demo = path.resolve(here, '../glama');
const pack = path.join(demo, 'demo.v5');
const pins = JSON.parse(await readFile(path.join(demo, 'pins.json'), 'utf8'));
const cli = path.resolve(here, '../../packages/cli/bin/knolo.mjs');
const pkg = path.join(here, 'node_modules/@modelcontextprotocol/inspector');
const manifest = JSON.parse(
  await readFile(path.join(pkg, 'package.json'), 'utf8')
);
assert.equal(
  manifest.version,
  '2.20.0',
  'Install Inspector as shown in the README'
);
const inspector = path.resolve(pkg, manifest.bin['mcp-inspector']);

const dir = await mkdtemp(path.join(tmpdir(), 'knolo inspector '));
const config = path.join(dir, 'knolo-mcp.json');
const catalog = path.join(dir, 'inspector.json');

function run(script, ...args) {
  return execFileSync(process.execPath, [script, ...args], {
    cwd: dir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30000,
    windowsHide: true,
  });
}

// Each invocation starts a new Inspector client and a new Knolo server.
function inspect(method, ...args) {
  const output = run(
    inspector,
    '--cli',
    '--format',
    'json',
    '--config',
    catalog,
    '--server',
    'knolo',
    '--method',
    method,
    ...args
  );
  const { result } = JSON.parse(output);
  assert.ok(result, `No result for ${method}`);
  return result;
}

function call(name, values = {}) {
  const args = Object.entries(values).flatMap(([key, value]) => [
    '--tool-arg',
    `${key}=${value}`,
  ]);
  const result = inspect('tools/call', '--tool-name', name, ...args);
  assert.ok(!result.isError, `${name} returned a tool error`);
  assert.ok(result.structuredContent, `${name} returned no structured content`);
  return result.structuredContent;
}

try {
  const imageId = 'refunds';
  await writeFile(
    config,
    JSON.stringify({
      agentId: 'mcp',
      auditDir: path.join(dir, 'audit'),
      maxExcerptBytes: 80,
      mounts: [
        {
          id: imageId,
          path: pack,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath: path.join(demo, 'policy.json'),
          agents: ['mcp'],
          principal: 'mcp:reader',
        },
      ],
    })
  );
  run(path.join(here, 'config.mjs'), config, catalog);

  const names = inspect('tools/list').tools.map((tool) => tool.name);
  for (const name of [
    'knolo_status',
    'knolo_verify',
    'knolo_search',
    'knolo_get',
  ]) {
    assert.ok(names.includes(name), `Missing tool ${name}`);
  }
  const [mount] = call('knolo_status').mounts;
  assert.ok(mount, 'Expected a visible Glama demo mount');
  assert.equal(mount.imageId, imageId);
  assert.equal(mount.status, 'ready');
  assert.equal(mount.stateRoot, pins.stateRoot);
  const [image] = call('knolo_verify', { imageId }).results;
  assert.equal(image.imageId, imageId);
  assert.equal(image.valid, true);
  assert.equal(image.byteSha256, pins.sha256);

  // The first 80 bytes cover the annual deadline but omit the monthly one.
  const search = call('knolo_search', { query: 'annual refunds' });
  assert.equal(search.hits.length, 1, 'Expected the refund policy');
  const [hit] = search.hits;
  assert.equal(hit.imageId, imageId);
  assert.equal(hit.stateRoot, pins.stateRoot);
  assert.equal(hit.receiptId, search.receipts[0].receiptId);
  assert.match(hit.receiptId, /^qr_/);
  assert.match(hit.excerpt, /within 30 days/);
  assert.doesNotMatch(hit.excerpt, /14 days/);

  const tail = call('knolo_get', {
    imageId: hit.imageId,
    stateRoot: hit.stateRoot,
    objectId: hit.objectId,
    start: hit.end,
  });
  assert.equal(tail.start, hit.end);
  assert.equal(tail.imageId, hit.imageId);
  assert.equal(tail.objectId, hit.objectId);
  assert.equal(tail.stateRoot, hit.stateRoot);
  assert.match(tail.content, /within 14 days/);
  const source = await readFile(path.join(demo, 'docs/refunds.md'), 'utf8');
  assert.equal(hit.excerpt + tail.content, source.replace(/\r\n/g, '\n'));

  // A receipt can also describe a miss. Replay the original hit by ID.
  const miss = call('knolo_search', { query: 'overnight' });
  assert.deepEqual(miss.hits, []);
  assert.match(miss.receipts[0].receiptId, /^qr_/);
  assert.notEqual(miss.receipts[0].receiptId, hit.receiptId);
  const bundle = path.join(dir, 'search.json');
  run(
    cli,
    'receipt',
    'export',
    hit.receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const replay = JSON.parse(
    run(cli, 'receipt', 'verify', bundle, '--pack', pack)
  );
  assert.equal(replay.ok, true);
  assert.equal(replay.redactedCaller, true);
  assert.equal(replay.receiptId, hit.receiptId);
  assert.equal(replay.byteSha256, pins.sha256);
  assert.equal(replay.stateRoot, pins.stateRoot);
  console.log(
    'Inspector read both deadlines across restarts and replayed the original search.'
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
