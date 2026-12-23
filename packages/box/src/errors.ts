export type BoxErrorCode =
  | 'BOX_BUSY'
  | 'BOX_CONFIG'
  | 'BOX_EXPORT'
  | 'BOX_MCP_MISSING'
  | 'BOX_SECRET';

const BOX_ERROR_CODES = new Set<string>([
  'BOX_BUSY',
  'BOX_CONFIG',
  'BOX_EXPORT',
  'BOX_MCP_MISSING',
  'BOX_SECRET',
]);

export class BoxError extends Error {
  readonly code!: BoxErrorCode;

  constructor(code: BoxErrorCode, message: string, options?: ErrorOptions) {
    if (typeof code !== 'string' || !BOX_ERROR_CODES.has(code)) {
      throw new TypeError(`Invalid BoxError code: ${String(code)}`);
    }
    if (typeof message !== 'string') {
      throw new TypeError('BoxError message must be a string.');
    }
    super(message, options);
    Object.defineProperties(this, {
      code: {
        value: code,
        enumerable: true,
        writable: false,
        configurable: false,
      },
      name: {
        value: 'BoxError',
        enumerable: false,
        writable: false,
        configurable: false,
      },
    });
  }
}
