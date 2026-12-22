export const LOCAL_REPLICA_HOST = 'http://127.0.0.1:4943';
export const IC_REPLICA_HOST = 'https://icp-api.io';

function trimValue(value: string | undefined | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function isLocalPage(hostname: string): boolean {
  if (typeof hostname !== 'string') return false;
  const normalized = hostname.trim().toLowerCase();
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
  return trimValue(hostOverride) ?? (isLocalPage(hostname) ? LOCAL_REPLICA_HOST : IC_REPLICA_HOST);
}

export function resolveCanisterId(
  explicitCanisterId: string | undefined,
  fallbackCanisterId: string | undefined
): string | undefined {
  return trimValue(explicitCanisterId) ?? trimValue(fallbackCanisterId);
}
