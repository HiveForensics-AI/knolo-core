const POLICY_ERROR = /^(Unsupported|Invalid|Malformed) V5 [a-z ]*policy/;

/**
 * Runs a check of a V5 policy. When the check refuses the policy, its error
 * also says which part is wrong and what it must be. The policy is read again
 * for that, so all of it is guarded, and an error that is not about the policy
 * is passed on as it is.
 */
export function withPolicyReason<T>(policy: unknown, check: () => T): T {
  try {
    return check();
  } catch (error) {
    let message: string | undefined;
    try {
      const reason = policyProblem(policy);
      const text = error instanceof Error ? error.message : '';
      if (reason !== undefined && POLICY_ERROR.test(text))
        message = `${text} ${reason}`;
      else if (reason !== undefined && error instanceof TypeError)
        // For example "Cannot read properties of null" for a rule that is null.
        message = `Invalid V5 policy. ${reason}`;
    } catch {
      // The policy cannot be read again.
    }
    throw message === undefined ? error : new Error(message);
  }
}

/** What is wrong with a policy, as a sentence that starts with the field. */
function policyProblem(policy: unknown): string | undefined {
  if (typeof policy === 'string')
    return 'The policy is a string: parse JSON text with JSON.parse() first.';
  if (!isRecord(policy)) return 'The policy must be an object.';
  if (policy.version !== 1) return 'version must be the number 1.';
  if (!isEffect(policy.default)) return 'default must be "allow" or "deny".';
  const rules = policy.rules;
  if (rules === undefined) return undefined;
  if (!Array.isArray(rules)) return 'rules must be an array.';
  for (let i = 0; i < rules.length; i += 1) {
    const rule: unknown = rules[i];
    if (!isRecord(rule))
      return `rules[${i}] must be an object with effect and action.`;
    if (!isEffect(rule.effect))
      return `rules[${i}].effect must be "allow" or "deny".`;
    if (rule.action !== 'query' && rule.action !== 'read')
      return `rules[${i}].action must be "query" or "read", with one rule for each.`;
    for (const field of ['principal', 'kind']) {
      const value = rule[field];
      if (value !== undefined && (typeof value !== 'string' || value === ''))
        return `rules[${i}].${field} must be a non-empty string. Leave it out for a rule about every ${field}.`;
    }
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEffect(value: unknown): boolean {
  return value === 'allow' || value === 'deny';
}
