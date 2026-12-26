import assert from 'node:assert/strict';
import test from 'node:test';
import { KarError, renderKarDossier } from '../dist/experimental/kar/index.js';

test('renderKarDossier rejects null, reparented exotic objects, and malformed fields with KarError', () => {
  assert.throws(
    () => renderKarDossier(null),
    (err) => err instanceof KarError && err.code === 'KAR_RESULT_INVALID'
  );

  const reparented = new Date();
  Object.setPrototypeOf(reparented, Object.prototype);
  assert.throws(
    () => renderKarDossier(reparented),
    (err) => err instanceof KarError && err.code === 'KAR_RESULT_INVALID'
  );

  assert.throws(
    () =>
      renderKarDossier({
        proposition: 'p',
        status: 'SUPPORTED',
        statusStatement: 'ok',
        selectedEvidence: [],
        support: null,
        opposition: { evidence: [] },
        qualification: { evidence: [] },
        temporal: { evidence: [] },
        authority: { evidence: [] },
        whySelected: [],
        roots: {},
      }),
    (err) => err instanceof KarError && err.code === 'KAR_RESULT_INVALID'
  );
});
