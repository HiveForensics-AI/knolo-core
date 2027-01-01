import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createKnowledgeImageV5 } from '@knolo/core';

import { fitSearchJson, KnoloOpenClawService } from '../dist/index.js';

const empty = { version: 1, hits: [], receipts: [] };
function projection(result, hits) {
  const json = JSON.stringify({ ...result, hits });
  return {
    ok: true,
    json,
    bytes: new TextEncoder().encode(json).byteLength,
    omittedHits: result.hits.length - hits.length,
  };
}

test('empty searches still need an envelope, and invalid budgets throw', () => {
  const full = projection(empty, []);
  for (const n of [-1, -0, 4.2, NaN, Infinity, 2 ** 53, '300']) {
    assert.throws(() => fitSearchJson(empty, n), RangeError);
  }
  assert.deepEqual(fitSearchJson(empty, 0), {
    ok: false,
    minimumBytes: full.bytes,
  });
  assert.deepEqual(fitSearchJson(empty, full.bytes), full);
});

test('reject incomplete or unreadable envelopes before quoting a budget', () => {
  const inputs = [
    { hits: [], receipts: [] },
    { ...empty, version: 2 },
    { ...empty, hits: {} },
    { version: 1, hits: [] },
    { ...empty, receipts: null },
    {
      version: 1,
      hits: [],
      get receipts() {
        throw new Error('unavailable');
      },
    },
  ];
  for (const result of inputs) {
    for (const budget of [0, 8192]) {
      assert.throws(() => fitSearchJson(result, budget), {
        name: 'TypeError',
        message: 'Expected a stable search result from the service.',
      });
    }
  }
});

test('spend by rank across images and keep each prefix in service order', () => {
  const hit = (imageId, excerpt) => ({ imageId, excerpt });
  const a = hit('a', 'Line 1\n"纸张" 📎');
  const b = hit('b', 'Text\\path');
  const a2 = hit('a', '2');
  const a3 = hit('a', '3');
  const b2 = hit('b', '2');
  const b3 = hit('b', '3');
  const result = { ...empty, hits: [a, a2, a3, b, b2, b3] };
  const expected = projection(result, [a, a2, b, b2]);
  assert.deepEqual(fitSearchJson(result, expected.bytes), expected);

  // A large second hit blocks only its own image and cannot be skipped
  // to admit that image's smaller third hit.
  a2.excerpt = 'not enough space'.repeat(100);
  const rest = projection(result, [a, b, b2, b3]);
  assert.deepEqual(fitSearchJson(result, rest.bytes + 100), rest);
});

test('a bounded multi-image reply keeps complete hits and replayable receipts', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-json-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const policy = { version: 1, default: 'allow', rules: [] };
  const policyPath = path.join(root, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));

  async function mount(id, lines) {
    const image = createKnowledgeImageV5({
      actor: 'response-test',
      policy,
      objects: lines.map((line, i) => ({
        kind: 'chunk',
        meta: { path: `${id}/${i}.md` },
        bytes: new TextEncoder().encode(line),
      })),
    });
    const file = path.join(root, `${id}.v5`);
    await writeFile(file, image.bytes);
    return {
      id,
      path: file,
      policyPath,
      stateRoot: image.stateRoot,
      agents: ['desk'],
      principal: 'box:reader',
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
    };
  }

  const service = await KnoloOpenClawService.create({
    auditDir: path.join(root, 'audit'),
    mounts: [
      await mount('guide', ['Parcel label 📎', 'Parcel "A"\nmanual']),
      await mount('empty', ['Daily inventory']),
      await mount('desk', ['Parcel 取件 at booth 3']),
    ],
  });
  const result = await service.search({ query: 'parcel' }, { agentId: 'desk' });
  const original = structuredClone(result);
  assert.equal(result.receipts.length, 3);
  assert.deepEqual(
    result.hits.map((h) => h.imageId),
    ['guide', 'guide', 'desk']
  );
  const first = projection(result, [result.hits[0], result.hits[2]]);
  assert.deepEqual(fitSearchJson(result, first.bytes - 1), {
    ok: false,
    minimumBytes: first.bytes,
  });
  assert.deepEqual(fitSearchJson(result, first.bytes), first);
  const full = projection(result, result.hits);
  assert.deepEqual(fitSearchJson(result, full.bytes), full);
  assert.equal(full.json, JSON.stringify(result));
  assert.deepEqual(result, original);
  for (const ref of JSON.parse(first.json).receipts) {
    await service.verifyReceipt(ref.receiptId);
  }
});
