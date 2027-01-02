const TEXT = 'a string that is not blank';
const TIME = `a whole number from 0 to ${Number.MAX_SAFE_INTEGER}`;

/** What each field of a V5 authority envelope or a delegation must be. */
const FIELDS: Record<string, string> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, {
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
  })
);

export const SIGNATURE_PROBLEM =
  'signature must be a Uint8Array that is not empty.';

const HAS_OWN = Object.prototype.hasOwnProperty;

function isArraySafe(value: unknown): boolean {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function getFieldRule(name: string): string | undefined {
  try {
    return HAS_OWN.call(FIELDS, name) ? FIELDS[name] : undefined;
  } catch {
    return undefined;
  }
}

function fits(name: string, rule: string, value: unknown): boolean {
  if (value === undefined && (name === 'keyId' || name === 'keyringRoot'))
    return true;
  if (rule === TEXT) return typeof value === 'string' && value.trim() !== '';
  if (rule === TIME)
    return (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      !Object.is(value, -0)
    );
  if (name === 'version') return value === 1;
  if (name === 'action') return value === 'query' || value === 'read';
  if (name === 'delegations') return isArraySafe(value);
  if (name === 'keyringRoot')
    return typeof value === 'string' && /^sha256-[0-9a-f]{64}$/.test(value);
  return false;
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
  if (fields === null || typeof fields !== 'object') return '';
  const prefix = typeof at === 'string' ? at : '';
  let keys: string[];
  try {
    keys = Object.keys(fields);
  } catch {
    return '';
  }
  for (let i = 0; i < keys.length; i += 1) {
    const name = keys[i];
    const rule = getFieldRule(name);
    if (rule === undefined) continue;
    let value: unknown;
    try {
      value = fields[name];
    } catch {
      return ` ${prefix}${name} must be ${rule}.`;
    }
    if (!fits(name, rule, value)) return ` ${prefix}${name} must be ${rule}.`;
  }
  return '';
}

/** The same for the times. When they fit, it says how they compare with now. */
export function authorityWindowProblem(
  now: unknown,
  issuedAt: unknown,
  expiresAt: unknown,
  at = ''
): string {
  const prefix = typeof at === 'string' ? at : '';
  return (
    authorityProblem({ now }) ||
    authorityProblem({ issuedAt, expiresAt }, prefix) ||
    ` ${prefix.slice(0, -1) || 'It'} was issued at ${issuedAt} and expires at ${expiresAt}, and now is ${now}.`
  );
}
