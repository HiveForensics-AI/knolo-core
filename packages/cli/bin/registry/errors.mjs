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

const CONTROL_CHARS_GLOBAL = /[\u0000-\u001f\u007f]+/g;
const MAX_ERROR_MESSAGE_LENGTH = 1024;

function sanitizeDisplayText(text) {
  return text.replace(CONTROL_CHARS_GLOBAL, ' ').trim().slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

function sanitizeDisplayUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) {
      parsed.username = '';
      parsed.password = '';
    }
    return sanitizeDisplayText(`${parsed.origin}${parsed.pathname}`);
  } catch {
    return sanitizeDisplayText(rawUrl);
  }
}

export function registryErrorMessage(details = {}) {
  const { status, code, body, url } =
    details && typeof details === 'object' ? details : {};
  const safeStatus =
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
      ? status
      : undefined;
  const safeUrl = sanitizeDisplayUrl(url);
  if (safeStatus === 401 || code === 'unauthenticated') {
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
    const cleaned = sanitizeDisplayText(body.error);
    if (cleaned) return cleaned;
  }
  if (safeStatus === 404 || code === 'not_found') return 'Registry resource not found.';
  if (safeStatus === 410 || code === 'yanked') return 'Registry version is yanked.';
  if (safeStatus === 413 || code === 'too_large') return 'Registry artifact is too large.';
  if (safeStatus === 503 || code === 'unconfigured') return 'Registry is not configured.';
  return `Registry request failed${safeStatus ? ` with HTTP ${safeStatus}` : ''}${safeUrl ? `: ${safeUrl}` : '.'}`;
}
