import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';
import { readBundleFile, safeJoin } from '../bin/compose.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const encoder = new TextEncoder();

function runCli(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function sha256(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function tryCreateSymlink(target, linkPath, type = 'file') {
  try {
    symlinkSync(target, linkPath, type);
    return true;
  } catch (error) {
    if (
      process.platform === 'win32' &&
      (error?.code === 'EPERM' || error?.code === 'EACCES')
    ) {
      if (type === 'dir') {
        try {
          symlinkSync(target, linkPath, 'junction');
          return true;
        } catch (junctionError) {
          if (
            junctionError?.code === 'EPERM' ||
            junctionError?.code === 'EACCES'
          ) {
            return false;
          }
          throw junctionError;
        }
      }
      return false;
    }
    throw error;
  }
}

test('safeJoin rejects traversal, control chars, NUL bytes, backslashes, and Windows drive prefixes', () => {
  const root = path.join(tmpdir(), 'knolo-safejoin-root');
  assert.equal(
    safeJoin(root, 'members/beta.knolo'),
    path.resolve(root, 'members/beta.knolo')
  );

  for (const bad of [
    '',
    '/etc/passwd',
    '../escape.knolo',
    'members/../../escape.knolo',
    'members/./beta.knolo',
    'members//beta.knolo',
    'members\\beta.knolo',
    'members/beta\0.knolo',
    'members/beta\n.knolo',
    'members/beta\r.knolo',
    'C:evil.knolo',
    'c:members/evil.knolo',
    'members/D:evil.knolo',
    'CON',
    'con.knolo',
    'members/CON .txt',
    'members/NUL.knolo',
    'members/aux.json',
    'members/prn',
    'COM1',
    'members/LPT1.md',
    'members/com0.txt',
    'members/lpt9.json',
    'members/beta.knolo:ads',
    'members/beta.knolo:$DATA',
    'members/bad<name>.knolo',
    'members/bad"name.knolo',
    'members/bad|name.knolo',
    'members/bad?name.knolo',
    'members/bad*name.knolo',
    'members/beta.knolo.',
    'members./beta.knolo',
    'members/beta.knolo ',
    'members /beta.knolo',
    null,
    undefined,
    123,
  ]) {
    assert.throws(() => safeJoin(root, bad), /Unsafe path/, String(bad));
  }

  // Legitimate names sharing prefixes with DOS devices remain valid.
  for (const ok of [
    'members/config.knolo',
    'members/console.json',
    'members/null.knolo',
    'members/auxiliary.md',
    'members/com.json',
    'members/lpt.json',
    'members/com10.knolo',
    'members/v1.0.beta.knolo',
  ]) {
    assert.equal(safeJoin(root, ok), path.resolve(root, ok), ok);
  }
});

test('readBundleFile fails closed on Windows-unsafe bundle member paths before disk access', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-winpath-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const validSha = sha256(Buffer.from('placeholder'));

  for (const unsafe of [
    'members/NUL.knolo',
    'members/CON',
    'members/beta.knolo:$DATA',
    'members/beta.knolo.',
    'members/beta.knolo ',
  ]) {
    const bundle = {
      format: 'composition-bundle-1',
      files: [{ path: unsafe, sha256: validSha }],
    };
    assert.throws(() => readBundleFile(dir, bundle, unsafe), /Unsafe path/, unsafe);
  }
});

test('safeJoin with checkSymlinks blocks file symlinks, directory symlinks, and junctions escaping bundle root', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-symlink-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const bundleDir = path.join(dir, 'bundle');
  const outsideDir = path.join(dir, 'outside');
  mkdirSync(path.join(bundleDir, 'members'), { recursive: true });
  mkdirSync(outsideDir, { recursive: true });

  const outsideFile = path.join(outsideDir, 'secret.knolo');
  writeFileSync(outsideFile, 'outside-secret');

  const normalFile = path.join(bundleDir, 'members', 'ok.knolo');
  writeFileSync(normalFile, 'inside-ok');
  assert.equal(
    safeJoin(bundleDir, 'members/ok.knolo', { checkSymlinks: true }),
    path.resolve(bundleDir, 'members/ok.knolo')
  );

  // Non-existent nested path under a clean bundle directory is allowed for writes.
  assert.equal(
    safeJoin(bundleDir, 'members/new/item.knolo', { checkSymlinks: true }),
    path.resolve(bundleDir, 'members/new/item.knolo')
  );

  // Directory symlink / Windows junction escaping bundle root must fail closed.
  const linkedDir = path.join(bundleDir, 'linked-dir');
  const linkedDirCreated = tryCreateSymlink(outsideDir, linkedDir, 'dir');
  if (linkedDirCreated) {
    assert.throws(
      () =>
        safeJoin(bundleDir, 'linked-dir/secret.knolo', { checkSymlinks: true }),
      /Unsafe path/
    );
  } else {
    t.diagnostic('OS sandbox denied creating directory symlink/junction');
  }

  // File symlink (when permitted by OS) must also fail closed.
  const linkedFile = path.join(bundleDir, 'members', 'escape.knolo');
  if (tryCreateSymlink(outsideFile, linkedFile, 'file')) {
    assert.throws(
      () =>
        safeJoin(bundleDir, 'members/escape.knolo', { checkSymlinks: true }),
      /Unsafe path/
    );
  }
});

