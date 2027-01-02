import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { openEvidenceCatalog } from '../dist/experimental/kar/authoring/catalog.js';
import { validateModelProposals } from '../dist/experimental/kar/authoring/model-proposals.js';

function makeCatalog() {
  const image = createKnowledgeImageV5({
    actor: 'model-proposals-b-test',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Termination notice applies from 2026-01-15 with 30 days.'
        ),
        meta: { source: 'clause.md' },
      },
    ],
  });
  const opened = openEvidenceCatalog(image.bytes);
  assert.equal(opened.ok, true);
  return opened.catalog;
}

test('validateModelProposals snapshots model, quote, span, and binding dates once without TOCTOU', () => {
  const catalog = makeCatalog();
  const evidenceId = catalog.objects[0].id;

  let modelIdReads = 0;
  let quoteReads = 0;
  let spanReads = 0;
  let validFromReads = 0;

  const model = { version: '1' };
  Object.defineProperty(model, 'id', {
    enumerable: true,
    get() {
      modelIdReads += 1;
      return 'test-model';
    },
  });

  const bindingRow = {
    concept: 'notice',
    evidenceId,
    requirements: ['r1'],
  };
  Object.defineProperty(bindingRow, 'quote', {
    enumerable: true,
    get() {
      quoteReads += 1;
      return 'Termination notice applies from 2026-01-15';
    },
  });
  Object.defineProperty(bindingRow, 'span', {
    enumerable: true,
    get() {
      spanReads += 1;
      return { start: 0, end: 42 };
    },
  });
  Object.defineProperty(bindingRow, 'validFrom', {
    enumerable: true,
    get() {
      validFromReads += 1;
      return '2026-01-15';
    },
  });

  const res = validateModelProposals({
    catalog,
    output: {
      format: 'ceg-model-proposals-1',
      model,
      concepts: [],
      relations: [],
      bindings: [bindingRow],
    },
  });
  assert.equal(res.ok, true);
  assert.equal(modelIdReads, 1);
  assert.equal(quoteReads, 1);
  assert.equal(spanReads, 1);
  assert.equal(validFromReads, 1);
});

