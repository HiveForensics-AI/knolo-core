import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { KnoloOpenClawService } from '../dist/index.js';

const caller = { agentId: 'visitor' };

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'knolo-tools-reload-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const auditDir = path.join(root, 'audit');
  const policy = { version: 1, default: 'allow', rules: [] };
  const policyPath = path.join(root, 'policy.json');
  await fs.writeFile(policyPath, JSON.stringify(policy));

  async function edition(day) {
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(`Timetable: ${day}.`),
          meta: { path: 'timetable.md' },
        },
      ],
    });
    const imagePath = path.join(root, `${day}.v5`);
    await fs.writeFile(imagePath, image.bytes);
    return {
      id: 'timetable',
      path: imagePath,
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
      policyPath,
      agents: [caller.agentId],
      principal: 'public:reader',
    };
  }

  const original = await edition('Monday');
  const replacement = await edition('Tuesday');
  const service = await KnoloOpenClawService.create({
    auditDir,
    mounts: [original],
  });
  return { service, original, next: { auditDir, mounts: [replacement] } };
}

async function timetable(service) {
  const { hits } = await service.search({ query: 'timetable' }, caller);
  return hits.map((hit) => hit.excerpt);
}

test('a sequential refresh and replacement serve the new timetable', async (t) => {
  const { service, next } = await fixture(t);
  await service.reload();
  assert.deepEqual(await timetable(service), ['Timetable: Monday.']);
  await service.reload(next);
  assert.deepEqual(await timetable(service), ['Timetable: Tuesday.']);
});

function duringImageRead(t, imagePath, run) {
  const readFile = fs.readFile;
  const read = t.mock.method(fs, 'readFile', async (...args) => {
    const bytes = await readFile(...args);
    if (args[0] === imagePath) await run();
    return bytes;
  });
  syncBuiltinESMExports();
  t.after(() => {
    read.mock.restore();
    syncBuiltinESMExports();
  });
}

test('a slow refresh cannot roll back a completed replacement reload', async (t) => {
  const { service, original, next } = await fixture(t);
  let publishedRoot;
  duringImageRead(t, original.path, async () => {
    await service.reload(next);
    publishedRoot = service.status(caller)[0].stateRoot;
  });

  await service.reload();
  assert.equal(publishedRoot, next.mounts[0].stateRoot);
  assert.deepEqual(await timetable(service), ['Timetable: Tuesday.']);

  await fs.rm(original.path);
  await service.reload();
  assert.equal(service.status(caller)[0].stateRoot, publishedRoot);
});

test('a newer failed reload does not discard a pending replacement', async (t) => {
  const { service, original, next } = await fixture(t);
  let rootAfterFailure;
  duringImageRead(t, next.mounts[0].path, async () => {
    const wrongPin = { ...original, stateRoot: next.mounts[0].stateRoot };
    await assert.rejects(service.reload({ ...next, mounts: [wrongPin] }), {
      code: 'IMAGE_INVALID',
    });
    rootAfterFailure = service.status(caller)[0].stateRoot;
  });

  await service.reload(next);
  assert.equal(rootAfterFailure, original.stateRoot);
  assert.deepEqual(await timetable(service), ['Timetable: Tuesday.']);
});
