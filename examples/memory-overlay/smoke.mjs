// Smoke the cortex memory overlay the way examples/memory-overlay/README.md
// documents it: remember a note, recall it, consolidate the namespace into
// documents, build a V4 pack, mount it, and verify the bytes with the CLI.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const core = await import(
  pathToFileURL(path.join(repoRoot, 'packages/core/dist/index.js')).href
);

test('the memory overlay README flow works end to end', async (t) => {
  const { createCortex, remember, recall, consolidateMemories, buildPack, mountPack } =
    core;

  const cortex = createCortex({ actor: 'notes-app' });
  const { cortex: next } = remember(cortex, {
    kind: 'note',
    text: 'Project alpha uses a local-first memory overlay.',
    labels: ['project.alpha'],
    namespace: 'memory.alpha',
  });

  const hits = recall(next, 'project alpha');
  assert.ok(Array.isArray(hits) && hits.length > 0, 'recall finds the note');
  assert.equal(hits[0].text, 'Project alpha uses a local-first memory overlay.');
  assert.equal(hits[0].kind, 'note');
  assert.ok(hits[0].labels.includes('project.alpha'));

  const docs = consolidateMemories(next, { namespacePrefix: 'memory' });
  assert.ok(Array.isArray(docs) && docs.length > 0, 'consolidation keeps the note');
  assert.equal(docs[0].text, 'Project alpha uses a local-first memory overlay.');

  const bytes = await buildPack(docs);
  assert.ok(bytes instanceof Uint8Array && bytes.length > 0, 'buildPack emits bytes');

  const pack = await mountPack({ src: bytes });
  assert.ok(Array.isArray(pack.blocks) && pack.blocks.length > 0, 'mounted pack has blocks');

  // The README says to verify generated packs with `knolo verify`.
  const tmp = await mkdtemp(path.join(tmpdir(), 'knolo-memory-overlay-'));
  t.after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });
  const packPath = path.join(tmp, 'memory-overlay.knolo');
  await writeFile(packPath, bytes);

  const verified = await new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [path.join(repoRoot, 'packages/cli/bin/knolo.mjs'), 'verify', packPath],
      { cwd: repoRoot, encoding: 'utf8' }
    );
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
  assert.equal(verified.status, 0, verified.stderr || verified.stdout);
  assert.match(verified.stdout, /verified/i);
  assert.doesNotMatch(verified.stderr, /Error/i);
});
