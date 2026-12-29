import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    const key = configKey(typed);
    let service = services.get(key);
    if (!service) {
      const created = create(typed).catch((error) => {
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

// One configuration must map to one service, even when a host hands over the
// same settings with keys in a different order. JSON.stringify keeps insertion
// order, so two equal configurations would otherwise pin the image twice, keep
// two audit writers on one directory, and retain the first service forever.
// Array order is meaningful and is left alone.
function configKey(config: unknown): string {
  return JSON.stringify(config, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return value;
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = (value as Record<string, unknown>)[key];
    }
    return sorted;
  });
}
