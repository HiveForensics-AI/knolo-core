import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { register } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KnoloOpenClawService } from '@knolo/tools';
import { createKnowledgeImageV5 } from '@knolo/core';

// Install the SDK stand-in before importing the plugin, including on Node 20.
register('./tool-plugin-loader.mjs', import.meta.url);

function gate() {
  let resolve;
  const promise = new Promise((open) => {
    resolve = open;
  });
  return { promise, resolve };
}

const { default: plugin } = await import('../dist/plugin.js');

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function createPluginFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-openclaw-abort-'));
  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'openclaw:support-agent',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'openclaw:support-agent',
        kind: 'chunk',
      },
    ],
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'Annual enterprise refunds are available within 30 days.'
        ),
        meta: { namespace: 'support' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const auditDir = path.join(root, 'audit');
  const config = {
    mounts: [
      {
        id: 'support-policy',
        path: imagePath,
        sha256: hash(image.bytes),
        stateRoot: image.stateRoot,
        policyPath,
        agents: ['support-agent'],
        principal: 'openclaw:support-agent',
      },
    ],
    auditDir,
    maxAuditRecords: 1,
  };
  const toolSpecs = plugin.tools((spec) => spec);
  const searchSpec = toolSpecs.find((spec) => spec.name === 'knolo_search');
  assert.ok(searchSpec, 'knolo_search tool spec should be registered');
  const toolContext = {
    memoryAudience: { agentId: 'support-agent', sessionId: 'session-1' },
    assertInvocationCurrent() {},
    assertMemoryAudienceCurrent() {},
  };
  const searchTool = searchSpec.factory({
    api: { pluginConfig: config },
    toolContext,
  });
  assert.ok(searchTool, 'knolo_search tool should be constructed');
  return { root, auditDir, config, searchTool, searchSpec, toolContext };
}

test('knolo_search aborted while initializing the service does not evict existing audit receipts or write an orphaned receipt', async () => {
  const { root, auditDir, config, searchSpec, toolContext } =
    await createPluginFixture();
  try {
    // Seed one existing receipt in auditDir before constructing a fresh cache key.
    const existingName = 'qr_000000000000000000000001.json';
    const { mkdir } = await import('node:fs/promises');
    await mkdir(auditDir, { recursive: true });
    await writeFile(
      path.join(auditDir, existingName),
      JSON.stringify({ version: 'knolo-openclaw-receipt-v1' }) + '\n'
    );

    // Use a distinct config object so serviceFor(config) performs async startup I/O.
    const coldConfig = { ...config, maxHits: 5 };
    const searchTool = searchSpec.factory({
      api: { pluginConfig: coldConfig },
      toolContext,
    });

    const controller = new AbortController();
    const abortReason = new Error('client-cancelled-during-startup');
    const pending = searchTool.execute(
      'call-cold-abort',
      { query: 'enterprise refunds' },
      controller.signal
    );
    // Abort synchronously right after execute starts awaiting serviceFor(config).
    controller.abort(abortReason);

    await assert.rejects(pending, (error) => error === abortReason);

    const files = (await readdir(auditDir)).filter((name) =>
      name.endsWith('.json')
    );
    assert.deepEqual(files, [existingName]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  'abort after a search joins the queue preserves its predecessor receipt',
  { timeout: 10000 },
  async (t) => {
    const { root, auditDir, searchTool } = await createPluginFixture();
    const entered = gate();
    const release = gate();
    const queued = gate();
    const proto = KnoloOpenClawService.prototype;
    const write = proto.writeReceiptUnlocked;
    // Hold the first writer inside the real queue. Both the pinned tools
    // package and the workspace build serialize writeReceiptUnlocked.
    t.mock.method(
      proto,
      'writeReceiptUnlocked',
      async function (...params) {
        entered.resolve(this);
        await release.promise;
        return write.apply(this, params);
      },
      { times: 1 }
    );
    const controller = new AbortController();
    const reason = new Error('cancelled while queued');
    const args = { query: 'enterprise refunds' };
    try {
      const first = searchTool.execute('writer', args);
      const owner = await entered.promise;
      const submit = proto.writeReceipt;
      // writeReceipt joins the audit tail synchronously before returning.
      // Observe the same instance without depending on a queue helper name.
      t.mock.method(owner, 'writeReceipt', function (...params) {
        const pending = submit.apply(this, params);
        queued.resolve();
        return pending;
      });
      const second = searchTool.execute('waiting', args, controller.signal);
      const rejected = assert.rejects(second, (e) => e === reason);
      await queued.promise;
      controller.abort(reason);
      release.resolve();
      const [result] = await Promise.all([first, rejected]);
      assert.deepEqual(await readdir(auditDir), [
        result.details.receipts[0].receiptId + '.json',
      ]);
    } finally {
      release.resolve();
      await rm(root, { recursive: true, force: true });
    }
  }
);

test('abort after audit work starts but before eviction preserves a full audit directory', async (t) => {
  const { root, auditDir, searchTool } = await createPluginFixture();
  const controller = new AbortController();
  const reason = new Error('cancelled during audit');
  const args = { query: 'enterprise refunds' };
  try {
    const first = await searchTool.execute('warm', args);
    const proto = KnoloOpenClawService.prototype;
    const write = proto.writeReceiptUnlocked;
    t.mock.method(proto, 'writeReceiptUnlocked', function (...params) {
      // The real writer performs its entry check synchronously before awaiting
      // mkdir. Cancel at this boundary, before retention can remove a file.
      const pending = write.apply(this, params);
      controller.abort(reason);
      return pending;
    });
    await assert.rejects(
      searchTool.execute('cancel', args, controller.signal),
      (e) => e === reason
    );
    assert.deepEqual(await readdir(auditDir), [
      first.details.receipts[0].receiptId + '.json',
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
