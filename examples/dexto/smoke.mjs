import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { AgentEventBus, createLogger, MCPManager } from '@dexto/core';
import { connectKnolo } from './server.mjs';

const fixture = fileURLToPath(new URL('../glama/', import.meta.url));
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'));
const pins = await readJson(join(fixture, 'pins.json'));
const query = 'annual enterprise refunds';

async function connect(manager, root, agentId) {
  const auditDir = join(root, agentId);
  await mkdir(auditDir);
  const config = join(root, agentId + '.json');
  await writeFile(
    config,
    JSON.stringify({
      agentId,
      auditDir,
      mounts: [
        {
          id: 'glama-demo',
          path: join(fixture, 'demo.v5'),
          ...pins,
          policyPath: join(fixture, 'policy.json'),
          agents: [agentId],
          principal: 'mcp:reader',
        },
      ],
    })
  );
  return connectKnolo(manager, agentId, config);
}

async function search(connection) {
  const { hits, receipts } = await connection.search({ query, limit: 1 });
  assert.equal(hits.length, 1);
  const [hit] = hits;
  assert.match(
    hit.excerpt,
    /Annual enterprise refunds are available within 30 days/
  );
  assert.match(hit.receiptId, /^qr_[a-f0-9]{24}$/);
  assert.ok(
    receipts.some(
      (r) => r.receiptId === hit.receiptId && r.imageId === hit.imageId
    )
  );
  const { results } = await connection.verify({ imageId: hit.imageId });
  assert.equal(results.length, 1);
  assert.equal(results[0].valid, true);
  assert.equal(results[0].stateRoot, pins.stateRoot);
  return hit;
}

function checkReceipt(connection, hit, record) {
  assert.equal(record.version, 'openclaw-knolo-query-v1');
  assert.equal(record.receiptId, hit.receiptId, 'wrong search receipt');
  assert.equal(
    record.caller.agentId,
    connection.connectionId,
    'wrong Dexto connection'
  );
  assert.equal(record.query, query);
  assert.equal(record.imageId, hit.imageId);
  assert.equal(record.byteSha256, pins.sha256);
  assert.equal(hit.stateRoot, pins.stateRoot);
  assert.equal(record.stateRoot, hit.stateRoot);
  assert.equal(record.queryResult.planRoot, hit.planRoot);
  assert.equal(record.queryResult.resultRoot, hit.resultRoot);
  assert.equal(record.returned.length, 1);
  assert.equal(record.returned[0].objectId, hit.objectId);
}

test('Dexto keeps identical searches paired with their own receipts', async (t) => {
  const logger = createLogger({
    agentId: 'dexto',
    config: { level: 'error', transports: [{ type: 'silent' }] },
  });
  const manager = new MCPManager(logger, new AgentEventBus());
  const root = await mkdtemp(join(tmpdir(), 'knolo-dexto-'));
  t.after(async () => {
    try {
      await manager.disconnectAll();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  await t.test('rejects relative config paths before connecting', async () => {
    await assert.rejects(
      connectKnolo(manager, 'other', './knolo-mcp.json'),
      /absolute Knolo configuration path/
    );
  });

  // Keep using the first connection after a second server registers the same tools.
  const billing = await connect(manager, root, 'billing');
  const support = await connect(manager, root, 'support');
  await t.test(
    'rejects a second config for the same connection ID',
    async () => {
      await assert.rejects(
        connectKnolo(manager, 'billing', join(root, 'support.json')),
        /already configured/
      );
    }
  );
  const [billingHit, supportHit] = await Promise.all([
    search(billing),
    search(support),
  ]);
  assert.equal(billingHit.resultRoot, supportHit.resultRoot);
  assert.notEqual(billingHit.receiptId, supportHit.receiptId);
  const billingRecord = await readJson(
    join(root, 'billing', billingHit.receiptId + '.json')
  );
  const supportRecord = await readJson(
    join(root, 'support', supportHit.receiptId + '.json')
  );
  checkReceipt(billing, billingHit, billingRecord);
  checkReceipt(support, supportHit, supportRecord);

  await t.test('rejects a stale receipt on the same connection', async () => {
    const retry = await search(billing);
    assert.equal(retry.resultRoot, billingHit.resultRoot);
    assert.throws(
      () => checkReceipt(billing, retry, billingRecord),
      /wrong search receipt/
    );
  });
  await t.test(
    'rejects a matching hit and receipt attributed to the wrong connection',
    () => {
      assert.throws(
        () => checkReceipt(billing, supportHit, supportRecord),
        /wrong Dexto connection/
      );
    }
  );
});
