import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { createKnowledgeImageV5 } from '@knolo/core';
import { KnoloOpenClawService } from '../dist/index.js';
import {
  AuditLockTimeoutError,
  DEFAULT_AUDIT_LOCK_WAIT_MS,
  withAuditDirectoryLock,
} from '../dist/audit-lock.js';

const workerPath = fileURLToPath(
  new URL('fixtures/audit-worker.mjs', import.meta.url)
);
const caller = { agentId: 'mcp' };
const receiptPattern = /^(qr|er)_[a-f0-9]{24}\.json$/u;
const groups = new Map();

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
}

async function fixture(t, limits = {}) {
  const root = await mkdtemp(
    path.join(os.tmpdir(), 'knolo-audit-coordination-')
  );
  const children = new Set();
  t.after(async () => {
    await Promise.all([...children].map(stop));
    await rm(root, { recursive: true, force: true });
    groups.delete(path.join(root, 'config.json'));
  });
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
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('Enterprise refunds take 30 days.'),
        meta: {},
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const config = {
    auditDir: path.join(root, 'audit'),
    ...limits,
    mounts: [
      {
        id: 'support',
        path: imagePath,
        policyPath,
        sha256: createHash('sha256').update(image.bytes).digest('hex'),
        stateRoot: image.stateRoot,
        agents: ['mcp'],
        principal: 'mcp:reader',
      },
    ],
  };
  const configPath = path.join(root, 'config.json');
  await writeFile(configPath, JSON.stringify(config));
  groups.set(configPath, children);
  return { root, config, configPath };
}

async function retained(config) {
  const names = (await readdir(config.auditDir)).filter((name) =>
    receiptPattern.test(name)
  );
  const contents = await Promise.all(
    names.map((name) => readFile(path.join(config.auditDir, name)))
  );
  for (const bytes of contents) assert.ok(JSON.parse(bytes).recordDigest);
  const verifier = await KnoloOpenClawService.create(config);
  for (const name of names)
    if (name.startsWith('qr_')) await verifier.verifyReceipt(name.slice(0, -5));
  return {
    count: names.length,
    bytes: contents.reduce((total, bytes) => total + bytes.length, 0),
    names,
  };
}

