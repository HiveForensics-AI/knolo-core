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

export class CortexError extends Error {
  declare readonly code: CortexCode;
  declare readonly path?: string;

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
      !message.trim() ||
      message.includes('\0')
    ) {
      throw new TypeError(
        'CortexError message must be a non-empty string without NUL bytes.'
      );
    }
    if (
      path !== undefined &&
      (typeof path !== 'string' || path.includes('\0'))
    ) {
      throw new TypeError(
        'CortexError path must be a string without NUL bytes when provided.'
      );
    }
    super(message);
    defineOwnValue(this, 'name', 'CortexError', true);
    defineOwnValue(this, 'code', code, true);
    defineOwnValue(this, 'path', path, true);
    if (cause !== undefined) {
      defineOwnValue(this, 'cause', cause, false);
    }
  }
}
