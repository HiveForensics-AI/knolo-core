import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

function canonicalizeForCacheKey(value: unknown, seen: Set<object>): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    throw new TypeError('Circular reference');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => canonicalizeForCacheKey(item, seen));
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeForCacheKey(entry, seen);
      }
    }
    return sorted;
  } finally {
    seen.delete(value);
  }
}

function cacheKeyFor(config: unknown): string | null {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return null;
  }
  try {
    const serialized = JSON.stringify(
      canonicalizeForCacheKey(config, new Set())
    );
    return typeof serialized === 'string' ? serialized : null;
  } catch {
    return null;
  }
}

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    const key = cacheKeyFor(config);
    if (key === null) {
      return Promise.resolve().then(() => create(typed));
    }
    let service = services.get(key);
    if (!service) {
      const created = Promise.resolve()
        .then(() => create(typed))
        .catch((error) => {
          if (services.get(key) === created) {
            services.delete(key);
          }
          throw error;
        });
      services.set(key, created);
      service = created;
    }
    return service;
  };
}
