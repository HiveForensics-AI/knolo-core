const BOX_ERROR_CODES = new Set([
  'BOX_BUSY',
  'BOX_CONFIG',
  'BOX_EXPORT',
  'BOX_MCP_MISSING',
  'BOX_SECRET',
]);

export class BoxError extends Error {
  constructor(
    readonly code:
      | 'BOX_BUSY'
      | 'BOX_CONFIG'
      | 'BOX_EXPORT'
      | 'BOX_MCP_MISSING'
      | 'BOX_SECRET',
    message: string,
    options?: ErrorOptions
  ) {
    if (typeof code !== 'string' || !BOX_ERROR_CODES.has(code)) {
      throw new RangeError('Unknown BoxError code.');
    }
    if (
      typeof message !== 'string' ||
      !message.trim() ||
      message.includes('\0')
    ) {
      throw new TypeError(
        'BoxError message must be a non-empty string without NUL bytes.'
      );
    }
    super(message, options);
    this.name = 'BoxError';
  }
}
