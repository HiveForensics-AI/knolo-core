import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'openclaw/plugin-sdk/tool-plugin') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export function defineToolPlugin(def) { return def; }',
      };
    }
    return nextResolve(specifier, context);
  },
});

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

test('knolo_search aborted while queued behind an audit write does not evict the prior receipt or leave an orphaned receipt', async () => {
  const { root, auditDir, searchTool } = await createPluginFixture();
  try {
    // Warm up the service cache and establish one valid receipt.
    const first = await searchTool.execute('call-1', {
      query: 'enterprise refunds',
    });
    const firstReceiptId = first.details.receipts[0].receiptId;
    const firstFile = `${firstReceiptId}.json`;

    // Start two concurrent searches on the same warmed service; abort the second
    // immediately while it waits behind the first search's serialized audit tail.
    const controller = new AbortController();
    const abortReason = new Error('client-cancelled-while-queued');

    const second = searchTool.execute('call-2', {
      query: 'enterprise refunds',
    });
    const third = searchTool.execute(
      'call-3',
      { query: 'enterprise refunds' },
      controller.signal
    );
    const thirdRejection = assert.rejects(
      third,
      (error) => error === abortReason
    );
    controller.abort(abortReason);

    const secondResult = await second;
    const secondFile = `${secondResult.details.receipts[0].receiptId}.json`;
    assert.notEqual(secondFile, firstFile);

    await thirdRejection;

    const files = (await readdir(auditDir)).filter((name) =>
      name.endsWith('.json')
    );
    assert.deepEqual(files, [secondFile]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('knolo_search aborted inside search before audit eviction preserves the existing receipt and surfaces the abort reason', async () => {
  const { root, auditDir, config, searchSpec } = await createPluginFixture();
  try {
    const controller = new AbortController();
    const abortReason = new Error('client-cancelled-before-eviction');
    let invocationChecks = 0;

    // Warm up the service and create one committed receipt.
    const warmupTool = searchSpec.factory({
      api: { pluginConfig: config },
      toolContext: {
        memoryAudience: { agentId: 'support-agent', sessionId: 'session-1' },
        assertInvocationCurrent() {},
        assertMemoryAudienceCurrent() {},
      },
    });
    const first = await warmupTool.execute('call-warm', {
      query: 'enterprise refunds',
    });
    const firstFile = `${first.details.receipts[0].receiptId}.json`;

    // On the next search, abort right after serviceFor(config) finishes so the
    // cancellation triggers inside service.search's assertCurrent callback
    // before makeAuditSpace can unlink the existing receipt.
    const abortingTool = searchSpec.factory({
      api: { pluginConfig: config },
      toolContext: {
        memoryAudience: { agentId: 'support-agent', sessionId: 'session-1' },
        assertInvocationCurrent() {
          invocationChecks += 1;
          // 1: executeWithCurrentToolContext entry, 2: before serviceFor,
          // 3: after serviceFor (still active), 4+: inside service.search / audit write
          if (invocationChecks === 3) {
            controller.abort(abortReason);
          }
        },
        assertMemoryAudienceCurrent() {},
      },
    });

    await assert.rejects(
      abortingTool.execute(
        'call-abort-in-search',
        { query: 'enterprise refunds' },
        controller.signal
      ),
      (error) => error === abortReason
    );

    const files = (await readdir(auditDir)).filter((name) =>
      name.endsWith('.json')
    );
    assert.deepEqual(files, [firstFile]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
