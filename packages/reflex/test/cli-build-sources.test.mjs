import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/reflex.mjs'
);
const TEXT = 'Never request a password. Use +/ and ?> safely.';

function input(source) {
  return {
    namespace: 'support',
    sources: [source],
    atoms: [
      {
        schema: 'knolo.reflex.atom/v1',
        type: 'procedure',
        key: 'support.account-recovery',
        scope: { namespace: 'support', locale: 'en' },
        requires: [],
        conflicts: [],
        sourceIds: [],
        body: {
          steps: ['Identify the provider.'],
          mustNot: ['Request a password.'],
        },
      },
    ],
    bundles: [
      {
        schema: 'knolo.reflex.bundle/v1',
        key: 'support.account-recovery.default',
        namespace: 'support',
        atomKeys: ['support.account-recovery'],
        outputSchema: { type: 'object' },
        renderer: 'reflex-renderer-v1',
      },
    ],
  };
}

function build(source) {
  const dir = mkdtempSync(path.join(tmpdir(), 'reflex-cli-sources-'));
  try {
    const inputPath = path.join(dir, 'input.json');
    const outputPath = path.join(dir, 'out.knolo');
    writeFileSync(inputPath, JSON.stringify(input(source)));
    const result = spawnSync(
      process.execPath,
      [cli, 'build', inputPath, outputPath],
      { encoding: 'utf8' }
    );
    return { ...result, written: existsSync(outputPath) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function stateRoot(source) {
  const result = build(source);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).stateRoot;
}

const BYTES_ERROR =
  /^sources\[0\]\.bytes must be base64-encoded bytes or an array of byte values\.$/m;

function assertRejected(source, message, label) {
  const result = build(source);
  assert.equal(result.status, 1, label + ' was accepted');
  assert.match(result.stderr, message, label);
  assert.equal(result.written, false, label + ': no image is written');
}

test('reflex build rejects source bytes that are not base64', () => {
  for (const bytes of [
    TEXT,
    '%%%%',
    'TQ===',
    'TR==',
    'TWFu!',
    'TWFuTQ==TWFu',
    'TWF+_A==',
    // Wrong, extra or lone padding.
    'TWFu==',
    'TWFu=',
    'TQ=',
    'TWE==',
    '=',
    '==',
    // A dangling character.
    'A',
    'TWFuA',
    // Only line breaks are ignored: spaces and tabs would let a sentence pass.
    '  ',
    '\n',
    'TW Fu',
    'TWFu\tTWFu',
    'Refunds within thirty days',
    'Use the help center page',
    'Cancel anytime online now',
  ]) {
    assertRejected({ bytes }, BYTES_ERROR, JSON.stringify(bytes));
  }
});

test('reflex build rejects bytes that are not a string or an array of byte values', () => {
  for (const bytes of [
    123,
    true,
    // Falsy values must not fall back to text.
    0,
    false,
    {},
    { type: 'Buffer' },
    { type: 'Buffer', data: 'TWFu' },
    { type: 'Buffer', data: [256] },
    { length: 3 },
    // Entries outside 0-255 or not integers were truncated by Buffer.from.
    [256],
    [-1],
    [1.5],
    ['a'],
    [null],
    [[1]],
  ]) {
    assertRejected({ bytes, text: TEXT }, BYTES_ERROR, JSON.stringify(bytes));
  }
  for (const text of [5, true, 0, false, {}, ['a']]) {
    assertRejected(
      { text },
      /^sources\[0\]\.text must be a string\.$/m,
      'text ' + JSON.stringify(text)
    );
  }
});

test('reflex build still accepts text and valid base64 bytes', () => {
  const expected = stateRoot({ text: TEXT });
  const encoded = Buffer.from(TEXT).toString('base64');
  assert.match(encoded, /[+/]/, 'fixture differs between base64 and base64url');
  assert.equal(stateRoot({ bytes: encoded }), expected);
  assert.equal(stateRoot({ bytes: encoded.replace(/=+$/, '') }), expected);
  assert.equal(
    stateRoot({ bytes: Buffer.from(TEXT).toString('base64url') }),
    expected
  );
  assert.equal(
    stateRoot({ bytes: encoded.replace(/(.{16})/g, '$1\n') }),
    expected
  );
  assert.equal(
    stateRoot({ bytes: encoded.replace(/(.{16})/g, '$1\r\n') }),
    expected
  );
  // Every padding length, with and without the padding.
  for (const text of ['Man', 'Ma', 'M']) {
    const base64 = Buffer.from(text).toString('base64');
    assert.equal(stateRoot({ bytes: base64 }), stateRoot({ text }), text);
    assert.equal(
      stateRoot({ bytes: base64.replace(/=+$/, '') }),
      stateRoot({ text }),
      text
    );
  }
  // An absent, null or empty bytes field still falls back to text, as before.
  assert.equal(stateRoot({ bytes: '', text: TEXT }), expected);
  assert.equal(stateRoot({ bytes: null, text: TEXT }), expected);
  assert.equal(stateRoot({ text: TEXT }), expected);
  // A missing or null text still means an empty source, as before.
  assert.equal(stateRoot({}), stateRoot({ text: '' }));
  assert.equal(stateRoot({ text: null }), stateRoot({ text: '' }));
  // A non-empty bytes field takes precedence over text, as before.
  assert.equal(stateRoot({ bytes: encoded, text: 5 }), expected);
});

test('reflex build still accepts an array of byte values and a serialized Buffer', () => {
  // Buffer.from() accepted both, so a description written with
  // JSON.stringify(buffer) or a plain array keeps building the same image.
  const expected = stateRoot({ text: TEXT });
  const buffer = Buffer.from(TEXT);
  assert.equal(stateRoot({ bytes: [...buffer] }), expected);
  assert.equal(
    stateRoot({ bytes: JSON.parse(JSON.stringify({ bytes: buffer })).bytes }),
    expected
  );
  // An empty array is still the empty source, even next to a text, as before.
  assert.equal(stateRoot({ bytes: [] }), stateRoot({ text: '' }));
  assert.equal(stateRoot({ bytes: [], text: TEXT }), stateRoot({ text: '' }));
});

test('reflex build reads an array-like object and a hybrid Buffer as Buffer.from did', () => {
  // Buffer.from() read an object with a length as array-like before it looked
  // at type: 'Buffer', so the data array is ignored when "0" is present.
  assert.equal(
    stateRoot({
      bytes: { type: 'Buffer', data: [65], length: 1, 0: 66 },
    }),
    stateRoot({ bytes: [66] })
  );
  assert.notEqual(
    stateRoot({ bytes: { type: 'Buffer', data: [65], length: 1, 0: 66 } }),
    stateRoot({ bytes: [65] })
  );
  // A plain array-like object ({ length, 0, 1, ... }) was accepted too.
  assert.equal(
    stateRoot({ bytes: { 0: 77, 1: 97, 2: 110, length: 3 } }),
    stateRoot({ text: 'Man' })
  );
  assert.equal(
    stateRoot({ bytes: { type: 'Buffer', data: [77, 97, 110] } }),
    stateRoot({ text: 'Man' })
  );
  assert.equal(stateRoot({ bytes: { length: 0 } }), stateRoot({ text: '' }));
  // What Buffer.from truncated or filled in is still rejected.
  for (const bytes of [
    { 0: 77, length: 2 },
    { 0: 256, length: 1 },
    { 0: -1, length: 1 },
    { 0: 1.5, length: 1 },
    { 0: '77', length: 1 },
    { 0: null, length: 1 },
    { length: '0' },
    { length: -1 },
    { length: 1.5 },
    { 0: 77, 1: 97, length: 1.5 },
    { length: null },
    { type: 'Buffer', data: [65], length: '1' },
    { type: 'Buffer', data: [65], length: 2, 0: 65 },
  ]) {
    assertRejected({ bytes, text: TEXT }, BYTES_ERROR, JSON.stringify(bytes));
  }
});

test(
  'the reflex bin is executable and runs when started directly',
  {
    skip: process.platform === 'win32' && 'file modes do not apply on Windows',
  },
  () => {
    assert.notEqual(statSync(cli).mode & 0o111, 0, 'bin/reflex.mjs mode');
    const dir = mkdtempSync(path.join(tmpdir(), 'reflex-cli-direct-'));
    try {
      const inputPath = path.join(dir, 'input.json');
      const outputPath = path.join(dir, 'out.knolo');
      writeFileSync(inputPath, JSON.stringify(input({ text: TEXT })));
      // Started through its shebang, not through process.execPath. The
      // shebang resolves node through PATH, so put the running Node first.
      const result = spawnSync(cli, ['build', inputPath, outputPath], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: [path.dirname(process.execPath), process.env.PATH]
            .filter(Boolean)
            .join(path.delimiter),
        },
      });
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(existsSync(outputPath), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
);
