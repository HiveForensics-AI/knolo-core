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
    super(message, options);
    this.name = 'BoxError';
  }
}
