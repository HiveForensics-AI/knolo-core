export const LOCAL_REPLICA_HOST = 'http://127.0.0.1:4943';
export const IC_REPLICA_HOST = 'https://icp-api.io';

const CONTROL_OR_SPACE = /[\u0000-\u001f\u007f\s]/;
const EXPLICIT_HTTP_SCHEME = /^https?:\/\//i;

function trimValue(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === '127.0.0.1' ||
    lower === 'localhost' ||
    lower === '[::1]' ||
    lower === '::1' ||
    (lower.endsWith('.localhost') && lower.length > '.localhost'.length)
  );
}

function validateReplicaHostOverride(raw: string): string {
  if (CONTROL_OR_SPACE.test(raw)) {
    throw new Error(
      'Invalid replica host override: control characters and spaces are not allowed.'
    );
  }
  if (!EXPLICIT_HTTP_SCHEME.test(raw) || raw.includes('\\')) {
    throw new Error(
      'Invalid replica host override: protocol must be http:// or https:// without backslashes.'
    );
  }
  if (raw.includes('?') || raw.includes('#')) {
    throw new Error(
      'Invalid replica host override: query strings and fragments are not allowed.'
    );
  }
  const rest = raw.slice(raw.indexOf('://') + 3);
  if (!rest || rest.startsWith('/')) {
    throw new Error(
      'Invalid replica host override: expected a valid http(s) URL host.'
    );
  }
  const authorityEnd = rest.indexOf('/');
  const authority = authorityEnd === -1 ? rest : rest.slice(0, authorityEnd);
  if (authority.includes('@')) {
    throw new Error(
      'Invalid replica host override: embedded credentials and empty hosts are not allowed.'
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      'Invalid replica host override: expected a valid http(s) URL.'
    );
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      'Invalid replica host override: protocol must be http: or https:.'
    );
  }
  if (!parsed.hostname || parsed.username !== '' || parsed.password !== '') {
    throw new Error(
      'Invalid replica host override: embedded credentials and empty hosts are not allowed.'
    );
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    throw new Error(
      'Invalid replica host override: query strings and fragments are not allowed.'
    );
  }
  if (parsed.protocol === 'http:' && !isLoopbackHost(parsed.hostname)) {
    throw new Error(
      'Invalid replica host override: non-loopback hosts must use https:.'
    );
  }
  if (parsed.pathname === '/') {
    return parsed.origin;
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
}

export function isLocalPage(hostname: string): boolean {
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

export function resolveNetwork(
  networkOverride: string | undefined,
  hostname: string
): string {
  return trimValue(networkOverride) ?? (isLocalPage(hostname) ? 'local' : 'ic');
}

export function resolveReplicaHost(
  hostname: string,
  hostOverride: string | undefined
): string {
  if (hostOverride === undefined || hostOverride === null) {
    return isLocalPage(hostname) ? LOCAL_REPLICA_HOST : IC_REPLICA_HOST;
  }
  if (typeof hostOverride !== 'string') {
    throw new Error(
      'Invalid replica host override: expected an http(s) URL string.'
    );
  }
  const trimmed = trimValue(hostOverride);
  if (trimmed === undefined) {
    return isLocalPage(hostname) ? LOCAL_REPLICA_HOST : IC_REPLICA_HOST;
  }
  return validateReplicaHostOverride(trimmed);
}

export function resolveCanisterId(
  explicitCanisterId: string | undefined,
  fallbackCanisterId: string | undefined
): string | undefined {
  return trimValue(explicitCanisterId) ?? trimValue(fallbackCanisterId);
}
