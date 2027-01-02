// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compare } from './compare.mjs';
import { replay, review } from './run.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cuts = JSON.parse(await readFile(join(here, 'cuts.json'), 'utf8'));
const pilot = cuts.approved[0];
const change = (fields) =>
  compare({ approved: [pilot], revised: [{ ...pilot, ...fields }] })[0].rule;

test('editorial changes use stable cue IDs across reordering and removal', () => {
  assert.deepEqual(compare(cuts), [
    { id: 'C002', rule: 'VXKEEP' },
    { id: 'C001', rule: 'VXMOVE' },
    { id: 'C003', rule: 'VXWORDS' },
    { id: 'C004', rule: 'VXROLE' },
    { id: 'C005', rule: 'VXFIT' },
    { id: 'C006', rule: 'VXCAST' },
    { id: 'C008', rule: 'VXNEW' },
    { id: 'C009', rule: 'VXNEW' },
    { id: 'C007', rule: 'VXCUT' },
  ]);
});

test('a new in point is different from a shorter slot', () => {
  assert.equal(change({ startMs: 0 }), 'VXMOVE');
  assert.equal(
    change({ durationMs: pilot.durationMs - 1, startMs: 200 }),
    'VXFIT'
  );
  assert.equal(change({ durationMs: pilot.durationMs + 1 }), 'VXFIT');
});

test('picture-only edits do not change the performer', () => {
  assert.equal(change({ visible: ['Keeper'] }), 'VXKEEP');
  assert.equal(change({ performer: ' ', visible: ['Pilot'] }), 'VXCAST');
  assert.equal(change({ role: '', visible: ['Pilot'] }), 'VXCAST');
  assert.equal(change({ role: 'Keeper' }), 'VXROLE');
  assert.equal(change({ track: 'narration', role: '' }), 'VXROLE');
  assert.equal(change({ track: 'narration' }), 'VXCAST');
  assert.equal(change({ language: 'fr', text: 'Quelle lumière ?' }), 'VXROLE');
});

test('a pickup can be a performance change with the same words', () => {
  assert.equal(change({ direction: 'Under breath' }), 'VXWORDS');
  assert.equal(change({ text: 'Which light!' }), 'VXWORDS');
  assert.equal(change({ text: '哪一盏灯？', durationMs: 1 }), 'VXWORDS');
  assert.equal(change({ text: '   ' }), 'VXCAST');
});

test('silence, new speech and an uncertain source take remain distinct', () => {
  const silent = { id: pilot.id, startMs: 0, durationMs: 800, track: 'silent' };
  assert.deepEqual(compare({ approved: [silent], revised: [] }), []);
  assert.deepEqual(compare({ approved: [], revised: [] }), []);
  assert.equal(
    compare({ approved: [silent], revised: [pilot] })[0].rule,
    'VXNEW'
  );
  assert.equal(
    compare({ approved: [pilot], revised: [silent] })[0].rule,
    'VXCUT'
  );
  assert.equal(change({ track: 'silent' }), 'VXCAST');
  assert.equal(
    compare({ approved: [{ ...pilot, performer: '' }], revised: [pilot] })[0]
      .rule,
    'VXCAST'
  );
});

test('invalid IDs, times and types give the row, not the script', () => {
  for (const key of ['approved', 'revised']) {
    assert.throws(
      () => compare({ ...cuts, [key]: [pilot, pilot] }),
      /cue 2: duplicate ID/u
    );
    for (const fields of [
      { id: 'a personal label' },
      { durationMs: 0 },
      { startMs: 0.5 },
      { track: 'maybe' },
      { text: 4 },
    ]) {
      assert.throws(
        () => compare({ ...cuts, [key]: [{ ...pilot, ...fields }] }),
        (e) =>
          e.message.startsWith(key + ' cue 1:') &&
          !e.message.includes('personal')
      );
    }
  }
});

test('rebuild, mount, decide and replay with no script in shared files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'knolo-pickups-test-'));
  t.after(async () => {
    if (dirname(root) === resolve(tmpdir()))
      await rm(root, { recursive: true, force: true });
  });
  const output = join(root, 'handoff with spaces');
  const changed = structuredClone(cuts);
  for (const c of [...changed.approved, ...changed.revised]) {
    c.text = 'OUTSIDE_DIALOGUE_台词 ' + c.text;
    c.direction = 'OUTSIDE_DIRECTION';
    c.visible = ['OUTSIDE_PICTURE'];
    if (c.performer) c.performer = 'OUTSIDE_CAST' + c.performer;
  }
  const initial = JSON.stringify(changed);
  const sheet = await review(changed, output);
  assert.equal(JSON.stringify(changed), initial);
  assert.deepEqual(
    sheet.map((x) => x.queue),
    [
      'retain',
      'relocate',
      'record',
      'record',
      'fit-check',
      'clarify',
      'record',
      'record',
      'set-aside',
    ]
  );
  assert.deepEqual(
    JSON.parse(await readFile(join(output, 'sheet.json'), 'utf8')),
    sheet
  );
  assert.deepEqual((await readdir(output)).sort(), ['evidence', 'sheet.json']);
  await assert.rejects(review(cuts, output), { code: 'EEXIST' });
  const folder = join(output, 'evidence');
  const files = await readdir(folder);
  assert.equal(files.length, 9);
  for (const file of files) {
    const data = await readFile(join(folder, file));
    assert.equal(data.includes('OUTSIDE_'), false);
    if (file.endsWith('.v5')) {
      assert.deepEqual(data, await readFile(join(here, 'handbook.v5')));
      continue;
    }
    const { receipt } = JSON.parse(data.toString('utf8'));
    assert.equal(Object.hasOwn(receipt, 'caller'), false);
    assert.equal(receipt.query + '.receipt.json', file);
    assert.equal(data.includes(root), false);
    assert.equal(
      sheet.some(({ id }) => data.includes('"' + id + '"')),
      false
    );
  }
  const example = await replay(here, 'VXROLE');
  const live = await replay(folder, 'VXROLE');
  assert.equal(live.objectId, example.objectId);
  assert.deepEqual(live.citation.pack, example.citation.pack);
  assert.equal(live.verified.ok, true);
  assert.equal(live.verified.redactedCaller, true);
  assert.equal(live.queue, 'record');
  // The supplied receipt is genuine, but it covers a different rule.
  await copyFile(
    join(folder, 'VXKEEP.receipt.json'),
    join(folder, 'VXROLE.receipt.json')
  );
  await assert.rejects(
    replay(folder, 'VXROLE'),
    (err) => err.actual === 'VXKEEP' && err.expected === 'VXROLE'
  );
});
