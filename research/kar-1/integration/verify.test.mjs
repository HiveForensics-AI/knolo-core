import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createKnowledgeImageV5 } from '../../../packages/core/dist/index.js';

const karStub = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '../dist/index.js') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent(
        'export function canonicalize(v) { return JSON.stringify(v); } export function digest(v) { return "sha256-stub-" + JSON.stringify(v).length; } export function evaluate() { return {}; } export function verify() { return { ok: true, reason: "MATCH" }; }'
      ),
    };
  }
  return nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(karStub)}`);

const { projectKnowledgeImage } = await import('./adapter.mjs');
const { verifyKnoloKar } = await import('./verify.mjs');

function makeValidEnvelope() {
  const image = createKnowledgeImageV5({
    actor: 'verify-test',
    sequence: 1,
    objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('hello world'), meta: { source: 'a.txt' } }],
  });
  const projection = projectKnowledgeImage({
    ...image,
    stateRoot: image.stateRoot,
    objects: image.objects,
  });
  const objId = image.objects[0].id;
  return {
    imageBytes: image.bytes,
    sidecar: {
      stateRoot: image.stateRoot,
      knowledgeRoot: projection.knowledgeRoot,
      graph: { knowledgeRoot: projection.knowledgeRoot },
    },
    query: 'hello',
    plan: {},
    claimed: {
      image: { stateRoot: image.stateRoot },
      kar: {
        evidenceIds: [objId],
        frontiers: { F_S: [objId] },
      },
      evidence: [{ id: objId, text: 'hello world' }],
      frontiers: { F_S: [objId] },
    },
  };
}

test('verifyKnoloKar fails closed on falsy claimed.frontiers and malformed/sparse claimed.evidence', () => {
  const base = makeValidEnvelope();
  assert.equal(verifyKnoloKar(base).ok, true);

  // 1. Falsy malformed claimed.frontiers ("", 0, false, null) must return FRONTIER_MISMATCH, not MATCH
  for (const badFrontiers of ['', 0, false, null]) {
    const res = verifyKnoloKar({
      ...base,
      claimed: { ...base.claimed, frontiers: badFrontiers },
    });
    assert.equal(res.ok, false, `expected falsy frontiers ${JSON.stringify(badFrontiers)} to fail`);
    assert.equal(res.reason, 'FRONTIER_MISMATCH');
  }

  // 2. Non-array, null-element, or sparse claimed.evidence must return { ok: false }, not throw TypeError
  const sparse = [];
  sparse.length = 1;
  for (const badEvidence of ['not-array', { id: 'x' }, [null], sparse, [{ id: 123 }]]) {
    const res = verifyKnoloKar({
      ...base,
      claimed: { ...base.claimed, evidence: badEvidence },
    });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'EVIDENCE_MISMATCH');
  }
});
