export const LOCAL_REPLICA_HOST = 'http://127.0.0.1:4943';
export const IC_REPLICA_HOST = 'https://icp-api.io';

function trimValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function isLocalPage(hostname: string): boolean {
  const normalized = trimValue(hostname)?.toLowerCase();
  return (
    normalized === '127.0.0.1' ||
    normalized === 'localhost' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function resolveNetwork(networkOverride: string | undefined, hostname: string): string {
  return trimValue(networkOverride) ?? (isLocalPage(hostname) ? 'local' : 'ic');
}

export function resolveReplicaHost(hostname: string, hostOverride: string | undefined): string {
  const override = trimValue(hostOverride);
  if (override !== undefined) {
    let parsed: URL;
    try {
      parsed = new URL(override);
    } catch {
      throw new Error('Replica host override must be a valid http(s) URL.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Replica host override must use http: or https: protocol.');
    }
    return override;
  }
  return isLocalPage(hostname) ? LOCAL_REPLICA_HOST : IC_REPLICA_HOST;
}

export function resolveCanisterId(
  explicitCanisterId: string | undefined,
  fallbackCanisterId: string | undefined
): string | undefined {
  return trimValue(explicitCanisterId) ?? trimValue(fallbackCanisterId);
}
