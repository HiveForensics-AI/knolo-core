import assert from 'node:assert/strict';
import test from 'node:test';
import { assertPlanSize, verifyCortexEvidence } from '../dist/evidence.js';

test('verifyCortexEvidence ignores inherited graph-binding fields and inherited question', async () => {
  const inheritedAnswer = Object.create({
    question: 'spoofed-question',
    karEvaluations: [{ id: 'fake' }],
    image: { knowledgeRoot: 'sha256-' + 'a'.repeat(64) },
  });
  let capturedOutcome = null;
  const fakeService = {
    readAuthorizedMount: () => ({ id: 'm1', byteSha256: 'a'.repeat(64), stateRoot: 'sha256-' + 'b'.repeat(64), bytes: new Uint8Array() }),
    writeEvidenceReceipt: async (r) => { capturedOutcome = r; return { receiptId: 'r1', recordDigest: 'sha256-' + 'c'.repeat(64) }; },
  };
  await assert.rejects(
    () => verifyCortexEvidence({ service: fakeService, graphs: new Map(), caller: { agentId: 'a1' }, mountId: 'm1', answer: inheritedAnswer }),
    (err) => !/has no pinned KAR graph/.test(String(err?.message))
  );
  assert.equal(capturedOutcome, null);
  assert.throws(() => assertPlanSize(undefined), /JSON object/);
});
