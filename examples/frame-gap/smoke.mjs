// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mountKnowledgeImageV5 } from '@knolo/core';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { stages, triage } from './triage.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const bin = (tool, name) =>
  resolve(here, '../../packages', tool, 'bin', name + '.mjs');
const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const query = 'frame trail';
const archive = join(here, 'receipt.json');

function exhaust() {
  // Independent oracle: enumerate physical paths and mask out missing observations.
  const paths = ['---', '+--', '++-', '+++'];
  for (const id of [0, 42, 0xffffffff]) {
    const a = (id - 1) >>> 0;
    const b = (id + 1) >>> 0;
    const options = [
      ['+', ['r', 0, [a, id, b]]],
      ['+', ['r', null, [id]]],
      ['-', ['r', 0, [a, b]]],
      ['?', ['r', 1, [a, b]]],
      ['?', ['r', 0, [a]]],
      ['?', ['r', null, [a, b]]],
      ['?', ['old', 0, [a, id, b]]],
    ];
    for (const x of options)
      for (const y of options)
        for (const z of options) {
          const rows = [x, y, z];
          const data = Object.fromEntries(
            stages.map((s, i) => [s, rows[i][1]])
          );
          const result = triage({ run: 'r', target: id, ...data });
          const candidates = paths.filter((p) =>
            rows.every(([sign], i) => sign === '?' || sign === p[i])
          );
          assert.equal(result.signs, rows.map(([sign]) => sign).join(''));
          assert.deepEqual(
            result.possible,
            candidates.map(
              (p) => ['none', 'ingress', 'decode', 'present'][paths.indexOf(p)]
            )
          );
          if (candidates.length < 2) {
            assert.equal(result.recheck, null);
          } else {
            const cost = stages.map((_, i) => {
              const n = candidates.filter((p) => p[i] === '+').length;
              return Math.max(n, candidates.length - n);
            });
            assert.equal(
              result.recheck,
              stages[cost.indexOf(Math.min(...cost))]
            );
          }
        }
  }
  const row = ['r', 0, [41, 43]];
  const data = {
    run: 'r',
    target: 42,
    ingress: row,
    decode: row,
    present: row,
  };
  for (const bad of [
    null,
    ['r', -1, []],
    ['r', 0, [43, 41]],
    ['r', 0, [41, 41]],
    ['r', 0, [40]],
  ]) {
    assert.throws(() => triage({ ...data, decode: bad }), /Invalid|ordered/);
  }
  assert.throws(() => triage({ ...data, target: 2 ** 32 }), /target/);
}

async function retrieve(cwd, env, config) {
  const client = new Client({ name: 'frame-gap', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [bin('mcp', 'knolo-mcp'), '--config', config],
        env,
        cwd,
      })
    );
    const result = await client.callTool({
      name: 'knolo_search',
      arguments: { query, limit: 10 },
    });
    assert.ok(!result.isError, result.content[0]?.text);
    return result.structuredContent ?? JSON.parse(result.content[0].text);
  } finally {
    await client.close();
  }
}

// Replay a verified trail using only the byte ranges in its receipt.
function extract(image, receipt) {
  assert.equal(receipt.hitCount, 6);
  assert.equal(receipt.query, query);
  const { objects } = mountKnowledgeImageV5(readFileSync(image));
  return receipt.returned.map(({ objectId, start, end }) => {
    const item = objects.find(({ id }) => id === objectId);
    assert.ok(item);
    assert.equal(start, 0);
    assert.equal(end, item.bytes.length, 'Expected a complete case');
    return Buffer.from(item.bytes.subarray(start, end)).toString('utf8');
  });
}

