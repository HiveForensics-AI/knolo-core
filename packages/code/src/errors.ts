const CODE_IMAGE_ERROR_BRAND = new WeakSet<CodeImageError>();
const HAS_OWN = Object.prototype.hasOwnProperty;
const WEAKSET_ADD = WeakSet.prototype.add;
const WEAKSET_HAS = WeakSet.prototype.has;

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
    Reflect.apply(WEAKSET_ADD, CODE_IMAGE_ERROR_BRAND, [this]);
  }
}

export function asCodeImageError(error: unknown): CodeImageError {
  if (error !== null && typeof error === 'object') {
    let branded = false;
    try {
      branded = Reflect.apply(WEAKSET_HAS, CODE_IMAGE_ERROR_BRAND, [
        error as CodeImageError,
      ]);
    } catch {
      branded = false;
    }
    if (branded) {
      return error as CodeImageError;
    }
  }
  return new CodeImageError(
    'CODE_IMAGE_FAILED',
    'The code image request failed.',
    {
      cause: error,
    }
  );
}
