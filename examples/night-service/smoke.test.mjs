// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildAndAsk, cutoff, ready, replay, temporary } from './demo.mjs';
import { departures, explain } from './journey.mjs';
import { issue } from './pack.mjs';

test('Two valid timetable receipts give different answers after midnight', async (t) => {
  await temporary(async (root) => {
    const old = await buildAndAsk(root, 'original');
    const current = await buildAndAsk(root, 'correction');
    const a = await replay('original', old.mount.path, old.bundle);
    const b = await replay('correction', current.mount.path, current.bundle);
    await t.test(
      'The archived caller-redacted receipts replay on fresh builds',
      async () => {
        const checks = JSON.parse(
          await readFile(
            new URL('./proof/checks.json', import.meta.url),
            'utf8'
          )
        );
        for (const [edition, run, live] of [
          ['original', old, a],
          ['correction', current, b],
        ]) {
          const archived = fileURLToPath(
            new URL('./proof/' + edition + '.receipt.json', import.meta.url)
          );
          const { answer, verify, cite } = await replay(
            edition,
            run.mount.path,
            { file: archived, bundleSha256: checks[edition].cite.bundleSha256 }
          );
          assert.deepEqual({ verify, cite }, checks[edition]);
          assert.deepEqual(answer, live.answer);
        }
      }
    );
    await t.test(
      'The change withdraws one Friday exception. No change to the trip list.',
      () => {
        assert.deepEqual(a.answer.first, {
          trip: 'N74',
          service: '20270205/EXTRA',
          departure: '2027-02-06T00:12:00Z',
          arrival: '2027-02-06T00:29:00Z',
          beforeCutoff: true,
        });
        assert.deepEqual(b.answer.first, {
          trip: 'N75',
          service: '20270206/SATURDAY',
          departure: '2027-02-06T00:15:00Z',
          arrival: '2027-02-06T00:31:00Z',
          beforeCutoff: false,
        });
        assert.notEqual(a.answer.evidence.changes, b.answer.evidence.changes);
        assert.deepEqual(explain(a.answer, b.answer), {
          withdrawn: ['20270205,EXTRA,1'],
          added: [],
          oldTrip: 'N74',
          newTrip: 'N75',
          missesCutoffAfterUpdate: true,
        });
        assert.throws(() => explain(b.answer, a.answer));
        assert.throws(
          () =>
            explain(a.answer, {
              ...b.answer,
              evidence: { ...b.answer.evidence, trips: 'different' },
            }),
          /Changed trips/
        );
      }
    );
    await t.test(
      'A valid old image and receipt cannot stand in for the named correction',
      async () => {
        await assert.rejects(
          replay('correction', old.mount.path, old.bundle),
          /Wrong timetable edition/
        );
        await assert.rejects(
          replay('correction', current.mount.path, old.bundle),
          (err) => {
            assert.notEqual(err.status, 0);
            assert.match(String(err.stderr), /pack byte digest mismatch/i);
            return true;
          }
        );
      }
    );
    await t.test(
      'A verified receipt with only two hits gives no departure',
      async () => {
        const partial = await issue(current.mount, 'two', 2);
        const answer = await replay('correction', current.mount.path, partial);
        assert.equal(answer.verify.ok, true);
        assert.equal(answer.answer.status, 'insufficient');
        assert.match(answer.answer.reason, /^missing /);
        assert.ok(!('first' in answer.answer));
      }
    );
    await t.test(
      'A receiver with the original citation rejects a changed range',
      async () => {
        const { bundle } = current;
        const raw = await readFile(bundle.file, 'utf8');
        const changed = bundle.file + '.changed.json';
        const record = JSON.parse(raw);
        record.receipt.returned[0].end -= 1;
        await writeFile(changed, JSON.stringify(record));
        await assert.rejects(
          replay('correction', current.mount.path, {
            ...bundle,
            file: changed,
          }),
          /Unexpected bundle digest/
        );
      }
    );
    await t.test(
      'Even three verified hits are insufficient if they are short excerpts',
      async () => {
        const partial = await issue(current.mount, 'clipped', 3, 96);
        const result = await replay('correction', current.mount.path, partial);
        const saved = JSON.parse(await readFile(partial.file, 'utf8'));
        assert.equal(saved.receipt.returned.length, 3);
        assert.equal(result.verify.ok, true);
        assert.equal(result.answer.reason, 'partial card');
        assert.ok(!('first' in result.answer));
      }
    );
  });
});

test('The service resolver treats the lower bound as inclusive and the cutoff as exclusive', async () => {
  const cards = {};
  for (const name of ['service', 'trips', 'changes']) {
    cards[name] = (
      await readFile(
        new URL('./cards/' + name + '.txt', import.meta.url),
        'utf8'
      )
    )
      .replaceAll('\r\n', '\n')
      .trimEnd();
  }
  assert.equal(departures(cards, ready - 60000, cutoff).first.trip, 'N70');
  assert.equal(
    departures(cards, ready, ready + 5 * 60000).first.beforeCutoff,
    false
  );
  assert.equal(
    departures(cards, ready + 5 * 60000 + 1, cutoff).first.trip,
    'N75'
  );
  assert.equal(departures(cards, ready + 9 * 60000, cutoff).first, null);
  const missingEnd = {
    ...cards,
    changes: cards.changes.replace('END changes', ''),
  };
  assert.throws(
    () => departures(missingEnd, ready, cutoff),
    /Incomplete changes/
  );
});
