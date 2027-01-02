import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cli = path.join(root, 'packages/cli/bin/knolo.mjs');
const dll = path.join(here, 'bin/Release/net10.0/ReceiptResume.dll');
const image = path.join(root, 'examples/glama/demo.v5');
const other = path.join(root, 'examples/ci-receipt-verify/query.receipt.json');

function run(program, args, status = 0) {
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    timeout: 60000,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, status, result.stderr || result.stdout);
  return result;
}

function cite(bundle) {
  const args = [cli, 'receipt', 'cite', bundle, '--pack', image];
  return JSON.parse(run(process.execPath, args).stdout);
}

// Use the same committed Glama image as the CI receipt but run a new query.
async function freshReceipt(dir) {
  const pins = JSON.parse(
    await readFile(path.join(root, 'examples/glama/pins.json'))
  );
  const config = {
    agentId: 'workflow-reader',
    auditDir: path.join(dir, 'audit'),
    mounts: [
      {
        id: 'demo',
        path: image,
        sha256: pins.sha256,
        stateRoot: pins.stateRoot,
        policyPath: path.join(root, 'examples/glama/policy.json'),
        principal: 'mcp:reader',
        agents: ['workflow-reader'],
      },
    ],
  };
  await mkdir(config.auditDir);
  const file = path.join(dir, 'reader.json');
  await writeFile(file, JSON.stringify(config));
  const service = await KnoloOpenClawService.create(config);
  const result = await service.search(
    { query: 'refunds', imageIds: ['demo'], limit: 1 },
    { agentId: config.agentId }
  );
  assert.equal(result.hits.length, 1);
  assert.equal(result.receipts.length, 1);
  const bundle = path.join(dir, 'new query.json');
  run(process.execPath, [
    cli,
    'receipt',
    'export',
    result.receipts[0].receiptId,
    '--config',
    file,
    '--redact',
    '--out',
    bundle,
  ]);
  return bundle;
}

test('a new process resumes only the citation bound to the pending request', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'knolo workflow '));
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  const bundle = await freshReceipt(dir);
  const a = cite(bundle);
  const b = cite(other);
  assert.deepEqual(a.pack, b.pack);
  assert.notEqual(a.bundleSha256, b.bundleSha256);
  const state = path.join(dir, 'review 二');
  const execute = (mode, file, status = 0) =>
    run('dotnet', [dll, mode, state, file, image], status);

  assert.match(execute('pause', bundle).stdout, /Paused/);
  const marker = path.join(state, 'pending.json');
  const before = await readFile(marker, 'utf8');
  const records = await Promise.all(
    (await readdir(state)).map((file) =>
      readFile(path.join(state, file), 'utf8')
    )
  );
  assert.ok(records.some((record) => record.includes(a.bundleSha256)));
  assert.ok(
    records.every(
      (record) =>
        !record.includes('refunds') && !record.includes('new query.json')
    )
  );

  // The second bundle passes Knolo verification, even though it is the wrong request.
  const wrong = execute('resume', other, 3);
  assert.equal(wrong.stdout, '');
  assert.match(wrong.stderr, /Different receipt/);
  const moved = path.join(dir, 'restored copy.json');
  const absent = execute('resume', moved, 1);
  assert.equal(absent.stdout, '');
  assert.match(absent.stderr, /could not verify/);
  assert.equal(await readFile(marker, 'utf8'), before);
  assert.ok(!(await readdir(state)).includes('completed.json'));

  await copyFile(bundle, moved);
  await rm(bundle);
  const expected = { kind: 'citation-ready', citation: a };
  assert.deepEqual(JSON.parse(execute('resume', moved).stdout), expected);
  const completed = path.join(state, 'completed.json');
  assert.deepEqual(JSON.parse(await readFile(completed)), expected);
  const duplicate = execute('resume', moved, 1);
  assert.match(duplicate.stderr, /Already completed/);
  assert.equal(duplicate.stdout, '');
  assert.deepEqual(JSON.parse(await readFile(completed)), expected);
});
