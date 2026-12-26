import assert from 'node:assert/strict';
import test from 'node:test';
import { loadExchangeIdentity } from '../dist/identity.js';

test('loadExchangeIdentity rejects exotic built-in config and identity objects', async () => {
  const reparentedConfig = new Date();
  Object.setPrototypeOf(reparentedConfig, Object.prototype);
  reparentedConfig.identity = {
    principal: 'agent:a',
    keyId: 'k1',
    keyringPath: 'k.json',
    privateKeyPath: 'p.pem',
  };
  await assert.rejects(
    () => loadExchangeIdentity(reparentedConfig),
    /V5 exchange config is malformed/
  );

  const reparentedIdentity = new Map();
  Object.setPrototypeOf(reparentedIdentity, Object.prototype);
  Object.assign(reparentedIdentity, {
    principal: 'agent:a',
    keyId: 'k1',
    keyringPath: 'k.json',
    privateKeyPath: 'p.pem',
  });
  await assert.rejects(
    () => loadExchangeIdentity({ identity: reparentedIdentity }),
    /V5 exchange identity config is malformed/
  );
});
