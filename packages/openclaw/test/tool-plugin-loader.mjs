// Only replace the external SDK wrapper. Load the real plugin and services.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'openclaw/plugin-sdk/tool-plugin') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,export function defineToolPlugin(def) { return def; }',
    };
  }
  return nextResolve(specifier, context);
}
