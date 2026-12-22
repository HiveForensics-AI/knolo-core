export const KITE_CODES = Object.freeze([
  'KITE_CONTRACT_INVALID',
  'KITE_IMAGE_INVALID',
  'KITE_OBLIGATION_UNBOUND',
  'KITE_RULES_INVALID',
  'KITE_GRAPH_INVALID',
  'KITE_CERTIFICATE_MISMATCH',
  'KITE_DELTA_INVALID',
  'BOUND_EXCEEDED',
] as const);

export type KiteCode = (typeof KITE_CODES)[number];

const KITE_CODE_SET = new Set<string>(KITE_CODES);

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

export class KiteError extends Error {
  readonly code: KiteCode;
  readonly path?: string;

  constructor(code: KiteCode, message: string, path?: string, cause?: unknown) {
    if (typeof code !== 'string' || !KITE_CODE_SET.has(code)) {
      throw new RangeError(
        `Unknown KiteError code: ${describeInvalidCode(code)}.`
      );
    }
    if (typeof message !== 'string') {
      throw new TypeError('KiteError message must be a string.');
    }
    if (path !== undefined && typeof path !== 'string') {
      throw new TypeError('KiteError path must be a string when provided.');
    }
    super(message);
    this.name = 'KiteError';
    this.code = code;
    this.path = path;
    if (cause !== undefined) {
      // Same descriptor as the cause that the Error constructor defines,
      // built on a null prototype so Object.prototype.get/set pollution cannot break defineProperty.
      const descriptor = Object.create(null) as PropertyDescriptor;
      descriptor.value = cause;
      descriptor.writable = true;
      descriptor.enumerable = false;
      descriptor.configurable = true;
      Object.defineProperty(this, 'cause', descriptor);
    }
  }
}
