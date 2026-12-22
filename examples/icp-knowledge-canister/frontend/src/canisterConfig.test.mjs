import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IC_REPLICA_HOST,
  LOCAL_REPLICA_HOST,
  isLocalPage,
  resolveCanisterId,
  resolveNetwork,
  resolveReplicaHost,
} from './canisterConfig.ts';

test('canisterConfig handles IPv6/case-insensitive localhost and rejects non-http(s) host overrides', () => {
  assert.equal(isLocalPage('LOCALHOST'), true);
  assert.equal(isLocalPage('[::1]'), true);
  assert.equal(isLocalPage('::1'), true);
  assert.equal(isLocalPage(null), false);

  assert.equal(resolveNetwork(undefined, 'LOCALHOST'), 'local');
  assert.equal(resolveNetwork(undefined, 'example.icp0.io'), 'ic');
  assert.equal(resolveReplicaHost('127.0.0.1', undefined), LOCAL_REPLICA_HOST);
  assert.equal(resolveReplicaHost('example.icp0.io', undefined), IC_REPLICA_HOST);
  assert.equal(
    resolveReplicaHost('example.icp0.io', 'https://ic0.app'),
    'https://ic0.app'
  );
  assert.throws(
    () => resolveReplicaHost('localhost', 'javascript:alert(1)'),
    /http: or https:/
  );
  assert.throws(
    () => resolveReplicaHost('localhost', 'not a url'),
    /valid http\(s\) URL/
  );
  assert.equal(resolveCanisterId(123, '  abc  '), 'abc');
});
