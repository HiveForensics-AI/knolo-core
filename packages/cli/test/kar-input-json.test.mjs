import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseJsonText, readBoundedJson } from '../bin/kar-limits.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(here, '../bin/knolo.mjs');
const manual = path.resolve(here, '../../../examples/kar-ceg/manual');

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-kar-json-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

// Each is a different V8 message: cut off, a bare word, a single-quoted key,
// a trailing comma, text after the value, a lone quote, and a comment.
const BROKEN = [
  ['truncated.json', '{"format":"composition-members-1",'],
  ['word.json', 'nope'],
  ['single-quote.json', "{'format': 'composition-members-1'}"],
  ['trailing-comma.json', '{"a":1,}'],
  ['after-value.json', '{} trailing'],
  ['quote.json', '"'],
  ['comment.json', '{"a":1} // done'],
];

test('readBoundedJson names the file when its text is not JSON', (t) => {
  const dir = scratch(t);
  for (const [name, text] of BROKEN) {
    const file = path.join(dir, name);
    writeFileSync(file, text);
    assert.throws(
      () => readBoundedJson(file),
      (error) =>
        error.message === `KAR_INPUT_NOT_JSON: ${file} is not JSON.` &&
        error.cause instanceof SyntaxError,
      name
    );
  }
  // An empty file is the shortest broken input.
  const empty = path.join(dir, 'empty.json');
  writeFileSync(empty, '');
  assert.throws(
    () => readBoundedJson(empty),
    (error) => error.message === `KAR_INPUT_NOT_JSON: ${empty} is not JSON.`
  );
});

test('parseJsonText keeps the caller path and only wraps syntax errors', () => {
  for (const [text, value] of [
    ['{"a":1}', { a: 1 }],
    ['[1,2]', [1, 2]],
    ['42', 42],
    ['null', null],
    ['"x"', 'x'],
    ['true', true],
    [' \n{"a":[{}]} ', { a: [{}] }],
  ]) {
    assert.deepEqual(parseJsonText(text, 'plan.json'), value, text);
  }
  // The wrapper is a plain Error, not a SyntaxError, and keeps V8's on cause.
  assert.throws(
    () => parseJsonText('{', 'graph.json'),
    (caught) =>
      caught.message === 'KAR_INPUT_NOT_JSON: graph.json is not JSON.' &&
      caught.name === 'Error' &&
      caught.cause instanceof SyntaxError
  );
});

test('valid files, a byte-order mark, a missing file and a directory are unchanged', (t) => {
  const dir = scratch(t);
  const good = path.join(dir, 'good.json');
  writeFileSync(good, '\ufeff{"name":"caf\u00e9 \u20ac \u{1F600}"}');
  assert.deepEqual(readBoundedJson(good), { name: 'caf\u00e9 \u20ac \u{1F600}' });
  // Not a JSON problem: these keep their own errors.
  assert.throws(
    () => readBoundedJson(path.join(dir, 'missing.json')),
    (error) => error.code === 'ENOENT' && !error.message.includes('KAR_INPUT')
  );
  assert.throws(
    () => readBoundedJson(dir),
    (error) => error.message === `KAR_INPUT_NOT_A_FILE: ${dir}`
  );
  // The encoding error is still reported first: the text is never parsed.
  const badUtf8 = path.join(dir, 'bad-utf8.json');
  writeFileSync(badUtf8, Buffer.from('{"name":"a\xffb"}', 'latin1'));
  assert.throws(
    () => readBoundedJson(badUtf8),
    (error) => error.message.startsWith('KAR_INPUT_NOT_UTF8: ')
  );
});

test('kar verify names the result file it cannot parse', (t) => {
  const dir = scratch(t);
  cpSync(manual, dir, { recursive: true });
  const query = readFileSync(path.join(dir, 'query.txt'), 'utf8').trim();
  const args = [
    'kar',
    'verify',
    '--image',
    'knowledge.knolo',
    '--graph',
    'knowledge.kar.json',
    '--plan',
    'plan.json',
    '--query',
    query,
  ];
  const clean = run([...args, '--result', 'result.json'], dir);
  assert.equal(clean.status, 0, clean.stderr);
  assert.equal(clean.stdout.trim(), 'VERIFIED');

  writeFileSync(path.join(dir, 'result.json'), '{"ok": true,');
  const broken = run([...args, '--result', 'result.json'], dir);
  assert.equal(broken.status, 1);
  assert.equal(broken.stdout, '');
  assert.equal(
    broken.stderr.trim(),
    'knolo: KAR_INPUT_NOT_JSON: result.json is not JSON.'
  );
});

