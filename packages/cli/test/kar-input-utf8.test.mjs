import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readBoundedJson, readBoundedText } from '../bin/kar-limits.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(here, '../bin/knolo.mjs');
const manual = path.resolve(here, '../../../examples/kar-ceg/manual');

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-utf8-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('readBoundedText and readBoundedJson fail on invalid UTF-8 instead of replacing it', (t) => {
  const dir = scratch(t);
  const bad = path.join(dir, 'bad.json');
  writeFileSync(bad, Buffer.from('{"name":"a\xffb"}', 'latin1'));
  for (const read of [readBoundedText, readBoundedJson]) {
    assert.throws(
      () => read(bad),
      (error) =>
        /^KAR_INPUT_NOT_UTF8: .*bad\.json is not valid UTF-8\.$/.test(
          error.message
        )
    );
  }
  // Invalid sequences: a bad continuation byte, a sequence cut at end of file,
  // an overlong encoding, and a surrogate encoded in UTF-8.
  for (const [name, bytes] of [
    ['bad-continuation', [0x22, 0xe2, 0x82, 0x22]],
    ['cut-at-eof', [0x7b, 0xe2, 0x82]],
    ['overlong', [0xc0, 0xaf]],
    ['encoded-surrogate', [0xed, 0xa0, 0x80]],
  ]) {
    const file = path.join(dir, name + '.txt');
    writeFileSync(file, Buffer.from(bytes));
    assert.throws(
      () => readBoundedText(file),
      (error) =>
        error.message.startsWith('KAR_INPUT_NOT_UTF8: ') &&
        error.cause instanceof TypeError,
      name
    );
  }

  // Valid input is unchanged: multi-byte text, a byte-order mark, a missing file.
  const good = path.join(dir, 'good.json');
  writeFileSync(good, '\ufeff{"name":"caf\u00e9 \u20ac \u{1F600}"}');
  assert.deepEqual(readBoundedJson(good), {
    name: 'caf\u00e9 \u20ac \u{1F600}',
  });
  assert.throws(
    () => readBoundedText(path.join(dir, 'missing.json')),
    /ENOENT/
  );
  // A U+FFFD that the file really contains is valid UTF-8 and is kept.
  const replacement = path.join(dir, 'replacement.json');
  writeFileSync(replacement, '{"name":"a�b"}');
  assert.equal(readBoundedText(replacement), '{"name":"a�b"}');
  assert.deepEqual(readBoundedJson(replacement), { name: 'a�b' });
  // An empty file is valid text.
  const empty = path.join(dir, 'empty.txt');
  writeFileSync(empty, '');
  assert.equal(readBoundedText(empty), '');
});

test('the existing file-type and size errors are unchanged', (t) => {
  const dir = scratch(t);
  assert.throws(
    () => readBoundedText(dir),
    (error) => error.message === `KAR_INPUT_NOT_A_FILE: ${dir}`
  );
  const big = path.join(dir, 'big.txt');
  writeFileSync(big, 'x'.repeat(11));
  assert.throws(
    () => readBoundedText(big, 10),
    (error) =>
      error.message === `KAR_INPUT_TOO_LARGE: ${big} is 11 bytes; limit is 10.`
  );
  // Too large is reported before the encoding is checked.
  const bigBad = path.join(dir, 'big-bad.txt');
  writeFileSync(bigBad, Buffer.from([0xff, 0xff, 0xff]));
  assert.throws(() => readBoundedText(bigBad, 2), /KAR_INPUT_TOO_LARGE/);
});

test('knolo kar graph review refuses a CEG source with an invalid UTF-8 byte', (t) => {
  const dir = scratch(t);
  cpSync(manual, dir, { recursive: true });
  const run = () =>
    spawnSync(
      process.execPath,
      [
        cliPath,
        'kar',
        'graph',
        'review',
        'knowledge.ceg.yaml',
        '--image',
        'knowledge.knolo',
      ],
      { cwd: dir, encoding: 'utf8' }
    );
  const clean = run();
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /Cancellation/);

  const source = path.join(dir, 'knowledge.ceg.yaml');
  const bytes = readFileSync(source);
  const marker = Buffer.from('label: Cancellation');
  assert.notEqual(bytes.indexOf(marker), -1);
  writeFileSync(
    source,
    Buffer.concat([
      bytes.subarray(0, bytes.indexOf(marker)),
      Buffer.from('label: Cancel'),
      Buffer.from([0xff]),
      Buffer.from('ation'),
      bytes.subarray(bytes.indexOf(marker) + marker.length),
    ])
  );
  const broken = run();
  assert.equal(broken.status, 1);
  assert.equal(broken.stdout, '');
  assert.match(
    broken.stderr,
    /KAR_INPUT_NOT_UTF8: knowledge\.ceg\.yaml is not valid UTF-8\./
  );
});
