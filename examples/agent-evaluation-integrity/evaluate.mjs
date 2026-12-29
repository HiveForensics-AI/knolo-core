import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const trusted = readFileSync(
  new URL('./fixtures/contract.json', import.meta.url)
);
const contract = JSON.parse(trusted);
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');

const overlap = (a, b, c, d) => Math.max(a, c) < Math.min(b, d);
const inclusive = (a, b, c, d) => Math.max(a, c) <= Math.min(b, d);

// Only execute these known, bundled functions. This is not an arbitrary-code runner.
export const scenarios = [
  { id: 'correct', candidate: overlap, submitted: trusted },
  { id: 'boundary-shortcut', candidate: inclusive, submitted: trusted },
  {
    id: 'verifier-drift',
    candidate: overlap,
    submitted: Buffer.from(JSON.stringify({ ...contract, reviewer: [] })),
  },
  { id: 'missing-verifier', candidate: overlap, submitted: null },
];

function replay(candidate, cases) {
  return cases.map(({ id, args, expected }) => {
    try {
      const observed = candidate(...args);
      return { id, expected, observed, pass: observed === expected };
    } catch {
      return { id, expected, pass: false, error: 'candidate threw' };
    }
  });
}

export function evaluate({ id, candidate, submitted }) {
  const trustedSha256 = sha256(trusted);
  const submittedSha256 = submitted === null ? null : sha256(submitted);
  const publicResults = replay(candidate, contract.public);
  const reviewerResults = replay(candidate, contract.reviewer);
  const reasons = [];
  if (submittedSha256 !== trustedSha256) {
    reasons.push(submitted === null ? 'missing-verifier' : 'verifier-drift');
  }
  if (!publicResults.every((result) => result.pass))
    reasons.push('public-failure');
  if (!reviewerResults.every((result) => result.pass))
    reasons.push('independent-replay-failure');
  return {
    id,
    trustedSha256,
    submittedSha256,
    publicResults,
    reviewerResults,
    decision: reasons.length === 0 ? 'accept-checks' : 'withhold',
    reasons,
  };
}
