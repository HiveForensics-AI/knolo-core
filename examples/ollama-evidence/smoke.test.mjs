import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createKnowledgeImageV5 } from '@knolo/core';
import { search, selectEvidence } from './evidence.mjs';

const query = 'refunds';
const model = 'fixture';
function reply(value) {
  return Response.json({ done: true, response: JSON.stringify(value) });
}

test('real pinned image and MCP search, deterministic Ollama substitute', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ollama-evidence-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const policy = {
    version: 1,
    default: 'deny',
    rules: ['query', 'read'].map((action) => ({
      action, effect: 'allow', principal: 'mcp:reader', kind: 'chunk',
    })),
  };
  const image = createKnowledgeImageV5({
    policy,
    objects: ['Annual refunds within 30 days.', 'Monthly refunds within 14 days.']
      .map((text) => ({ kind: 'chunk', meta: { namespace: 'plans' }, bytes: new TextEncoder().encode(text) })),
  });
  const path = join(dir, 'plans.v5');
  const policyPath = join(dir, 'policy.json');
  const config = join(dir, 'knolo-mcp.json');
  await writeFile(path, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  await writeFile(config, JSON.stringify({
    agentId: 'mcp', auditDir: join(dir, 'audit'),
    mounts: [{
      id: 'plans', path, policyPath, agents: ['mcp'], principal: 'mcp:reader',
      sha256: createHash('sha256').update(image.bytes).digest('hex'),
      stateRoot: image.stateRoot,
    }],
  }));
  const data = await search(config, query);
  assert.equal(data.hits.length, 2);
  const hit = data.hits[1];
  const evidence = await selectEvidence(data, query, model, (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/generate');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.deepEqual(JSON.parse(body.prompt), {
      query, excerpts: data.hits.map((h) => h.excerpt),
    });
    assert.equal(body.stream, false);
    assert.equal(body.format.properties.choice.maximum, 2);
    assert.equal(options.body.includes(hit.receiptId), false);
    return reply({ choice: 2 });
  });
  assert.equal(evidence.objectId, hit.objectId);
  assert.equal(evidence.receiptId, hit.receiptId);
  assert.equal(evidence.excerpt, hit.excerpt);
  assert.equal(evidence.stateRoot, image.stateRoot);

  await t.test('no match or abstention produces no evidence', async () => {
    const empty = await search(config, 'noSuchWordHere');
    assert.equal(await selectEvidence(empty, query, model, assert.fail), null);
    assert.equal(await selectEvidence(data, query, model, () => reply({ choice: 0 })), null);
  });
  await t.test('mismatched receipt stops before inference', async () => {
    const changed = structuredClone(data);
    changed.hits[0].stateRoot = 'wrong-root';
    await assert.rejects(selectEvidence(changed, query, model, assert.fail), /inconsistent/);
  });
  await t.test('rejects fabricated citations and out-of-range indices', async () => {
    for (const answer of [{ choice: 1, receiptId: 'forged' }, { choice: 3 },
      { choice: -1 }, { choice: 1.2 }, { choice: '1' }, null]) {
      await assert.rejects(selectEvidence(data, query, model, () => reply(answer)), /Invalid/);
    }
  });
  await t.test('rejects HTTP errors and incomplete generations', async () => {
    await assert.rejects(selectEvidence(data, query, model,
      () => new Response('', { status: 503 })), /HTTP 503/);
    await assert.rejects(selectEvidence(data, query, model,
      () => Response.json({ done: false })), /Incomplete/);
  });
  if (process.env.KNOLO_OLLAMA_LOCAL_MODEL) {
    await t.test('optional live Ollama selection', async () => {
      const selected = await selectEvidence(data, query, process.env.KNOLO_OLLAMA_LOCAL_MODEL);
      assert.ok(selected === null || data.hits.some((h) =>
        h.objectId === selected.objectId && h.excerpt === selected.excerpt &&
        h.receiptId === selected.receiptId));
      t.diagnostic(selected ? 'Selected a source hit' : 'Model abstained');
    });
  }
});
