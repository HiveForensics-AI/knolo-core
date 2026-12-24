import assert from 'node:assert/strict';
import test from 'node:test';
import { KarError } from '../dist/experimental/kar/types.js';

test('KarError validates code and message against blank or NUL strings', () => {
  assert.throws(() => new KarError('', 'bad'), TypeError);
  assert.throws(() => new KarError('   ', 'bad'), TypeError);
  assert.throws(() => new KarError('KAR\0ERR', 'bad'), TypeError);
  assert.throws(() => new KarError('KAR_ERR', ''), TypeError);
  assert.throws(() => new KarError('KAR_ERR', '   '), TypeError);
  assert.throws(() => new KarError('KAR_ERR', 'bad\0msg'), TypeError);
});

test('KarError handles revoked Proxy errors list and throwing issue getters without crashing', () => {
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  const fromRevoked = new KarError('KAR_ERR', 'bad plan', proxy);
  assert.deepEqual(fromRevoked.errors, []);

  const hostile = [
    {
      get code() {
        throw new Error('boom');
      },
      path: 'plan.bounds',
      message: 'ok',
    },
  ];
  const fromHostile = new KarError('KAR_ERR', 'bad plan', hostile);
  assert.deepEqual(fromHostile.errors, [
    { code: '', path: 'plan.bounds', message: 'ok' },
  ]);
});