async function workers(t, mode, configPath, count = 6) {
  const children = [];
  for (let index = 0; index < count; index++) {
    const child = fork(workerPath, [mode, configPath], {
      execPath: process.execPath,
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    children.push(child);
    groups.get(configPath).add(child);
    const [ready] = await once(child, 'message');
    assert.equal(ready.ready, true);
  }
  return children;
}

async function runTogether(children) {
  const results = children.map(async (child) => {
    const result = once(child, 'message');
    const exit = once(child, 'exit');
    child.send('go');
    const [value] = await result;
    await exit;
    assert.equal(value.ok, true, value.message);
  });
  await Promise.all(results);
}

test('independent service instances retain at most the configured record count', async (t) => {
  const { config } = await fixture(t, { maxAuditRecords: 2 });
  const services = await Promise.all(
    Array.from({ length: 12 }, () => KnoloOpenClawService.create(config))
  );
  await Promise.all(
    services.map((service) => service.search({ query: 'refunds' }, caller))
  );
  assert.equal((await retained(config)).count, 2);
});

test(
  'independent processes enforce record retention without spurious storage failures',
  { timeout: 30_000 },
  async (t) => {
    const { config, configPath } = await fixture(t, { maxAuditRecords: 2 });
    const service = await KnoloOpenClawService.create(config);
    await service.search({ query: 'refunds' }, caller);
    await service.search({ query: 'refunds' }, caller);
    const children = await workers(t, 'write', configPath);
    await runTogether(children);
    assert.equal((await retained(config)).count, 2);
    assert.deepEqual(
      (await readdir(config.auditDir)).sort(),
      (await retained(config)).names.sort()
    );
  }
);

test(
  'independent processes enforce the byte budget for mixed query and evidence receipts',
  { timeout: 30_000 },
  async (t) => {
    const { config, configPath } = await fixture(t, { maxAuditRecords: 100 });
    const service = await KnoloOpenClawService.create(config);
    await service.search({ query: 'refunds' }, caller);
    config.maxAuditBytes = (await retained(config)).bytes + 128;
    await writeFile(configPath, JSON.stringify(config));
    await runTogether(await workers(t, 'write', configPath));
    const result = await retained(config);
    assert.ok(result.count >= 1);
    assert.ok(
      result.bytes <= config.maxAuditBytes,
      `${result.bytes} retained bytes exceed ${config.maxAuditBytes}`
    );
  }
);

test(
  'separate processes never overlap their critical sections across repeated acquisitions',
  { timeout: 30_000 },
  async (t) => {
    const { config, configPath } = await fixture(t);
    await runTogether(await workers(t, 'exclusive', configPath));
    assert.deepEqual(await readdir(config.auditDir), []);
  }
);

for (const mode of ['hold', 'choosing']) {
  test(
    `a killed ${mode} owner is recovered without an expiry lease`,
    { timeout: 15_000 },
    async (t) => {
      const { config, configPath } = await fixture(t);
      const [holder] = await workers(t, mode, configPath, 1);
      const ready = once(holder, 'message');
      holder.send('go');
      assert.equal(
        (await ready)[0][mode === 'hold' ? 'acquired' : 'registered'],
        true
      );
      await writeFile(
        path.join(config.auditDir, 'operator-note.txt'),
        'preserve this'
      );
      await stop(holder);
      const service = await KnoloOpenClawService.create(config);
      await service.search({ query: 'refunds' }, caller);
      const files = await readdir(config.auditDir);
      assert.equal((await retained(config)).count, 1);
      assert.equal(files.length, 2);
      assert.ok(files.includes('operator-note.txt'));
    }
  );
}

test(
  'recovery also removes dead ticket siblings when its marker was already removed',
  { timeout: 15_000 },
  async (t) => {
    const { config, configPath } = await fixture(t);
    const [holder] = await workers(t, 'hold', configPath, 1);
    const acquired = once(holder, 'message');
    holder.send('go');
    await acquired;
    await stop(holder);
    const marker = (await readdir(config.auditDir)).find((name) =>
      name.endsWith('.lock')
    );
    assert.ok(marker);
    await fsPromises.unlink(path.join(config.auditDir, marker));
    const service = await KnoloOpenClawService.create(config);
    await service.search({ query: 'refunds' }, caller);
    assert.equal((await retained(config)).count, 1);
    assert.ok(
      (await readdir(config.auditDir)).every((name) =>
        receiptPattern.test(name)
      )
    );
  }
);

test(
  'termination between publication and pruning does not block the next retention transaction',
  { timeout: 15_000 },
  async (t) => {
    const { config, configPath } = await fixture(t, { maxAuditRecords: 1 });
    const service = await KnoloOpenClawService.create(config);
    await service.search({ query: 'refunds' }, caller);
    const [writer] = await workers(t, 'publish', configPath, 1);
    const published = once(writer, 'message');
    writer.send('go');
    assert.equal((await published)[0].published, true);
    assert.equal((await retained(config)).count, 2);
    await stop(writer);
    await service.search({ query: 'refunds' }, caller);
    assert.equal((await retained(config)).count, 1);
    assert.ok(
      (await readdir(config.auditDir)).every((name) =>
        receiptPattern.test(name)
      )
    );
  }
);

test(
  'an old live ticket cannot be stolen, and timed-out waiters remove their own records',
  { timeout: 15_000 },
  async (t) => {
    const { config, configPath } = await fixture(t);
    const [holder] = await workers(t, 'hold', configPath, 1);
    const ready = once(holder, 'message');
    holder.send('go');
    await ready;
    const files = await readdir(config.auditDir);
    const old = new Date('2000-01-01T00:00:00Z');
    for (const file of files)
      await utimes(path.join(config.auditDir, file), old, old);
    let entered = false;
    await assert.rejects(
      withAuditDirectoryLock(
        config.auditDir,
        async () => {
          entered = true;
        },
        { waitMs: 100 }
      ),
      AuditLockTimeoutError
    );
    assert.equal(entered, false);
    assert.deepEqual((await readdir(config.auditDir)).sort(), files.sort());
    await stop(holder);
    await withAuditDirectoryLock(
      config.auditDir,
      async () => {
        entered = true;
      },
      { waitMs: 2_000 }
    );
    assert.equal(entered, true);
    assert.deepEqual(await readdir(config.auditDir), []);
  }
);

test(
  'service lock timeout is bounded and distinct from storage failure',
  { timeout: 25_000 },
  async (t) => {
    const { root, config, configPath } = await fixture(t);
    const [holder] = await workers(t, 'hold', configPath, 1);
    const ready = once(holder, 'message');
    holder.send('go');
    await ready;
    const service = await KnoloOpenClawService.create(config);
    const started = performance.now();
    await assert.rejects(service.search({ query: 'refunds' }, caller), {
      code: 'AUDIT_LOCK_TIMEOUT',
    });
    const elapsed = performance.now() - started;
    assert.ok(
      elapsed >= DEFAULT_AUDIT_LOCK_WAIT_MS &&
        elapsed < DEFAULT_AUDIT_LOCK_WAIT_MS + 5_000,
      `${elapsed} ms waiting`
    );
    assert.equal((await retained(config)).count, 0);
    assert.ok(
      (await readdir(config.auditDir)).every((name) => !name.endsWith('.tmp'))
    );
    await stop(holder);
    await service.search({ query: 'refunds' }, caller);
    assert.equal((await retained(config)).count, 1);
    const blocked = path.join(root, 'not-a-directory');
    await writeFile(blocked, 'file');
    const broken = await KnoloOpenClawService.create({
      ...config,
      auditDir: blocked,
    });
    await assert.rejects(broken.search({ query: 'refunds' }, caller), {
      code: 'AUDIT_UNAVAILABLE',
    });
  }
);

test('directory aliases coordinate and a failed callback releases ownership', async (t) => {
  const { root, config } = await fixture(t);
  await withAuditDirectoryLock(config.auditDir, async () => {});
  const alias = path.join(root, 'alias');
  await symlink(
    config.auditDir,
    alias,
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  let active = 0;
  await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      withAuditDirectoryLock(index % 2 ? alias : config.auditDir, async () => {
        assert.equal(++active, 1);
        try {
          await new Promise((resolve) => setTimeout(resolve, 2));
        } finally {
          active--;
        }
      })
    )
  );
  await assert.rejects(
    withAuditDirectoryLock(alias, async () => {
      throw new Error('synthetic failure');
    }),
    /synthetic failure/
  );
  await withAuditDirectoryLock(config.auditDir, async () =>
    assert.equal(active, 0)
  );
  assert.deepEqual(await readdir(config.auditDir), []);
});

test('foreign ownership is not reclaimed using a PID from the local namespace', async (t) => {
  const { config } = await fixture(t);
  await withAuditDirectoryLock(config.auditDir, async () => {});
  const name = `.knolo-audit-${'f'.repeat(64)}-999999999-${randomUUID()}.lock`;
  await writeFile(path.join(config.auditDir, name), '');
  await writeFile(path.join(config.auditDir, `${name}.ready`), '1:1\n');
  let entered = false;
  await assert.rejects(
    withAuditDirectoryLock(
      config.auditDir,
      async () => {
        entered = true;
      },
      { waitMs: 100 }
    ),
    AuditLockTimeoutError
  );
  assert.equal(entered, false);
  assert.deepEqual(
    (await readdir(config.auditDir)).sort(),
    [name, `${name}.ready`].sort()
  );
});

test('publication of the prepared receipt precedes pruning under the directory lock', async (t) => {
  const { config } = await fixture(t, { maxAuditRecords: 1 });
  const service = await KnoloOpenClawService.create(config);
  const initial = await service.search({ query: 'refunds' }, caller);
  const previous = path.join(
    config.auditDir,
    `${initial.receipts[0].receiptId}.json`
  );
  const originalRename = fsPromises.rename;
  const originalUnlink = fsPromises.unlink;
  const order = [];
  let published;
  fsPromises.rename = async (source, destination) => {
    if (!receiptPattern.test(path.basename(String(destination))))
      return originalRename(source, destination);
    assert.ok(
      (await readdir(config.auditDir)).some((name) => name.endsWith('.lock'))
    );
    await readFile(previous);
    const result = await originalRename(source, destination);
    published = String(destination);
    await readFile(published);
    order.push('publish');
    return result;
  };
  fsPromises.unlink = async (file) => {
    if (String(file) === previous) {
      assert.ok(published);
      await readFile(published);
      order.push('prune');
    }
    return originalUnlink(file);
  };
  syncBuiltinESMExports();
  try {
    await service.search({ query: 'refunds' }, caller);
    assert.deepEqual(order, ['publish', 'prune']);
    assert.equal((await retained(config)).count, 1);
  } finally {
    fsPromises.rename = originalRename;
    fsPromises.unlink = originalUnlink;
    syncBuiltinESMExports();
  }
});

test('a pruning storage failure releases the directory for a later transaction', async (t) => {
  const { config } = await fixture(t, { maxAuditRecords: 1 });
  const service = await KnoloOpenClawService.create(config);
  const initial = await service.search({ query: 'refunds' }, caller);
  const previous = path.join(
    config.auditDir,
    `${initial.receipts[0].receiptId}.json`
  );
  const original = fsPromises.unlink;
  fsPromises.unlink = async (file) => {
    if (String(file) === previous)
      throw Object.assign(new Error('synthetic prune failure'), {
        code: 'EIO',
      });
    return original(file);
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(service.search({ query: 'refunds' }, caller), {
      code: 'AUDIT_UNAVAILABLE',
    });
    const names = await readdir(config.auditDir);
    assert.equal(names.length, 2);
    assert.ok(names.every((name) => receiptPattern.test(name)));
  } finally {
    fsPromises.unlink = original;
    syncBuiltinESMExports();
  }
  await service.search({ query: 'refunds' }, caller);
  assert.equal((await retained(config)).count, 1);
});
