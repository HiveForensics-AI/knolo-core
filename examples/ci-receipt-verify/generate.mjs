// Regenerate examples/ci-receipt-verify/query.receipt.json from the committed
// examples/glama/demo.v5 image and policy.json using @knolo/tools and @knolo/cli.
// Usage: node examples/ci-receipt-verify/generate.mjs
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
const outPath = path.join(here, 'query.receipt.json');

const pins = JSON.parse(
  await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
);
const tmpRoot = await mkdtemp(path.join(os.tmpdir(), 'knolo-ci-receipt-gen-'));

try {
  const auditDir = path.join(tmpRoot, 'audit');
  await mkdir(auditDir, { recursive: true });
  const config = {
    agentId: 'ci-fixture',
    auditDir,
    mounts: [
      {
        id: 'glama-demo',
        path: path.join(glamaDir, 'demo.v5'),
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(glamaDir, 'policy.json'),
        agents: ['ci-fixture'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configPath = path.join(tmpRoot, 'knolo-mcp.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { imageIds: ['glama-demo'], query: 'policy', limit: 3 },
    { agentId: 'ci-fixture' }
  );
  if (search.receipts.length !== 1) {
    throw new Error(`Expected 1 receipt, got ${search.receipts.length}`);
  }
  const receiptId = search.receipts[0].receiptId;

  const stagedOutPath = path.join(tmpRoot, 'query.receipt.json');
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
      stagedOutPath,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  if (exported.error) {
    throw exported.error;
  }
  if (exported.status !== 0) {
    throw new Error(
      `knolo receipt export failed: ${exported.stderr || exported.stdout}`
    );
  }
  await writeFile(outPath, await readFile(stagedOutPath, 'utf8'), 'utf8');
  console.log(
    JSON.stringify(
      {
        ok: true,
        receiptId,
        bundle: path.relative(repoRoot, outPath).split(path.sep).join('/'),
        stateRoot: pins.stateRoot,
      },
      null,
      2
    )
  );
} finally {
  await rm(tmpRoot, { recursive: true, force: true });
}
