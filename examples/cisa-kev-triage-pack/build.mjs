// Rebuild the CISA KEV Incident Triage Knowledge Pack and export its pinned V5
// image plus deterministic redacted receipt verification fixtures.
// Usage: node examples/cisa-kev-triage-pack/build.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const publisher =
  process.env.KNOLO_PACK_PUBLISHER ||
  path.join(os.tmpdir(), 'knolo-pack-publisher-cisa-kev-triage');
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');

function run(bin, args, allowFailure = false) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher },
  });
  if (!allowFailure) {
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    if (result.status !== 0) {
      throw new Error(`${path.basename(bin)} ${args[0]} exited ${result.status}`);
    }
  }
  return result;
}

rmSync(path.join(publisher, '.knolo'), { recursive: true, force: true });
mkdirSync(managed, { recursive: true });
mkdirSync(exportDir, { recursive: true });

run(boxBin, [
  'init',
  '--config',
  configPath,
  '--skills',
  skills,
  '--managed-skills',
  managed,
  '--agent',
  'publisher',
  '--force',
]);
run(boxBin, ['build', '--config', configPath]);
run(boxBin, ['status', '--config', configPath]);
run(cliBin, ['verify', path.join(publisher, '.knolo/box/skills.v5')]);
run(boxBin, [
  'export',
  '--config',
  configPath,
  '--out',
  exportDir,
  '--license',
  'Apache-2.0',
]);

copyFileSync(
  path.join(publisher, '.knolo/box/pins.json'),
  path.join(exportDir, 'pins.json')
);
copyFileSync(
  path.join(publisher, '.knolo/box/policy.json'),
  path.join(exportDir, 'policy.json')
);

// Normalize export-report.json to keep relative paths deterministic across OSes.
const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const img of report.images ?? []) {
  if (img.path) img.path = `verification/${img.scope}.v5`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

// Generate deterministic redacted receipt bundle and verify/cite snapshots.
const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

const imagePath = path.join(exportDir, 'skills.v5');
const policyPath = path.join(exportDir, 'policy.json');
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
core.verifyKnowledgeImageV5(bytes);
const image = core.mountKnowledgeImageV5(bytes);
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

const expression = 'FROM chunk SEARCH "knownRansomwareCampaignUse" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
assert.ok(
  authorization.allowedHits.length > 0,
  'expected knownRansomwareCampaignUse hit'
);

const hit = authorization.allowedHits[0];
const receiptId = 'qr_2201c15a0000111122223333';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-15T00:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'secops-triage-demo', runId: 'cisa-kev-bod-22-01-check' },
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 2,
  queryResult,
  authorization,
  returned: [{ objectId: hit.objectId, start: 0, end: 160 }],
};
const rawReceipt = {
  ...receiptBody,
  recordDigest: core.digestDomain(
    'openclaw-query-receipt',
    core.canonicalCbor(receiptBody)
  ),
};

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-kev-build-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(
    path.join(auditDir, `${receiptId}.json`),
    `${JSON.stringify(rawReceipt, null, 2)}\n`
  );

  const tmpBundleOut = path.join(tmp, 'search.receipt.json');
  const bundleOut = path.join(exportDir, 'search.receipt.json');
  run(cliBin, [
    'receipt',
    'export',
    receiptId,
    '--audit-dir',
    auditDir,
    '--policy',
    policyPath,
    '--redact',
    '--out',
    tmpBundleOut,
  ]);
  copyFileSync(tmpBundleOut, bundleOut);

  const verified = run(cliBin, [
    'receipt',
    'verify',
    bundleOut,
    '--pack',
    imagePath,
  ]);
  const verifyReport = JSON.parse(verified.stdout);
  writeFileSync(
    path.join(exportDir, 'search.verify.json'),
    `${JSON.stringify(verifyReport, null, 2)}\n`
  );

  const cited = run(cliBin, [
    'receipt',
    'cite',
    bundleOut,
    '--pack',
    imagePath,
  ]);
  const citeReport = JSON.parse(cited.stdout);
  writeFileSync(
    path.join(exportDir, 'search.cite.json'),
    `${JSON.stringify(citeReport, null, 2)}\n`
  );

  const tamperedPath = path.join(tmp, 'tampered.receipt.json');
  const tamperedBundle = JSON.parse(readFileSync(bundleOut, 'utf8'));
  tamperedBundle.receipt.queryResult.plan.terms = ['nonexistentterm'];
  writeFileSync(tamperedPath, `${JSON.stringify(tamperedBundle, null, 2)}\n`);
  const tampered = run(
    cliBin,
    ['receipt', 'verify', tamperedPath, '--pack', imagePath],
    true
  );
  assert.notEqual(tampered.status, 0, 'tampered receipt must fail verify');
  writeFileSync(
    path.join(exportDir, 'search.verify-tampered.json'),
    `${JSON.stringify(
      {
        ok: false,
        exitCode: tampered.status,
        error: (tampered.stderr || '').trim(),
      },
      null,
      2
    )}\n`
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(
  JSON.stringify(
    {
      exported: 'verification/skills.v5',
      bytes: bytes.length,
      byteSha256,
      stateRoot: image.stateRoot,
    },
    null,
    2
  )
);
