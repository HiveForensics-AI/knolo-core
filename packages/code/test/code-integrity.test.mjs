import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildPack, mountPackFromBuffer, packDigest } from '@knolo/core';

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const sampleDir = path.join(rootDir, 'examples/sample');
const cliPath = path.join(rootDir, 'bin/knolo-code.mjs');

const code = await import('../dist/index.js');

async function mkdirTemp(prefix = 'knolo-code-integrity-') {
  const dir = path.join(
    os.tmpdir(),
    `${prefix}${Date.now()}-${Math.random().toString(16).slice(2)}`
  );
  await mkdir(dir, { recursive: true });
  return dir;
}

async function tempSample() {
  const dir = await mkdirTemp();
  await cp(sampleDir, dir, { recursive: true });
  return dir;
}

async function trySymlink(target, linkPath, type) {
  try {
    await symlink(target, linkPath, type);
    return true;
  } catch (error) {
    if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
      return false;
    }
    throw error;
  }
}

async function writeCraftedPack(dir, docs) {
  const bytes = await buildPack(docs, { format: 4, graph: { enabled: false } });
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  const pack = mountPackFromBuffer(copy);
  const pin = {
    version: 1,
    fileSha256: code.sha256(bytes),
    packDigest: packDigest(pack),
    docs: docs.length,
    chunkers: [code.PYTHON_CHUNKER, code.typescriptChunkerId()].sort(),
  };
  const knoloDir = path.join(dir, '.knolo');
  await mkdir(knoloDir, { recursive: true });
  await writeFile(path.join(knoloDir, code.PACK_NAME), bytes);
  await writeFile(
    path.join(knoloDir, code.PIN_NAME),
    `${JSON.stringify(pin, null, 2)}\n`
  );
  return pin;
}

