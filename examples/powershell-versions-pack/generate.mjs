// Regenerate examples/powershell-versions-pack/verification artifacts:
// search.receipt.json (redacted bundle), search.verify.json,
// verified-answer.json, and search.verify-tampered.json.
// Usage: node examples/powershell-versions-pack/generate.mjs
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const packDir = here;
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const pins = JSON.parse(
  await readFile(path.join(packDir, 'verification/pins.json'), 'utf8')
);
const imagePath = path.join(packDir, 'verification/skills.v5');
const imageRel = 'examples/powershell-versions-pack/verification/skills.v5';
const query = 'powershell version';
const tmpRoot = await mkdtemp(
  path.join(os.tmpdir(), 'knolo-powershell-versions-pack-gen-')
);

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

try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const config = {
    agentId: 'powershell-versions-pack',
    auditDir,
    mounts: [
      {
        id: 'skills',
        path: imagePath,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(packDir, 'verification/policy.json'),
        agents: ['powershell-versions-pack'],
        principal: 'box:reader',
      },
    ],
  };
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { imageIds: ['skills'], query, limit: 3 },
    { agentId: 'powershell-versions-pack' }
  );
  if (search.receipts.length !== 1)
    throw new Error(`Expected 1 receipt, got ${search.receipts.length}`);
  const receiptId = search.receipts[0].receiptId;

  const bundlePath = path.join(packDir, 'verification/search.receipt.json');
  await rm(bundlePath, { force: true });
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

  const verify = await runCli([
    'receipt',
    'verify',
    bundlePath,
    '--pack',
    imageRel,
  ]);
  await writeFile(
    path.join(packDir, 'verification/search.verify.json'),
    `${verify.stdout}\n`,
    'utf8'
  );

  const cited = await runCli([
    'receipt',
    'cite',
    bundlePath,
    '--pack',
    imageRel,
  ]);
  await writeFile(
    path.join(packDir, 'verification/verified-answer.json'),
    `${cited.stdout}\n`,
    'utf8'
  );

  // Tampered copy of the image rejects with a byte digest mismatch.
  const tamperedImage = path.join(tmpRoot, 'tampered.v5');
  const raw = await readFile(imagePath);
  raw[raw.length - 1] ^= 0x01;
  await writeFile(tamperedImage, raw);
  const tamperedBundle = path.join(tmpRoot, 'tampered.receipt.json');
  await writeFile(tamperedBundle, await readFile(bundlePath));
  const tamperedRun = await runCli(
    ['receipt', 'verify', tamperedBundle, '--pack', tamperedImage],
    { expectStatus: 1 }
  );
  await writeFile(
    path.join(packDir, 'verification/search.verify-tampered.json'),
    `${tamperedRun.stderr || tamperedRun.stdout}\n`,
    'utf8'
  );

  const bundle = JSON.parse(await readFile(bundlePath, 'utf8'));
  console.log(
    JSON.stringify(
      {
        ok: true,
        receiptId,
        query: bundle.receipt.query,
        hits: bundle.receipt.hitCount,
        stateRoot: pins.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
