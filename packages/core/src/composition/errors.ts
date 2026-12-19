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
    return Object.prototype.toString.call(code);
  }
}

export class CompositionError extends Error {
  readonly code: CompositionCode;
  readonly path?: string;

  constructor(code: CompositionCode, message: string, path?: string, cause?: unknown) {
    if (typeof code !== 'string' || !COMPOSITION_CODE_SET.has(code)) {
      throw new RangeError(`Unknown CompositionError code: ${describeInvalidCode(code)}.`);
    }
    if (typeof message !== 'string') {
      throw new TypeError('CompositionError message must be a string.');
    }
    if (path !== undefined && typeof path !== 'string') {
      throw new TypeError('CompositionError path must be a string when provided.');
    }
    super(message);
    this.name = 'CompositionError';
    this.code = code;
    this.path = path;
    if (cause !== undefined) {
      Object.defineProperty(this, 'cause', {
        value: cause,
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  }
}
