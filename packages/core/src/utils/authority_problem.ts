const TEXT = 'a string that is not blank';
const TIME = `a whole number from 0 to ${Number.MAX_SAFE_INTEGER}`;

/** What each field of a V5 authority envelope or a delegation must be. */
const FIELDS: Record<string, string> = {
  version: '1',
  issuer: TEXT,
  subject: TEXT,
  authorizationRoot: TEXT,
  keyringRoot: '"sha256-" and 64 lowercase hex digits',
  delegator: TEXT,
  delegatee: TEXT,
  action: '"query" or "read"',
  now: TIME,
  issuedAt: TIME,
  expiresAt: TIME,
  algorithm: TEXT,
  keyId: TEXT,
  delegations: 'an array',
};

export const SIGNATURE_PROBLEM =
  'signature must be a Uint8Array that is not empty.';

function fits(name: string, value: unknown): boolean {
  if (value === undefined && (name === 'keyId' || name === 'keyringRoot'))
    return true;
  const rule = FIELDS[name];
  if (rule === TEXT) return typeof value === 'string' && value.trim() !== '';
  if (rule === TIME)
    return (
      Number.isSafeInteger(value) &&
      (value as number) >= 0 &&
      !Object.is(value, -0)
    );
  if (name === 'version') return value === 1;
  if (name === 'action') return value === 'query' || value === 'read';
  if (name === 'delegations') return Array.isArray(value);
  return typeof value === 'string' && /^sha256-[0-9a-f]{64}$/.test(value);
}

/**
 * A sentence for the first field that is wrong, to put after the error of a
 * refused envelope. It is empty when every field fits. `fields` holds values
 * that the caller has read already.
 */
export function authorityProblem(
  fields: Record<string, unknown>,
  at = ''
): string {
  for (const [name, value] of Object.entries(fields))
    if (!fits(name, value)) return ` ${at}${name} must be ${FIELDS[name]}.`;
  return '';
}

/** The same for the times. When they fit, it says how they compare with now. */
export function authorityWindowProblem(
  now: unknown,
  issuedAt: unknown,
  expiresAt: unknown,
  at = ''
): string {
  return (
    authorityProblem({ now }) ||
    authorityProblem({ issuedAt, expiresAt }, at) ||
    ` ${at.slice(0, -1) || 'It'} was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`
  );
}
