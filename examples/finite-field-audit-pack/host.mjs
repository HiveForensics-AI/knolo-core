import { createHash } from 'node:crypto';
import { certify } from './check-circuit.mjs';
export const requiredTopics = [
  'representation',
  'accumulator',
  'phase',
  'counts',
  'evidence',
];
export function auditRequest(
  request,
  notes,
  cert,
  certificateBytes,
  verifiedReceipts
) {
  if (request.degree !== 12 || request.modulus !== 0x1053)
    return { decision: 'ABSTAIN', reason: 'representation mismatch' };
  if (
    verifiedReceipts.length !== 5 ||
    verifiedReceipts.some((v) => v.ok !== true)
  )
    return { decision: 'ABSTAIN', reason: 'receipt verification incomplete' };
  for (const topic of requiredTopics)
    if (!notes.some((text) => text.includes('Audit topic: ' + topic + '.')))
      return { decision: 'ABSTAIN', reason: 'missing topic ' + topic };
  const digest = createHash('sha256').update(certificateBytes).digest('hex');
  // Bytes are checked, then parsed by this host, rather than accepting a detached caller-supplied object.
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(certificateBytes).toString('utf8'));
  } catch {
    return { decision: 'ABSTAIN', reason: 'invalid certificate JSON' };
  }
  if (JSON.stringify(parsed) !== JSON.stringify(cert))
    return { decision: 'ABSTAIN', reason: 'detached certificate mismatch' };
  if (
    !notes.some((text) => text.includes('Certificate SHA-256: ' + digest + '.'))
  )
    return {
      decision: 'ABSTAIN',
      reason: 'certificate not bound by pinned notes',
    };
  try {
    certify(parsed, request.modulus);
  } catch {
    return { decision: 'ABSTAIN', reason: 'circuit identity failed' };
  }
  return {
    decision: 'CERTIFIED_COMPONENT',
    reason:
      'bound certificate checked independently; full benchmark and optimality unproved',
  };
}
