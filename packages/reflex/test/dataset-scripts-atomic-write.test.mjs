import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { writeFileAtomicallyNoSymlink } from '../../../scripts/generate-reflex-test-dataset.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

function tryMakeFileSymlink(target, linkPath) {
  try {
    symlinkSync(target, linkPath, 'file');
    return true;
  } catch (error) {
    if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
      return false;
    }
    throw error;
  }
}

test('writeFileAtomicallyNoSymlink writes regular files and refuses symlinks, directories, and bad paths', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-atomic-write-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const regular = path.join(dir, 'out.json');
  await writeFileAtomicallyNoSymlink(regular, '{"v":1}\n');
  assert.equal(readFileSync(regular, 'utf8'), '{"v":1}\n');

  await writeFileAtomicallyNoSymlink(regular, '{"v":2}\n');
  assert.equal(readFileSync(regular, 'utf8'), '{"v":2}\n');

  const subDir = path.join(dir, 'dir-target');
  mkdirSync(subDir);
  await assert.rejects(
    () => writeFileAtomicallyNoSymlink(subDir, 'nope'),
    /non-regular file/i
  );

  await assert.rejects(() => writeFileAtomicallyNoSymlink('', 'x'), TypeError);
  await assert.rejects(
    () => writeFileAtomicallyNoSymlink('a\0b', 'x'),
    TypeError
  );

  const victim = path.join(dir, 'victim.json');
  writeFileSync(victim, 'DO NOT OVERWRITE\n', 'utf8');
  const linkPath = path.join(dir, 'out-link.json');
  if (tryMakeFileSymlink(victim, linkPath)) {
    await assert.rejects(
      () => writeFileAtomicallyNoSymlink(linkPath, 'corrupted'),
      /symbolic link/i
    );
    assert.equal(readFileSync(victim, 'utf8'), 'DO NOT OVERWRITE\n');

    const danglingLink = path.join(dir, 'dangling-link.json');
    symlinkSync(
      path.join(dir, 'nonexistent-victim.json'),
      danglingLink,
      'file'
    );
    await assert.rejects(
      () => writeFileAtomicallyNoSymlink(danglingLink, 'corrupted'),
      /symbolic link/i
    );
  }

  const leftovers = readdirSync(dir).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);
});

test('all 5 Reflex dataset scripts refuse symlinked outputPath and write cleanly to regular paths', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-dataset-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const victim = path.join(dir, 'victim.json');
  writeFileSync(victim, 'VICTIM_SENTINEL\n', 'utf8');
  const linkOut = path.join(dir, 'symlink-out.json');
  const symlinksSupported = tryMakeFileSymlink(victim, linkOut);

  // 1. generate-reflex-test-dataset.mjs
  const genOut = path.join(dir, 'synthetic-500.json');
  const genOk = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/generate-reflex-test-dataset.mjs'), genOut],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(genOk.status, 0, genOk.stderr || genOk.stdout);
  assert.equal(JSON.parse(readFileSync(genOut, 'utf8')).tasks.length, 500);
  if (symlinksSupported) {
    const genBad = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts/generate-reflex-test-dataset.mjs'),
        linkOut,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(genBad.status, 0);
    assert.match(genBad.stderr, /symbolic link/i);
    assert.equal(readFileSync(victim, 'utf8'), 'VICTIM_SENTINEL\n');
  }

  // 2. convert-banking77.mjs
  const b77Csv = path.join(dir, 'b77.csv');
  const csvLines = ['text,category'];
  for (let i = 0; i < 500; i += 1) {
    csvLines.push(`"Question ${i} about card","card_issue_${i % 10}"`);
  }
  writeFileSync(b77Csv, `${csvLines.join('\n')}\n`, 'utf8');
  const b77Out = path.join(dir, 'b77-out.json');
  const b77Ok = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/convert-banking77.mjs'), b77Csv, b77Out],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(b77Ok.status, 0, b77Ok.stderr || b77Ok.stdout);
  if (symlinksSupported) {
    const b77Bad = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/convert-banking77.mjs'), b77Csv, linkOut],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(b77Bad.status, 0);
    assert.match(b77Bad.stderr, /symbolic link/i);
    assert.equal(readFileSync(victim, 'utf8'), 'VICTIM_SENTINEL\n');
  }

  // 3. convert-clinc-oos.mjs
  const clincSrc = path.join(dir, 'clinc.json');
  const clincTest = [];
  for (let i = 0; i < 150; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      clincTest.push([`Sample utterance ${i}-${j}`, `intent_${i}`]);
    }
  }
  const clincOos = [];
  for (let i = 0; i < 50; i += 1) {
    clincOos.push([`Out of scope utterance ${i}`, 'oos']);
  }
  writeFileSync(
    clincSrc,
    JSON.stringify({ test: clincTest, oos_test: clincOos }),
    'utf8'
  );
  const clincOut = path.join(dir, 'clinc-out.json');
  const clincOk = spawnSync(
    process.execPath,
    [path.join(repoRoot, 'scripts/convert-clinc-oos.mjs'), clincSrc, clincOut],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(clincOk.status, 0, clincOk.stderr || clincOk.stdout);
  if (symlinksSupported) {
    const clincBad = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts/convert-clinc-oos.mjs'), clincSrc, linkOut],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(clincBad.status, 0);
    assert.match(clincBad.stderr, /symbolic link/i);
    assert.equal(readFileSync(victim, 'utf8'), 'VICTIM_SENTINEL\n');
  }

  // 4. create-reflex-dataset-review-template.mjs
  const reviewOut = path.join(dir, 'review-template.json');
  const revOk = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts/create-reflex-dataset-review-template.mjs'),
      b77Out,
      reviewOut,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(revOk.status, 0, revOk.stderr || revOk.stdout);
  if (symlinksSupported) {
    const revBad = spawnSync(
      process.execPath,
      [
        path.join(
          repoRoot,
          'scripts/create-reflex-dataset-review-template.mjs'
        ),
        b77Out,
        linkOut,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(revBad.status, 0);
    assert.match(revBad.stderr, /symbolic link/i);
    assert.equal(readFileSync(victim, 'utf8'), 'VICTIM_SENTINEL\n');
  }

  // 5. apply-reflex-dataset-review.mjs
  const approvedReview = JSON.parse(readFileSync(reviewOut, 'utf8'));
  approvedReview.reviewer = {
    id: 'reviewer-1',
    revision: 'rev-1',
    owner: 'qa-team',
  };
  for (const task of approvedReview.tasks) {
    task.approved = true;
    task.approvedExpectedIntent = task.proposedExpectedIntent;
    task.policyDecision = 'allow';
  }
  const approvedPath = path.join(dir, 'review-approved.json');
  writeFileSync(approvedPath, JSON.stringify(approvedReview), 'utf8');
  const prodOut = path.join(dir, 'prod-out.json');
  const appOk = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, 'scripts/apply-reflex-dataset-review.mjs'),
      b77Out,
      approvedPath,
      prodOut,
    ],
    { cwd: repoRoot, encoding: 'utf8' }
  );
  assert.equal(appOk.status, 0, appOk.stderr || appOk.stdout);
  assert.equal(JSON.parse(readFileSync(prodOut, 'utf8')).kind, 'production');
  if (symlinksSupported) {
    const appBad = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts/apply-reflex-dataset-review.mjs'),
        b77Out,
        approvedPath,
        linkOut,
      ],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    assert.notEqual(appBad.status, 0);
    assert.match(appBad.stderr, /symbolic link/i);
    assert.equal(readFileSync(victim, 'utf8'), 'VICTIM_SENTINEL\n');
  }
});
