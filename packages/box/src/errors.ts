export class BoxError extends Error {
  constructor(
    readonly code:
      | 'BOX_BUSY'
      | 'BOX_CONFIG'
      | 'BOX_EXPORT'
      | 'BOX_MCP_MISSING'
      | 'BOX_SECRET',
    message: string
  ) {
    super(message);
    this.name = 'BoxError';
  }
}
