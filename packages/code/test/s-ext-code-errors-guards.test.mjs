import assert from 'node:assert/strict';
import test from 'node:test';
import { asCodeImageError, CodeImageError } from '../dist/errors.js';

test('CodeImageError enforces non-empty code, string message, immutable code/name, and own cause', () => {
  for (const badCode of ['', '   ', null, undefined, 42]) {
    assert.throws(() => new CodeImageError(badCode, 'msg'), TypeError);
  }
  for (const badMessage of [null, undefined, 123, Symbol('x')]) {
    assert.throws(
      () => new CodeImageError('CODE_QUERY', badMessage),
      TypeError
    );
  }

  const fromNull = new CodeImageError('CODE_QUERY', 'boom', null);
  assert.equal(fromNull.code, 'CODE_QUERY');
  assert.equal('cause' in fromNull, false);

  const inheritedOptions = Object.create({ cause: 'inherited-cause' });
  const noInherited = new CodeImageError(
    'CODE_QUERY',
    'boom',
    inheritedOptions
  );
  assert.equal('cause' in noInherited, false);

  const { proxy: revokedOptions, revoke: revokeOptions } = Proxy.revocable(
    { cause: 'revoked' },
    {}
  );
  revokeOptions();
  const fromRevoked = new CodeImageError('CODE_QUERY', 'boom', revokedOptions);
  assert.equal(fromRevoked.code, 'CODE_QUERY');
  assert.equal('cause' in fromRevoked, false);

  const throwingCauseOptions = {};
  Object.defineProperty(throwingCauseOptions, 'cause', {
    enumerable: true,
    get() {
      throw new Error('cause getter trap');
    },
  });
  const fromThrowingCause = new CodeImageError(
    'CODE_QUERY',
    'boom',
    throwingCauseOptions
  );
  assert.equal(fromThrowingCause.code, 'CODE_QUERY');
  assert.equal('cause' in fromThrowingCause, false);

  const err = new CodeImageError('CODE_QUERY', 'boom', { cause: 'real' });
  assert.equal(err.code, 'CODE_QUERY');
  assert.equal(err.name, 'CodeImageError');
  assert.equal(err.cause, 'real');
  assert.throws(() => {
    err.code = 'TAMPERED';
  }, TypeError);
  assert.throws(() => {
    err.name = 'TAMPERED';
  }, TypeError);
});

test('asCodeImageError rejects forged/revoked/stripped objects and returns genuine instances intact', () => {
  const real = new CodeImageError('CODE_PIN', 'pin mismatch');
  assert.equal(asCodeImageError(real), real);

  const forged = Object.create(CodeImageError.prototype);
  assert.equal(forged instanceof CodeImageError, true);
  const wrapped = asCodeImageError(forged);
  assert.notEqual(wrapped, forged);
  assert.equal(wrapped.code, 'CODE_IMAGE_FAILED');
  assert.equal(wrapped.cause, forged);

  const throwingForge = Object.create(CodeImageError.prototype);
  Object.defineProperty(throwingForge, 'code', {
    get() {
      throw new Error('getter trap');
    },
  });
  const wrappedTrap = asCodeImageError(throwingForge);
  assert.equal(wrappedTrap.code, 'CODE_IMAGE_FAILED');
  assert.equal(wrappedTrap.cause, throwingForge);

  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  const wrappedRevoked = asCodeImageError(revoked.proxy);
  assert.equal(wrappedRevoked.code, 'CODE_IMAGE_FAILED');
  assert.equal(wrappedRevoked.cause, revoked.proxy);

  const strippedError = Object.setPrototypeOf(new Error('stripped'), null);
  const wrappedStripped = asCodeImageError(strippedError);
  assert.equal(wrappedStripped.code, 'CODE_IMAGE_FAILED');
  assert.equal(wrappedStripped.cause, strippedError);
});
