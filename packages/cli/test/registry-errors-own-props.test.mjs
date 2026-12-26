import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RegistryError,
  registryErrorMessage,
} from '../bin/registry/errors.mjs';

test('RegistryError and registryErrorMessage ignore inherited fields and exotic built-ins', () => {
  const inherited = Object.create({ status: 401, code: 'unauthenticated' });
  assert.equal(registryErrorMessage(inherited), 'Registry request failed.');

  const err = new RegistryError('boom', inherited);
  assert.equal(err.status, undefined);
  assert.equal(err.code, undefined);

  const exoticBody = new Date();
  Object.setPrototypeOf(exoticBody, Object.prototype);
  exoticBody.error = 'spoofed';
  assert.equal(
    registryErrorMessage({ status: 500, body: exoticBody }),
    'Registry request failed with HTTP 500.'
  );
});
