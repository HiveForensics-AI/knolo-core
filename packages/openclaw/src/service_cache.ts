import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  if (typeof create !== 'function') {
    throw new TypeError('createServiceCache factory must be a function.');
  }
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    let key: string | undefined;
    try {
      key = JSON.stringify(typed);
    } catch {
      return Promise.reject(
        new TypeError('Knolo service config must be JSON-serializable.')
      );
    }
    if (typeof key !== 'string') {
      return Promise.reject(
        new TypeError('Knolo service config must be a JSON object.')
      );
    }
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
