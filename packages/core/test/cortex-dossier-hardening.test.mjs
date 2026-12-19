import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import { buildPack } from '../dist/index.js';
import {
  askCortex,
  createCortexDossier,
  createCortexSession,
  verifyCortexDossier,
} from '../dist/cortex/index.js';

async function sampleTrace() {
  const bytes = await buildPack([
    { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
  ]);
  const session = await createCortexSession({ image: bytes });
  return askCortex(session, {
    question: 'valve inspection',
    mode: 'find_relevant',
  });
}

test('verifyCortexDossier snapshots once so swapping getters cannot forge verification', async () => {
  const trace = await sampleTrace();
  const dossier = createCortexDossier(trace);
  const forgedBody = { ...dossier, question: 'Forged question' };
  delete forgedBody.dossierRoot;

  let reads = 0;
  const forged = { ...dossier, dossierRoot: digest(forgedBody) };
  Object.defineProperty(forged, 'question', {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'Forged question' : trace.question;
    },
  });

  const result = verifyCortexDossier(forged, trace);
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CORTEX_ROOT_MISMATCH');
  assert.equal(reads, 1);
});

test('verifyCortexDossier rejects non-plain objects and inherited format or dossierRoot', async () => {
  const trace = await sampleTrace();
  const dossier = createCortexDossier(trace);
  assert.equal(verifyCortexDossier([], trace).ok, false);
  assert.equal(verifyCortexDossier(new Date(), trace).ok, false);

  const inheritedFormat = Object.create({ format: dossier.format });
  const { format: _f, ...rest } = dossier;
  Object.assign(inheritedFormat, rest);
  const formatResult = verifyCortexDossier(inheritedFormat, trace);
  assert.equal(formatResult.ok, false);
  assert.equal(formatResult.code, 'CORTEX_TRACE_INVALID');

  const inheritedRoot = Object.create({ dossierRoot: dossier.dossierRoot });
  const { dossierRoot: _r, ...body } = dossier;
  Object.assign(inheritedRoot, body);
  const rootResult = verifyCortexDossier(inheritedRoot, trace);
  assert.equal(rootResult.ok, false);
  assert.equal(rootResult.code, 'CORTEX_TRACE_INVALID');

  const missingRoot = { ...body };
  const missingResult = verifyCortexDossier(missingRoot, trace);
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.code, 'CORTEX_ROOT_MISMATCH');
});
