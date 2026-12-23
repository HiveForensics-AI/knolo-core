export const CORTEX_CODES = Object.freeze([
  'CORTEX_POLICY_INVALID',
  'CORTEX_TRACE_INVALID',
  'CORTEX_EVIDENCE_UNBOUND',
  'CORTEX_RECEIPT_MISMATCH',
  'CORTEX_MODEL_UNBOUND',
  'CORTEX_MODEL_REQUIRED',
  'CORTEX_KAR_UNBOUND',
  'CORTEX_ROOT_MISMATCH',
  'CORTEX_IMAGE_INVALID',
] as const);

export type CortexCode = (typeof CORTEX_CODES)[number];

const CORTEX_CODE_SET = new Set<string>(CORTEX_CODES);

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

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

export class CortexError extends Error {
  readonly code: CortexCode;
  readonly path?: string;

  constructor(
    code: CortexCode,
    message: string,
    path?: string,
    cause?: unknown
  ) {
    if (typeof code !== 'string' || !CORTEX_CODE_SET.has(code)) {
      throw new RangeError(
        `Unknown CortexError code: ${describeInvalidCode(code)}.`
      );
    }
    if (
      typeof message !== 'string' ||
      message.trim().length === 0 ||
      message.includes('\u0000') ||
      hasLoneSurrogate(message)
    ) {
      throw new TypeError(
        'CortexError message must be a non-empty valid UTF-16 string without NUL bytes.'
      );
    }
    if (
      path !== undefined &&
      (typeof path !== 'string' ||
        path.includes('\u0000') ||
        hasLoneSurrogate(path))
    ) {
      throw new TypeError('CortexError path must be a string when provided.');
    }
    super(message);
    this.name = 'CortexError';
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
