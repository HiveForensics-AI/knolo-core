import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const stubLoader = `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@vitejs/plugin-react') {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export default function react() { return {}; }') };
  }
  if (specifier === 'vite') {
    return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export function defineConfig(fn) { return fn; } export function loadEnv() { return {}; }') };
  }
  return nextResolve(specifier, context);
}
`;
register(`data:text/javascript,${encodeURIComponent(stubLoader)}`);

const configUrl = new URL('./vite.config.ts', import.meta.url).href;

test('pickNetwork and pickCanisterId avoid local fallback on ic, guard own properties, and leave unset network undefined', async () => {
  const mod = await import(`${configUrl}?v=1`);

  // 1. Unset network must be undefined so runtime isLocalPage() is not shadowed by hardcoded "local"
  assert.equal(mod.pickNetwork({}), undefined);
  assert.equal(mod.pickNetwork({ DFX_NETWORK: '  ic  ' }), 'ic');

  const canisterIds = { knolo_knowledge: { local: 'bkyz2-fmaaa-aaaaa-qaaaq-cai' } };

  // 2. Mainnet ic build must NOT silently fall back to .dfx/local canister ID
  assert.equal(mod.pickCanisterId({}, canisterIds, 'ic'), undefined);

  // 3. Local or unset network still falls back to local canister ID
  assert.equal(mod.pickCanisterId({}, canisterIds, 'local'), 'bkyz2-fmaaa-aaaaa-qaaaq-cai');
  assert.equal(mod.pickCanisterId({}, canisterIds, undefined), 'bkyz2-fmaaa-aaaaa-qaaaq-cai');

  // 4. Prototype property names must not crash trimValue or read Object.prototype
  assert.equal(mod.pickCanisterId({}, canisterIds, 'toString'), undefined);
  assert.equal(mod.pickCanisterId({}, canisterIds, 'constructor'), undefined);
});
