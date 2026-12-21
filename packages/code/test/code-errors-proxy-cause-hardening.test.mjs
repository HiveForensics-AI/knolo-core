import assert from 'node:assert/strict';
import test from 'node:test';
import { CodeImageError, asCodeImageError } from '../dist/errors.js';

const standardCauseDesc = Object.getOwnPropertyDescriptor(
  new Error('std', { cause: 'root' }),
  'cause'
);

test('asCodeImageError handles revoked Proxy and throwing getPrototypeOf Proxy without crashing', () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  const wrappedRevoked = asCodeImageError(revoked);
  assert.ok(wrappedRevoked instanceof CodeImageError);
  assert.equal(wrappedRevoked.code, 'CODE_IMAGE_FAILED');
  assert.equal(
    Object.prototype.hasOwnProperty.call(wrappedRevoked, 'cause'),
    true
  );
  assert.equal(wrappedRevoked.cause, revoked);

  const throwingProtoProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('boom getPrototypeOf');
      },
    }
  );
  const wrappedThrowing = asCodeImageError(throwingProtoProxy);
  assert.ok(wrappedThrowing instanceof CodeImageError);
  assert.equal(wrappedThrowing.code, 'CODE_IMAGE_FAILED');
  assert.equal(wrappedThrowing.cause, throwingProtoProxy);

  const existing = new CodeImageError('EXISTING', 'already wrapped');
  assert.equal(asCodeImageError(existing), existing);
});

test('CodeImageError ignores inherited cause from prototype chain and Object.prototype', () => {
  const protoWithCause = { cause: new Error('inherited cause') };
  const inheritedOptions = Object.create(protoWithCause);

  const err1 = new CodeImageError('CODE_TEST', 'msg', inheritedOptions);
  assert.equal(Object.prototype.hasOwnProperty.call(err1, 'cause'), false);
  assert.equal(err1.cause, undefined);

  Object.defineProperty(Object.prototype, 'cause', {
    value: 'polluted-cause',
    configurable: true,
    writable: true,
  });
  try {
    const err2 = new CodeImageError('CODE_TEST', 'msg', {});
    assert.equal(Object.prototype.hasOwnProperty.call(err2, 'cause'), false);
  } finally {
    delete Object.prototype.cause;
  }
});

test('CodeImageError reads own cause in a single pass via descriptor and preserves this on getters', () => {
  let gopdCalls = 0;
  let getCalls = 0;
  let hasCalls = 0;
  const target = { cause: 'single-pass-value' };
  const proxyOptions = new Proxy(target, {
    getOwnPropertyDescriptor(t, prop) {
      if (prop === 'cause') gopdCalls += 1;
      return Reflect.getOwnPropertyDescriptor(t, prop);
    },
    get(t, prop, receiver) {
      if (prop === 'cause') getCalls += 1;
      return Reflect.get(t, prop, receiver);
    },
    has(t, prop) {
      if (prop === 'cause') hasCalls += 1;
      return Reflect.has(t, prop);
    },
  });

  const err = new CodeImageError('CODE_TEST', 'msg', proxyOptions);
  assert.equal(err.cause, 'single-pass-value');
  assert.equal(gopdCalls, 1);
  assert.equal(getCalls, 0);
  assert.equal(hasCalls, 0);

  const actualDesc = Object.getOwnPropertyDescriptor(err, 'cause');
  assert.equal(actualDesc?.writable, standardCauseDesc?.writable);
  assert.equal(actualDesc?.enumerable, standardCauseDesc?.enumerable);
  assert.equal(actualDesc?.configurable, standardCauseDesc?.configurable);

  let getterCalls = 0;
  let observedThis;
  const accessorOptions = {
    marker: 'bound-receiver',
    get cause() {
      getterCalls += 1;
      observedThis = this;
      return this.marker;
    },
  };
  const errAccessor = new CodeImageError('CODE_TEST', 'msg', accessorOptions);
  assert.equal(getterCalls, 1);
  assert.equal(observedThis, accessorOptions);
  assert.equal(errAccessor.cause, 'bound-receiver');

  const undefCauseErr = new CodeImageError('CODE_TEST', 'msg', {
    cause: undefined,
  });
  assert.equal(
    Object.prototype.hasOwnProperty.call(undefCauseErr, 'cause'),
    true
  );
  assert.equal(undefCauseErr.cause, undefined);
});

test('CodeImageError does not crash on revoked Proxy options or throwing cause getter', () => {
  const { proxy: revokedOptions, revoke } = Proxy.revocable({ cause: 'x' }, {});
  revoke();

  const errRevoked = new CodeImageError('CODE_TEST', 'msg', revokedOptions);
  assert.equal(errRevoked.name, 'CodeImageError');
  assert.equal(errRevoked.code, 'CODE_TEST');
  assert.equal(
    Object.prototype.hasOwnProperty.call(errRevoked, 'cause'),
    false
  );

  const throwingGetterOptions = {
    get cause() {
      throw new Error('getter explosion');
    },
  };
  const errThrowing = new CodeImageError(
    'CODE_TEST',
    'msg',
    throwingGetterOptions
  );
  assert.equal(errThrowing.code, 'CODE_TEST');
  assert.equal(
    Object.prototype.hasOwnProperty.call(errThrowing, 'cause'),
    false
  );
});

test('CodeImageError and asCodeImageError resist Object.prototype.value/get/set descriptor pollution', () => {
  Object.defineProperty(
    Object.prototype,
    'value',
    Object.assign(Object.create(null), {
      value: 'polluted-value',
      configurable: true,
      writable: true,
    })
  );
  Object.defineProperty(
    Object.prototype,
    'get',
    Object.assign(Object.create(null), {
      value: () => 'polluted-get',
      configurable: true,
      writable: true,
    })
  );
  Object.defineProperty(
    Object.prototype,
    'set',
    Object.assign(Object.create(null), {
      value: () => {},
      configurable: true,
      writable: true,
    })
  );
  try {
    const errData = new CodeImageError('CODE_TEST', 'msg', { cause: 'real' });
    assert.equal(errData.cause, 'real');

    const errGetter = new CodeImageError('CODE_TEST', 'msg', {
      get cause() {
        return 'from-getter';
      },
    });
    assert.equal(errGetter.cause, 'from-getter');

    const errSetterOnly = new CodeImageError('CODE_TEST', 'msg', {
      set cause(_v) {},
    });
    assert.equal(
      Object.prototype.hasOwnProperty.call(errSetterOnly, 'cause'),
      true
    );
    assert.equal(errSetterOnly.cause, undefined);

    const wrapped = asCodeImageError('raw-failure');
    assert.equal(wrapped.cause, 'raw-failure');
  } finally {
    delete Object.prototype.value;
    delete Object.prototype.get;
    delete Object.prototype.set;
  }
});