test('validateModelProposals rejects stripped exotics, revoked proxies, O(1) sparse arrays, 0 -> -0 mutLen, and Symbol/null-proto authority without unhandledRejection', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const catalog = makeCatalog();
    const evidenceId = catalog.objects[0].id;
    const baseOutputFields = {
      format: 'ceg-model-proposals-1',
      model: { id: 'm', version: '1' },
      concepts: [],
      relations: [],
      bindings: [],
    };
    const baseModelFields = { id: 'm', version: '1' };

    const argsObj = (function () {
      return arguments;
    })();
    const exotics = [
      new Error('x'),
      argsObj,
      new Date(),
      /a/,
      new Map(),
      new Set(),
      new WeakMap(),
      new WeakSet(),
      new WeakRef({}),
      new FinalizationRegistry(() => {}),
      Promise.resolve(1),
      Promise.reject(new Error('unhandled-probe')),
      new Map().entries(),
      new Set().values(),
      [1][Symbol.iterator](),
      'a'[Symbol.iterator](),
      'a'.matchAll(/a/g),
      (function* () {
        yield 1;
      })(),
      new DOMException('x'),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      new AbortController(),
      new AbortController().signal,
      new Blob(['x']),
      new TextEncoder(),
      new TextDecoder(),
      new Event('x'),
      new EventTarget(),
      new ReadableStream(),
      new WritableStream(),
      new TransformStream(),
      new Headers(),
      new FormData(),
      new Response(),
      new Request('https://example.com'),
      new Intl.DateTimeFormat(),
      new Intl.NumberFormat(),
      new Intl.Collator(),
      new Intl.PluralRules(),
      new Intl.RelativeTimeFormat(),
      new Intl.ListFormat(),
      new Intl.DisplayNames(['en'], { type: 'language' }),
      new Intl.Segmenter(),
      new Intl.Locale('en'),
    ];

    for (const exotic of exotics) {
      for (const proto of [Object.prototype, null]) {
        Object.setPrototypeOf(exotic, proto);
        Object.assign(exotic, baseOutputFields);
        assert.equal(
          validateModelProposals({ catalog, output: exotic }).ok,
          false
        );
        Object.assign(exotic, baseModelFields);
        assert.equal(
          validateModelProposals({
            catalog,
            output: {
              ...baseOutputFields,
              model: exotic,
            },
          }).ok,
          false
        );
      }
    }

    // Revoked Proxy in input, output, concepts, and binding.requirements fails closed cleanly.
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    assert.equal(validateModelProposals(revoked).ok, false);
    assert.equal(
      validateModelProposals({ catalog, output: revoked }).ok,
      false
    );
    assert.equal(
      validateModelProposals({
        catalog,
        output: { ...baseOutputFields, concepts: revoked },
      }).ok,
      false
    );
    assert.equal(
      validateModelProposals({
        catalog,
        output: {
          ...baseOutputFields,
          bindings: [
            {
              concept: 'notice',
              evidenceId,
              requirements: revoked,
              quote: 'Termination',
            },
          ],
        },
      }).ok,
      false
    );

    // O(1) sparse concepts array (including endpoints-populated 10M hole) and 0 -> -0 mutating length rejected.
    const hugeSparse = new Array(10_000_000);
    const endpointsSparse = new Array(10_000_000);
    endpointsSparse[0] = { name: 'a', evidenceId };
    endpointsSparse[9_999_999] = { name: 'b', evidenceId };
    let lenReads = 0;
    const mutLenArr = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const startMs = Date.now();
    assert.equal(
      validateModelProposals({
        catalog,
        output: { ...baseOutputFields, concepts: hugeSparse },
      }).ok,
      false
    );
    assert.equal(
      validateModelProposals({
        catalog,
        output: { ...baseOutputFields, concepts: endpointsSparse },
      }).ok,
      false
    );
    assert.equal(
      validateModelProposals({
        catalog,
        output: { ...baseOutputFields, concepts: mutLenArr },
      }).ok,
      false
    );
    assert.ok(Date.now() - startMs < 2000);

    // Normalize -0 span bounds to +0.
    const negZeroSpan = validateModelProposals({
      catalog,
      output: {
        ...baseOutputFields,
        concepts: [
          {
            name: 'notice',
            evidenceId,
            span: { start: -0, end: 11 },
            quote: 'Termination',
          },
        ],
      },
    });
    assert.equal(negZeroSpan.ok, true);
    assert.equal(
      Object.is(negZeroSpan.run.observations[0].span?.start, -0),
      false
    );

    // Symbol, null-proto, and revoked-Proxy authority values produce warning diagnostic instead of crashing.
    for (const badAuth of [Symbol('auth'), Object.create(null), revoked]) {
      const authRes = validateModelProposals({
        catalog,
        output: {
          ...baseOutputFields,
          bindings: [
            {
              concept: 'notice',
              evidenceId,
              requirements: ['r1'],
              quote: 'Termination notice applies from 2026-01-15',
              authority: badAuth,
            },
          ],
        },
      });
      assert.equal(authRes.ok, true);
      assert.ok(
        authRes.run.diagnostics.some(
          (d) => d.code === 'CEG_PRODUCER_AUTHORITY_UNGROUNDED'
        )
      );
    }

    // Inherited validFrom via local prototype must be ignored/rejected.
    const inheritedBinding = Object.assign(
      Object.create({ validFrom: '2026-01-15' }),
      {
        concept: 'notice',
        evidenceId,
        requirements: ['r1'],
        quote: 'Termination notice applies from 2026-01-15',
      }
    );
    const resInh = validateModelProposals({
      catalog,
      output: {
        ...baseOutputFields,
        bindings: [inheritedBinding],
      },
    });
    assert.equal(resInh.ok, false);

    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
