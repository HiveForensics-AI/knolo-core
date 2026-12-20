import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { BoxError, buildBox } = await import('../dist/index.js');
const { mountKnowledgeImageV5 } = await import('@knolo/core');
const { normalizeDriveLetter, toPosixPath, toPosixRelative } =
  await import('../dist/paths.js');

const NOW = new Date('2026-12-20T00:00:00.000Z');
// Filled in from a Linux run; CI on Windows and macOS must match exactly.
const GOLDEN = {
  sourceDigest:
    '4f19739653719ccca1efc081482d8edc67f0ba2995aaea793f19f727bd95a53d',
  stateRoot:
    'sha256-a92762c8dd775eb2d33395789598994cb464c5b332603db03d07ae66c016870d',
  sha256: '33d766bfdf886ae0273d77196a3f11f0968ce6fbaa9ad839e92fb7ea6e9769fe',
};

async function tempHome() {
  return mkdtemp(path.join(os.tmpdir(), 'knolo-box-paths-'));
}

function filesConfig(home, output, roots) {
  return {
    output: path.join(home, output),
    grokHome: path.join(home, 'grok'),
    agents: ['box'],
    scopes: {
      files: { roots },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
}

async function trySymlink(target, link, type) {
  try {
    await symlink(target, link, type);
    return true;
  } catch (error) {
    // Unprivileged Windows runners cannot create symlinks.
    if (error?.code === 'EPERM' || error?.code === 'EACCES') return false;
    throw error;
  }
}

test('normalizeDriveLetter upper-cases only a leading drive letter', () => {
  assert.equal(normalizeDriveLetter('c:\\Users\\dev'), 'C:\\Users\\dev');
  assert.equal(normalizeDriveLetter('c:/Users/dev'), 'C:/Users/dev');
  assert.equal(normalizeDriveLetter('d:'), 'D:');
  assert.equal(normalizeDriveLetter('C:\\Users\\dev'), 'C:\\Users\\dev');
  assert.equal(normalizeDriveLetter('/srv/c:/data'), '/srv/c:/data');
  assert.equal(normalizeDriveLetter('cc:\\data'), 'cc:\\data');
  assert.equal(normalizeDriveLetter('c:data'), 'c:data');
  assert.equal(normalizeDriveLetter('/home/dev'), '/home/dev');
});

test('toPosixRelative records forward slashes for Windows-style paths', () => {
  const win = path.win32;
  assert.equal(
    toPosixRelative('C:\\root', 'C:\\root\\sub\\note.md', win),
    'sub/note.md'
  );
  assert.equal(
    toPosixRelative('C:\\root', 'C:/root/sub\\note.md', win),
    'sub/note.md'
  );
  // Drive-letter case must not change what is recorded.
  assert.equal(
    toPosixRelative('c:\\root', 'C:\\root\\sub\\note.md', win),
    'sub/note.md'
  );
  assert.equal(toPosixPath('a\\b\\c.md', win), 'a/b/c.md');
});

test('toPosixRelative leaves a backslash in a POSIX file name alone', () => {
  assert.equal(
    toPosixRelative('/root', '/root/odd\\name.md', path.posix),
    'odd\\name.md'
  );
  assert.equal(
    toPosixRelative('/root', '/root/sub/a.md', path.posix),
    'sub/a.md'
  );
});

test('two symlinks to one directory index its files once', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    await mkdir(path.join(notes, 'real'), { recursive: true });
    await writeFile(
      path.join(notes, 'real', 'note.md'),
      'PATH_DEDUPE_PHRASE\n'
    );
    const clean = await buildBox(filesConfig(home, 'out-clean', [notes]), NOW);

    const linkedA = await trySymlink(
      'real',
      path.join(notes, 'alias-a'),
      'dir'
    );
    if (!linkedA) return t.skip('symlinks are unavailable on this runner');
    await trySymlink('real', path.join(notes, 'alias-b'), 'dir');
    const linked = await buildBox(
      filesConfig(home, 'out-linked', [notes]),
      NOW
    );

    assert.equal(
      linked.scopes.files.sourceDigest,
      clean.scopes.files.sourceDigest
    );
    const image = mountKnowledgeImageV5(
      await readFile(path.join(home, 'out-linked', 'files.v5'))
    );
    assert.equal(image.objects.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a symlink loop fails closed and names the resolved path and root', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    const sub = path.join(notes, 'sub');
    await mkdir(sub, { recursive: true });
    await writeFile(path.join(sub, 'note.md'), 'LOOP_PHRASE\n');
    const linked = await trySymlink(
      path.join('..'),
      path.join(sub, 'up'),
      'dir'
    );
    if (!linked) return t.skip('symlinks are unavailable on this runner');

    await assert.rejects(
      () => buildBox(filesConfig(home, 'out-loop', [notes]), NOW),
      (error) => {
        assert.ok(error instanceof BoxError);
        assert.equal(error.code, 'BOX_CONFIG');
        assert.match(error.message, /Symlink cycle detected/u);
        assert.ok(error.message.includes('under root'));
        return true;
      }
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a symlinked directory that leaves the root fails closed and names both paths', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    const outside = path.join(home, 'outside');
    await mkdir(notes, { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(path.join(notes, 'kept.md'), 'KEPT_PHRASE\n');
    await writeFile(path.join(outside, 'leaked.md'), 'LEAKED_PHRASE\n');
    const linked = await trySymlink(outside, path.join(notes, 'escape'), 'dir');
    if (!linked) return t.skip('symlinks are unavailable on this runner');

    await assert.rejects(
      () => buildBox(filesConfig(home, 'out-escape', [notes]), NOW),
      (error) => {
        assert.ok(error instanceof BoxError);
        assert.equal(error.code, 'BOX_CONFIG');
        assert.match(error.message, /Symlink escapes root/u);
        assert.ok(error.message.includes('outside configured root'));
        return true;
      }
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a symlinked file that leaves the root is still ignored', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    const outside = path.join(home, 'outside');
    await mkdir(notes, { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(path.join(notes, 'kept.md'), 'KEPT_PHRASE\n');
    await writeFile(path.join(outside, 'leaked.md'), 'LEAKED_PHRASE\n');
    const linked = await trySymlink(
      path.join(outside, 'leaked.md'),
      path.join(notes, 'alias.md')
    );
    if (!linked) return t.skip('symlinks are unavailable on this runner');

    await buildBox(filesConfig(home, 'out-file-escape', [notes]), NOW);
    const image = mountKnowledgeImageV5(
      await readFile(path.join(home, 'out-file-escape', 'files.v5'))
    );
    assert.equal(image.objects.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a symlink into a denied directory is still skipped quietly', async (t) => {
  const home = await tempHome();
  try {
    const notes = path.join(home, 'notes');
    await mkdir(path.join(notes, 'logs'), { recursive: true });
    await writeFile(path.join(notes, 'kept.md'), 'KEPT_PHRASE\n');
    await writeFile(path.join(notes, 'logs', 'secret.md'), 'DENIED_PHRASE\n');
    const linked = await trySymlink('logs', path.join(notes, 'archive'), 'dir');
    if (!linked) return t.skip('symlinks are unavailable on this runner');

    await buildBox(filesConfig(home, 'out-denied', [notes]), NOW);
    const image = mountKnowledgeImageV5(
      await readFile(path.join(home, 'out-denied', 'files.v5'))
    );
    assert.equal(image.objects.length, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('the same files under different parent directories build identical digests', async () => {
  const build = async (parentName) => {
    const home = await tempHome();
    try {
      const notes = path.join(home, parentName, 'notes');
      await mkdir(path.join(notes, 'sub'), { recursive: true });
      await writeFile(path.join(notes, 'a.md'), '# A\n\nALPHA_PHRASE\n');
      await writeFile(path.join(notes, 'sub', 'b.md'), '# B\n\nBETA_PHRASE\n');
      const pins = await buildBox(filesConfig(home, 'out', [notes]), NOW);
      return pins.scopes.files;
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  };
  const first = await build('one');
  const second = await build('two-longer-name');
  assert.equal(first.sourceDigest, second.sourceDigest);
  assert.equal(first.stateRoot, second.stateRoot);
  assert.equal(first.sha256, second.sha256);
  // Golden values: Windows and macOS CI must reproduce the Linux digests.
  assert.deepEqual(
    {
      sourceDigest: first.sourceDigest,
      stateRoot: first.stateRoot,
      sha256: first.sha256,
    },
    GOLDEN
  );
});
