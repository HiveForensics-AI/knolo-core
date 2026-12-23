const CODE_IMAGE_ERROR_BRAND = new WeakSet<CodeImageError>();
const HAS_OWN = Object.prototype.hasOwnProperty;

export class CodeImageError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    if (typeof code !== 'string' || code.trim().length === 0) {
      throw new TypeError('CodeImageError code must be a non-empty string.');
    }
    if (typeof message !== 'string') {
      throw new TypeError('CodeImageError message must be a string.');
    }
    let safeOptions: ErrorOptions | undefined;
    if (
      options !== undefined &&
      options !== null &&
      typeof options === 'object'
    ) {
      try {
        if (Reflect.apply(HAS_OWN, options, ['cause'])) {
          safeOptions = { cause: (options as ErrorOptions).cause };
        }
      } catch {
        safeOptions = undefined;
      }
    }
    super(message, safeOptions);
    Object.defineProperty(this, 'name', {
      value: 'CodeImageError',
      enumerable: false,
      writable: false,
      configurable: false,
    });
    this.code = code;
    Object.defineProperty(this, 'code', {
      value: code,
      enumerable: true,
      writable: false,
      configurable: false,
    });
    CODE_IMAGE_ERROR_BRAND.add(this);
  }
}

export function asCodeImageError(error: unknown): CodeImageError {
  if (
    error !== null &&
    typeof error === 'object' &&
    CODE_IMAGE_ERROR_BRAND.has(error as CodeImageError)
  ) {
    return error as CodeImageError;
  }
  return new CodeImageError(
    'CODE_IMAGE_FAILED',
    'The code image request failed.',
    {
      cause: error,
    }
  );
}
