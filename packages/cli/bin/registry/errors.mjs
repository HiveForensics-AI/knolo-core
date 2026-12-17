function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function own(record, key) {
  return isRecord(record) && Object.hasOwn(record, key) ? record[key] : undefined;
}

export class RegistryError extends Error {
  constructor(message, options = {}) {
    const status = own(options, 'status');
    const code = own(options, 'code');
    const url = own(options, 'url');
    const body = own(options, 'body');
    const cause = own(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryError';
    this.status = status;
    this.code = code;
    this.url = url;
    this.body = body;
  }
}

export class RegistryNetworkError extends Error {
  constructor(message, options = {}) {
    const url = own(options, 'url');
    const cause = own(options, 'cause');
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryNetworkError';
    this.url = url;
  }
}

function bodyErrorMessage(body) {
  const error = own(body, 'error');
  if (typeof error === 'string' && error.trim()) return error.trim();
  const nested = own(error, 'message');
  if (typeof nested === 'string' && nested.trim()) return nested.trim();
  return undefined;
}

export function registryErrorMessage(details = {}) {
  const status = own(details, 'status');
  const code = own(details, 'code');
  const body = own(details, 'body');
  const url = own(details, 'url');
  if (status === 401 || code === 'unauthenticated') {
    return 'Hub authentication failed. Use Authorization: Bearer kno_…; a revoked token can also return 401. GitHub sign-in is only required to mint tokens.';
  }
  const serverMessage = bodyErrorMessage(body);
  if (serverMessage) return serverMessage;
  if (status === 404 || code === 'not_found') return 'Registry resource not found.';
  if (status === 410 || code === 'yanked') return 'Registry version is yanked.';
  if (status === 413 || code === 'too_large') return 'Registry artifact is too large.';
  if (status === 503 || code === 'unconfigured') return 'Registry is not configured.';
  const statusText =
    typeof status === 'number' && Number.isInteger(status) && status > 0
      ? ` with HTTP ${status}`
      : '';
  const urlText = typeof url === 'string' && url.trim() ? `: ${url.trim()}` : '.';
  return `Registry request failed${statusText}${urlText}`;
}
