import assert from 'node:assert/strict';
import test from 'node:test';

import { KnoloPluginError } from '@knolo/tools';
import { assertPlanSize, verifyCortexEvidence } from '../dist/evidence.js';

test('assertPlanSize rejects non-JSON-serializable values with KnoloPluginError', () => {
  const circular = {};
  circular.self = circular;

  for (const bad of [circular, { id: 1n }, undefined, null, [], 'text', 42]) {
    assert.throws(
      () => assertPlanSize(bad),
      (err) => err instanceof KnoloPluginError && err.code === 'QUERY_INVALID'
    );
  }

  assert.doesNotThrow(() => assertPlanSize({ kind: 'kar', claims: [] }));
});

test('verifyCortexEvidence ignores inherited graph-binding fields and binds own knowledgeRoot', async () => {
  const pinnedSha = 'c'.repeat(64);
  const graphs = new Map([
    [
      'docs',
      {
        graphSha256: pinnedSha,
        graph: { version: 'kar-1', nodes: [], edges: [] },
      },
    ],
  ]);

  const recorded = [];
  const service = {
    readAuthorizedMount() {
      return {
        id: 'docs',
        byteSha256: 'a'.repeat(64),
        stateRoot: `sha256-${'b'.repeat(64)}`,
        image: { bytes: new Uint8Array([1, 2, 3]) },
      };
    },
    async writeEvidenceReceipt(record) {
      recorded.push(record);
      return { receiptId: `er_${recorded.length}` };
    },
  };

  const inheritedProto = {
    karEvaluations: [{ claimId: 'c1' }],
    image: { knowledgeRoot: 'sha256-inherited' },
    question: 'inherited question',
  };
  const inheritedAnswer = Object.create(inheritedProto);
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: inheritedAnswer,
  });
  assert.equal(recorded[0].graphSha256, null);

  const ownAnswer = {
    image: { knowledgeRoot: 'sha256-own' },
  };
  await verifyCortexEvidence({
    service,
    graphs,
    caller: { agentId: 'a1' },
    mountId: 'docs',
    answer: ownAnswer,
  });
  assert.equal(recorded[1].graphSha256, pinnedSha);
});