async function replay(dir, skill, revised) {
  const publisher = join(dir, 'publisher');
  const receiver = join(dir, 'receiver');
  const share = join(dir, 'share');
  const env = (home) => ({
    HOME: home,
    USERPROFILE: home,
    TMPDIR: home,
    TEMP: home,
    TMP: home,
  });
  const exec = (home, path, args) =>
    execFileSync(process.execPath, [path, ...args], {
      cwd: home,
      env: env(home),
      encoding: 'utf8',
      timeout: 30000,
      stdio: 'pipe',
    });
  const box = (op, ...args) =>
    exec(publisher, bin('box', 'knolo-box'), [
      op,
      '--config',
      join(publisher, 'box.json'),
      ...args,
    ]);
  const cli = (...args) =>
    JSON.parse(exec(receiver, bin('cli', 'knolo'), args));
  const skills = join(publisher, 'skills');
  mkdirSync(join(skills, 'frame-gap'), { recursive: true });
  writeFileSync(join(skills, 'frame-gap', 'SKILL.md'), skill);
  mkdirSync(join(publisher, 'managed'));
  box(
    'init',
    '--skills',
    skills,
    '--managed-skills',
    join(publisher, 'managed'),
    '--agent',
    'publisher'
  );
  box('build');
  const report = JSON.parse(
    box('export', '--out', share, '--license', 'Apache-2.0')
  );
  assert.deepEqual(
    report.images.map((item) => item.scope),
    ['skills']
  );
  assert.deepEqual(report.overrides, []);
  const pin = report.images[0];
  const image = join(share, 'skills.v5');
  const policy = join(share, 'policy.json');
  copyFileSync(join(publisher, '.knolo', 'box', 'policy.json'), policy);
  // Work from the exported image and policy only.
  rmSync(publisher, { recursive: true });
  mkdirSync(join(receiver, 'audit'), { recursive: true });
  const config = join(receiver, 'mcp.json');
  cli(
    'mount',
    'add',
    'sha256:' + pin.sha256,
    '--path',
    image,
    '--policy',
    policy,
    '--id',
    'skills',
    '--config',
    config,
    '--agent',
    'receiver',
    '--audit-dir',
    join(receiver, 'audit')
  );
  const { hits, receipts } = await retrieve(receiver, env(receiver), config);
  assert.equal(receipts.length, 1);
  assert.equal(hits.length, 6);
  const bundle = join(share, 'trail.json');
  cli(
    'receipt',
    'export',
    receipts[0].receiptId,
    '--config',
    config,
    '--redact',
    '--out',
    bundle
  );
  const verified = cli('receipt', 'verify', bundle, '--pack', image);
  const citation = cli('receipt', 'cite', bundle, '--pack', image);
  assert.equal(verified.ok, true);
  assert.equal(verified.decision, 'allow');
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.redactedCaller, true);
  assert.equal(verified.byteSha256, pin.sha256);
  assert.equal(verified.stateRoot, pin.stateRoot);
  assert.equal(verified.receiptId, receipts[0].receiptId);
  assert.deepEqual(citation.pack, {
    byteSha256: pin.sha256,
    stateRoot: pin.stateRoot,
  });
  const { receipt } = json(bundle);
  assert.deepEqual(
    receipt.returned,
    hits.map(({ objectId, start, end }) => ({ objectId, start, end }))
  );

  const excerpts = extract(image, receipt);
  assert.deepEqual(
    excerpts,
    hits.map((hit) => hit.excerpt)
  );
  if (!revised) {
    const prior = cli('receipt', 'verify', archive, '--pack', image);
    assert.equal(prior.ok, true);
    assert.equal(prior.integrity, 'record-and-replay');
    assert.deepEqual(
      extract(image, json(archive).receipt).sort(),
      [...excerpts].sort()
    );
  }

  // No source-file lookup and no reliance on the rank order of hits.
  const answers = {};
  for (const hit of hits) {
    assert.equal(hit.stateRoot, pin.stateRoot);
    assert.equal(hit.receiptId, verified.receiptId);
  }
  for (const excerpt of excerpts) {
    const rows = excerpt.match(/^\{.*\}$/gm);
    assert.equal(rows?.length, 1, 'Expected one complete observation');
    const input = JSON.parse(rows[0]);
    assert.match(input.case, /^[A-F]$/);
    assert.ok(!Object.hasOwn(answers, input.case));
    answers[input.case] = triage(input);
  }
  assert.deepEqual(
    answers.A,
    revised
      ? { signs: '+--', possible: ['ingress'], recheck: null }
      : { signs: '+?-', possible: ['ingress', 'decode'], recheck: 'decode' }
  );
  assert.deepEqual(answers.B.possible, ['decode']);
  assert.deepEqual(answers.C.possible, ['none']);
  assert.deepEqual(answers.D.possible, []);
  assert.deepEqual(answers.E.possible, ['none', 'ingress', 'decode']);
  assert.deepEqual(answers.F.possible, ['present']);
  for (const [key, value] of Object.entries({ verified, citation, answers })) {
    writeFileSync(
      join(share, key + '.json'),
      JSON.stringify(value, null, 2) + '\n'
    );
  }
  return { share, verified, citation, answers };
}

exhaust();
const text = read(join(here, 'SKILL.md')).replaceAll('\r\n', '\n');
const marker = '"decode":["r7",1,';
assert.equal(text.split(marker).length, 2);
const amended = text.replace(marker, '"decode":["r7",0,');
const base = mkdtempSync(join(tmpdir(), 'frame-gap-'));
try {
  const a = await replay(join(base, 'before'), text, false);
  const b = await replay(join(base, 'after'), amended, true);
  assert.notEqual(a.verified.stateRoot, b.verified.stateRoot);
  for (const key of 'BCDEF') assert.deepEqual(a.answers[key], b.answers[key]);
  if (process.argv[2]) {
    const out = resolve(process.argv[2]);
    mkdirSync(out);
    for (const [name, result] of [
      ['before', a],
      ['after', b],
    ]) {
      mkdirSync(join(out, name));
      for (const item of [
        'skills.v5',
        'policy.json',
        'trail.json',
        'verified.json',
        'citation.json',
        'answers.json',
      ]) {
        copyFileSync(join(result.share, item), join(out, name, item));
      }
    }
  }
  console.log(
    JSON.stringify(
      { before: a, after: b },
      (k, v) => (k === 'share' ? undefined : v),
      2
    )
  );
} finally {
  rmSync(base, { recursive: true, force: true });
}
