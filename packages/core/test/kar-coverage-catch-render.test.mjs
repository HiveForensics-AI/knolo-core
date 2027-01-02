import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarCoverage,
  renderKarCoverage,
  verifyKarCoverage,
} from '../dist/experimental/kar/coverage.js';
import { KarError } from '../dist/experimental/kar/types.js';
import {
  compileCegSource,
  parseCegSource,
} from '../dist/experimental/kar/authoring/index.js';

function makeCoverageFixture() {
  const image = createKnowledgeImageV5({
    actor: 'kar-coverage-catch-render',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(
          'Customer policy allows refund within 30 days.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  refund:
    label: Refund
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: supports
    to: refund
bindings:
  - concept: refund
    evidence: policy
    requirements:
      - allow-refund
requirements:
  - allow-refund
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const cases = [
    {
      id: 'refund-case',
      proposition: 'customer refund',
      plan: {
        version: 1,
        anchor: { mode: 'recompute', procedure: 'member-id-v1' },
        frontierMap: { supports: 'F_S' },
        depth: 2,
        cardinalityBound: 4,
        coverageMode: 'requirements',
        requirements: {
          F_S: ['allow-refund'],
          F_O: [],
          F_Q: [],
          F_T: [],
          F_A: [],
        },
        floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
        profile: 'minimum-cover',
        asOf: '2026-06-01',
        minAuthority: null,
        bounds: {
          maxAnchorNodes: 8,
          maxClosureNodes: 32,
          maxClosureEdges: 32,
          maxFrontierEvidence: 8,
          maxRequirementsPerFrontier: 4,
          maxEvidenceBindings: 8,
          maxCoverVisits: 256,
        },
        lexical: null,
      },
    },
  ];
  const report = createKarCoverage({
    image: image.bytes,
    graph: compiled.sidecar,
    cases,
  });
  return { image: image.bytes, graph: compiled.sidecar, cases, report };
}

test('verifyKarCoverage catches revoked proxies, throwing-getPrototypeOf proxies, null-proto objects, and empty errors cleanly', () => {
  const fixture = makeCoverageFixture();
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const throwingProtoProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('proto trap exploded');
      },
    }
  );
  const nullProtoError = Object.create(null);
  const emptyError = new Error('');
  const forgedKarError = Object.create(KarError.prototype);
  Object.defineProperty(forgedKarError, 'code', {
    get() {
      throw new Error('code trap');
    },
  });

  for (const thrown of [
    revoked,
    throwingProtoProxy,
    nullProtoError,
    emptyError,
    forgedKarError,
  ]) {
    const badGraph = {
      get graph() {
        throw thrown;
      },
    };
    const verdict = verifyKarCoverage({
      image: fixture.image,
      graph: badGraph,
      cases: fixture.cases,
      manifest: fixture.report.manifest,
      report: fixture.report,
    });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'KAR_COVERAGE_INVALID');
    assert.equal(typeof verdict.reason, 'string');
    assert.ok(verdict.reason.length > 0);
  }
});