test('readBundleFile fails closed on missing/malformed bundle.files entries, digest mismatch, and symlink escapes', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-bundle-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const bundleDir = path.join(dir, 'bundle');
  const outsideDir = path.join(dir, 'outside');
  mkdirSync(path.join(bundleDir, 'members'), { recursive: true });
  mkdirSync(outsideDir, { recursive: true });

  const payload = Buffer.from('verified-member-bytes');
  writeFileSync(path.join(bundleDir, 'members', 'beta.knolo'), payload);
  const validSha = sha256(payload);

  // Valid bundle entry returns exact bytes.
  const validBundle = {
    format: 'composition-bundle-1',
    version: 1,
    files: [{ path: 'members/beta.knolo', sha256: validSha }],
  };
  assert.deepEqual(
    readBundleFile(bundleDir, validBundle, 'members/beta.knolo'),
    payload
  );

  // Omitting a referenced file from bundle.files must NOT bypass digest verification.
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { format: 'composition-bundle-1', version: 1, files: [] },
        'members/beta.knolo'
      ),
    (error) =>
      error?.code === 'COMPOSITION_DIGEST_MISMATCH' &&
      /missing a valid sha256 entry/.test(error.message)
  );

  // Non-array bundle.files must fail closed with COMPOSITION_DIGEST_MISMATCH.
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        { format: 'composition-bundle-1', version: 1, files: 'invalid' },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  // Invalid sha256 format in bundle.files must fail closed.
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        {
          format: 'composition-bundle-1',
          version: 1,
          files: [{ path: 'members/beta.knolo', sha256: 'not-a-digest' }],
        },
        'members/beta.knolo'
      ),
    (error) => error?.code === 'COMPOSITION_DIGEST_MISMATCH'
  );

  // Mismatched sha256 must fail closed.
  assert.throws(
    () =>
      readBundleFile(
        bundleDir,
        {
          format: 'composition-bundle-1',
          version: 1,
          files: [
            { path: 'members/beta.knolo', sha256: `sha256-${'0'.repeat(64)}` },
          ],
        },
        'members/beta.knolo'
      ),
    (error) =>
      error?.code === 'COMPOSITION_DIGEST_MISMATCH' &&
      /does not match bundle\.json/.test(error.message)
  );

  // Symlink / junction escape inside bundle must be rejected even if digest matches.
  const secretBytes = Buffer.from('secret-outside-bundle');
  writeFileSync(path.join(outsideDir, 'secret.knolo'), secretBytes);
  const linkedDir = path.join(bundleDir, 'escape');
  if (tryCreateSymlink(outsideDir, linkedDir, 'dir')) {
    assert.throws(
      () =>
        readBundleFile(
          bundleDir,
          {
            format: 'composition-bundle-1',
            version: 1,
            files: [
              { path: 'escape/secret.knolo', sha256: sha256(secretBytes) },
            ],
          },
          'escape/secret.knolo'
        ),
      /Unsafe path/
    );
  } else {
    t.diagnostic('OS sandbox denied creating directory symlink/junction');
  }
});

