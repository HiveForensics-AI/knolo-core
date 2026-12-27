import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createActor, waitFor } from 'xstate';
import { KnoloOpenClawService } from '../../packages/knolo-tools/dist/index.js';
import { citationReview } from './review.mjs';

const demo = fileURLToPath(new URL('../glama/', import.meta.url));
const pins = JSON.parse(await readFile(path.join(demo, 'pins.json'), 'utf8'));

async function setup(t) {
  const auditDir = await mkdtemp(path.join(tmpdir(), 'knolo-xstate-'));
  t.after(() => rm(auditDir, { recursive: true, force: true }));
  const caller = { agentId: 'support' };
  const imageId = 'glama-demo';
  const config = {
    auditDir,
    mounts: [
      {
        ...pins,
        id: imageId,
        path: path.join(demo, 'demo.v5'),
        policyPath: path.join(demo, 'policy.json'),
        principal: 'mcp:reader',
        agents: [caller.agentId],
      },
    ],
  };
  const service = await KnoloOpenClawService.create(config);
  const actor = createActor(citationReview(service, caller, imageId)).start();
  t.after(() => actor.stop());
  const until = async (state) => {
    const snapshot = await waitFor(actor, (s) => s.matches(state), {
      timeout: 5000,
    });
    return snapshot.context;
  };
  return { actor, auditDir, until, config, service };
}

test('replacing a search in the same turn skips its queued audit write', async (t) => {
  const { actor, auditDir, until } = await setup(t);
  actor.send({ type: 'ASK', query: 'enterprise refunds' });
  actor.send({ type: 'ASK', query: 'pinned local' });
  const { preview } = await until('review');
  assert.match(preview.excerpt, /Knowledge Image/);
  assert.deepEqual(await readdir(auditDir), [`${preview.receiptId}.json`]);
});

test('asking the same question again requires fresh approval', async (t) => {
  const { actor, until } = await setup(t);
  const ask = { type: 'ASK', query: 'enterprise refunds' };
  actor.send(ask);
  const first = (await until('review')).preview;
  actor.send(ask);
  const second = (await until('review')).preview;
  assert.equal(first.objectId, second.objectId);
  assert.notEqual(first.receiptId, second.receiptId);

  actor.send({ type: 'APPROVE', receiptId: first.receiptId });
  assert.equal(actor.getSnapshot().value, 'review');
  assert.equal(actor.getSnapshot().context.citation, null);
  actor.send({ type: 'APPROVE', receiptId: second.receiptId });
  const { citation } = await until('cited');
  assert.equal(citation.receiptId, second.receiptId);
  assert.equal(citation.stateRoot, pins.stateRoot);
  assert.match(citation.excerpt, /within 30 days/);
  actor.send({ type: 'CLEAR' });
  assert.equal(actor.getSnapshot().context.citation, null);
});

test('a new question during replay never publishes the old citation', async (t) => {
  const { actor, until, service } = await setup(t);
  // Switch questions just before the first real read returns. No timers.
  const read = service.get.bind(service);
  t.mock.method(
    service,
    'get',
    async (...args) => {
      const result = await read(...args);
      actor.send({ type: 'ASK', query: 'pinned local' });
      return result;
    },
    { times: 1 }
  );
  const published = [];
  actor.subscribe((s) => {
    if (s.matches('cited')) published.push(s.context.citation.receiptId);
  });
  actor.send({ type: 'ASK', query: 'enterprise refunds' });
  const { preview } = await until('review');
  actor.send({ type: 'APPROVE', receiptId: preview.receiptId });
  assert.equal(actor.getSnapshot().value, 'replaying');
  const next = (await until('review')).preview;
  assert.match(next.excerpt, /Knowledge Image/);
  actor.send({ type: 'APPROVE', receiptId: next.receiptId });
  await until('cited');
  assert.deepEqual(published, [next.receiptId]);
});

test('a damaged receipt blocks release of the reviewed excerpt', async (t) => {
  const { actor, auditDir, until } = await setup(t);
  actor.send({ type: 'ASK', query: 'enterprise refunds' });
  const { preview } = await until('review');
  await writeFile(path.join(auditDir, `${preview.receiptId}.json`), '{}');
  actor.send({ type: 'APPROVE', receiptId: preview.receiptId });
  const blocked = await until('failed');
  assert.equal(blocked.citation, null);
  assert.equal(blocked.preview, null);
});

test('a receipt still replays after the caller loses access to the mount', async (t) => {
  const { actor, until, service, config } = await setup(t);
  actor.send({ type: 'ASK', query: 'enterprise refunds' });
  const { preview } = await until('review');
  await service.reload({
    ...config,
    mounts: [{ ...config.mounts[0], agents: ['another-agent'] }],
  });
  await service.verifyReceipt(preview.receiptId);
  actor.send({ type: 'APPROVE', receiptId: preview.receiptId });
  assert.equal((await until('failed')).citation, null);
});

test('partial, OR and empty results never reach review', async (t) => {
  const { actor, until } = await setup(t);
  for (const query of [
    'enterprise telescope',
    'monthly OR receipt',
    'telescope',
  ]) {
    actor.send({ type: 'ASK', query });
    const context = await until('abstained');
    assert.equal(context.preview, null);
    assert.equal(context.citation, null);
  }
});