test('buildCodeImage refuses a symlinked .knolo directory and writes nothing through it', async () => {
  const dir = await tempSample();
  const outside = await mkdirTemp('knolo-code-outside-');
  const inside = path.join(dir, 'redirect-target');
  try {
    await mkdir(inside, { recursive: true });
    const linkedInside = await trySymlink(
      inside,
      path.join(dir, '.knolo'),
      'dir'
    );
    if (!linkedInside) return;
    await assert.rejects(code.buildCodeImage(dir), (error) => {
      assert.equal(error.code, 'CODE_PATH_ESCAPE');
      return true;
    });
    assert.deepEqual(await readdir(inside), []);

    await rm(path.join(dir, '.knolo'), { force: true });
    await symlink(outside, path.join(dir, '.knolo'), 'dir');
    await assert.rejects(code.buildCodeImage(dir), (error) => {
      assert.equal(error.code, 'CODE_PATH_ESCAPE');
      return true;
    });
    assert.deepEqual(await readdir(outside), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test('buildCodeImage does not follow pre-planted .tmp symlinks and rejects symlinked artifact files', async () => {
  const dir = await tempSample();
  const outside = await mkdirTemp('knolo-code-victim-');
  try {
    const knoloDir = path.join(dir, '.knolo');
    await mkdir(knoloDir, { recursive: true });
    const victimPack = path.join(outside, 'victim-pack.txt');
    const victimPin = path.join(outside, 'victim-pin.txt');
    await writeFile(victimPack, 'sentinel-pack-untouched');
    await writeFile(victimPin, 'sentinel-pin-untouched');

    const linkedPackTmp = await trySymlink(
      victimPack,
      path.join(knoloDir, `${code.PACK_NAME}.tmp`)
    );
    if (!linkedPackTmp) return;
    await symlink(victimPin, path.join(knoloDir, `${code.PIN_NAME}.tmp`));

    const pin = await code.buildCodeImage(dir);
    assert.equal(pin.version, 1);
    assert.equal(await readFile(victimPack, 'utf8'), 'sentinel-pack-untouched');
    assert.equal(await readFile(victimPin, 'utf8'), 'sentinel-pin-untouched');

    await rm(path.join(knoloDir, code.PACK_NAME), { force: true });
    await symlink(victimPack, path.join(knoloDir, code.PACK_NAME));
    await assert.rejects(code.buildCodeImage(dir), (error) => {
      assert.equal(error.code, 'CODE_PATH_ESCAPE');
      return true;
    });
    assert.equal(await readFile(victimPack, 'utf8'), 'sentinel-pack-untouched');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test('loadCodeImage refuses symlinked .knolo artifacts while permitting a symlinked workspace root', async () => {
  const realWorkspace = await tempSample();
  const symlinkedDotKnolo = await mkdirTemp('knolo-code-linkdir-');
  const symlinkedPack = await mkdirTemp('knolo-code-linkpack-');
  const symlinkedPin = await mkdirTemp('knolo-code-linkpin-');
  const aliasRoot = `${realWorkspace}-alias`;
  try {
    await code.buildCodeImage(realWorkspace);
    const realKnolo = path.join(realWorkspace, '.knolo');
    const realPack = path.join(realKnolo, code.PACK_NAME);
    const realPin = path.join(realKnolo, code.PIN_NAME);

    const linked = await trySymlink(
      realKnolo,
      path.join(symlinkedDotKnolo, '.knolo'),
      'dir'
    );
    if (!linked) return;

    await assert.rejects(code.loadCodeImage(symlinkedDotKnolo), (error) => {
      assert.equal(error.code, 'CODE_PATH_ESCAPE');
      return true;
    });
    const statusViaLink = await code.codeImageStatus(symlinkedDotKnolo);
    assert.equal(statusViaLink.ok, false);
    assert.equal(statusViaLink.error, 'CODE_PATH_ESCAPE');

    await mkdir(path.join(symlinkedPack, '.knolo'), { recursive: true });
    await symlink(realPack, path.join(symlinkedPack, '.knolo', code.PACK_NAME));
    await cp(realPin, path.join(symlinkedPack, '.knolo', code.PIN_NAME));
    const queryViaPackLink = await code.codeImageQuery({
      root: symlinkedPack,
      query: 'addRouteHandler',
    });
    assert.equal(queryViaPackLink.ok, false);
    assert.equal(queryViaPackLink.error, 'CODE_PATH_ESCAPE');
    assert.equal(
      JSON.stringify(queryViaPackLink).includes('addRouteHandler'),
      false
    );

    await mkdir(path.join(symlinkedPin, '.knolo'), { recursive: true });
    await cp(realPack, path.join(symlinkedPin, '.knolo', code.PACK_NAME));
    await symlink(realPin, path.join(symlinkedPin, '.knolo', code.PIN_NAME));
    await assert.rejects(code.loadCodeImage(symlinkedPin), (error) => {
      assert.equal(error.code, 'CODE_PATH_ESCAPE');
      return true;
    });

    await symlink(realWorkspace, aliasRoot, 'dir');
    const loadedViaAlias = await code.loadCodeImage(aliasRoot);
    assert.equal(loadedViaAlias.pin.version, 1);
    const rebuiltViaAlias = await code.buildCodeImage(aliasRoot);
    assert.equal(rebuiltViaAlias.packDigest, loadedViaAlias.pin.packDigest);
  } finally {
    await rm(aliasRoot, { recursive: true, force: true });
    await rm(realWorkspace, { recursive: true, force: true });
    await rm(symlinkedDotKnolo, { recursive: true, force: true });
    await rm(symlinkedPack, { recursive: true, force: true });
    await rm(symlinkedPin, { recursive: true, force: true });
  }
});

test('tampered pin docs count and malformed chunkers fail closed with CODE_PIN_MISMATCH', async () => {
  const dir = await tempSample();
  try {
    const validPin = await code.buildCodeImage(dir);
    const pinPath = path.join(dir, '.knolo', code.PIN_NAME);

    const invalidPins = [
      { ...validPin, docs: validPin.docs + 5 },
      { ...validPin, docs: 0 },
      { ...validPin, docs: -1 },
      { ...validPin, docs: 1.5 },
      { ...validPin, chunkers: [] },
      { ...validPin, chunkers: [123, null, { bad: true }] },
      { ...validPin, chunkers: [code.PYTHON_CHUNKER, ''] },
    ];

    for (const badPin of invalidPins) {
      await writeFile(pinPath, `${JSON.stringify(badPin, null, 2)}\n`);
      const status = await code.codeImageStatus(dir);
      assert.equal(status.ok, false, JSON.stringify(badPin));
      assert.equal(status.error, 'CODE_PIN_MISMATCH', JSON.stringify(badPin));
      const queried = await code.codeImageQuery({
        root: dir,
        query: 'addRouteHandler',
      });
      assert.equal(queried.ok, false, JSON.stringify(badPin));
      assert.equal(queried.error, 'CODE_PIN_MISMATCH', JSON.stringify(badPin));
      assert.equal(JSON.stringify(queried).includes('addRouteHandler'), false);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('crafted pack with malformed headings, prefix/kind mismatch, or bad line ranges fails closed with CODE_RECEIPT', async () => {
  const badCases = [
    {
      label: 'chunk id missing # delimiter',
      doc: {
        id: 'spoofed.ts',
        namespace: 'function',
        heading: '[chunk/spoofed.ts] function evil L1-L2',
        text: 'export function evil() { return 1; }',
      },
      chunkId: 'chunk/spoofed.ts',
    },
    {
      label: 'chunk prefix with structure kind',
      doc: {
        id: 'routes.ts',
        namespace: 'structure',
        heading: '[chunk/routes.ts#L1-L2/function/foo] structure foo L1-L2',
        text: 'file routes.ts',
      },
      chunkId: 'chunk/routes.ts#L1-L2/function/foo',
    },
    {
      label: 'structure prefix with function kind',
      doc: {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[structure/routes.ts] function foo L1-L2',
        text: 'export function foo() { return 1; }',
      },
      chunkId: 'structure/routes.ts',
    },
    {
      label: 'inverted line range',
      doc: {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[chunk/routes.ts#L5-L2/function/foo] function foo L5-L2',
        text: 'export function foo() { return 1; }',
      },
      chunkId: 'chunk/routes.ts#L5-L2/function/foo',
    },
    {
      label: 'zero start line',
      doc: {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[chunk/routes.ts#L0-L2/function/foo] function foo L0-L2',
        text: 'export function foo() { return 1; }',
      },
      chunkId: 'chunk/routes.ts#L0-L2/function/foo',
    },
    {
      label: 'path traversal segment in heading',
      doc: {
        id: '../escape.ts',
        namespace: 'structure',
        heading: '[structure/../escape.ts] structure escape L1-L2',
        text: 'file ../escape.ts',
      },
      chunkId: 'structure/../escape.ts',
    },
  ];

  for (const scenario of badCases) {
    const dir = await mkdirTemp('knolo-code-heading-');
    try {
      await writeCraftedPack(dir, [scenario.doc]);
      const expanded = await code.codeImageExpand({
        root: dir,
        chunkId: scenario.chunkId,
      });
      assert.equal(expanded.ok, false, scenario.label);
      assert.equal(expanded.error, 'CODE_RECEIPT', scenario.label);
      assert.equal(JSON.stringify(expanded).includes('return 1'), false);

      const queried = await code.codeImageQuery({
        root: dir,
        query: 'function',
      });
      assert.equal(queried.ok, false, scenario.label);
      assert.equal(queried.error, 'CODE_RECEIPT', scenario.label);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

test('crafted pack with heading vs docId/namespace spoofing or duplicate chunk ids fails closed with CODE_RECEIPT', async () => {
  const dirSpoofDoc = await mkdirTemp('knolo-code-spoof-doc-');
  const dirSpoofNs = await mkdirTemp('knolo-code-spoof-ns-');
  const dirDupId = await mkdirTemp('knolo-code-dup-id-');
  try {
    await writeCraftedPack(dirSpoofDoc, [
      {
        id: 'evil.ts',
        namespace: 'structure',
        heading: '[structure/routes.ts] structure routes L1-L5',
        text: 'file routes.ts\nexport function spoofedTarget()',
      },
    ]);
    const structureSpoofDoc = await code.codeImageStructure(
      'routes.ts',
      dirSpoofDoc
    );
    assert.equal(structureSpoofDoc.ok, false);
    assert.equal(structureSpoofDoc.error, 'CODE_RECEIPT');
    assert.equal(
      JSON.stringify(structureSpoofDoc).includes('spoofedTarget'),
      false
    );
    const querySpoofDoc = await code.codeImageQuery({
      root: dirSpoofDoc,
      query: 'spoofedTarget',
    });
    assert.equal(querySpoofDoc.ok, false);
    assert.equal(querySpoofDoc.error, 'CODE_RECEIPT');

    await writeCraftedPack(dirSpoofNs, [
      {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[structure/routes.ts] structure routes L1-L5',
        text: 'file routes.ts\nexport function spoofedKind()',
      },
    ]);
    const expandSpoofNs = await code.codeImageExpand({
      root: dirSpoofNs,
      chunkId: 'structure/routes.ts',
    });
    assert.equal(expandSpoofNs.ok, false);
    assert.equal(expandSpoofNs.error, 'CODE_RECEIPT');
    assert.equal(JSON.stringify(expandSpoofNs).includes('spoofedKind'), false);

    await writeCraftedPack(dirDupId, [
      {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[chunk/routes.ts#L1-L2/function/dup] function dup L1-L2',
        text: 'export function dup() { return "first"; }',
      },
      {
        id: 'routes.ts',
        namespace: 'function',
        heading: '[chunk/routes.ts#L1-L2/function/dup] function dup L1-L2',
        text: 'export function dup() { return "second"; }',
      },
    ]);
    const expandDup = await code.codeImageExpand({
      root: dirDupId,
      chunkId: 'chunk/routes.ts#L1-L2/function/dup',
    });
    assert.equal(expandDup.ok, false);
    assert.equal(expandDup.error, 'CODE_RECEIPT');
  } finally {
    await rm(dirSpoofDoc, { recursive: true, force: true });
    await rm(dirSpoofNs, { recursive: true, force: true });
    await rm(dirDupId, { recursive: true, force: true });
  }
});

test('codeImageExpand rejects NaN, Infinity, and invalid ranges even after an un-sliced cached expand', async () => {
  const dir = await tempSample();
  try {
    await code.buildCodeImage(dir);
    const queried = await code.codeImageQuery({
      root: dir,
      query: 'addRouteHandler',
      topK: 5,
    });
    assert.equal(queried.ok, true);
    const chunkId = queried.chunks.find(
      (chunk) => chunk.name === 'addRouteHandler'
    ).id;

    // Populate the cache with an un-sliced expand ({ start: null, end: null }).
    const full = await code.codeImageExpand({ root: dir, chunkId });
    assert.equal(full.ok, true);
    assert.equal(full.chunks.length, 1);

    // None of these invalid ranges may hit the cached full-chunk entry.
    for (const badRange of [
      { start: Number.NaN, end: Number.NaN },
      { start: Number.NaN },
      { end: Number.NaN },
      { start: Number.POSITIVE_INFINITY },
      { end: Number.POSITIVE_INFINITY },
      { start: Number.NEGATIVE_INFINITY },
      { start: -1, end: 4 },
      { start: 10, end: 4 },
      { start: 1.5, end: 4 },
    ]) {
      const result = await code.codeImageExpand({
        root: dir,
        chunkId,
        ...badRange,
      });
      assert.equal(result.ok, false, JSON.stringify(badRange));
      assert.equal(result.error, 'CODE_RANGE', JSON.stringify(badRange));
      assert.equal(JSON.stringify(result).includes('addRouteHandler'), false);
    }

    const emptyQuery = await code.codeImageQuery({ root: dir, query: '   ' });
    assert.equal(emptyQuery.ok, false);
    assert.equal(emptyQuery.error, 'CODE_QUERY');

    const emptyStructure = await code.codeImageStructure('   ', dir);
    assert.equal(emptyStructure.ok, false);
    assert.equal(emptyStructure.error, 'CODE_QUERY');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('cli fails closed on missing flag values, unknown or disallowed flags, invalid numeric flags, and extra args', async () => {
  const dir = await tempSample();
  const emptyCwd = await mkdirTemp('knolo-code-empty-cwd-');
  try {
    await code.buildCodeImage(dir);
    const queried = await code.codeImageQuery({
      root: dir,
      query: 'addRouteHandler',
    });
    assert.equal(queried.ok, true);
    const chunkId = queried.chunks.find(
      (chunk) => chunk.name === 'addRouteHandler'
    ).id;

    const runCli = (args, cwd = emptyCwd) =>
      spawnSync(process.execPath, [cliPath, ...args], {
        cwd,
        encoding: 'utf8',
      });

    // Missing --root value must not silently build process.cwd().
    const missingRoot = runCli(['build', '--root'], dir);
    assert.equal(missingRoot.status, 1);
    assert.equal(JSON.parse(missingRoot.stdout).error, 'CODE_QUERY');

    const missingStatusRoot = runCli(['status', '--root'], emptyCwd);
    assert.equal(missingStatusRoot.status, 1);
    assert.equal(JSON.parse(missingStatusRoot.stdout).error, 'CODE_QUERY');

    const unknownFlag = runCli(['build', '--root', dir, '--bogus']);
    assert.equal(unknownFlag.status, 1);
    assert.equal(JSON.parse(unknownFlag.stdout).error, 'CODE_QUERY');

    const disallowedFlag = runCli(['build', '--root', dir, '--top-k', '5']);
    assert.equal(disallowedFlag.status, 1);
    assert.equal(JSON.parse(disallowedFlag.stdout).error, 'CODE_QUERY');

    const extraPositional = runCli(['build', '--root', dir, 'extra']);
    assert.equal(extraPositional.status, 1);
    assert.equal(JSON.parse(extraPositional.stdout).error, 'CODE_QUERY');

    const missingTopK = runCli(['query', '--root', dir, '--top-k']);
    assert.equal(missingTopK.status, 1);
    assert.equal(JSON.parse(missingTopK.stdout).error, 'CODE_QUERY');

    const emptyStart = runCli([
      'expand',
      '--root',
      dir,
      '--start',
      '',
      chunkId,
    ]);
    assert.equal(emptyStart.status, 1);
    assert.equal(JSON.parse(emptyStart.stdout).error, 'CODE_RANGE');

    const badStart = runCli([
      'expand',
      '--root',
      dir,
      '--start',
      'abc',
      chunkId,
    ]);
    assert.equal(badStart.status, 1);
    assert.equal(JSON.parse(badStart.stdout).error, 'CODE_RANGE');

    // End-of-flags separator `--` still allows querying text cleanly.
    const withSeparator = runCli([
      'query',
      '--root',
      dir,
      '--',
      'addRouteHandler',
    ]);
    assert.equal(withSeparator.status, 0, withSeparator.stderr);
    assert.equal(JSON.parse(withSeparator.stdout).ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(emptyCwd, { recursive: true, force: true });
  }
});

test('concurrent buildCodeImage calls produce a valid pin without temp-file collisions', async () => {
  const dir = await tempSample();
  try {
    const [first, second, third] = await Promise.all([
      code.buildCodeImage(dir),
      code.buildCodeImage(dir),
      code.buildCodeImage(dir),
    ]);
    assert.equal(first.packDigest, second.packDigest);
    assert.equal(second.packDigest, third.packDigest);
    const loaded = await code.loadCodeImage(dir);
    assert.equal(loaded.pin.packDigest, first.packDigest);
    const entries = await readdir(path.join(dir, '.knolo'));
    assert.deepEqual(entries.sort(), [code.PACK_NAME, code.PIN_NAME]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
