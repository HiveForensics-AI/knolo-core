// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pack } from './pack.mjs';
import { plan } from './plan.mjs';
import { pin, replay } from './replay.mjs';

test('two valid receipts, only one supports a decision', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'handoff test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'portable');
  assert.deepEqual(await pack(out), pin);
  assert.deepEqual((await readdir(out)).sort(), [
    'files.v5',
    'full.json',
    'short.json',
  ]);
  await assert.rejects(pack(out), { code: 'EEXIST' });
  const full = path.join(out, 'full.json');
  const first = await replay(full);
  assert.equal(first.verify.ok, true);
  assert.equal(first.verify.redactedCaller, true);
  assert.deepEqual(first.cite.pack, pin);
  assert.equal(first.candidates.length, 9);
  assert.equal(first.next, 'export');
  assert.equal(first.worst, 25);
  assert.equal(first.choices.find((c) => c.id === 'merge').worst, 31);
  const short = await replay(path.join(out, 'short.json'));
  assert.equal(short.verify.ok, true);
  assert.deepEqual(short.cite.pack, pin);
  assert.equal(short.status, 'incomplete');
  assert.deepEqual(short.missing, ['runs']);
  assert.ok(!('next' in short));

  const later = await replay(full, ['export=pass']);
  assert.deepEqual(later.cite, first.cite);
  assert.deepEqual(later.local, [['export', 'pass']]);
  assert.deepEqual(later.candidates, ['print', 'tip']);
  assert.equal(later.next, 'print');
  await assert.rejects(replay(full, ['export=pass=fail']), /expected revision/);

  const bad = path.join(out, 'bad.json');
  const bundle = JSON.parse(await readFile(full, 'utf8'));
  bundle.receipt.queryResult.hits.pop();
  await writeFile(bad, JSON.stringify(bundle));
  await assert.rejects(replay(bad), /receipt verify/);
  const image = path.join(out, 'files.v5');
  const bytes = await readFile(image);
  bytes[bytes.length - 1] ^= 1;
  await writeFile(image, bytes);
  await assert.rejects(replay(full), /receipt verify/);
});

async function rows(name) {
  const text = await readFile(
    new URL('./packet/' + name + '.txt', import.meta.url),
    'utf8'
  );
  return JSON.parse(text.slice(text.indexOf('[')));
}
const packet = {
  history: await rows('history'),
  costs: await rows('costs'),
  runs: await rows('runs'),
};

test('simulate every possible culprit, propagating failures forwards', () => {
  const cost = new Map(packet.costs);
  let worst = 0;
  for (const [culprit] of packet.history.slice(1)) {
    const broken = new Set([culprit]);
    for (const [id, ...parents] of packet.history) {
      if (parents.some((p) => broken.has(p))) broken.add(id);
    }
    let spent = 0;
    const observations = [];
    let step = plan(packet);
    while (step.status === 'test') {
      assert.ok(cost.get(step.next));
      spent += cost.get(step.next);
      observations.push([step.next, broken.has(step.next) ? 'fail' : 'pass']);
      const after = plan(packet, observations);
      assert.ok(after.candidates.length < step.candidates.length);
      step = after;
    }
    const ambiguous = culprit === 'wrap' || culprit === 'merge';
    assert.equal(step.status, ambiguous ? 'indistinguishable' : 'identified');
    assert.deepEqual(
      step.candidates,
      ambiguous ? ['wrap', 'merge'] : [culprit]
    );
    worst = Math.max(worst, spent);
  }
  // If print broke, only export separates it from export, and only print
  // separates it from tip. Both builds are mandatory on this path.
  assert.equal(worst, cost.get('export') + cost.get('print'));
});

test('a change of cost or build availability can change the plan', () => {
  const costs = packet.costs.map(([id, cost]) => [
    id,
    id === 'wrap' ? 1 : cost,
  ]);
  const evidence = [
    ['layout', 'pass'],
    ['shape', 'pass'],
    ['merge', 'fail'],
  ];
  assert.equal(plan(packet, evidence).status, 'indistinguishable');
  assert.equal(plan({ ...packet, costs }, evidence).next, 'wrap');
  const failed = plan(packet, [['export', 'fail']]);
  assert.equal(failed.next, 'shape');
  assert.equal(failed.worst, 10);
});

test('reject invalid histories, costs and observations', () => {
  const invalid = (update) => plan({ ...packet, ...update });
  assert.throws(
    () => invalid({ history: [['a'], ['b', 'c']] }),
    /parents before/
  );
  assert.throws(
    () => invalid({ history: [['a'], ['b', 'a'], ['c', 'a']] }),
    /single tip/
  );
  assert.throws(
    () => invalid({ history: Array(17).fill(['a']) }),
    /16 revisions/
  );
  assert.throws(() => invalid({ costs: [] }), /missing cost/);
  assert.throws(() => invalid({ costs: [['base', -1]] }), /invalid cost/);
  assert.throws(() => plan(packet, [['wrap', 'pass']]), /untestable/);
  assert.throws(() => plan(packet, [['absent', 'pass']]), /unknown/);
  assert.throws(() => plan(packet, [['print', 'timeout']]), /expected pass/);
  assert.throws(
    () =>
      plan(packet, [
        ['layout', 'fail'],
        ['merge', 'pass'],
      ]),
    /contradict/
  );
});
