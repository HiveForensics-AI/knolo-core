import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildBox } from '../dist/index.js';
import { BoxError } from '../dist/errors.js';
import {
  canonicalBoxPath,
  posixRelativePath,
  storedBoxPath,
  uppercaseWindowsDriveLetter,
} from '../dist/paths.js';

async function tempHome() {
  return await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'knolo-box-path-'))
  );
}

function filesConfig(home, notes, output) {
  return {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['box'],
    scopes: {
      files: { roots: [notes] },
      skills: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
}

test('Windows drive letters canonicalize to uppercase and stored paths use POSIX separators', () => {
  assert.equal(uppercaseWindowsDriveLetter('c:\\Users\\me'), 'C:\\Users\\me');
  assert.equal(uppercaseWindowsDriveLetter('C:/Users/me'), 'C:/Users/me');
  assert.equal(uppercaseWindowsDriveLetter('/tmp/notes'), '/tmp/notes');
  assert.equal(storedBoxPath('/tmp/notes').includes('\\'), false);
  assert.equal(canonicalBoxPath('/tmp/notes'), path.resolve('/tmp/notes'));
  assert.equal(
    posixRelativePath('/tmp/root', '/tmp/root/notes/a.md'),
    'notes/a.md'
  );
});

test('an intra-root directory reached twice is indexed once', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const notes = path.join(home, 'notes');
  const sub = path.join(notes, 'sub');
  await mkdir(sub, { recursive: true });
  await writeFile(path.join(sub, 'note.md'), 'DEDUP_DIR_PHRASE\n');
  try {
    await symlink(sub, path.join(notes, 'alias'), 'dir');
  } catch {
    t.skip('symlink privilege unavailable');
    return;
  }
  const output = path.join(home, 'out');
  await buildBox(filesConfig(home, notes, output));
  const image = await readFile(path.join(output, 'files.v5'));
  const text = image.toString('utf8');
  assert.equal(text.includes('DEDUP_DIR_PHRASE'), true);
  const first = text.indexOf('DEDUP_DIR_PHRASE');
  assert.equal(text.indexOf('DEDUP_DIR_PHRASE', first + 1), -1);
});

test('a symlink cycle fails closed and names the resolved path and root', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const notes = path.join(home, 'notes');
  await mkdir(notes, { recursive: true });
  await writeFile(path.join(notes, 'ok.md'), 'CYCLE_OK_PHRASE\n');
  try {
    await symlink(notes, path.join(notes, 'loop'), 'dir');
  } catch {
    t.skip('symlink privilege unavailable');
    return;
  }
  await assert.rejects(
    () => buildBox(filesConfig(home, notes, path.join(home, 'out'))),
    (error) => {
      assert.equal(error instanceof BoxError, true);
      assert.equal(error.code, 'BOX_CONFIG');
      assert.match(error.message, /Symlink cycle:/);
      assert.match(
        error.message,
        new RegExp(notes.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      );
      return true;
    }
  );
});

test('a directory symlink outside the configured root fails closed', async (t) => {
  const home = await tempHome();
  t.after(() => rm(home, { recursive: true, force: true }));
  const notes = path.join(home, 'notes');
  const outside = path.join(home, 'outside');
  await mkdir(notes, { recursive: true });
  await mkdir(outside, { recursive: true });
  await writeFile(path.join(notes, 'ok.md'), 'ESCAPE_OK_PHRASE\n');
  await writeFile(path.join(outside, 'secret.md'), 'ESCAPE_OUTSIDE_PHRASE\n');
  try {
    await symlink(outside, path.join(notes, 'escape'), 'dir');
  } catch {
    t.skip('symlink privilege unavailable');
    return;
  }
  await assert.rejects(
    () => buildBox(filesConfig(home, notes, path.join(home, 'out'))),
    (error) => {
      assert.equal(error instanceof BoxError, true);
      assert.equal(error.code, 'BOX_CONFIG');
      assert.match(error.message, /Symlink escape:/);
      assert.match(
        error.message,
        new RegExp(outside.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      );
      assert.match(
        error.message,
        new RegExp(notes.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      );
      return true;
    }
  );
});
