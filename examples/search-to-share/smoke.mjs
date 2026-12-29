// Offline search-to-share receipt example.
// Usage: node examples/search-to-share/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const demoDir = path.join(repoRoot, 'examples/glama');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const pins = JSON.parse(
  await readFile(path.join(demoDir, 'pins.json'), 'utf8')
);
const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-search-share-'));

function runReceipt(args, cwd) {
  return spawnSync(process.execPath, [cliBin, 'receipt', ...args], {
    cwd,
    encoding: 'utf8',
  });
}

try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const config = {
    agentId: 'search-to-share',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(demoDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(demoDir, 'policy.json'),
        agents: ['search-to-share'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);

  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { imageIds: ['glama-demo'], query: 'policy', limit: 3 },
    { agentId: 'search-to-share' }
  );
  assert.equal(search.receipts.length, 1, 'search must write one receipt');
  const receiptId = search.receipts[0].receiptId;
  assert.match(receiptId, /^qr_[a-f0-9]{24}$/);

  const bundlePath = path.join(tmpRoot, 'shared.receipt.json');
  const exported = runReceipt(
    ['export', receiptId, '--config', configPath, '--redact', '--out', bundlePath],
    repoRoot
  );
  assert.equal(
    exported.status,
    0,
    `redacted export failed: ${exported.stderr || exported.stdout}`
  );
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.deepEqual(bundle.redacted, { caller: true });
  assert.equal(bundle.receipt.caller, undefined);
  assert.equal(bundle.receipt.recordDigest, undefined);
  assert.equal(bundle.receipt.query, 'policy');

  const verified = runReceipt(
    ['verify', bundlePath, '--pack', path.join(demoDir, 'demo.v5')],
    repoRoot
  );
  assert.equal(
    verified.status,
    0,
    `redacted bundle must verify: ${verified.stderr || verified.stdout}`
  );
  const report = JSON.parse(verified.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.redactedCaller, true);

  // The query is proof-bearing data. Hiding or changing it must fail closed.
  for (const mutation of ['remove-query', 'replace-query']) {
    const tampered = structuredClone(bundle);
    if (mutation === 'remove-query') delete tampered.receipt.query;
    else tampered.receipt.query = 'private question';
    const tamperedPath = path.join(tmpRoot, `${mutation}.json`);
    await writeFile(tamperedPath, `${JSON.stringify(tampered, null, 2)}\n`);
    const failed = runReceipt(
      ['verify', tamperedPath, '--pack', path.join(demoDir, 'demo.v5')],
      repoRoot
    );
    assert.notEqual(
      failed.status,
      0,
      `${mutation} must fail closed during receipt verification`
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        receiptId,
        redactedCaller: true,
        queryRetained: true,
        verifiedOffline: true,
        queryTamperingFailedClosed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