test('kar verify names the one broken file out of four JSON inputs', (t) => {
  const dir = scratch(t);
  cpSync(manual, dir, { recursive: true });
  const query = readFileSync(path.join(dir, 'query.txt'), 'utf8').trim();
  writeFileSync(path.join(dir, 'plan.json'), 'not a plan');
  const broken = run(
    [
      'kar',
      'verify',
      '--image',
      'knowledge.knolo',
      '--graph',
      'knowledge.kar.json',
      '--plan',
      'plan.json',
      '--query',
      query,
      '--result',
      'result.json',
    ],
    dir
  );
  assert.equal(broken.status, 1);
  assert.equal(
    broken.stderr.trim(),
    'knolo: KAR_INPUT_NOT_JSON: plan.json is not JSON.'
  );
});

test('kar package names a graph file that is not JSON', (t) => {
  const dir = scratch(t);
  cpSync(manual, dir, { recursive: true });
  const out = path.join(dir, 'package');
  const clean = run(
    ['kar', 'package', '--image', 'knowledge.knolo', '--graph', 'knowledge.kar.json', '--out', out],
    dir
  );
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /KAR PACKAGED/);

  for (const [text, name] of [
    ['{"nodes": [', 'cut.json'],
    ['graph', 'word.json'],
  ]) {
    writeFileSync(path.join(dir, name), text);
    const broken = run(
      ['kar', 'package', '--image', 'knowledge.knolo', '--graph', name, '--out', out],
      dir
    );
    assert.equal(broken.status, 1, name);
    assert.equal(broken.stdout, '', name);
    assert.equal(
      broken.stderr.trim(),
      `knolo: KAR_INPUT_NOT_JSON: ${name} is not JSON.`,
      name
    );
  }
  // A graph with an invalid byte is still an encoding error, not a JSON one.
  writeFileSync(path.join(dir, 'bad-utf8.json'), Buffer.concat([Buffer.from('{"a":"'), Buffer.from([0xff]), Buffer.from('"}')]));
  const utf8 = run(
    ['kar', 'package', '--image', 'knowledge.knolo', '--graph', 'bad-utf8.json', '--out', out],
    dir
  );
  assert.equal(utf8.status, 1);
  assert.equal(
    utf8.stderr.trim(),
    'knolo: KAR_INPUT_NOT_UTF8: bad-utf8.json is not valid UTF-8.'
  );
});

test('cortex explain, attest verify and compose create name the file too', (t) => {
  const dir = scratch(t);
  const file = path.join(dir, 'input.json');
  writeFileSync(file, '{"a": 1,');

  const cortex = run(['cortex', 'explain', file], dir);
  assert.equal(cortex.status, 1);
  assert.equal(cortex.stdout, '');
  assert.equal(
    cortex.stderr.trim(),
    `knolo: KAR_INPUT_NOT_JSON: ${file} is not JSON.`
  );

  const attest = run(['attest', 'verify', file], dir);
  assert.equal(attest.status, 1);
  assert.equal(
    attest.stderr.trim(),
    `knolo: KAR_INPUT_NOT_JSON: ${file} is not JSON.`
  );

  const legacy = run(['verify-attestation', file], dir);
  assert.equal(legacy.status, 1);
  assert.equal(
    legacy.stderr.trim(),
    `knolo: KAR_INPUT_NOT_JSON: ${file} is not JSON.`
  );

  const out = path.join(dir, 'composition');
  const compose = run(['compose', 'create', '--members', file, '--out', out], dir);
  assert.equal(compose.status, 1);
  assert.equal(compose.stdout, '');
  assert.equal(
    compose.stderr.trim(),
    `knolo: KAR_INPUT_NOT_JSON: ${file} is not JSON.`
  );
  // Nothing was written for the failed build.
  assert.equal(existsSync(out), false);
});
