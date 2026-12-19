const hasOwn = Object.prototype.hasOwnProperty;
const reflectApply = Reflect.apply;

function readOwnCause(
  options: unknown
): { hasCause: true; value: unknown } | { hasCause: false } {
  if (
    options === null ||
    (typeof options !== 'object' && typeof options !== 'function')
  ) {
    return { hasCause: false };
  }
  try {
    const desc = Object.getOwnPropertyDescriptor(options, 'cause');
    if (!desc) return { hasCause: false };
    if (hasOwn.call(desc, 'value')) {
      return { hasCause: true, value: desc.value };
    }
    if (typeof desc.get === 'function') {
      return { hasCause: true, value: reflectApply(desc.get, options, []) };
    }
    return { hasCause: true, value: undefined };
  } catch {
    return { hasCause: false };
  }
}

export class CodeImageError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message);
    this.name = 'CodeImageError';
    this.code = code;
    const ownCause = readOwnCause(options);
    if (ownCause.hasCause) {
      // Match the descriptor defined by standard Error(message, { cause }).
      Object.defineProperty(this, 'cause', {
        value: ownCause.value,
        writable: true,
        enumerable: false,
        configurable: true,
      });
    }
  }
}

export function asCodeImageError(error: unknown): CodeImageError {
  try {
    if (error instanceof CodeImageError) return error;
  } catch {
    // Revoked proxies or proxies with throwing getPrototypeOf traps cannot be
    // checked with instanceof; fall through to wrap them as the error cause.
  }
  return new CodeImageError(
    'CODE_IMAGE_FAILED',
    'The code image request failed.',
    {
      cause: error,
    }
  );
}
