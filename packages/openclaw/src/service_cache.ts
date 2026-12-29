import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

function canonicalizeConfig(value: unknown, seen = new Set<object>()): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    throw new TypeError('Circular Knolo plugin configuration.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => canonicalizeConfig(item, seen));
    }
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) {
        Object.defineProperty(sorted, key, {
          value: canonicalizeConfig(source[key], seen),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
    }
    return sorted;
  } finally {
    seen.delete(value);
  }
}

function configCacheKey(config: unknown): string {
  const serialized = JSON.stringify(canonicalizeConfig(config));
  return serialized === undefined ? 'undefined' : serialized;
}

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    let key: string;
    try {
      key = configCacheKey(typed);
    } catch (error) {
      return Promise.reject(error);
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
