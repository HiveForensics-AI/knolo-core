import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const canisterConfigUrl = new URL('./canisterConfig.ts', import.meta.url).href;

const stubLoader = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@dfinity/agent') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent(
        'export const calls = []; export class HttpAgent { constructor(opts) { this.opts = opts; calls.push({type:"agent", opts}); } async fetchRootKey() { calls.push({type:"fetchRootKey", host:this.opts.host}); } } export const Actor = { createActor(_idl, opts) { calls.push({type:"actor", opts}); return opts; } };'
      ),
    };
  }
  if (specifier === '@dfinity/candid') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent(
        'export const IDL = { Record: () => ({}), Service: () => ({}), Func: () => ({}), Opt: () => ({}), Vec: () => ({}), Bool: null, Text: null, Nat8: null, Nat32: null, Nat64: null, Float64: null };'
      ),
    };
  }
  if (specifier === './canisterConfig') {
    return { shortCircuit: true, url: ${JSON.stringify(canisterConfigUrl)} };
  }
  return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (new URL(url).pathname.endsWith('/canister.ts') && (typeof result.source === 'string' || result.source instanceof Uint8Array)) {
    const text = typeof result.source === 'string' ? result.source : Buffer.from(result.source).toString('utf8');
    return { ...result, source: text.replaceAll('import.meta.env', 'globalThis.__TEST_IMPORT_META_ENV__') };
  }

  return result;
}
`;
register(`data:text/javascript,${encodeURIComponent(stubLoader)}`);

const canisterUrl = new URL('./canister.ts', import.meta.url).href;

test('getClientConfig ignores blank VITE_DFX_NETWORK, derives host from network, and never fetches root key on uppercase IC', async () => {
  globalThis.__KNOLO_DFX_NETWORK__ = 'ic';
  globalThis.__KNOLO_CANISTER_ID__ = 'aaaaa-aa';
  globalThis.__TEST_IMPORT_META_ENV__ = {
    VITE_DFX_NETWORK: '   ',
    VITE_IC_HOST: '',
    VITE_KNOLO_CANISTER_ID: '',
  };

  const mod = await import(`${canisterUrl}?v=1`);

  // 1. Blank VITE_DFX_NETWORK must fall back to __KNOLO_DFX_NETWORK__ ('ic'), not shadow it
  const cfg1 = mod.getClientConfig({ hostname: 'localhost' });
  assert.equal(cfg1.network, 'ic');
  assert.equal(cfg1.host, 'https://icp-api.io');

  // 2. Explicit uppercase VITE_DFX_NETWORK="IC" on localhost must resolve to IC host and NOT call fetchRootKey()
  globalThis.__TEST_IMPORT_META_ENV__ = {
    VITE_DFX_NETWORK: 'IC',
    VITE_IC_HOST: '',
    VITE_KNOLO_CANISTER_ID: 'aaaaa-aa',
  };
  globalThis.window = { location: { hostname: 'localhost' } };
  const cfg2 = mod.getClientConfig({ hostname: 'localhost' });
  assert.equal(cfg2.network, 'ic');
  assert.equal(cfg2.host, 'https://icp-api.io');

  const agentMod = await import('@dfinity/agent');
  agentMod.calls.length = 0;
  await mod.getKnoloActor();
  assert.equal(
    agentMod.calls.some((c) => c.type === 'fetchRootKey'),
    false,
    'must never call fetchRootKey() when targeting IC mainnet'
  );
});
