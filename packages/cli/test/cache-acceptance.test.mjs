import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

// End-to-end offline handoff with two independent HOME directories. The
// receipt is produced by the same KnoloOpenClawService that backs the MCP
// server. This file imports the sibling knolo-tools package from the monorepo
// checkout. It runs only there, not from a published @knolo/cli tarball.

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, '../bin/knolo.mjs');
const core = await import(
  pathToFileURL(path.resolve(here, '../../core/dist/index.js')).href
);
const toolsModule = path.resolve(here, '../../knolo-tools/dist/index.js');
const { KnoloOpenClawService } = await import(pathToFileURL(toolsModule).href);

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'mcp:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'mcp:reader', kind: 'chunk' },
  ],
};

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('an exported pack verifies from a receipt in a second HOME by pinned reference', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'knolo-cache-accept-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, 'source');
  const receiver = path.join(root, 'receiver');
  for (const dir of [source, receiver]) {
    for (const sub of ['home', 'project', 'audit']) {
      await mkdir(path.join(dir, sub), { recursive: true });
    }
  }
  const cachePath = (dir, digest) =>
    path.join(dir, 'home', '.knolo', 'cache', 'sha256', `${digest}.knolo`);

  // Three fictional packs. Only alpha and beta are selected for export.
  const packs = {};
  for (const name of ['alpha', 'beta', 'unrelated']) {
    const image = core.createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: Buffer.from(
            `Fictional manual ${name} service interval marker ${name}123`
          ),
          meta: { path: `${name}.md` },
        },
      ],
    });
    const digest = sha256(image.bytes);
    packs[`fictional/${name}`] = {
      version: '1.0.0',
      sha256: digest,
      stateRoot: image.stateRoot,
      license: 'Apache-2.0',
    };
    await mkdir(path.dirname(cachePath(source, digest)), { recursive: true });
    await writeFile(cachePath(source, digest), image.bytes);
  }
  const lock = `${JSON.stringify({ registry: 'https://registry.invalid', packs }, null, 2)}\n`;
  for (const dir of [source, receiver]) {
    await writeFile(path.join(dir, 'project', 'knolo.lock.json'), lock);
  }

  const run = (dir, args, expectedStatus = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: path.join(dir, 'project'),
      env: {
        PATH: process.env.PATH ?? '',
        HOME: path.join(dir, 'home'),
        USERPROFILE: path.join(dir, 'home'),
        TMPDIR: root,
        TEMP: root,
        TMP: root,
      },
      encoding: 'utf8',
      timeout: 20000,
    });
    assert.equal(result.error, undefined, result.stderr);
    assert.equal(
      result.status,
      expectedStatus,
      `${args.join(' ')}\n${result.stderr}\n${result.stdout}`
    );
    return result.stdout;
  };

  const before = JSON.parse(run(receiver, ['cache', 'check', '--json'], 1));
  assert.equal(before.counts.missing, 3);

  const bundle = path.join(root, 'transfer');
  run(source, [
    'cache',
    'export',
    '--pack',
    'fictional/alpha',
    '--pack',
    'fictional/beta',
    '--out',
    bundle,
    '--confirm-redistribution',
  ]);
  const files = (await readdir(bundle)).sort();
  assert.equal(files.length, 3);
  const manifestText = await readFile(
    path.join(bundle, 'manifest.json'),
    'utf8'
  );
  const manifest = JSON.parse(manifestText);
  assert.deepEqual(
    manifest.entries.map((entry) => entry.pack),
    ['fictional/alpha', 'fictional/beta']
  );
  assert.equal(manifestText.includes(root), false);
  assert.equal(manifestText.includes('registry.invalid'), false);
  assert.equal(
    files.includes(`${packs['fictional/unrelated'].sha256}.knolo`),
    false
  );

  const first = JSON.parse(
    run(receiver, ['cache', 'import', bundle, '--json'])
  );
  assert.deepEqual(
    first.entries.map((entry) => entry.status),
    ['imported', 'imported']
  );
  const after = JSON.parse(run(receiver, ['cache', 'check', '--json'], 1));
  assert.equal(after.counts.ready, 2);
  assert.equal(after.counts.missing, 1);

  const repeat = JSON.parse(
    run(receiver, ['cache', 'import', bundle, '--json'])
  );
  assert.deepEqual(
    repeat.entries.map((entry) => entry.status),
    ['present', 'present']
  );

  for (const key of ['fictional/alpha', 'fictional/beta']) {
    const digest = packs[key].sha256;
    assert.equal(sha256(await readFile(cachePath(receiver, digest))), digest);
    assert.deepEqual(
      await readFile(cachePath(receiver, digest)),
      await readFile(cachePath(source, digest))
    );
  }
  assert.equal(
    await readFile(path.join(receiver, 'project', 'knolo.lock.json'), 'utf8'),
    lock
  );

  // Produce a receipt on the source machine with the same service the MCP
  // server uses, then verify it on the receiver against the pinned reference.
  const pin = packs['fictional/alpha'];
  const configPath = path.join(source, 'config.json');
  const policyPath = path.join(source, 'policy.json');
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    agentId: 'audit-agent',
    auditDir: path.join(source, 'audit'),
    mounts: [
      {
        id: 'alpha',
        path: cachePath(source, pin.sha256),
        sha256: pin.sha256,
        stateRoot: pin.stateRoot,
        policyPath,
        agents: ['audit-agent'],
        principal: 'mcp:reader',
      },
    ],
  };
  await writeFile(configPath, JSON.stringify(config));
  const service = await KnoloOpenClawService.create(config);
  const search = await service.search(
    { query: 'service interval', limit: 3 },
    { agentId: 'audit-agent' }
  );
  assert.ok(search.hits.length > 0);
  const receiptId = search.receipts[0].receiptId;
  const receiptPath = path.join(root, 'receipt.json');
  run(source, [
    'receipt',
    'export',
    receiptId,
    '--config',
    configPath,
    '--out',
    receiptPath,
  ]);

  const verified = JSON.parse(
    run(receiver, [
      'receipt',
      'verify',
      receiptPath,
      '--pack',
      'fictional/alpha@1.0.0',
    ])
  );
  assert.equal(verified.ok, true);
  assert.equal(
    await readFile(path.join(receiver, 'project', 'knolo.lock.json'), 'utf8'),
    lock
  );
});
