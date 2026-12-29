// Search-to-share receipt walkthrough with redaction.
// Runs a local knolo_search, exports the query receipt with --redact, verifies
// the redacted bundle, and shows that hiding the query fails closed.
// Usage: node examples/search-redact-receipt/walkthrough.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const glamaDir = path.join(repoRoot, 'examples/glama');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const imageRel = 'examples/glama/demo.v5';

const pins = JSON.parse(
  await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
);
const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-search-redact-'));

async function runCli(args, { expectStatus = 0 } = {}) {
  const proc = spawnSync(process.execPath, [cliBin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (expectStatus !== null && proc.status !== expectStatus) {
    throw new Error(
      `knolo ${args.join(' ')} exited ${proc.status} (expected ${expectStatus}): ${proc.stderr || proc.stdout}`
    );
  }
  return proc;
}

function summarizeReceipt(receipt, label) {
  console.log(`  ${label}:`);
  console.log(`    caller: ${JSON.stringify(receipt.caller ?? null)}`);
  console.log(`    query:  ${JSON.stringify(receipt.query)}`);
}

try {
  // 1. Run a local knolo_search. The service writes an audit record with the
  //    caller and the query text before returning hits.
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const config = {
    agentId: 'search-redact-demo',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(glamaDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(glamaDir, 'policy.json'),
        agents: ['search-redact-demo'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { imageIds: ['glama-demo'], query: 'policy', limit: 3 },
    { agentId: 'search-redact-demo' }
  );
  assert.equal(search.receipts.length, 1);
  const receiptId = search.receipts[0].receiptId;
  const auditRecord = JSON.parse(
    await readFile(path.join(auditDir, `${receiptId}.json`), 'utf8')
  );

  // 2. Export the query receipt with --redact. The bundle omits the caller and
  //    the record digest, but the query text stays: the plan is part of the
  //    proof.
  const bundlePath = path.join(tmpRoot, 'shared.receipt.json');
  await runCli([
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--redact',
    '--out',
    bundlePath,
  ]);
  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  assert.equal(bundle.version, 'knolo-receipt-bundle-v1');
  assert.deepEqual(bundle.redacted, { caller: true });
  assert.equal(bundle.receipt.caller, undefined);
  assert.equal(bundle.receipt.recordDigest, undefined);
  assert.equal(bundle.receipt.query, auditRecord.query);

  console.log('search-to-share walkthrough');
  console.log(`receiptId: ${receiptId}`);
  summarizeReceipt(auditRecord, 'audit record (local)');
  summarizeReceipt(bundle.receipt, 'redacted bundle (shareable)');

  // 3. Verify the redacted bundle against the pinned image.
  const verify = await runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    imageRel,
  ]);
  const report = JSON.parse(verify.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.redactedCaller, true);
  console.log('verify: passed (caller redacted, record-and-replay integrity)');

  // 4. Hiding the query fails closed. The replayed plan still contains the
  //    original search terms, and verify compares the query text against
  //    that plan.
  const emptied = structuredClone(bundle);
  emptied.receipt.query = '';
  const emptiedPath = path.join(tmpRoot, 'emptied.receipt.json');
  await writeFile(emptiedPath, `${JSON.stringify(emptied, null, 2)}\n`, 'utf8');
  const emptiedRun = await runCli(
    ['receipt', 'verify', emptiedPath, '--pack', imageRel],
    { expectStatus: 1 }
  );
  assert.match(emptiedRun.stderr, /missing the query text/);

  const rewritten = structuredClone(bundle);
  rewritten.receipt.query = 'what does this pack cover';
  const rewrittenPath = path.join(tmpRoot, 'rewritten.receipt.json');
  await writeFile(
    rewrittenPath,
    `${JSON.stringify(rewritten, null, 2)}\n`,
    'utf8'
  );
  const rewrittenRun = await runCli(
    ['receipt', 'verify', rewrittenPath, '--pack', imageRel],
    { expectStatus: 1 }
  );
  assert.match(rewrittenRun.stderr, /query text does not match its plan/);

  console.log('hide the query: failed closed for both attempts');
  console.log('  emptied query:  missing the query text');
  console.log('  rewritten query: query text does not match its plan');
  console.log(
    'The query text stays in a redacted bundle. If the question is private, do not share the receipt.'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        receiptId,
        redactedCaller: true,
        verifyPassed: true,
        emptiedQueryFailed: true,
        rewrittenQueryFailed: true,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
