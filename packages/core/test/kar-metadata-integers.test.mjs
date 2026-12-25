import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  verifyKar,
  verifyKarDossier,
} from '../dist/kar/index.js';

const fixture = JSON.parse(
  readFileSync(
    new URL(
      '../../../conformance/kar/metadata-integers-v1/case.json',
      import.meta.url
    ),
    'utf8'
  )
);
const input = {
  image: new Uint8Array(Buffer.from(fixture.imageHex, 'hex')),
  graph: fixture.sidecar,
  plan: fixture.plan,
  proposition: fixture.proposition,
};

test('KAR evidence keeps every digit of a metadata integer', () => {
  const evaluation = evaluateKar(createKarSession(input), input);
  assert.equal(evaluation.status, 'SATISFIED');
  assert.deepEqual(evaluation.selectedEvidence[0].metadata, fixture.metadata);
});

test('an evaluation with large metadata integers verifies after JSON', () => {
  const evaluation = evaluateKar(createKarSession(input), input);
  const claimed = JSON.parse(JSON.stringify(evaluation));
  assert.equal(verifyKar({ ...input, result: claimed }).code, 'VERIFIED');
  // The neighbouring row id. A double cannot tell the two apart.
  claimed.selectedEvidence[0].metadata.meta.rowId = '9007199254740992';
  const verdict = verifyKar({ ...input, result: claimed });
  assert.equal(verdict.code, 'KAR_RESULT_MISMATCH');
});

test('a dossier over large metadata integers verifies', () => {
  const { manifest, certificate, evaluation } = JSON.parse(
    JSON.stringify(createKarDossier(input))
  );
  const claimed = { ...input, manifest, certificate, evaluation };
  assert.equal(verifyKarDossier(claimed).code, 'VERIFIED');
});