test('compose verify fails closed when bundle.files omits a member and compose/attest refuse overwriting pre-existing targets', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-e2e-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const beta = createKnowledgeImageV5({
    actor: 'cli-hardening',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Hardening sentence for composition verification.'),
        meta: { source: 'beta.txt' },
      },
    ],
  });
  writeFileSync(path.join(dir, 'beta.knolo'), beta.bytes);
  writeFileSync(
    path.join(dir, 'members.json'),
    `${JSON.stringify(
      {
        format: 'composition-members-1',
        version: 1,
        members: [{ alias: 'beta', kind: 'v5-image', path: 'beta.knolo' }],
      },
      null,
      2
    )}\n`
  );

  const created = runCli(
    ['compose', 'create', '--members', 'members.json', '--out', 'bundle'],
    dir
  );
  assert.equal(created.status, 0, created.stderr || created.stdout);

  // 1. Removing the member's digest entry from bundle.files must fail closed on verify.
  const bundleJsonPath = path.join(dir, 'bundle', 'bundle.json');
  const bundle = JSON.parse(readFileSync(bundleJsonPath, 'utf8'));
  const stripped = {
    ...bundle,
    files: bundle.files.filter((entry) => entry.path !== 'members/beta.knolo'),
  };
  writeFileSync(bundleJsonPath, `${JSON.stringify(stripped, null, 2)}\n`);
  const missingDigest = runCli(['compose', 'verify', 'bundle'], dir);
  assert.equal(missingDigest.status, 1);
  assert.match(missingDigest.stdout, /COMPOSITION_DIGEST_MISMATCH/);

  // Restore bundle.json and verify it passes again.
  writeFileSync(bundleJsonPath, `${JSON.stringify(bundle, null, 2)}\n`);
  const restored = runCli(['compose', 'verify', 'bundle'], dir);
  assert.equal(restored.status, 0, restored.stderr || restored.stdout);

  // 2. Pre-existing bundle.json (even without composition.json) must not be overwritten.
  const partialOut = path.join(dir, 'partial');
  mkdirSync(partialOut, { recursive: true });
  writeFileSync(path.join(partialOut, 'bundle.json'), '{"keep":true}\n');
  const refuseBundle = runCli(
    ['compose', 'create', '--members', 'members.json', '--out', 'partial'],
    dir
  );
  assert.equal(refuseBundle.status, 1);
  assert.match(refuseBundle.stderr, /Refusing to overwrite/);
  assert.equal(
    readFileSync(path.join(partialOut, 'bundle.json'), 'utf8'),
    '{"keep":true}\n'
  );

  // 3. Pre-existing member file inside target dir must not be clobbered by compose create.
  const preExistingMemberDir = path.join(dir, 'pre-member');
  mkdirSync(path.join(preExistingMemberDir, 'members'), { recursive: true });
  writeFileSync(
    path.join(preExistingMemberDir, 'members', 'beta.knolo'),
    'original-member'
  );
  const refuseMember = runCli(
    ['compose', 'create', '--members', 'members.json', '--out', 'pre-member'],
    dir
  );
  assert.equal(refuseMember.status, 1);
  assert.match(refuseMember.stderr, /Refusing to overwrite/);
  assert.equal(
    readFileSync(
      path.join(preExistingMemberDir, 'members', 'beta.knolo'),
      'utf8'
    ),
    'original-member'
  );

  // 4. Dangling symlink --out targets for excerpt and attest must fail closed without creating target.
  const victim = path.join(dir, 'victim.json');
  const excerptLink = path.join(dir, 'excerpt-link.json');
  if (tryCreateSymlink(victim, excerptLink, 'file')) {
    const excerptRes = runCli(
      [
        'compose',
        'excerpt',
        '--image',
        'beta.knolo',
        '--object',
        beta.objects[0].id,
        '--out',
        excerptLink,
      ],
      dir
    );
    assert.equal(excerptRes.status, 1);
    assert.match(excerptRes.stderr, /Refusing to overwrite/);
    assert.equal(existsSync(victim), false);
    assert.equal(lstatSync(excerptLink).isSymbolicLink(), true);

    const attestLink = path.join(dir, 'attest-link.json');
    assert.equal(tryCreateSymlink(victim, attestLink, 'file'), true);
    const attestRes = runCli(
      [
        'attest',
        'create',
        '--composition',
        'bundle',
        '--subject',
        'composition',
        '--statement',
        'cited',
        '--out',
        attestLink,
      ],
      dir
    );
    assert.equal(attestRes.status, 1);
    assert.match(attestRes.stderr, /Refusing to overwrite/);
    assert.equal(existsSync(victim), false);
    assert.equal(lstatSync(attestLink).isSymbolicLink(), true);
  }
});
