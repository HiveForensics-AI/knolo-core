const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const helper = require('node-red-node-test-helper');
const searchNode = require('./nodes/knolo-search.js');

helper.init(require.resolve('node-red'));

function checkRoute(out, msg) {
  assert.equal(
    out,
    msg.payload === 'enterprise refunds' ? 'matched' : 'review',
    'only a complete term match may feed the evidence output: ' + msg.payload
  );
  if (out === 'review') assert.deepEqual(msg.knolo.hits, []);
}

test(
  'route by match mode and replay each receipt',
  { timeout: 15000 },
  async (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knolo-flow-'));
    const original = process.env.KNOLO_MCP_CONFIG;
    t.after(async () => {
      await helper.unload();
      if (original === undefined) delete process.env.KNOLO_MCP_CONFIG;
      else process.env.KNOLO_MCP_CONFIG = original;
      rmSync(dir, { recursive: true, force: true });
    });

    const fixture = path.join(
      __dirname,
      '../google_adk_python/prepare-fixture.mjs'
    );
    const file = execFileSync(process.execPath, [fixture, dir], {
      encoding: 'utf8',
    }).trim();
    process.env.KNOLO_MCP_CONFIG = file;
    const config = JSON.parse(readFileSync(file, 'utf8'));
    const { KnoloOpenClawService } = await import('@knolo/tools');
    const replay = await KnoloOpenClawService.create(config);
    // Run the exported wires, replacing only the editor's Inject and Debug nodes.
    const flow = require('./flow.json')
      .filter((node) => node.type !== 'inject')
      .map((node) =>
        node.type === 'debug' ? { ...node, type: 'helper' } : node
      );
    await helper.load(searchNode, flow);

    const queries = new Map([
      ['enterprise refunds', 'all'],
      ['enterprise customs', 'partial'],
      ['annual OR monthly', 'any'],
      ['train tickets', 'none'],
      ['', 'error'],
    ]);
    const pending = new Map();
    for (const out of ['matched', 'review', 'failed']) {
      helper.getNode(out).on('input', (msg) => {
        pending.get(msg.topic)({ out, msg });
        pending.delete(msg.topic);
      });
    }
    const replies = await Promise.all(
      [...queries.keys()].map(
        (payload, i) =>
          new Promise((resolve) => {
            const topic = 'ticket-' + i;
            pending.set(topic, resolve);
            helper.getNode('lookup').receive({
              topic,
              payload,
              agentId: 'untrusted',
              imageId: 'other',
              knolo: { hits: ['previous ticket'] },
            });
          })
      )
    );
    const ids = new Set();
    for (const [i, { out, msg }] of replies.entries()) {
      assert.equal(msg.topic, 'ticket-' + i);
      assert.equal(msg.payload, [...queries.keys()][i]);
      if (msg.payload === '') {
        assert.equal(out, 'failed');
        assert.match(msg.error.message, /query/i);
        assert.equal(msg.knolo, undefined);
        continue;
      }
      checkRoute(out, msg);
      const { hits, receipts } = msg.knolo;
      assert.equal(receipts.length, 1);
      const { receiptId, match, imageId } = receipts[0];
      assert.equal(match, queries.get(msg.payload));
      assert.equal(imageId, 'support-policy');
      if (out === 'matched') {
        assert.match(hits[0].excerpt, /within 30 days/);
        assert.equal(hits[0].receiptId, receiptId);
      }
      await replay.verifyReceipt(receiptId);
      ids.add(receiptId);
    }
    assert.equal(ids.size, 4);
  }
);
