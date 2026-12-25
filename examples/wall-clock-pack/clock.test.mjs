import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readSchedule, resolveSlot } from './clock.mjs';

function card(name) {
  const url = new URL(`./skills/${name}/SKILL.md`, import.meta.url);
  return { objectId: name, content: readFileSync(url, 'utf8') };
}

const island = card('lord-howe');
const rows = readSchedule([card('apia'), island, card('new-york')]);

test('a missing date requires a new time, an uncovered date requires more evidence', () => {
  assert.deepEqual(resolveSlot(rows, 'Pacific/Apia', '2011-12-30T12:00'), {
    status: 'ask-for-new-time',
    objectId: 'apia',
  });
  assert.deepEqual(resolveSlot(rows, 'Pacific/Apia', '2011-12-31T12:00'), {
    status: 'outside-pack',
  });
  assert.equal(
    resolveSlot(rows, 'Pacific/Apia', '2011-12-31T00:00').instant,
    '2011-12-30T10:00Z'
  );
});

test('a repeated minute needs an explicit choice from the cited row', () => {
  const input = [rows, 'Australia/Lord_Howe', '2025-04-06T01:45'];
  const utc = ['2025-04-05T14:45Z', '2025-04-05T15:15Z'];
  assert.deepEqual(resolveSlot(...input), {
    status: 'ask-which-occurrence',
    utc,
    objectId: 'lord-howe',
  });
  for (const instant of utc) {
    assert.deepEqual(resolveSlot(...input, instant), {
      status: 'resolved',
      instant,
      objectId: 'lord-howe',
    });
  }
  assert.equal(
    resolveSlot(...input, '2025-04-05T15:45Z').status,
    'invalid-choice'
  );
});

test('use the requested zone and check choices even for unique times', () => {
  const ny = [rows, 'America/New_York'];
  assert.equal(
    resolveSlot(...ny, '2025-03-09T02:30').status,
    'ask-for-new-time'
  );
  assert.equal(
    resolveSlot(...ny, '2025-03-09T03:00', '2025-03-09T08:00Z').status,
    'invalid-choice'
  );
  assert.equal(resolveSlot(...ny, '2025-11-02T01:30').utc.length, 2);
  assert.equal(resolveSlot(...ny, '2025-04-06T01:45').status, 'outside-pack');
});

test('reject a plausible but incomplete answer even when its sole candidate is valid', () => {
  const content = island.content.replace(', 2025-04-05T15:15Z', '');
  assert.throws(
    () => readSchedule([{ ...island, content }]),
    /Time zone disagreement/
  );
});

test('duplicate evidence cannot replace a previous row', () => {
  assert.throws(() => readSchedule([island, island]), /Duplicate entry/);
});
