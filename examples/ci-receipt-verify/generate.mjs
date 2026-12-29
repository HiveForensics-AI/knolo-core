// Regenerate examples/ci-receipt-verify/query.receipt.json from the committed
// examples/glama/demo.v5 image and policy.json using @knolo/tools and @knolo/cli.
// Usage: node examples/ci-receipt-verify/generate.mjs
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(here, '../..');
const defaultGlamaDir = path.join(defaultRepoRoot, 'examples/glama');
const defaultCliBin = path.join(defaultRepoRoot, 'packages/cli/bin/knolo.mjs');
const defaultOutPath = path.join(here, 'query.receipt.json');

export async function generateReceiptBundle({
  repoRoot = defaultRepoRoot,
  glamaDir = defaultGlamaDir,
  cliBin = defaultCliBin,
  outPath = defaultOutPath,
} = {}) {
  const pins = JSON.parse(
    await readFile(path.join(glamaDir, 'pins.json'), 'utf8')
  );
  const tmpRoot = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-ci-receipt-gen-')
  );
  let stagedSibling = null;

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
    if (exported.error || exported.status !== 0) {
      const detail =
        exported.error?.message || exported.stderr || exported.stdout;
      throw new Error(`knolo receipt export failed: ${detail}`);
    }

    stagedSibling = path.join(
      path.dirname(outPath),
      `.${path.basename(outPath)}.${process.pid}.tmp`
    );
    await copyFile(stagedOutPath, stagedSibling);
    await rename(stagedSibling, outPath);
    stagedSibling = null;

    return {
      ok: true,
      receiptId,
      bundle: path.relative(repoRoot, outPath).split(path.sep).join('/'),
      stateRoot: pins.stateRoot,
    };
  } finally {
    if (stagedSibling) {
      await rm(stagedSibling, { force: true });
    }
    await rm(tmpRoot, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(
      'Usage: node examples/ci-receipt-verify/generate.mjs\n'
    );
    process.exit(0);
  }
  if (args.length > 0) {
    throw new Error('Usage: node examples/ci-receipt-verify/generate.mjs');
  }
  const summary = await generateReceiptBundle();
  console.log(JSON.stringify(summary, null, 2));
}
