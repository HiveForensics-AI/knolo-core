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

test('buildPack rejects prototype-stripped Error and built-ins even with spoofed Symbol.toStringTag = Object', async () => {
  const docs = [{ text: 'plain doc content' }];

  const strippedErr = Object.setPrototypeOf(new Error('boom'), null);
  const spoofedErr = Object.setPrototypeOf(new Error('boom'), null);
  Object.defineProperty(spoofedErr, Symbol.toStringTag, { value: 'Object' });
  const frozenSpoofedErr = Object.freeze(
    Object.assign(Object.setPrototypeOf(new Error('frozen'), null), {
      [Symbol.toStringTag]: 'Object',
      text: 'impersonated doc',
      uncloneable: () => {},
    })
  );
  const strippedDate = Object.assign(Object.setPrototypeOf(new Date(), null), {
    [Symbol.toStringTag]: 'Object',
    text: 'impersonated date doc',
  });

  for (const hostile of [
    strippedErr,
    spoofedErr,
    frozenSpoofedErr,
    strippedDate,
  ]) {
    await assert.rejects(
      () => buildPack(docs, hostile),
      /options must be an object/
    );
    await assert.rejects(
      () => buildPack([hostile], { format: 3 }),
      /Invalid doc at index 0/
    );
    await assert.rejects(
      () => buildPack(docs, { format: 3, graph: hostile }),
      /graph options must be an object/
    );
    await assert.rejects(
      () =>
        buildPack(docs, {
          format: 3,
          agents: [{ id: 'a1', systemPrompt: 'hi', meta: hostile }],
        }),
      /plain objects/
    );
  }
});

test('buildPack accepts docs and options whose class extends another class', async () => {
  class BaseEntity {
    save() {}
  }
  class Article extends BaseEntity {
    constructor(fields) {
      super();
      Object.assign(this, fields);
    }
  }
  class BuildSettings extends BaseEntity {
    format = 3;
    graph = Object.assign(new Article({}), { enabled: true });
  }
  const fields = [
    { id: 'valve', heading: 'Valve', text: 'Valve pressure test passed.' },
    { id: 'pump', namespace: 'ops', text: 'Pump seal test failed.' },
  ];
  const expected = await buildPack(fields, {
    format: 3,
    graph: { enabled: true },
  });

  const entities = fields.map((field) => new Article(field));
  assert.deepEqual(await buildPack(entities, new BuildSettings()), expected);

  // Built-ins stay rejected, also through a subclass.
  class MapDoc extends Map {
    text = 'map doc';
  }
  class ErrorDoc extends TypeError {
    text = 'error doc';
  }
  const reparented = [new WeakRef({}), new FinalizationRegistry(() => {})].map(
    (value) =>
      Object.assign(Object.setPrototypeOf(value, Article.prototype), {
        text: 'weak doc',
      })
  );
  for (const builtin of [new MapDoc(), new ErrorDoc('boom'), ...reparented]) {
    await assert.rejects(
      () => buildPack([builtin], { format: 3 }),
      /Invalid doc at index 0/
    );
    await assert.rejects(
      () => buildPack(fields, builtin),
      /options must be an object/
    );
  }
});
