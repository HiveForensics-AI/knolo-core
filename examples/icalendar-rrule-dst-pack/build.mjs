// Rebuild the RFC 5545 iCalendar RRULE & DST Recurrence Traps Pack, export the
// pinned V5 image, and write the committed redacted receipt bundle.
// Usage: node examples/icalendar-rrule-dst-pack/build.mjs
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
const customPublisher = Boolean(process.env.KNOLO_PACK_PUBLISHER);
const publisher =
  process.env.KNOLO_PACK_PUBLISHER ||
  path.join(os.tmpdir(), 'knolo-pack-publisher-icalendar-rrule-dst');
const configPath = path.join(publisher, 'box.config.json');
const managed = path.join(publisher, 'managed-skills');
const skills = path.join(here, 'skills');
const exportDir = path.join(here, 'verification');

function run(bin, args) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HOME: publisher, USERPROFILE: publisher },
  });
  process.stdout.write(result.stdout || '');
  process.stderr.write(result.stderr || '');
  if (result.status !== 0) {
    const detail = result.error ? ` (${result.error.message})` : '';
    throw new Error(
      `${path.basename(bin)} ${args[0]} exited ${result.status}${detail}`
    );
  }
  return result.stdout;
}

if (!customPublisher) {
  rmSync(path.join(publisher, '.knolo'), { recursive: true, force: true });
}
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

// Normalize pins.json and export-report.json so no host temp paths are recorded.
const rawPins = JSON.parse(
  readFileSync(path.join(publisher, '.knolo/box/pins.json'), 'utf8')
);
const pins = {
  version: rawPins.version,
  scopes: {
    skills: {
      sha256: rawPins.scopes.skills.sha256,
      stateRoot: rawPins.scopes.skills.stateRoot,
    },
  },
};
writeFileSync(
  path.join(exportDir, 'pins.json'),
  `${JSON.stringify(pins, null, 2)}\n`
);

copyFileSync(
  path.join(publisher, '.knolo/box/policy.json'),
  path.join(exportDir, 'policy.json')
);

const reportPath = path.join(exportDir, 'export-report.json');
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
for (const img of report.images ?? []) {
  if (img.path) img.path = `verification/${img.scope}.v5`;
}
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);

// Export a deterministic, caller-redacted portable receipt bundle for the pack.
const core = await import(
  pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
);
const imagePath = path.join(exportDir, 'skills.v5');
const policyPath = path.join(exportDir, 'policy.json');
const bytes = readFileSync(imagePath);
const byteSha256 = createHash('sha256').update(bytes).digest('hex');
const image = core.mountKnowledgeImageV5(bytes);
const policy = JSON.parse(readFileSync(policyPath, 'utf8'));

const expression = 'FROM chunk SEARCH "WKST" LIMIT 5';
const queryResult = core.queryKnowledgeImageV5(image, expression);
const authorization = core.evaluateKnowledgeQueryPolicyV5(
  image,
  queryResult,
  policy,
  'box:reader',
  'query'
);
if (authorization.allowedHits.length < 1) {
  throw new Error('Expected at least one authorized hit for WKST query.');
}

const hit = authorization.allowedHits[0];
const hitObject = image.objects.find(
  (candidate) => candidate.id === hit.objectId
);
if (!hitObject) {
  throw new Error(`Missing hit object ${hit.objectId} in exported image.`);
}
const receiptId = 'qr_5545a1b2c3d4e5f60718293a';
const receiptBody = {
  version: 'openclaw-knolo-query-v1',
  receiptId,
  createdAt: '2026-12-26T00:00:00.000Z',
  imageId: 'skills',
  byteSha256,
  stateRoot: image.stateRoot,
  caller: { agentId: 'ical-auditor', runId: 'rfc5545-pack-build' },
  query: expression,
  match: 'all',
  hitCount: authorization.allowedHits.length,
  durationMs: 2,
  queryResult,
  authorization,
  returned: [
    {
      objectId: hit.objectId,
      start: 0,
      end: Math.min(180, hitObject.bytes.length),
    },
  ],
};
const rawReceipt = {
  ...receiptBody,
  recordDigest: core.digestDomain(
    'openclaw-query-receipt',
    core.canonicalCbor(receiptBody)
  ),
};

const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-ical-receipt-'));
try {
  const auditDir = path.join(tmp, 'audit');
  mkdirSync(auditDir, { recursive: true });
  writeFileSync(
    path.join(auditDir, `${receiptId}.json`),
    `${JSON.stringify(rawReceipt, null, 2)}\n`
  );
  const receiptOut = path.join(exportDir, 'search.receipt.json');
  rmSync(receiptOut, { force: true });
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
    receiptOut,
  ]);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\nExported: ${imagePath}`);
console.log(`SHA-256:   ${byteSha256}`);
console.log(`stateRoot: ${image.stateRoot}`);
