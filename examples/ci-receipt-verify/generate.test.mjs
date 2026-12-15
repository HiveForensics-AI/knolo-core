import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateReceiptBundle } from './generate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'generate.mjs');

test('generateReceiptBundle preserves existing output file when export fails and writes atomically on success', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-ci-receipt-gen-test-'));
  try {
    const outPath = path.join(dir, 'query.receipt.json');
    const sentinel = '{"preserved":true}\n';
    writeFileSync(outPath, sentinel, 'utf8');

    // Failing CLI script must NOT delete or corrupt the pre-existing outPath
    const badCli = path.join(dir, 'fail-cli.mjs');
    writeFileSync(
      badCli,
      'process.stderr.write("simulated export failure\\n"); process.exit(2);\n',
      'utf8'
    );
    await assert.rejects(
      () => generateReceiptBundle({ outPath, cliBin: badCli }),
      /knolo receipt export failed/
    );
    assert.equal(existsSync(outPath), true);
    assert.equal(readFileSync(outPath, 'utf8'), sentinel);

    // Real CLI succeeds and replaces outPath cleanly
    const result = await generateReceiptBundle({ outPath });
    assert.equal(result.ok, true);
    const written = JSON.parse(readFileSync(outPath, 'utf8'));
    assert.equal(written.receipt.receiptId, result.receiptId);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('generate.mjs CLI handles --help and rejects unexpected arguments', () => {
  const helpRes = spawnSync(process.execPath, [SCRIPT, '--help'], {
    encoding: 'utf8',
  });
  assert.equal(helpRes.status, 0, helpRes.stderr);
  assert.match(helpRes.stdout, /Usage:/);

  const badRes = spawnSync(process.execPath, [SCRIPT, '--unknown'], {
    encoding: 'utf8',
  });
  assert.notEqual(badRes.status, 0);
  assert.match(badRes.stderr, /Usage:/);
});
