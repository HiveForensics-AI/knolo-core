// Platform-independent. Uses real V5 bytes, a deny-by-default policy and real receipts.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openTurn } from './turn.mjs';

const root = await mkdtemp(join(tmpdir(), 'knolo-apple-'));
after(() => rm(root, { recursive: true, force: true }));
const prepare = fileURLToPath(
  new URL('../google_adk_python/prepare-fixture.mjs', import.meta.url)
);
const base = execFileSync(process.execPath, [prepare, root], {
  encoding: 'utf8',
}).trim();
const fixture = JSON.parse(await readFile(base, 'utf8'));
const lookup = { query: 'enterprise refunds' };

async function config(label, changes = {}) {
  const file = join(root, label + '.json');
  const auditDir = join(root, label);
  await writeFile(file, JSON.stringify({ ...fixture, auditDir, ...changes }));
  return file;
}

test('one authorized excerpt, original receipt range and a single selection', async () => {
  const turn = await openTurn(base, 'ENTERPRISE refunds');
  const reply = await turn(lookup);
  assert.deepEqual(reply, {
    ticket: 1,
    excerpt: 'Annual enterprise refunds are available within 30 days.',
  });
  const { answer, citation } = await turn({ select: 1 });
  assert.equal(answer, reply.excerpt);
  assert.equal(citation.stateRoot, fixture.mounts[0].stateRoot);
  assert.equal(citation.imageId, fixture.mounts[0].id);
  const file = join(fixture.auditDir, citation.receiptId + '.json');
  const record = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(record.query, lookup.query);
  assert.deepEqual(record.caller, { agentId: 'mcp' });
  assert.deepEqual(record.returned, [
    {
      objectId: citation.objectId,
      start: 0,
      end: Buffer.byteLength(answer),
    },
  ]);
  assert.equal(citation.start, 0);
  assert.equal(citation.end, Buffer.byteLength(answer));
  await assert.rejects(turn({ select: 1 }), /closed/);
});

test('partial, OR, ambiguous and absent terms disclose no text', async () => {
  const turn = await openTurn(base);
  for (const query of [
    'monthly refunds',
    'enterprise OR monthly',
    'available',
    'parachutes',
  ]) {
    assert.deepEqual(await turn({ query }), { ticket: 0 });
  }
  await assert.rejects(turn(lookup), /budget/);
  assert.deepEqual(await turn({ select: 0 }), { answer: null });
});

test('a model dropping the monthly qualifier cannot present the annual policy', async () => {
  const turn = await openTurn(base, 'monthly refunds');
  assert.deepEqual(await turn({ query: 'refunds' }), { ticket: 0 });
  await assert.rejects(turn({ select: 1 }), /never issued/);
});

test('no caller overrides, model text, guessed tickets, or overlong queries', async () => {
  const turn = await openTurn(base);
  await assert.rejects(turn({ ...lookup, agentId: 'other' }));
  await assert.rejects(turn({ query: 'é'.repeat(129) }));
  await assert.rejects(turn({ select: 1, answer: 'invented' }));
  await assert.rejects(turn({ select: '1' }), /never issued/);
});

test('keep the policy, excerpt cap, fixed pin and ambiguity check in force', async () => {
  const denied = await openTurn(
    await config('denied', { agentId: 'stranger' })
  );
  await assert.rejects(denied(lookup), /cannot access/);
  const short = await openTurn(await config('small', { maxExcerptBytes: 20 }));
  assert.deepEqual(await short(lookup), { ticket: 0 });
  await assert.rejects(
    openTurn(await config('one', { maxHits: 1 })),
    /fixed mount/
  );
  const rebuild = { command: 'never', args: ['run'] };
  await assert.rejects(
    openTurn(await config('auto', { autoRebuild: rebuild })),
    /fixed mount/
  );
});

test('even a different valid receipt at the old path cannot authorize output', async () => {
  const turn = await openTurn(await config('swap'));
  await turn(lookup);
  const dir = join(root, 'swap');
  const [first] = await readdir(dir);
  await turn({ query: 'monthly' });
  const second = (await readdir(dir)).find((file) => file !== first);
  await copyFile(join(dir, second), join(dir, first));
  await assert.rejects(turn({ select: 1 }), /[Rr]eceipt/);
});

test('a replaced image between lookup and selection fails closed', async () => {
  const path = join(root, 'replace.v5');
  await copyFile(fixture.mounts[0].path, path);
  const file = await config('replace', {
    mounts: [{ ...fixture.mounts[0], path }],
  });
  const turn = await openTurn(file);
  await turn(lookup);
  await writeFile(path, 'different image');
  await assert.rejects(turn({ select: 1 }));
});

test(
  'the driver waits for a clean native exit before printing verified text',
  { skip: process.platform === 'win32' },
  async () => {
    // Stand in for the Swift executable on systems without Foundation Models.
    const binary = join(root, 'native-test.mjs');
    const driver = fileURLToPath(new URL('./run.mjs', import.meta.url));
    const cfg = await config('pipe');
    await writeFile(
      binary,
      `#!/usr/bin/env node
import { createInterface } from 'node:readline';
const input = createInterface({ input: process.stdin });
console.log(JSON.stringify({ query: 'enterprise refunds' }));
for await (const line of input) {
  const { ticket } = JSON.parse(line);
  console.log(JSON.stringify({ select: ticket }));
  if (process.argv.at(-1) === 'fail') process.exitCode = 3;
  break;
}
`,
      { mode: 0o700 }
    );
    const run = (terms, question) =>
      spawnSync(
        process.execPath,
        [driver, binary, cfg, '--ask', terms, question],
        { encoding: 'utf8', timeout: 15000 }
      );
    const ok = run('enterprise refunds', 'lookup');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(
      JSON.parse(ok.stdout).answer,
      'Annual enterprise refunds are available within 30 days.'
    );
    const miss = run('monthly refunds', 'lookup');
    assert.equal(miss.status, 0, miss.stderr);
    assert.equal(JSON.parse(miss.stdout).answer, null);
    const failure = run('enterprise refunds', 'fail');
    assert.equal(failure.status, 1);
    assert.match(failure.stderr, /No completed selection/);
    assert.equal(failure.stdout, '');
  }
);
