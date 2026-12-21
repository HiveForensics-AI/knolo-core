import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { certificate } from './check-circuit.mjs';
import { auditRequest } from './host.mjs';
const bytes = readFileSync(new URL('./circuit.json', import.meta.url));
const notes = readdirSync(new URL('./notes/', import.meta.url)).map((name) =>
  readFileSync(new URL('./notes/' + name, import.meta.url), 'utf8')
);
const receiptChecks = Array.from({ length: 5 }, () => ({ ok: true })); // Pure host-unit fixtures, not claimed CLI receipts.
const spec = { degree: 12, modulus: 0x1053 };
test('host requires the pinned certificate bytes', () => {
  assert.equal(
    auditRequest(spec, notes, certificate, bytes, receiptChecks).decision,
    'CERTIFIED_COMPONENT'
  );
  assert.equal(
    auditRequest(
      spec,
      notes,
      certificate,
      Buffer.from(JSON.stringify(certificate)),
      receiptChecks
    ).decision,
    'ABSTAIN'
  );
});
test('a pinned but false circuit fails independent algebra', () => {
  const wrong = structuredClone(certificate);
  wrong.gates.find((g) => g[0] === 'CCX')[1] = 11;
  const changed = Buffer.from(JSON.stringify(wrong)),
    digest = createHash('sha256').update(changed).digest('hex');
  const artificialNotes = notes.map((s) =>
    s.replace(
      /Certificate SHA-256: [a-f0-9]{64}/,
      'Certificate SHA-256: ' + digest
    )
  );
  assert.equal(
    auditRequest(spec, artificialNotes, wrong, changed, receiptChecks).reason,
    'circuit identity failed'
  );
});
test('valid receipt flags cannot bypass missing notes or representation', () => {
  assert.equal(
    auditRequest(
      { ...spec, modulus: 0x1009 },
      notes,
      certificate,
      bytes,
      receiptChecks
    ).decision,
    'ABSTAIN'
  );
  assert.equal(
    auditRequest(spec, notes.slice(0, 1), certificate, bytes, receiptChecks)
      .decision,
    'ABSTAIN'
  );
  assert.equal(
    auditRequest(spec, notes, certificate, bytes, receiptChecks.slice(1))
      .decision,
    'ABSTAIN'
  );
});
