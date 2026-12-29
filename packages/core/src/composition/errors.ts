export const COMPOSITION_CODES = Object.freeze([
  'COMPOSITION_INVALID',
  'COMPOSITION_MEMBER_MISSING',
  'COMPOSITION_DIGEST_MISMATCH',
  'COMPOSITION_ROOT_MISMATCH',
  'COMPOSITION_CYCLE',
  'COMPOSITION_DEPTH_EXCEEDED',
  'COMPOSITION_DUPLICATE',
  'COMPOSITION_POLICY_DENIED',
  'COMPOSITION_POLICY_INVALID',
  'COMPOSITION_UNSUPPORTED',
  'COMPOSITION_DOMAIN_PACK_UNVERIFIED',
  'COMPOSITION_KAR_UNBOUND',
  'COMPOSITION_NOT_QUERYABLE',
  'EXCERPT_INVALID',
  'EXCERPT_PARENT_MISSING',
  'EXCERPT_NOT_INCLUDED',
  'EXCERPT_INCLUSION_MISMATCH',
  'ATTESTATION_INVALID',
  'ATTESTATION_MISMATCH',
  'ATTESTATION_SIGNATURE_INVALID',
  'ATTESTATION_EXPIRED',
  'ATTESTATION_KEY_MISMATCH',
] as const);

export type CompositionCode = (typeof COMPOSITION_CODES)[number];

const COMPOSITION_CODE_SET = new Set<string>(COMPOSITION_CODES);

function describeInvalidCode(code: unknown): string {
  if (typeof code === 'symbol') return code.toString();
  try {
    return String(code);
  } catch {
    try {
      return Object.prototype.toString.call(code);
    } catch {
      return '[unprintable]';
    }
  }
}

function defineOwnValue(
  target: object,
  key: PropertyKey,
  value: unknown,
  enumerable: boolean
): void {
  const descriptor = Object.create(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = enumerable;
  descriptor.configurable = true;
  Object.defineProperty(target, key, descriptor);
}

export class CompositionError extends Error {
  declare readonly code: CompositionCode;
  declare readonly path?: string;

  constructor(
    code: CompositionCode,
    message: string,
    path?: string,
    cause?: unknown
  ) {
    if (typeof code !== 'string' || !COMPOSITION_CODE_SET.has(code)) {
      throw new RangeError(
        `Unknown CompositionError code: ${describeInvalidCode(code)}.`
      );
    }
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.includes('\0')
    ) {
      throw new TypeError(
        'CompositionError message must be a non-empty string without NUL bytes.'
      );
    }
    if (
      path !== undefined &&
      (typeof path !== 'string' || path.includes('\0'))
    ) {
      throw new TypeError(
        'CompositionError path must be a string without NUL bytes when provided.'
      );
    }
    super(message);
    defineOwnValue(this, 'name', 'CompositionError', true);
    defineOwnValue(this, 'code', code, true);
    defineOwnValue(this, 'path', path, true);
    if (cause !== undefined) {
      defineOwnValue(this, 'cause', cause, false);
    }
  }
}
