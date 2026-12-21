import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  createKnowledgeImageV5,
  verifyKnoloReceiptBundleV1,
} from '../../packages/core/dist/index.js';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const execFileAsync = promisify(execFile);
const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const knoloCliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

const defaultPolicy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'walkthrough:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'walkthrough:reader',
      kind: 'chunk',
    },
  ],
};

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function runKnoloCli(args) {
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [knoloCliBin, ...args],
      { cwd: repoRoot }
    );
    return { ok: true, code: 0, stdout, stderr };
  } catch (error) {
    return {
      ok: false,
      code: typeof error.code === 'number' ? error.code : 1,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? error.message ?? '',
    };
  }
}

/**
 * Runs the full local search -> export -> --redact -> verify -> cite ->
 * fail-closed query-hiding walkthrough in an isolated temporary directory.
 */
export async function runReceiptRedactionWalkthrough() {
  const workDir = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-receipt-redaction-')
  );
  try {
    // 1. Build a small Apache-2.0 V5 Knowledge Image and pin its bytes + stateRoot.
    const image = createKnowledgeImageV5({
      actor: 'receipt-redaction-walkthrough',
      policy: defaultPolicy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Annual enterprise refunds require finance director sign-off within 14 calendar days.'
          ),
          meta: { path: 'policies/refunds.md' },
        },
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Security incident postmortems must be archived with immutable digests within 72 hours.'
          ),
          meta: { path: 'policies/incidents.md' },
        },
      ],
    });

    const imagePath = path.join(workDir, 'policies.knolo');
    const policyPath = path.join(workDir, 'policy.json');
    const auditDir = path.join(workDir, 'audit');
    const configPath = path.join(workDir, 'knolo-mcp.json');
    const byteSha256 = sha256Hex(image.bytes);

    await writeFile(imagePath, image.bytes);
    await writeFile(policyPath, JSON.stringify(defaultPolicy, null, 2));

    const mountConfig = {
      auditDir,
      mounts: [
        {
          id: 'policies',
          path: imagePath,
          sha256: byteSha256,
          stateRoot: image.stateRoot,
          policyPath,
          agents: ['analyst-agent'],
          principal: 'walkthrough:reader',
        },
      ],
    };
    await writeFile(configPath, JSON.stringify(mountConfig, null, 2));

    // 2. Run a local knolo_search via KnoloOpenClawService (records caller + qr_* receipt).
    const service = await KnoloOpenClawService.create(mountConfig);
    const searchResult = await service.search(
      { query: 'enterprise refunds', imageId: 'policies', limit: 4 },
      {
        agentId: 'analyst-agent',
        runId: 'internal-ticket-4821',
        sessionId: 'private-session-xyz',
      }
    );
    const receiptId =
      searchResult.receipts?.[0]?.receiptId ??
      searchResult.hits?.[0]?.receiptId;
    if (!receiptId || !receiptId.startsWith('qr_')) {
      throw new Error('Expected a qr_* query receipt id from knolo_search.');
    }

    // 3. Export both an unredacted bundle and a --redact shareable bundle via @knolo/cli.
    const unredactedPath = path.join(workDir, 'unredacted.receipt.json');
    const redactedPath = path.join(workDir, 'redacted.receipt.json');
    const packRef = 'example/refund-policies@1.0.0';

    const expFull = await runKnoloCli([
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--pack-ref',
      packRef,
      '--out',
      unredactedPath,
    ]);
    if (!expFull.ok) {
      throw new Error(`Unredacted export failed: ${expFull.stderr}`);
    }

    const expRedacted = await runKnoloCli([
      'receipt',
      'export',
      receiptId,
      '--config',
      configPath,
      '--pack-ref',
      packRef,
      '--redact',
      '--out',
      redactedPath,
    ]);
    if (!expRedacted.ok) {
      throw new Error(`Redacted export failed: ${expRedacted.stderr}`);
    }

    const unredactedBundle = JSON.parse(await readFile(unredactedPath, 'utf8'));
    const redactedBundle = JSON.parse(await readFile(redactedPath, 'utf8'));

    // 4. Verify & cite the redacted bundle via @knolo/cli (and confirm caller omitted, query retained).
    const verifyRedacted = await runKnoloCli([
      'receipt',
      'verify',
      redactedPath,
      '--pack',
      imagePath,
    ]);
    if (!verifyRedacted.ok) {
      throw new Error(`Redacted verify failed: ${verifyRedacted.stderr}`);
    }

    const citeRedacted = await runKnoloCli([
      'receipt',
      'cite',
      redactedPath,
      '--pack',
      imagePath,
    ]);
    if (!citeRedacted.ok) {
      throw new Error(`Redacted cite failed: ${citeRedacted.stderr}`);
    }

    // 5. Fail-closed checks: hiding or stripping the query MUST fail verification!
    const tamperCases = [];

    // 5a. Delete receipt.query completely
    const missingQueryBundle = structuredClone(redactedBundle);
    delete missingQueryBundle.receipt.query;
    const missingQueryPath = path.join(workDir, 'tamper-missing-query.json');
    await writeFile(
      missingQueryPath,
      JSON.stringify(missingQueryBundle, null, 2)
    );
    const missingQueryCli = await runKnoloCli([
      'receipt',
      'verify',
      missingQueryPath,
      '--pack',
      imagePath,
    ]);
    let missingQueryCoreError = null;
    try {
      verifyKnoloReceiptBundleV1(missingQueryBundle, image.bytes);
    } catch (err) {
      missingQueryCoreError = err instanceof Error ? err.message : String(err);
    }
    tamperCases.push({
      case: 'delete_query_field',
      cliRejected: !missingQueryCli.ok,
      coreRejected: missingQueryCoreError !== null,
      error: missingQueryCoreError,
    });

    // 5b. Overwrite receipt.query with a placeholder string while leaving queryResult intact
    const placeholderQueryBundle = structuredClone(redactedBundle);
    placeholderQueryBundle.receipt.query = '[REDACTED]';
    const placeholderPath = path.join(workDir, 'tamper-placeholder-query.json');
    await writeFile(
      placeholderPath,
      JSON.stringify(placeholderQueryBundle, null, 2)
    );
    const placeholderCli = await runKnoloCli([
      'receipt',
      'verify',
      placeholderPath,
      '--pack',
      imagePath,
    ]);
    let placeholderCoreError = null;
    try {
      verifyKnoloReceiptBundleV1(placeholderQueryBundle, image.bytes);
    } catch (err) {
      placeholderCoreError = err instanceof Error ? err.message : String(err);
    }
    tamperCases.push({
      case: 'replace_query_with_placeholder',
      cliRejected: !placeholderCli.ok,
      coreRejected: placeholderCoreError !== null,
      error: placeholderCoreError,
    });

    // 5c. Scrub search terms inside queryResult.plan
    const scrubbedPlanBundle = structuredClone(redactedBundle);
    if (scrubbedPlanBundle.receipt.queryResult?.plan?.terms) {
      scrubbedPlanBundle.receipt.queryResult.plan.terms = [];
    } else if (scrubbedPlanBundle.receipt.queryResult?.plan) {
      scrubbedPlanBundle.receipt.queryResult.plan.text = '';
    }
    const scrubbedPlanPath = path.join(workDir, 'tamper-scrubbed-plan.json');
    await writeFile(
      scrubbedPlanPath,
      JSON.stringify(scrubbedPlanBundle, null, 2)
    );
    const scrubbedPlanCli = await runKnoloCli([
      'receipt',
      'verify',
      scrubbedPlanPath,
      '--pack',
      imagePath,
    ]);
    let scrubbedPlanCoreError = null;
    try {
      verifyKnoloReceiptBundleV1(scrubbedPlanBundle, image.bytes);
    } catch (err) {
      scrubbedPlanCoreError = err instanceof Error ? err.message : String(err);
    }
    tamperCases.push({
      case: 'scrub_query_plan_terms',
      cliRejected: !scrubbedPlanCli.ok,
      coreRejected: scrubbedPlanCoreError !== null,
      error: scrubbedPlanCoreError,
    });

    return {
      receiptId,
      packPin: { byteSha256, stateRoot: image.stateRoot, reference: packRef },
      unredactedHasCaller: Object.hasOwn(unredactedBundle.receipt, 'caller'),
      unredactedHasRecordDigest: Object.hasOwn(
        unredactedBundle.receipt,
        'recordDigest'
      ),
      redactedFlag: redactedBundle.redacted,
      redactedHasCaller: Object.hasOwn(redactedBundle.receipt, 'caller'),
      redactedHasRecordDigest: Object.hasOwn(
        redactedBundle.receipt,
        'recordDigest'
      ),
      redactedQueryRetained: redactedBundle.receipt.query,
      verifyReport: JSON.parse(verifyRedacted.stdout),
      verifiedAnswer: JSON.parse(citeRedacted.stdout),
      tamperCases,
    };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const summary = await runReceiptRedactionWalkthrough();
  console.log(JSON.stringify(summary, null, 2));
}
