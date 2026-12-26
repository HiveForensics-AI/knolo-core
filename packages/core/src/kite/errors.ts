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

export class KiteError extends Error {
  declare readonly code: KiteCode;
  declare readonly path?: string;

  constructor(code: KiteCode, message: string, path?: string, cause?: unknown) {
    if (typeof code !== 'string' || !KITE_CODE_SET.has(code)) {
      throw new RangeError(
        `Unknown KiteError code: ${describeInvalidCode(code)}.`
      );
    }
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.includes('\u0000') ||
      hasLoneSurrogate(message)
    ) {
      throw new TypeError(
        'KiteError message must be a non-empty string without NUL bytes or lone UTF-16 surrogates.'
      );
    }
    if (
      path !== undefined &&
      (typeof path !== 'string' ||
        path.includes('\u0000') ||
        hasLoneSurrogate(path))
    ) {
      throw new TypeError(
        'KiteError path must be a string without NUL bytes or lone UTF-16 surrogates when provided.'
      );
    }
    super(message);
    defineOwnValue(this, 'name', 'KiteError', true);
    defineOwnValue(this, 'code', code, true);
    defineOwnValue(this, 'path', path, true);
    if (cause !== undefined) {
      defineOwnValue(this, 'cause', cause, false);
    }
  }
}
