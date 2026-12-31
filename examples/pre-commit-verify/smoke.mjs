// Offline smoke test for examples/pre-commit-verify.
// Exercises clean repository fixtures, --staged git filtering, and fail-closed
// negative controls (tampered V4 pack, tampered V5 image, tampered receipt
// bundle, path traversal, unknown config keys, empty config, and missing files).
//
// Usage: node examples/pre-commit-verify/smoke.mjs [--cli /path/to/knolo.mjs]
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const checker = path.join(here, 'check-knolo-artifacts.mjs');
const exampleConfig = path.join(here, 'knolo-precommit.example.json');

function resolveCliArg() {
  const idx = process.argv.indexOf('--cli');
  if (idx !== -1 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  return path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
}

const cliBin = resolveCliArg();

function runCheck(args, cwd = repoRoot) {
  return spawnSync(process.execPath, [checker, '--cli', cliBin, ...args], {
    cwd,
    encoding: 'utf8',
    shell: false,
  });
}

function git(cwd, args) {
  const proc = spawnSync('git', args, { cwd, encoding: 'utf8', shell: false });
  assert.equal(
    proc.status,
    0,
    `git ${args.join(' ')} failed: ${proc.stderr || proc.stdout}`
  );
  return proc.stdout;
}

function flipLastByte(src, dest) {
  const bytes = Buffer.from(readFileSync(src));
  bytes[bytes.length - 1] ^= 0xff;
  writeFileSync(dest, bytes);
}

const tmpRoot = mkdtempSync(path.join(os.tmpdir(), 'knolo-precommit-smoke-'));

try {
  // 1. Clean repo fixtures pass (exit 0) and report JSON results.
  const passRun = runCheck([
    '--config',
    exampleConfig,
    '--root',
    repoRoot,
    '--json',
  ]);
  assert.equal(
    passRun.status,
    0,
    `expected clean fixtures to pass: ${passRun.stderr || passRun.stdout}`
  );
  const passJson = JSON.parse(passRun.stdout);
  assert.equal(passJson.ok, true);
  assert.equal(passJson.checked, 3);
  assert.ok(passJson.results.every((row) => row.status === 'pass'));

  // Prepare an isolated temp git repo with copied fixtures.
  const work = path.join(tmpRoot, 'repo');
  mkdirSync(path.join(work, 'artifacts'), { recursive: true });
  const v4Src = path.join(repoRoot, 'conformance/packs/verified-v4.knolo');
  const v5Src = path.join(repoRoot, 'examples/glama/demo.v5');
  const bundleSrc = path.join(
    repoRoot,
    'examples/ci-receipt-verify/query.receipt.json'
  );
  copyFileSync(v4Src, path.join(work, 'artifacts/pack.knolo'));
  copyFileSync(v5Src, path.join(work, 'artifacts/demo.v5'));
  copyFileSync(bundleSrc, path.join(work, 'artifacts/query.receipt.json'));
  writeFileSync(path.join(work, 'unrelated.txt'), 'hello\n', 'utf8');
  writeFileSync(
    path.join(work, 'knolo-precommit.json'),
    `${JSON.stringify(
      {
        packs: ['artifacts/pack.knolo'],
        images: ['artifacts/demo.v5'],
        receiptBundles: [
          {
            bundle: 'artifacts/query.receipt.json',
            pack: 'artifacts/demo.v5',
          },
        ],
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  git(work, ['init']);
  git(work, ['add', 'unrelated.txt']);

  // 2. --staged skips unrelated staged files cleanly.
  const skipRun = runCheck(['--root', work, '--staged', '--json'], work);
  assert.equal(skipRun.status, 0, skipRun.stderr || skipRun.stdout);
  assert.equal(JSON.parse(skipRun.stdout).checked, 0);

  // 3. Staging only the paired image triggers both v5 health and receipt verify.
  // Also stage the receipt bundle in the index so index-only verification passes.
  git(work, ['add', 'artifacts/demo.v5', 'artifacts/query.receipt.json']);
  const stagedImgRun = runCheck(['--root', work, '--staged', '--json'], work);
  assert.equal(
    stagedImgRun.status,
    0,
    stagedImgRun.stderr || stagedImgRun.stdout
  );
  const stagedImgJson = JSON.parse(stagedImgRun.stdout);
  assert.equal(stagedImgJson.ok, true);
  assert.equal(stagedImgJson.checked, 2);

  // 3b. Partial staging: invalid index blob + valid working tree must FAIL.
  flipLastByte(v4Src, path.join(work, 'artifacts/pack.knolo'));
  git(work, ['add', 'artifacts/pack.knolo']);
  copyFileSync(v4Src, path.join(work, 'artifacts/pack.knolo'));
  const invalidIndexValidWorktree = runCheck(
    ['--root', work, '--staged', '--json'],
    work
  );
  assert.equal(
    invalidIndexValidWorktree.status,
    1,
    'invalid staged pack must fail even when working-tree copy is valid'
  );
  const invPackRow = JSON.parse(invalidIndexValidWorktree.stdout).results.find(
    (row) => row.artifact === 'artifacts/pack.knolo'
  );
  assert.equal(invPackRow?.status, 'fail');

  // 3c. Partial staging converse: valid index blob + invalid working tree must PASS.
  copyFileSync(v4Src, path.join(work, 'artifacts/pack.knolo'));
  git(work, ['add', 'artifacts/pack.knolo']);
  flipLastByte(v4Src, path.join(work, 'artifacts/pack.knolo'));
  const validIndexInvalidWorktree = runCheck(
    ['--root', work, '--staged', '--json'],
    work
  );
  assert.equal(
    validIndexInvalidWorktree.status,
    0,
    `valid staged pack must pass even when working-tree copy is tampered: ${validIndexInvalidWorktree.stderr || validIndexInvalidWorktree.stdout}`
  );
  const valPackRow = JSON.parse(validIndexInvalidWorktree.stdout).results.find(
    (row) => row.artifact === 'artifacts/pack.knolo'
  );
  assert.equal(valPackRow?.status, 'pass');
  copyFileSync(v4Src, path.join(work, 'artifacts/pack.knolo'));

  // 3d. Partial staging for paired V5 image and receipt bundle.
  flipLastByte(v5Src, path.join(work, 'artifacts/demo.v5'));
  git(work, ['add', 'artifacts/demo.v5']);
  copyFileSync(v5Src, path.join(work, 'artifacts/demo.v5'));
  const invalidStagedImage = runCheck(
    ['--root', work, '--staged', '--json'],
    work
  );
  assert.equal(
    invalidStagedImage.status,
    1,
    'invalid staged V5 image must fail even when working-tree copy is valid'
  );
  assert.equal(
    JSON.parse(invalidStagedImage.stdout).results.find(
      (row) => row.check === 'v5 health'
    )?.status,
    'fail'
  );
  copyFileSync(v5Src, path.join(work, 'artifacts/demo.v5'));
  git(work, ['add', 'artifacts/demo.v5']);
  flipLastByte(v5Src, path.join(work, 'artifacts/demo.v5'));
  const validStagedImageInvalidWorktree = runCheck(
    ['--root', work, '--staged', '--json'],
    work
  );
  assert.equal(
    validStagedImageInvalidWorktree.status,
    0,
    `valid staged V5 image & bundle must pass even when worktree image is tampered: ${validStagedImageInvalidWorktree.stderr || validStagedImageInvalidWorktree.stdout}`
  );
  copyFileSync(v5Src, path.join(work, 'artifacts/demo.v5'));

  // 3e. Staging a bundle whose paired pack is NOT in the git index fails closed.
  const untrackedPairWork = path.join(tmpRoot, 'repo-untracked-pair');
  mkdirSync(path.join(untrackedPairWork, 'artifacts'), { recursive: true });
  copyFileSync(v5Src, path.join(untrackedPairWork, 'artifacts/demo.v5'));
  copyFileSync(
    bundleSrc,
    path.join(untrackedPairWork, 'artifacts/query.receipt.json')
  );
  writeFileSync(
    path.join(untrackedPairWork, 'knolo-precommit.json'),
    JSON.stringify({
      receiptBundles: [
        {
          bundle: 'artifacts/query.receipt.json',
          pack: 'artifacts/demo.v5',
        },
      ],
    }),
    'utf8'
  );
  git(untrackedPairWork, ['init']);
  git(untrackedPairWork, ['add', 'artifacts/query.receipt.json']);
  const untrackedPackRun = runCheck(
    ['--root', untrackedPairWork, '--staged', '--json'],
    untrackedPairWork
  );
  assert.equal(
    untrackedPackRun.status,
    1,
    'staged bundle referencing an untracked pack must fail closed'
  );
  assert.match(
    JSON.parse(untrackedPackRun.stdout).results[0].detail,
    /not present in the git index/
  );

  // 4. Tampered V4 pack fails closed.
  flipLastByte(v4Src, path.join(work, 'artifacts/pack-bad.knolo'));
  writeFileSync(
    path.join(tmpRoot, 'bad-v4.json'),
    JSON.stringify({ packs: ['artifacts/pack-bad.knolo'] }),
    'utf8'
  );
  const badV4 = runCheck(
    ['--root', work, '--config', path.join(tmpRoot, 'bad-v4.json'), '--json'],
    work
  );
  assert.equal(badV4.status, 1, 'tampered V4 pack must fail closed');
  assert.equal(JSON.parse(badV4.stdout).results[0].status, 'fail');

  // 5. Tampered V5 image fails closed.
  flipLastByte(v5Src, path.join(work, 'artifacts/demo-bad.v5'));
  writeFileSync(
    path.join(tmpRoot, 'bad-v5.json'),
    JSON.stringify({ images: ['artifacts/demo-bad.v5'] }),
    'utf8'
  );
  const badV5 = runCheck(
    ['--root', work, '--config', path.join(tmpRoot, 'bad-v5.json'), '--json'],
    work
  );
  assert.equal(badV5.status, 1, 'tampered V5 image must fail closed');
  assert.equal(JSON.parse(badV5.stdout).results[0].status, 'fail');

  // 6. Tampered receipt bundle fails closed.
  const bundleObj = JSON.parse(readFileSync(bundleSrc, 'utf8'));
  bundleObj.receipt.queryResult.plan.textQuery.terms = [
    { text: 'tampered', phrase: false },
  ];
  writeFileSync(
    path.join(work, 'artifacts/tampered.receipt.json'),
    `${JSON.stringify(bundleObj, null, 2)}\n`,
    'utf8'
  );
  writeFileSync(
    path.join(tmpRoot, 'bad-bundle.json'),
    JSON.stringify({
      receiptBundles: [
        {
          bundle: 'artifacts/tampered.receipt.json',
          pack: 'artifacts/demo.v5',
        },
      ],
    }),
    'utf8'
  );
  const badBundle = runCheck(
    [
      '--root',
      work,
      '--config',
      path.join(tmpRoot, 'bad-bundle.json'),
      '--json',
    ],
    work
  );
  assert.equal(badBundle.status, 1, 'tampered receipt bundle must fail closed');
  assert.equal(JSON.parse(badBundle.stdout).results[0].status, 'fail');

  // 7. Path traversal outside repo root fails closed.
  writeFileSync(path.join(tmpRoot, 'outside.knolo'), readFileSync(v4Src));
  writeFileSync(
    path.join(tmpRoot, 'traversal.json'),
    JSON.stringify({ packs: ['../outside.knolo'] }),
    'utf8'
  );
  const traversal = runCheck(
    [
      '--root',
      work,
      '--config',
      path.join(tmpRoot, 'traversal.json'),
      '--json',
    ],
    work
  );
  assert.equal(traversal.status, 1, 'path traversal must fail closed');
  assert.match(JSON.parse(traversal.stdout).results[0].detail, /escapes/);

  // 8. Missing file fails closed.
  writeFileSync(
    path.join(tmpRoot, 'missing.json'),
    JSON.stringify({ packs: ['artifacts/does-not-exist.knolo'] }),
    'utf8'
  );
  const missing = runCheck(
    ['--root', work, '--config', path.join(tmpRoot, 'missing.json'), '--json'],
    work
  );
  assert.equal(missing.status, 1, 'missing file must fail closed');

  // 9. Unknown config key & empty selection fail closed.
  writeFileSync(
    path.join(tmpRoot, 'unknown-key.json'),
    JSON.stringify({ packs: ['artifacts/pack.knolo'], extra: true }),
    'utf8'
  );
  assert.equal(
    runCheck(
      ['--root', work, '--config', path.join(tmpRoot, 'unknown-key.json')],
      work
    ).status,
    1
  );
  writeFileSync(
    path.join(tmpRoot, 'empty.json'),
    JSON.stringify({ packs: [], images: [], receiptBundles: [] }),
    'utf8'
  );
  assert.equal(
    runCheck(['--root', work, '--config', path.join(tmpRoot, 'empty.json')], work)
      .status,
    1
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        checksPassed: 14,
        verifiedCleanFixtures: passJson.checked,
        stagedImageTriggeredPair: stagedImgJson.checked,
        partialStagingVerified: [
          'invalid-index-valid-worktree-pack',
          'valid-index-invalid-worktree-pack',
          'invalid-index-valid-worktree-image',
          'valid-index-invalid-worktree-image',
          'untracked-paired-pack-fails-closed',
        ],
        negativeControlsRejected: [
          'tampered-v4-pack',
          'tampered-v5-image',
          'tampered-receipt-bundle',
          'path-traversal',
          'missing-file',
          'unknown-config-key',
          'empty-config',
        ],
      },
      null,
      2
    )
  );
} finally {
  rmSync(tmpRoot, { recursive: true, force: true });
}
