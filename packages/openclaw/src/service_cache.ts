import { KnoloOpenClawService, type KnoloPluginConfig } from './index.js';

export function createServiceCache<T = KnoloOpenClawService>(
  create: (config: KnoloPluginConfig) => Promise<T> = (config) =>
    KnoloOpenClawService.create(config) as Promise<T>
): (config: unknown) => Promise<T> {
  const services = new Map<string, Promise<T>>();
  return (config: unknown): Promise<T> => {
    const typed = config as KnoloPluginConfig;
    const key = JSON.stringify(typed);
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
