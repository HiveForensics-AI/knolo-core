import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPack,
  createPackFingerprint,
  createPatchPack,
  getAgent,
  getClaimGraph,
  getPackRoutingProfilesV1,
  hasSemantic,
  listAgents,
  mountPack,
  packDigest,
  queryWithReceipt,
  resolveAgent,
  verifyReceipt,
} from '../dist/index.js';

const bytes = await buildPack([{ id: 'a', text: 'refund within 30 days' }], {
  agents: [
    {
      id: 'support',
      version: 1,
      systemPrompt: ['Be kind.'],
      retrievalDefaults: { namespace: ['support'] },
    },
  ],
});
const pack = await mountPack({ src: bytes });
const { receipt } = queryWithReceipt(pack, 'refund');

const functions = {
  listAgents,
  getAgent: (value) => getAgent(value, 'support'),
  resolveAgent: (value) => resolveAgent(value, { agentId: 'support' }),
  getPackRoutingProfilesV1,
  hasSemantic,
  getClaimGraph,
  packDigest,
  verifyReceipt: (value) => verifyReceipt(receipt, value),
  createPackFingerprint,
  createPatchPack,
};

test('a pack that is not awaited is refused by every function that reads it', () => {
  for (const [name, run] of Object.entries(functions)) {
    assert.throws(
      () => run(mountPack({ src: bytes })),
      {
        name: 'TypeError',
        message: 'The pack is a Promise. Use "await mountPack(...)" first.',
      },
      name
    );
    assert.doesNotThrow(() => run(pack), name);
  }
});

test('other values than a Promise get the answers they got before', () => {
  const unreadable = {
    get then() {
      throw new Error('not readable');
    },
  };
  for (const value of [undefined, null, {}, unreadable]) {
    assert.deepEqual(listAgents(value), []);
    assert.equal(getAgent(value, 'support'), undefined);
    assert.equal(hasSemantic(value), false);
  }
  assert.equal(getClaimGraph({}), null);
  assert.deepEqual(getPackRoutingProfilesV1({}), []);
});
