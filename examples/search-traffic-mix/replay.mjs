import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createKnoloMcp } from '@knolo/mcp';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '../..');
const box = join(root, 'packages/box/bin/knolo-box.mjs');
const cli = join(root, 'packages/cli/bin/knolo.mjs');
const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));
const cases = json(join(here, 'cases.json'));
const focus = 'single column';

function run(cwd, bin, ...args) {
  return execFileSync(process.execPath, [bin, ...args], {
    cwd,
    env: { ...process.env, HOME: cwd, USERPROFILE: cwd },
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 30000,
  });
}

function build(home, revise) {
  const skills = join(home, 'skills');
  const config = join(home, 'box.json');
  const out = join(home, 'export');
  cpSync(join(here, 'skills'), skills, { recursive: true });
  if (revise) {
    const note = join(skills, 'delimiters', 'SKILL.md');
    const before = read(note);
    const after = before.replace(
      'CSV042 reports a single column',
      'The importer reports one field'
    );
    assert.notEqual(after, before);
    writeFileSync(note, after);
  }
  const managed = join(home, 'managed');
  mkdirSync(managed);
  run(
    home,
    box,
    'init',
    '--config',
    config,
    '--skills',
    skills,
    '--managed-skills',
    managed,
    '--agent',
    'publisher'
  );
  run(home, box, 'build', '--config', config);
  run(
    home,
    box,
    'export',
    '--config',
    config,
    '--out',
    out,
    '--license',
    'Apache-2.0'
  );
  const { images, overrides, findings } = json(join(out, 'export-report.json'));
  assert.deepEqual(
    images.map((x) => x.scope),
    ['skills']
  );
  assert.deepEqual([overrides, findings], [[], []]);
  const [{ sha256, stateRoot }] = images;
  return {
    path: join(out, 'skills.v5'),
    policyPath: join(json(config).output, 'policy.json'),
    sha256,
    stateRoot,
  };
}

async function search(mount, auditDir) {
  const agentId = 'reviewer';
  const { server } = await createKnoloMcp({
    agentId,
    auditDir,
    mounts: [
      {
        ...mount,
        id: 'csv',
        agents: [agentId],
        principal: 'box:reader',
      },
    ],
  });
  const client = new Client({ name: 'search-traffic-mix', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([client.connect(a), server.connect(b)]);
    const results = [];
    for (const { query } of cases) {
      const reply = await client.callTool({
        name: 'knolo_search',
        arguments: { query, limit: 1 },
      });
      assert.ok(!reply.isError, JSON.stringify(reply.content));
      const { hits, receipts } = reply.structuredContent;
      assert.equal(receipts.length, 1);
      assert.equal(receipts[0].stateRoot, mount.stateRoot);
      assert.ok(hits.length <= 1);
      const hit = hits[0];
      // Box puts a source line at the start of each chunk, including partial matches.
      const source = hit?.excerpt.match(
        /^source: skills\/([^/\n]+)\/SKILL\.md\r?$/m
      )?.[1];
      if (hit) assert.ok(source, 'missing source in Box chunk');
      results.push({ source: source ?? null, hit });
    }
    return results;
  } finally {
    await client.close();
  }
}

// A verified receipt binds the returned object. The expected source is an
// independent label from cases.json, never inferred from a successful verify.
function checkReceipt(home, dir, hit) {
  const bundle = join(dir, 'search.receipt.json');
  const image = join(dir, 'skills.v5');
  const { receipt } = json(bundle);
  assert.equal(receipt.query, focus);
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.match, hit.match);
  const { objectId, start, end } = hit;
  assert.deepEqual(receipt.returned, [{ objectId, start, end }]);
  const verify = JSON.parse(
    run(home, cli, 'receipt', 'verify', bundle, '--pack', image)
  );
  assert.equal(verify.ok, true);
  assert.equal(verify.redactedCaller, true);
  assert.equal(verify.receiptId, receipt.receiptId);
  const cite = JSON.parse(
    run(home, cli, 'receipt', 'cite', bundle, '--pack', image)
  );
  assert.equal(verify.decision, 'allow');
  assert.deepEqual(cite.pack, {
    byteSha256: verify.byteSha256,
    stateRoot: verify.stateRoot,
  });
  return { verify, cite };
}

