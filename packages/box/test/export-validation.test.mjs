import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { BoxError, buildBox, exportBox } from '../dist/index.js';

async function setupMultiScopeBox() {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-export-val-'));
  const skills = path.join(home, 'skills', 'guide');
  const memory = path.join(home, 'memory', 'topics');
  await mkdir(skills, { recursive: true });
  await mkdir(memory, { recursive: true });
  await writeFile(
    path.join(skills, 'SKILL.md'),
    'Public release checklist for refunds.\n'
  );
  await writeFile(path.join(memory, 'private.md'), 'Private memory entry.\n');
  const output = path.join(home, 'box');
  const config = {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['box'],
    scopes: {
      files: { roots: [] },
      skills: { roots: [path.join(home, 'skills')] },
      memory: { roots: [path.join(home, 'memory')] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(config);
  return { home, output, config };
}

test('blocked multi-scope export omits path from every image entry because nothing is written', async () => {
  const { home, config } = await setupMultiScopeBox();
  const out = path.join(home, 'export');
  try {
    // skills passes all checks, while memory is blocked by private-scope.
    const report = await exportBox({
      config,
      out,
      license: 'Apache-2.0',
      scopes: ['skills', 'memory'],
    });
    assert.equal(report.ok, false);
    assert.equal(report.images.length, 2);
    for (const image of report.images) {
      assert.equal(Object.hasOwn(image, 'path'), false);
    }
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'memory.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects array scopes and malformed scope pin entries in pins.json with BOX_EXPORT', async () => {
  const { home, output, config } = await setupMultiScopeBox();
  const out = path.join(home, 'export');
  const pinsPath = path.join(output, 'pins.json');
  try {
    await writeFile(pinsPath, JSON.stringify({ version: 1, scopes: [] }));
    await assert.rejects(
      () =>
        exportBox({
          config,
          out,
          license: 'Apache-2.0',
          scopes: ['skills'],
        }),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_EXPORT' &&
        /not a box pin file/.test(error.message)
    );

    for (const badEntry of [
      null,
      'corrupt',
      [],
      { sha256: 123, stateRoot: 'sha256-abc' },
      { sha256: 'abc', stateRoot: '' },
    ]) {
      await writeFile(
        pinsPath,
        JSON.stringify({ version: 1, scopes: { skills: badEntry } })
      );
      await assert.rejects(
        () =>
          exportBox({
            config,
            out,
            license: 'Apache-2.0',
            scopes: ['skills'],
          }),
        (error) =>
          error instanceof BoxError &&
          error.code === 'BOX_EXPORT' &&
          /pins\.json entry for scope skills is malformed/.test(error.message)
      );
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects whitespace-only --out directory with BOX_EXPORT', async () => {
  const { home, config } = await setupMultiScopeBox();
  try {
    await assert.rejects(
      () =>
        exportBox({
          config,
          out: '   ',
          license: 'Apache-2.0',
          scopes: ['skills'],
        }),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_EXPORT' &&
        /Missing --out/.test(error.message)
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