test('renderKarCoverage validates all fields, reads domainPack once, rejects sparse/mutating/neg-zero/exotic/non-plain-proto reports, and handles own get properties', () => {
  const fixture = makeCoverageFixture();
  const rendered = renderKarCoverage(fixture.report);
  assert.match(rendered, /EVIDENCE COVERAGE/);
  assert.match(rendered, /CASE refund-case/);

  // Empty/malformed reports throw KarError('KAR_COVERAGE_INVALID'), never raw TypeError
  for (const badReport of [
    {},
    { format: 'wrong' },
    { ...fixture.report, manifest: null },
    { ...fixture.report, image: {} },
    { ...fixture.report, counts: { cases: -0, met: 0, gap: 0, blocked: 0 } },
    { ...fixture.report, counts: { cases: 1, met: -1, gap: 0, blocked: 0 } },
    { ...fixture.report, cases: new Array(10_000_000) },
    { ...fixture.report, cases: [undefined] },
    {
      ...fixture.report,
      cases: [{ ...fixture.report.cases[0], status: 'BOGUS' }],
    },
    {
      ...fixture.report,
      cases: [{ ...fixture.report.cases[0], disposition: 'bogus' }],
    },
    {
      ...fixture.report,
      cases: [{ ...fixture.report.cases[0], slots: new Array(10_000_000) }],
    },
    {
      ...fixture.report,
      cases: [
        {
          ...fixture.report.cases[0],
          coverage: {
            ...fixture.report.cases[0].coverage,
            F_S: { covered: -0, required: 1 },
          },
        },
      ],
    },
  ]) {
    const t0 = Date.now();
    assert.throws(
      () => renderKarCoverage(badReport),
      (err) => err instanceof KarError && err.code === 'KAR_COVERAGE_INVALID'
    );
    assert.ok(
      Date.now() - t0 < 500,
      'malformed/sparse report must reject in O(1)'
    );
  }

  // domainPack getter is rejected (must be own data property, zero TOCTOU)
  let dpReads = 0;
  const toctouReport = { ...fixture.report };
  Object.defineProperty(toctouReport, 'domainPack', {
    enumerable: true,
    configurable: true,
    get() {
      dpReads += 1;
      return null;
    },
  });
  assert.throws(
    () => renderKarCoverage(toctouReport),
    (err) => err instanceof KarError && err.code === 'KAR_COVERAGE_INVALID'
  );
  assert.equal(dpReads, 0);

  // Mutating cases array length (0 -> -0) proxy rejected cleanly
  let lenReads = 0;
  const mutCases = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  assert.throws(
    () => renderKarCoverage({ ...fixture.report, cases: mutCases }),
    (err) => err instanceof KarError && err.code === 'KAR_COVERAGE_INVALID'
  );

  // Local custom prototype with get is rejected; own extra get field on a plain report renders cleanly
  const localProto = { get: () => 'inherited' };
  const inheritedReport = Object.assign(
    Object.create(localProto),
    fixture.report
  );
  assert.throws(
    () => renderKarCoverage(inheritedReport),
    (err) => err instanceof KarError && err.code === 'KAR_COVERAGE_INVALID'
  );
  assert.equal(
    renderKarCoverage({ ...fixture.report, get: () => 'own-get' }),
    rendered
  );
});

test('coverage isRecord rejects stripped exotic built-ins without unhandled rejections or mutating non-writable Error.stackTraceLimit', async () => {
  const fixture = makeCoverageFixture();
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);

  const origDesc = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  Object.defineProperty(Error, 'stackTraceLimit', {
    value: 10,
    writable: false,
    configurable: true,
  });

  try {
    const makeExoticFactories = () => [
      () => new Error('e'),
      () => {
        const err = new Error('spoof');
        Object.defineProperty(err, Symbol.toStringTag, {
          value: 'Object',
          configurable: true,
        });
        return err;
      },
      () => {
        const p = Promise.reject(new Error('handled'));
        p.catch(() => {});
        return p;
      },
      () => new WeakRef({}),
      () => new FinalizationRegistry(() => {}),
      () => new Map().entries(),
      () => new Set().values(),
      () => [][Symbol.iterator](),
      () => ''[Symbol.iterator](),
      () => ''.matchAll(/a/g),
      () => (function* () {})(),
      ...(typeof process.getBuiltinModule === 'function'
        ? [() => (async function* () {})()]
        : []),
      () => new URL('https://example.com'),
      () => new URLSearchParams('a=1'),
      () => new DOMException('x'),
      () => new AbortController(),
      () => new AbortController().signal,
      () => new EventTarget(),
      () => new Event('x'),
      () => new Headers(),
      () => new FormData(),
      () => new Response('ok'),
      () => new Request('https://example.com'),
      () => new ReadableStream(),
      () => new Intl.DateTimeFormat(),
      () => new Intl.Segmenter(),
      () => new Intl.DisplayNames(['en'], { type: 'region' }),
    ];
    for (const proto of [Object.prototype, null]) {
      for (const make of makeExoticFactories()) {
        const exotic = Object.assign(
          Object.setPrototypeOf(make(), proto),
          fixture.report
        );
        assert.throws(
          () => renderKarCoverage(exotic),
          (err) =>
            err instanceof KarError && err.code === 'KAR_COVERAGE_INVALID'
        );
        const exoticManifest = Object.assign(
          Object.setPrototypeOf(make(), proto),
          fixture.report.manifest
        );
        const v = verifyKarCoverage({
          image: fixture.image,
          graph: fixture.graph,
          cases: fixture.cases,
          manifest: exoticManifest,
          report: fixture.report,
        });
        assert.equal(v.ok, false);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
    assert.equal(Error.stackTraceLimit, 10);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (origDesc) Object.defineProperty(Error, 'stackTraceLimit', origDesc);
  }
});
