import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { assertPlanSize, verifyEvidence } from '../dist/evidence.js';

const qErr = (e) => e instanceof KnoloPluginError && e.code === 'QUERY_INVALID';

test('assertPlanSize and verifyEvidence require JSON objects and own fields', async () => {
  for (const bad of [null, [], 'plan', 42, true])
    assert.throws(() => assertPlanSize(bad), qErr);
  let protoRead = false;
  const h = 'a'.repeat(64);
  const m = { id: 'd', byteSha256: h, stateRoot: `sha256-${h}`, image: {} };
  const base = {
    service: {
      readAuthorizedMount: () => m,
      writeEvidenceReceipt: async () => ({ receiptId: 'er_1' }),
    },
    graphs: new Map([['d', { graphSha256: h, graph: {} }]]),
    caller: { agentId: 'a1' },
    mountId: 'd',
    proposition: 'p',
    plan: { kind: 'kar' },
  };
  for (const bad of [
    { ...base, dossier: null },
    { ...base, result: [] },
    Object.assign(Object.create({ result: { ok: 1 } }), base),
  ])
    await assert.rejects(() => verifyEvidence(bad), qErr);
  const proto = {
    get manifest() {
      return ((protoRead = true), {});
    },
  };
  await verifyEvidence({ ...base, dossier: Object.create(proto) });
  assert.equal(protoRead, false);
});
