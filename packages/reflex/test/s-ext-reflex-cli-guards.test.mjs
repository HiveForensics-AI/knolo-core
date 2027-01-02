import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const binFile = fileURLToPath(new URL('../bin/reflex.mjs', import.meta.url));

function runCli(args) {
  return spawnSync(process.execPath, [binFile, ...args], {
    encoding: 'utf8',
  });
}

test('reflex CLI rejects invalid UTF-8 JSON, __proto__ JSON keys, malformed/non-canonical base64, and duplicate flags', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'knolo-reflex-cli-guards-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const outPath = path.join(dir, 'out.knolo');

  const badUtf8 = path.join(dir, 'bad-utf8.json');
  writeFileSync(
    badUtf8,
    Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d])
  );
  const resUtf8 = runCli(['build', badUtf8, outPath]);
  assert.notEqual(resUtf8.status, 0);

  const protoJson = path.join(dir, 'proto.json');
  writeFileSync(protoJson, '{"__proto__":{"polluted":true},"sources":[]}');
  const resProto = runCli(['build', protoJson, outPath]);
  assert.notEqual(resProto.status, 0);
  assert.match(resProto.stderr, /__proto__/);

  const badBase64 = path.join(dir, 'bad-b64.json');
  writeFileSync(
    badBase64,
    JSON.stringify({ sources: [{ id: 's1', bytes: '!!!not-base64!!!' }] })
  );
  const resB64 = runCli(['build', badBase64, outPath]);
  assert.notEqual(resB64.status, 0);
  assert.match(resB64.stderr, /base64/i);

  // Non-canonical base64 (non-zero trailing padding bits: 'AB==' decodes to 0x00 whose canonical base64 is 'AA==')
  const nonCanonB64 = path.join(dir, 'non-canon-b64.json');
  writeFileSync(
    nonCanonB64,
    JSON.stringify({ sources: [{ id: 's1', bytes: 'AB==' }] })
  );
  const resNonCanon = runCli(['build', nonCanonB64, outPath]);
  assert.notEqual(resNonCanon.status, 0);
  assert.match(resNonCanon.stderr, /canonical base64/i);

  const bothBytesAndText = path.join(dir, 'both.json');
  writeFileSync(
    bothBytesAndText,
    JSON.stringify({ sources: [{ id: 's1', bytes: 'YWI=', text: 'ab' }] })
  );
  const resBoth = runCli(['build', bothBytesAndText, outPath]);
  assert.notEqual(resBoth.status, 0);
  assert.match(resBoth.stderr, /both bytes and text/i);

  const dupFlag = runCli([
    'evaluate',
    'img.knolo',
    'ns',
    'tasks.json',
    '--mock-pass',
    '--mock-pass',
  ]);
  assert.notEqual(dupFlag.status, 0);
  assert.match(dupFlag.stderr, /Duplicate option: --mock-pass/);
});
