const POLICY_ERROR = /^(Unsupported|Invalid|Malformed) V5 [a-z ]*policy/;
const MAX_POLICY_RULES_SCAN = 1024;
const UNREADABLE = Symbol('unreadable');

const HAS_OWN = Object.prototype.hasOwnProperty;
const TO_STRING = Object.prototype.toString;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ERROR_STACK = Object.getOwnPropertyDescriptor(
  Error.prototype,
  'stack'
)?.get;
const SENTINEL_TARGET = {};
const NOOP = () => {};
const OPTIONAL_RULE_FIELDS = ['principal', 'kind'] as const;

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
  if (!isPlainRecord(policy)) return 'The policy must be an object.';
  const version = readOwnField(policy, 'version');
  if (version === UNREADABLE) return undefined;
  if (version !== 1) return 'version must be the number 1.';
  const defaultEffect = readOwnField(policy, 'default');
  if (defaultEffect === UNREADABLE) return undefined;
  if (!isEffect(defaultEffect)) return 'default must be "allow" or "deny".';
  const rules = readOwnField(policy, 'rules');
  if (rules === UNREADABLE) return undefined;
  if (rules === undefined) return undefined;
  if (!isArraySafe(rules)) return 'rules must be an array.';
  const rulesLen = readArrayLengthSafe(rules);
  if (rulesLen === undefined) return 'rules must be an array.';
  const scanLimit =
    rulesLen < MAX_POLICY_RULES_SCAN ? rulesLen : MAX_POLICY_RULES_SCAN;
  for (let i = 0; i < scanLimit; i += 1) {
    const present = hasOwnSafe(rules, i);
    if (present === undefined) return undefined;
    if (!present)
      return `rules[${i}] must be an object with effect and action.`;
    const rule = readOwnField(rules, i);
    if (rule === UNREADABLE) return undefined;
    if (!isPlainRecord(rule))
      return `rules[${i}] must be an object with effect and action.`;
    const effect = readOwnField(rule, 'effect');
    if (effect === UNREADABLE) return undefined;
    if (!isEffect(effect))
      return `rules[${i}].effect must be "allow" or "deny".`;
    const action = readOwnField(rule, 'action');
    if (action === UNREADABLE) return undefined;
    if (action !== 'query' && action !== 'read')
      return `rules[${i}].action must be "query" or "read", with one rule for each.`;
    for (let f = 0; f < OPTIONAL_RULE_FIELDS.length; f += 1) {
      const field = OPTIONAL_RULE_FIELDS[f];
      const value = readOwnField(rule, field);
      if (value === UNREADABLE) return undefined;
      if (value !== undefined && (typeof value !== 'string' || value === ''))
        return `rules[${i}].${field} must be a non-empty string. Leave it out for a rule about every ${field}.`;
    }
  }
  return undefined;
}

function hasIntrinsicSlot(
  fn: Function | undefined,
  value: object,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function hasExoticBrand(value: object): boolean {
  try {
    if (ArrayBuffer.isView(value)) return true;
  } catch {
    return true;
  }
  if (
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, SENTINEL_TARGET) ||
    hasIntrinsicSlot(PROMISE_THEN, value, NOOP, NOOP) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(
      FINALIZATION_REGISTRY_UNREGISTER,
      value,
      SENTINEL_TARGET
    ) ||
    hasIntrinsicSlot(ERROR_STACK, value)
  ) {
    return true;
  }
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    let cursor: unknown = Object.getPrototypeOf(value);
    while (cursor && typeof cursor === 'object') {
      if (HAS_OWN.call(cursor, Symbol.toStringTag)) return true;
      cursor = Object.getPrototypeOf(cursor);
    }
    return TO_STRING.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function isArraySafe(value: unknown): value is readonly unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
  } catch {
    return false;
  }
  return !hasExoticBrand(value);
}

function hasOwnSafe(record: object, key: string | number): boolean | undefined {
  try {
    return HAS_OWN.call(record, key);
  } catch {
    return undefined;
  }
}

function readOwnField(record: object, key: string | number): unknown {
  try {
    if (!HAS_OWN.call(record, key)) return undefined;
    return (record as Record<string | number, unknown>)[key];
  } catch {
    return UNREADABLE;
  }
}

function readArrayLengthSafe(array: readonly unknown[]): number | undefined {
  try {
    const raw = array.length;
    if (
      typeof raw !== 'number' ||
      !Number.isSafeInteger(raw) ||
      raw < 0 ||
      Object.is(raw, -0)
    ) {
      return undefined;
    }
    return raw;
  } catch {
    return undefined;
  }
}

function isEffect(value: unknown): boolean {
  return value === 'allow' || value === 'deny';
}
