import assert from 'node:assert/strict';
import { createRequire, register } from 'node:module';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const tsUrl = pathToFileURL(require.resolve('typescript')).href;
const canisterConfigUrl = new URL(
  '../templates/icp-knowledge-canister/frontend/src/canisterConfig.ts',
  import.meta.url
).href;
const canisterUrl = new URL(
  '../templates/icp-knowledge-canister/frontend/src/canister.ts',
  import.meta.url
).href;

const stubLoader = `
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import tsMod from ${JSON.stringify(tsUrl)};

const ts = tsMod.default ?? tsMod;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@dfinity/agent') {
    return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent(
        'export const calls = []; export let rootKeyError = null; export function setRootKeyError(e) { rootKeyError = e; } export class HttpAgent { constructor(opts) { this.opts = opts; calls.push({type:"agent", opts}); } async fetchRootKey() { calls.push({type:"fetchRootKey", host:this.opts.host}); if (rootKeyError !== null) throw rootKeyError; } } export const Actor = { createActor(_idl, opts) { calls.push({type:"actor", opts}); return opts; } };'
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
  const parsed = new URL(url);
  if (parsed.protocol === 'file:' && parsed.pathname.endsWith('.ts')) {
    let text = fs.readFileSync(fileURLToPath(parsed), 'utf8');
    if (parsed.pathname.endsWith('/canister.ts')) {
      text = text.replaceAll('import.meta.env', 'globalThis.__TEST_IMPORT_META_ENV__');
    }
    const transpiled = ts.transpileModule(text, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    });
    return { format: 'module', shortCircuit: true, source: transpiled.outputText };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(stubLoader)}`);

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
  agentMod.setRootKeyError(null);
  await mod.getKnoloActor();
  assert.equal(
    agentMod.calls.some((c) => c.type === 'fetchRootKey'),
    false,
    'must never call fetchRootKey() when targeting IC mainnet'
  );
});

test('getClientConfig derives local host for explicit local network and formats hostile fetchRootKey errors safely', async () => {
  globalThis.__KNOLO_DFX_NETWORK__ = 'local';
  globalThis.__KNOLO_CANISTER_ID__ = 'aaaaa-aa';
  globalThis.__TEST_IMPORT_META_ENV__ = {
    VITE_DFX_NETWORK: 'local',
    VITE_IC_HOST: '   ',
    VITE_KNOLO_CANISTER_ID: '  ',
  };
  globalThis.window = { location: { hostname: 'knolo.example' } };

  const mod = await import(`${canisterUrl}?v=2`);
  const cfg = mod.getClientConfig({ hostname: 'knolo.example' });
  assert.equal(cfg.network, 'local');
  assert.equal(cfg.host, 'http://127.0.0.1:4943');
  assert.equal(cfg.canisterId, 'aaaaa-aa');

  // Explicit VITE_IC_HOST overrides derived host
  globalThis.__TEST_IMPORT_META_ENV__ = {
    VITE_DFX_NETWORK: 'local',
    VITE_IC_HOST: '  https://custom.replica.example  ',
    VITE_KNOLO_CANISTER_ID: 'aaaaa-aa',
  };
  assert.equal(
    mod.getClientConfig({ hostname: 'knolo.example' }).host,
    'https://custom.replica.example'
  );

  // Hostile fetchRootKey errors (empty Error, null-proto, Symbol, revoked Proxy) must format cleanly
  globalThis.__TEST_IMPORT_META_ENV__ = {
    VITE_DFX_NETWORK: 'local',
    VITE_IC_HOST: '',
    VITE_KNOLO_CANISTER_ID: 'aaaaa-aa',
  };
  const agentMod = await import('@dfinity/agent');
  const rev = Proxy.revocable({}, {});
  rev.revoke();
  for (const errVal of [
    new Error(''),
    Object.create(null),
    Symbol('boom'),
    rev.proxy,
  ]) {
    agentMod.setRootKeyError(errVal);
    await assert.rejects(
      () => mod.getKnoloActor(),
      /Unable to fetch the local replica root key from http:\/\/127\.0\.0\.1:4943: (?:Unknown error|Symbol\(boom\))/
    );
  }
  agentMod.setRootKeyError(null);
});
