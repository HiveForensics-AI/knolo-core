import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const SCRIPT = path.join(ROOT, 'scripts/convert-clinc-oos.mjs');

function makeClincFixture() {
  const testRows = [];
  for (let i = 0; i < 150; i++) {
    const intent = `intent_${String(i + 1).padStart(3, '0')}`;
    // Include leading/trailing whitespace on the first intent to verify trimming merges into one bucket
    testRows.push([
      `  example 1 for ${intent}  `,
      i === 0 ? `  ${intent}  ` : intent,
    ]);
    testRows.push([`example 2 for ${intent}`, intent]);
    testRows.push([`example 3 for ${intent}`, intent]);
  }
  const oosRows = [];
  for (let i = 0; i < 50; i++) {
    oosRows.push([`  oos example ${i + 1}  `, i === 0 ? ' oos ' : 'oos']);
  }
  return { test: testRows, oos_test: oosRows };
}

test('convert-clinc-oos trims intents, rejects malformed root/entries, and rejects extra CLI args', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-clinc-oos-'));
  try {
    const validPath = path.join(dir, 'data_full.json');
    const outPath = path.join(dir, 'out.json');
    writeFileSync(validPath, JSON.stringify(makeClincFixture()), 'utf8');

    // 1. Padded intent names and padded oos label should normalize cleanly into 150 intents + 50 oos
    const okRes = spawnSync(process.execPath, [SCRIPT, validPath, outPath], {
      encoding: 'utf8',
    });
    assert.equal(okRes.status, 0, okRes.stderr);
    const dataset = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(dataset.tasks.length, 500);
    assert.equal(dataset.tasks[0].family, 'intent_001');
    assert.equal(dataset.tasks[0].expectedIntent, 'intent_001');
    assert.equal(dataset.tasks[450].expectedIntent, 'oos');

    // 2. Non-object JSON root must fail with a structured validation error, not TypeError
    const nullPath = path.join(dir, 'null.json');
    writeFileSync(nullPath, 'null', 'utf8');
    const nullRes = spawnSync(process.execPath, [SCRIPT, nullPath, outPath], {
      encoding: 'utf8',
    });
    assert.notEqual(nullRes.status, 0);
    assert.match(nullRes.stderr, /CLINC source must be a JSON object/);
    assert.doesNotMatch(nullRes.stderr, /TypeError/);

    // 3. Non-string entry values must fail cleanly instead of throwing text?.trim TypeError
    const badEntryPath = path.join(dir, 'bad-entry.json');
    writeFileSync(
      badEntryPath,
      JSON.stringify({ test: [[123, 'weather']], oos_test: [] }),
      'utf8'
    );
    const badEntryRes = spawnSync(
      process.execPath,
      [SCRIPT, badEntryPath, outPath],
      { encoding: 'utf8' }
    );
    assert.notEqual(badEntryRes.status, 0);
    assert.match(badEntryRes.stderr, /must be a \[text, intent\] string pair/);
    assert.doesNotMatch(badEntryRes.stderr, /TypeError/);

    // 4. Extra unexpected CLI argument must be rejected
    const extraRes = spawnSync(
      process.execPath,
      [SCRIPT, validPath, outPath, 'extra-arg'],
      { encoding: 'utf8' }
    );
    assert.notEqual(extraRes.status, 0);
    assert.match(extraRes.stderr, /Usage:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