async function replay(tmp, phase, save) {
  const home = join(tmp, phase);
  const pin = build(home, phase === 'after');
  const audit = join(home, 'audit');
  const results = await search(pin, audit);
  const { hit } = results[cases.findIndex((c) => c.query === focus)];
  assert.ok(hit?.receiptId);
  const fresh = join(home, 'search.receipt.json');
  copyFileSync(pin.path, join(home, 'skills.v5'));
  run(
    home,
    cli,
    'receipt',
    'export',
    hit.receiptId,
    '--audit-dir',
    audit,
    '--policy',
    pin.policyPath,
    '--redact',
    '--out',
    fresh
  );
  const proof = checkReceipt(home, home, hit);
  assert.equal(proof.verify.byteSha256, pin.sha256);
  assert.equal(proof.verify.stateRoot, pin.stateRoot);
  assert.equal(hit.match, phase === 'before' ? 'all' : 'partial');
  if (save) {
    const folder = join(save, phase);
    mkdirSync(folder);
    for (const name of ['skills.v5', 'search.receipt.json'])
      copyFileSync(join(home, name), join(folder, name));
    writeFileSync(
      join(folder, 'results.json'),
      JSON.stringify(proof, null, 2) + '\n'
    );
  } else {
    // A live search gets a new receipt ID and timestamp, so replay the
    // committed bundle separately instead of diffing those volatile fields.
    const folder = join(here, 'proof', phase);
    assert.deepEqual(
      readFileSync(pin.path),
      readFileSync(join(folder, 'skills.v5'))
    );
    assert.deepEqual(
      checkReceipt(home, folder, hit),
      json(join(folder, 'results.json'))
    );
  }
  return results.map((r) => r.source);
}

function rates(sources, weight) {
  const groups = [...new Set(cases.map((c) => c.group))];
  return [...groups, 'all'].map((group) => {
    let correct = 0,
      total = 0;
    for (const [i, c] of cases.entries()) {
      if (group !== 'all' && c.group !== group) continue;
      const n = c[weight];
      assert.ok(Number.isSafeInteger(n) && n > 0);
      total += n;
      if (sources[i] === c.expected) correct += n;
    }
    return { group, correct, total };
  });
}

const [flag, destination, ...rest] = process.argv.slice(2);
if (flag !== undefined && (flag !== '--save' || !destination || rest.length))
  throw new Error('Usage: node replay.mjs [--save NEW_DIRECTORY]');
const tmp = mkdtempSync(join(tmpdir(), 'knolo-mix-'));
try {
  if (destination) mkdirSync(destination);
  const before = await replay(tmp, 'before', destination);
  const after = await replay(tmp, 'after', destination);
  const base = rates(before, 'before');
  const observed = rates(after, 'after');
  const fixed = rates(after, 'before');

  // A receipt for the old result must fail against the new image, even
  // when both searches returned exactly one allowed object.
  assert.throws(
    () =>
      run(
        tmp,
        cli,
        'receipt',
        'verify',
        join(tmp, 'before', 'search.receipt.json'),
        '--pack',
        join(tmp, 'after', 'skills.v5')
      ),
    (error) => error.status === 1 && error.stderr.includes('digest mismatch')
  );

  assert.deepEqual(before, [
    'column-types',
    'delimiters',
    null,
    'column-types',
    'delimiters',
    null,
  ]);
  assert.deepEqual(after, [
    'column-types',
    null,
    null,
    'column-types',
    'column-types',
    null,
  ]);
  const score = ({ correct, total }) => correct + '/' + total;
  const rows = base.map(({ group }, i) => [
    group,
    score(base[i]),
    score(observed[i]),
    score(fixed[i]),
  ]);
  assert.deepEqual(rows, [
    ['codes', '19/20', '72/80', '18/20'],
    ['symptoms', '48/80', '11/20', '44/80'],
    ['all', '67/100', '83/100', '62/100'],
  ]);

  const line = (...cells) =>
    console.log(cells.map((cell) => cell ?? '-').join(' | '));
  line('query', 'expected', 'before', 'after');
  for (const [i, c] of cases.entries())
    line(c.query, c.expected, before[i], after[i]);
  console.log();
  line('group', 'before', 'after', 'after at original weights');
  for (const row of rows) line(...row);
  console.log();
  console.log(
    'Both single column receipts verified. Swapping the pack failed as expected.'
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
