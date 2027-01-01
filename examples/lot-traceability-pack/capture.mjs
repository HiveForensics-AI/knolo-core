// Produce a redacted portable receipt for each query using the real MCP server.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { traceLot } from './trace.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const directory = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(here, 'verification');
// An optional separately installed published toolchain can capture one
// backwards-compatible receipt without changing the six staging receipts.
const published = process.argv[3] ? path.resolve(process.argv[3]) : null;
const packageRoot = published
  ? path.join(published, 'node_modules/@knolo')
  : path.join(root, 'packages');
if (published) {
  for (const [name, version] of Object.entries({
    cli: '6.2.11',
    mcp: '0.2.4',
    tools: '0.2.2',
    core: '6.2.4',
  })) {
    const pkg = JSON.parse(
      await readFile(path.join(packageRoot, name, 'package.json'), 'utf8')
    );
    assert.equal(pkg.version, version, `Expected @knolo/${name}@${version}`);
  }
}
const temp = await mkdtemp(path.join(tmpdir(), 'knolo-lot-capture-'));
const config = path.join(temp, 'mount.json');
const cli = path.join(packageRoot, 'cli/bin/knolo.mjs');
let child;
let lines;
let closed;

try {
  const report = JSON.parse(
    await readFile(path.join(directory, 'export-report.json'), 'utf8')
  );
  const pin = report.images.find((image) => image.scope === 'skills');
  await writeFile(
    config,
    JSON.stringify({
      agentId: 'lot-reader',
      auditDir: path.join(temp, 'audit'),
      mounts: [
        {
          id: 'lot-ledger',
          path: path.join(directory, 'skills.v5'),
          sha256: pin.sha256,
          stateRoot: pin.stateRoot,
          policyPath: path.join(directory, 'policy.json'),
          agents: ['lot-reader'],
          principal: 'box:reader',
        },
      ],
    })
  );
  child = spawn(
    process.execPath,
    [path.join(packageRoot, 'mcp/bin/knolo-mcp.mjs'), '--config', config],
    {
      cwd: root,
      stdio: ['pipe', 'pipe', 'inherit'],
      signal: AbortSignal.timeout(60_000),
    }
  );
  closed = new Promise((resolve) => child.once('close', resolve));
  const failed = new Promise((_, reject) => child.once('error', reject));
  lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const reader = lines[Symbol.asyncIterator]();
  let id = 0;
  async function request(method, params) {
    const requestId = ++id;
    child.stdin.write(
      JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }) + '\n'
    );
    for (;;) {
      const { value, done } = await Promise.race([reader.next(), failed]);
      if (done) throw new Error('MCP exited before responding');
      const response = JSON.parse(value);
      if (response.id !== requestId) continue;
      assert.ok(!response.error, JSON.stringify(response.error));
      return response.result;
    }
  }
  await request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'lot-traceability-example', version: '1.0.0' },
  });
  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) +
      '\n'
  );
  async function lookup(query) {
    const tool = await request('tools/call', {
      name: 'knolo_search',
      arguments: { query, limit: 8, imageIds: ['lot-ledger'] },
    });
    assert.ok(!tool.isError, JSON.stringify(tool));
    const result =
      tool.structuredContent ??
      JSON.parse(tool.content.find((part) => part.type === 'text').text);
    assert.equal(result.receipts.length, 1);
    assert.ok(
      result.hits.length < 8,
      'Search bound reached: refuse incomplete join'
    );
    const bundle = path.join(
      directory,
      query + (published ? '.cli-6.2.11' : '') + '.receipt.json'
    );
    await rm(bundle, { force: true });
    execFileSync(
      process.execPath,
      [
        cli,
        'receipt',
        'export',
        result.receipts[0].receiptId,
        '--config',
        config,
        '--redact',
        '--out',
        bundle,
      ],
      { cwd: root }
    );
    if (published) {
      const imagePath = path.join(directory, 'skills.v5');
      function run(command) {
        return JSON.parse(
          execFileSync(
            process.execPath,
            [cli, 'receipt', command, bundle, '--pack', imagePath],
            { cwd: root, encoding: 'utf8' }
          )
        );
      }
      const verified = run('verify');
      const cited = run('cite');
      assert.equal(verified.ok, true);
      assert.equal(verified.redactedCaller, true);
      assert.equal(verified.stateRoot, pin.stateRoot);
      assert.equal(cited.pack.byteSha256, pin.sha256);
      await writeFile(
        path.join(directory, 'cli-6.2.11.review.json'),
        JSON.stringify({ verify: verified, cite: cited }, null, 2) + '\n'
      );
    }
    return result.hits.map((hit) => hit.excerpt);
  }
  if (published) {
    // Only the first lookup is needed to demonstrate the published challenge CLI.
    await lookup('LOTNOVA17');
  } else
    console.log(
      JSON.stringify(
        [
          await traceLot('LOTNOVA17', lookup),
          await traceLot('LOTNOVA170', lookup),
          await traceLot('LOTUNKNOWN99', lookup),
        ],
        null,
        2
      )
    );
} finally {
  lines?.close();
  if (child && child.exitCode === null && child.signalCode === null)
    child.kill();
  await closed;
  await rm(temp, { recursive: true, force: true });
}
