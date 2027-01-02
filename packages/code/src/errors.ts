export class CodeImageError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    if (typeof code !== 'string' || !code.trim() || code.includes('\0')) {
      throw new TypeError(
        'CodeImageError code must be a non-empty string without NUL bytes.'
      );
    }
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.includes('\0')
    ) {
      throw new TypeError(
        'CodeImageError message must be a non-empty string without NUL bytes.'
      );
    }
    super(message, options);
    this.name = 'CodeImageError';
    this.code = code;
  }
}

export function asCodeImageError(error: unknown): CodeImageError {
  if (error instanceof CodeImageError) return error;
  return new CodeImageError(
    'CODE_IMAGE_FAILED',
    'The code image request failed.',
    {
      cause: error,
    }
  );
}
