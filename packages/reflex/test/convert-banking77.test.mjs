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
const SCRIPT = path.join(ROOT, 'scripts/convert-banking77.mjs');

function makeCsvRows(
  count,
  { bom = false, extraBlankLines = false, category = 'card__arrival' } = {}
) {
  const lines = [`${bom ? '\uFEFF' : ''}text,category`];
  for (let i = 0; i < count; i++) {
    lines.push(`"Query number ${i + 1}, with ""quotes""",${category}`);
    if (extraBlankLines && i % 50 === 0) lines.push('');
  }
  return `${lines.join('\r\n')}\r\n`;
}

test('convert-banking77 handles UTF-8 BOM, blank lines, unterminated quotes, missing headers, requiredTerms, and extra args', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-banking77-'));
  try {
    // 1. UTF-8 BOM + CRLF + blank lines + consecutive underscores in category
    const bomCsv = path.join(dir, 'bom.csv');
    const bomOut = path.join(dir, 'bom-out.json');
    writeFileSync(
      bomCsv,
      makeCsvRows(500, { bom: true, extraBlankLines: true }),
      'utf8'
    );
    const bomRes = spawnSync(process.execPath, [SCRIPT, bomCsv, bomOut], {
      encoding: 'utf8',
    });
    assert.equal(bomRes.status, 0, bomRes.stderr);
    const converted = JSON.parse(readFileSync(bomOut, 'utf8'));
    assert.equal(converted.tasks.length, 500);
    assert.deepEqual(converted.tasks[0].expectation.requiredTerms, [
      'card',
      'arrival',
    ]);

    // 2. Unterminated quoted field must fail explicitly instead of silently swallowing rows
    const badQuoteCsv = path.join(dir, 'bad-quote.csv');
    writeFileSync(
      badQuoteCsv,
      'text,category\n"unterminated,card_arrival\n',
      'utf8'
    );
    const badQuoteRes = spawnSync(
      process.execPath,
      [SCRIPT, badQuoteCsv, bomOut],
      { encoding: 'utf8' }
    );
    assert.notEqual(badQuoteRes.status, 0);
    assert.match(badQuoteRes.stderr, /unterminated quoted field/i);

    // 3. Missing required header columns must report missing columns
    const badHeaderCsv = path.join(dir, 'bad-header.csv');
    writeFileSync(badHeaderCsv, 'foo,bar\na,b\n', 'utf8');
    const badHeaderRes = spawnSync(
      process.execPath,
      [SCRIPT, badHeaderCsv, bomOut],
      { encoding: 'utf8' }
    );
    assert.notEqual(badHeaderRes.status, 0);
    assert.match(badHeaderRes.stderr, /header must include/i);

    // 4. Blank lines must not inflate row count past 500
    const shortCsv = path.join(dir, 'short.csv');
    writeFileSync(
      shortCsv,
      `text,category\n${'\n'.repeat(505)}hello,card_arrival\n`,
      'utf8'
    );
    const shortRes = spawnSync(process.execPath, [SCRIPT, shortCsv, bomOut], {
      encoding: 'utf8',
    });
    assert.notEqual(shortRes.status, 0);
    assert.match(shortRes.stderr, /contains only 1 rows/);

    // 5. Unexpected extra CLI arguments must be rejected
    const extraRes = spawnSync(
      process.execPath,
      [SCRIPT, bomCsv, bomOut, 'extra-arg'],
      { encoding: 'utf8' }
    );
    assert.notEqual(extraRes.status, 0);
    assert.match(extraRes.stderr, /Usage:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
