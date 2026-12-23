export class RegistryError extends Error {
  constructor(message, options = {}) {
    const { status, code, url, body, cause } =
      options && typeof options === 'object' ? options : {};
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
    const { url, cause } =
      options && typeof options === 'object' ? options : {};
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'RegistryNetworkError';
    this.url = url;
  }
}

export function registryErrorMessage(details = {}) {
  const { status, code, body, url } =
    details && typeof details === 'object' ? details : {};
  if (status === 401 || code === 'unauthenticated') {
    return 'Hub authentication failed. Use Authorization: Bearer kno_…; a revoked token can also return 401. GitHub sign-in is only required to mint tokens.';
  }
  if (
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    Object.hasOwn(body, 'error') &&
    typeof body.error === 'string' &&
    body.error.trim()
  ) {
    return body.error.trim();
  }
  if (status === 404 || code === 'not_found') return 'Registry resource not found.';
  if (status === 410 || code === 'yanked') return 'Registry version is yanked.';
  if (status === 413 || code === 'too_large') return 'Registry artifact is too large.';
  if (status === 503 || code === 'unconfigured') return 'Registry is not configured.';
  return `Registry request failed${status ? ` with HTTP ${status}` : ''}${url ? `: ${url}` : '.'}`;
}
