import assert from 'node:assert/strict';
import test from 'node:test';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createKarCoverage,
  renderKarCoverage,
  verifyKarCoverage,
} from '../dist/experimental/kar/coverage.js';
import { compileCegSource, parseCegSource } from '../dist/experimental/kar/authoring/index.js';

function makeFixture() {
  const image = createKnowledgeImageV5({
    actor: 's-core-b-kar-coverage',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('The customer may cancel within 30 days.'),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const parsed = parseCegSource(`format: ceg-source-1
concepts:
  customer:
    label: Customer
  cancellation:
    label: Cancellation
evidence:
  policy:
    source: policy.txt
relations:
  - from: customer
    type: supports
    to: cancellation
bindings:
  - concept: customer
    evidence: policy
  - concept: cancellation
    evidence: policy
`);
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({ source: parsed.source, image: image.bytes });
  assert.equal(compiled.ok, true);
  const cases = [{ id: 'case-1', proposition: 'cancellation', plan: { maxDepth: 2 } }];
  const report = createKarCoverage({
    image: image.bytes,
    graph: compiled.sidecar,
    cases,
  });
  return { image: image.bytes, sidecar: compiled.sidecar, cases, report };
}

test('createKarCoverage, verifyKarCoverage, and renderKarCoverage reject prototype-stripped exotic built-ins', () => {
  const fx = makeFixture();

  const strippedError = Object.setPrototypeOf(new Error('x'), null);
  Object.defineProperty(strippedError, Symbol.toStringTag, { value: 'Object' });
  const argsObj = (function () {
    return arguments;
  })();
  const promiseObj = Promise.resolve(1);
  const weakRefObj = new WeakRef({});
  const finRegObj = new FinalizationRegistry(() => {});

  for (const exotic of [strippedError, argsObj, promiseObj, weakRefObj, finRegObj]) {
    assert.throws(() => createKarCoverage(exotic));
    assert.throws(() =>
      createKarCoverage({
        image: fx.image,
        graph: fx.sidecar,
        cases: [exotic],
      })
    );
    assert.throws(() =>
      createKarCoverage({
        image: fx.image,
        graph: fx.sidecar,
        cases: fx.cases,
        domainPack: exotic,
      })
    );
    assert.throws(() => renderKarCoverage(exotic));

    const vInput = verifyKarCoverage(exotic);
    assert.equal(vInput.ok, false);
    assert.equal(vInput.code, 'KAR_COVERAGE_INVALID');

    const exoticManifest = Object.assign(Object.setPrototypeOf(new Error('m'), null), fx.report.manifest);
    Object.defineProperty(exoticManifest, Symbol.toStringTag, { value: 'Object' });
    const vManifest = verifyKarCoverage({
      image: fx.image,
      graph: fx.sidecar,
      cases: fx.cases,
      manifest: exoticManifest,
      report: fx.report,
    });
    assert.equal(vManifest.ok, false);
    assert.equal(vManifest.code, 'KAR_RESULT_MISMATCH');

    const exoticReport = Object.assign(Object.setPrototypeOf(new Error('r'), null), fx.report);
    Object.defineProperty(exoticReport, Symbol.toStringTag, { value: 'Object' });
    const vReport = verifyKarCoverage({
      image: fx.image,
      graph: fx.sidecar,
      cases: fx.cases,
      manifest: fx.report.manifest,
      report: exoticReport,
    });
    assert.equal(vReport.ok, false);
    assert.equal(vReport.code, 'KAR_RESULT_MISMATCH');
  }
});

test('createKarCoverage rejects lone UTF-16 surrogates in case id/proposition and mid-loop cases mutation', () => {
  const fx = makeFixture();
  assert.throws(() =>
    createKarCoverage({
      image: fx.image,
      graph: fx.sidecar,
      cases: [{ id: 'case-\ud800', proposition: 'cancellation', plan: { maxDepth: 2 } }],
    })
  );
  assert.throws(() =>
    createKarCoverage({
      image: fx.image,
      graph: fx.sidecar,
      cases: [{ id: 'case-1', proposition: 'cancel\udc00', plan: { maxDepth: 2 } }],
    })
  );

  const raw = [{ id: 'case-1', proposition: 'cancellation', plan: { maxDepth: 2 } }];
  const mutatingCases = new Proxy(raw, {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') {
        target.push({ id: 'case-2', proposition: 'cancellation', plan: { maxDepth: 2 } });
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  assert.throws(() =>
    createKarCoverage({
      image: fx.image,
      graph: fx.sidecar,
      cases: mutatingCases,
    })
  );
});
