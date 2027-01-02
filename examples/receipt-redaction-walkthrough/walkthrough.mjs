// Offline walkthrough: local knolo_search -> knolo receipt export --redact ->
// knolo receipt verify -> fail-closed check when attempting to hide the query.
// Usage: node --test examples/receipt-redaction-walkthrough/walkthrough.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const imagePath = path.join(glamaDir, 'demo.v5');
const policyPath = path.join(glamaDir, 'policy.json');
const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });

async function readJsonUtf8Fatal(filePath) {
  const bytes = await readFile(filePath);
  return JSON.parse(utf8FatalDecoder.decode(bytes));
}

test('search-to-share receipt redaction walkthrough verifies redacted bundle and fails closed on hidden query', async () => {
  const pins = await readJsonUtf8Fatal(path.join(glamaDir, 'pins.json'));
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-receipt-redaction-')
  );

  try {
    const auditDir = path.join(tmpRoot, 'audit');
    await mkdir(auditDir, { recursive: true });
    const configPath = path.join(tmpRoot, 'knolo-mcp.json');
    const config = {
      agentId: 'walkthrough-agent',
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: imagePath,
          sha256: pins.sha256,
          stateRoot: pins.stateRoot,
          policyPath,
          agents: ['walkthrough-agent'],
          principal: 'mcp:reader',
        },
      ],
    };
    await writeFile(
      configPath,
      `${JSON.stringify(config, null, 2)}
`,
      'utf8'
    );

    // 1. Run a local knolo_search with caller metadata (agentId, runId, sessionId).
    const service = await KnoloOpenClawService.create(config);
    const search = await service.search(
      { imageIds: ['glama-demo'], query: 'policy', limit: 3 },
      {
        agentId: 'walkthrough-agent',
        runId: 'run-local-private-1',
        sessionId: 'session-local-private-1',
      }
    );
    assert.equal(search.receipts.length, 1, 'expected one search receipt');
    const receiptId = search.receipts[0].receiptId;

    // Confirm raw local audit receipt includes caller metadata before redaction.
    const rawReceipt = await readJsonUtf8Fatal(
      path.join(auditDir, `${receiptId}.json`)
    );
    assert.equal(rawReceipt.caller?.agentId, 'walkthrough-agent');
    assert.equal(rawReceipt.caller?.sessionId, 'session-local-private-1');
    assert.equal(rawReceipt.query, 'policy');

    // 2. Export a shareable portable bundle with --redact.
    const bundlePath = path.join(tmpRoot, 'shareable.receipt.json');
    const exported = spawnSync(
      process.execPath,
      [
        cliBin,
        'receipt',
        'export',
        receiptId,
        '--config',
        configPath,
        '--redact',
        '--out',
        bundlePath,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(
      exported.status,
      0,
      `export --redact failed: ${exported.stderr || exported.stdout}`
    );

    const bundle = await readJsonUtf8Fatal(bundlePath);
    assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
    assert.deepEqual(bundle.redacted, { caller: true });
    assert.equal(
      bundle.receipt.caller,
      undefined,
      '--redact must omit caller metadata'
    );
    assert.equal(
      bundle.receipt.query,
      'policy',
      '--redact retains the query text because replay depends on it'
    );

    // 3. Verify the redacted bundle against the pinned V5 image offline.
    const verified = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', bundlePath, '--pack', imagePath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.equal(
      verified.status,
      0,
      `verify failed: ${verified.stderr || verified.stdout}`
    );
    const report = JSON.parse(verified.stdout);
    assert.equal(report.ok, true);

    // 4. Fail-closed check: trying to hide/scrub the query breaks verification.
    const hiddenQuery = structuredClone(bundle);
    hiddenQuery.receipt.query = '[REDACTED]';
    const hiddenQueryPath = path.join(tmpRoot, 'hidden-query.receipt.json');
    await writeFile(
      hiddenQueryPath,
      `${JSON.stringify(hiddenQuery, null, 2)}
`,
      'utf8'
    );
    const hiddenCheck = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', hiddenQueryPath, '--pack', imagePath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      hiddenCheck.status,
      0,
      'editing receipt.query must fail closed'
    );

    // Also check hiding the query plan terms fails closed.
    const hiddenPlan = structuredClone(bundle);
    hiddenPlan.receipt.queryResult.plan.textQuery.terms = [];
    const hiddenPlanPath = path.join(tmpRoot, 'hidden-plan.receipt.json');
    await writeFile(
      hiddenPlanPath,
      `${JSON.stringify(hiddenPlan, null, 2)}
`,
      'utf8'
    );
    const hiddenPlanCheck = spawnSync(
      process.execPath,
      [cliBin, 'receipt', 'verify', hiddenPlanPath, '--pack', imagePath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(
      hiddenPlanCheck.status,
      0,
      'clearing queryResult.plan.textQuery.terms must fail closed'
    );
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});

test('fatal UTF-8 pin decoding rejects malformed UTF-8 bytes instead of substituting replacement characters', async () => {
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-receipt-redaction-utf8-')
  );
  try {
    const badPinsPath = path.join(tmpRoot, 'pins.json');
    await writeFile(
      badPinsPath,
      Uint8Array.from([0x7b, 0x22, 0xff, 0x22, 0x7d])
    );
    await assert.rejects(() => readJsonUtf8Fatal(badPinsPath), TypeError);
  } finally {
    await rm(tmpRoot, { recursive: true, force: true });
  }
});
