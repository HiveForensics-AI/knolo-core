import assert from 'node:assert/strict';
import { register } from 'node:module';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import vm from 'node:vm';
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
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('hello world'),
        meta: { source: 'a.txt' },
      },
    ],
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

test('verifyKnoloKar fails closed on falsy/exotic claimed.frontiers, malformed/sparse/mutLen/TOCTOU claimed.evidence, and revoked Proxies', async () => {
  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const base = makeValidEnvelope();
    assert.equal(verifyKnoloKar(base).ok, true);

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );

    for (const badEnv of [null, undefined, revoked.proxy, new Date()]) {
      const res = verifyKnoloKar(badEnv);
      assert.equal(res.ok, false);
      assert.match(res.reason, /^IMAGE_REJECTED/);
    }

    const badFrontiersList = [
      '',
      0,
      -0,
      false,
      null,
      [],
      revoked.proxy,
      Object.setPrototypeOf(new Error('e'), null),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      Object.setPrototypeOf(rejected, null),
      xrRejected,
    ];
    for (const badFrontiers of badFrontiersList) {
      const res = verifyKnoloKar({
        ...base,
        claimed: { ...base.claimed, frontiers: badFrontiers },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reason, 'FRONTIER_MISMATCH');
    }

    const sparse1 = [];
    sparse1.length = 1;
    const sparse10M = new Array(10_000_000);
    let lenReads = 0;
    const mutLen = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          lenReads += 1;
          return lenReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const t0 = performance.now();
    for (const badEvidence of [
      'not-array',
      { id: 'x' },
      [null],
      sparse1,
      sparse10M,
      revoked.proxy,
      mutLen,
      [{ id: 123 }],
      [{ id: base.claimed.kar.evidenceIds[0], text: 123 }],
      [
        Object.assign(Object.setPrototypeOf(new Error('e'), null), {
          id: base.claimed.kar.evidenceIds[0],
        }),
      ],
    ]) {
      const res = verifyKnoloKar({
        ...base,
        claimed: { ...base.claimed, evidence: badEvidence },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reason, 'EVIDENCE_MISMATCH');
    }
    assert.ok(performance.now() - t0 < 200);

    let textReads = 0;
    const toctouRow = {
      id: base.claimed.kar.evidenceIds[0],
      get text() {
        textReads += 1;
        return textReads === 1 ? 'hello world' : 'tampered';
      },
    };
    const toctouRes = verifyKnoloKar({
      ...base,
      claimed: { ...base.claimed, evidence: [toctouRow] },
    });
    assert.equal(toctouRes.ok, true);
    assert.equal(textReads, 1);

    await new Promise((r) => setTimeout(r, 15));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
