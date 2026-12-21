import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';

test('buildPack rejects non-plain option/doc instances, revoked proxies, mid-iteration docs mutation, and cyclic/BigInt agent registries', async () => {
  const docs = [{ text: 'plain doc content' }];

  for (const nonPlain of [
    new Date(),
    new Map(),
    new Set(),
    new Uint8Array(4),
  ]) {
    await assert.rejects(
      () => buildPack(docs, nonPlain),
      /options must be an object/
    );
    await assert.rejects(
      () => buildPack([nonPlain], { format: 3 }),
      /Invalid doc at index 0/
    );
    await assert.rejects(
      () => buildPack(docs, { graph: nonPlain }),
      /graph options must be an object/
    );
    await assert.rejects(
      () => buildPack(docs, { semantic: nonPlain }),
      /semantic options must be an object/
    );
  }

  const { proxy: revokedOpts, revoke } = Proxy.revocable({}, {});
  revoke();
  await assert.rejects(
    () => buildPack(docs, revokedOpts),
    /options must be an object/
  );

  // Getter mutating docs array length mid-iteration fails closed.
  const mutatingDocs = [
    {
      get text() {
        mutatingDocs.push({ text: 'smuggled second doc' });
        return 'first doc';
      },
    },
  ];
  await assert.rejects(
    () => buildPack(mutatingDocs, { format: 3 }),
    /docs array changed during normalization/
  );

  // Cyclic or BigInt values inside agents fail closed with deterministic errors.
  const cyclicAgent = { id: 'a1', systemPrompt: 'hi', meta: {} };
  cyclicAgent.meta.self = cyclicAgent.meta;
  await assert.rejects(
    () => buildPack(docs, { format: 3, agents: [cyclicAgent] }),
    /circular/
  );

  await assert.rejects(
    () =>
      buildPack(docs, {
        format: 3,
        agents: [{ id: 'a1', systemPrompt: 'hi', extra: 1n }],
      }),
    /JSON-serializable/
  );
});
