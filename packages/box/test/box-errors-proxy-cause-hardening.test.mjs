import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxError } from '../dist/errors.js';

const standardCauseDesc = Object.getOwnPropertyDescriptor(
  new Error('std', { cause: 'root' }),
  'cause'
);

test('BoxError ignores inherited cause from prototype chain and Object.prototype', () => {
  const protoWithCause = { cause: new Error('inherited cause') };
  const inheritedOptions = Object.create(protoWithCause);

  const err1 = new BoxError('BOX_CONFIG', 'bad config', inheritedOptions);
  assert.equal(Object.prototype.hasOwnProperty.call(err1, 'cause'), false);
  assert.equal(err1.cause, undefined);

  Object.defineProperty(Object.prototype, 'cause', {
    value: 'polluted-cause',
    configurable: true,
    writable: true,
  });
  try {
    const err2 = new BoxError('BOX_CONFIG', 'bad config', {});
    assert.equal(Object.prototype.hasOwnProperty.call(err2, 'cause'), false);
  } finally {
    delete Object.prototype.cause;
  }
});

test('BoxError reads own cause in a single pass via descriptor and preserves this on getters', () => {
  let gopdCalls = 0;
  let getCalls = 0;
  let hasCalls = 0;
  const target = { cause: 'single-pass-box-cause' };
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

  const err = new BoxError('BOX_EXPORT', 'export failed', proxyOptions);
  assert.equal(err.cause, 'single-pass-box-cause');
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
    marker: 'bound-box-receiver',
    get cause() {
      getterCalls += 1;
      observedThis = this;
      return this.marker;
    },
  };
  const errAccessor = new BoxError(
    'BOX_SECRET',
    'secret error',
    accessorOptions
  );
  assert.equal(getterCalls, 1);
  assert.equal(observedThis, accessorOptions);
  assert.equal(errAccessor.cause, 'bound-box-receiver');

  const undefCauseErr = new BoxError('BOX_BUSY', 'busy', { cause: undefined });
  assert.equal(
    Object.prototype.hasOwnProperty.call(undefCauseErr, 'cause'),
    true
  );
  assert.equal(undefCauseErr.cause, undefined);
});

test('BoxError does not crash on revoked Proxy options or throwing cause getter', () => {
  const { proxy: revokedOptions, revoke } = Proxy.revocable({ cause: 'x' }, {});
  revoke();

  const errRevoked = new BoxError('BOX_MCP_MISSING', 'missing', revokedOptions);
  assert.equal(errRevoked.name, 'BoxError');
  assert.equal(errRevoked.code, 'BOX_MCP_MISSING');
  assert.equal(
    Object.prototype.hasOwnProperty.call(errRevoked, 'cause'),
    false
  );

  const throwingGetterOptions = {
    get cause() {
      throw new Error('getter explosion');
    },
  };
  const errThrowing = new BoxError(
    'BOX_CONFIG',
    'bad config',
    throwingGetterOptions
  );
  assert.equal(errThrowing.code, 'BOX_CONFIG');
  assert.equal(
    Object.prototype.hasOwnProperty.call(errThrowing, 'cause'),
    false
  );
});

test('BoxError resists Object.prototype.value/get/set descriptor pollution', () => {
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
    const errData = new BoxError('BOX_CONFIG', 'bad config', { cause: 'real' });
    assert.equal(errData.cause, 'real');

    const errGetter = new BoxError('BOX_EXPORT', 'export failed', {
      get cause() {
        return 'from-getter';
      },
    });
    assert.equal(errGetter.cause, 'from-getter');

    const errSetterOnly = new BoxError('BOX_BUSY', 'busy', {
      set cause(_v) {},
    });
    assert.equal(
      Object.prototype.hasOwnProperty.call(errSetterOnly, 'cause'),
      true
    );
    assert.equal(errSetterOnly.cause, undefined);
  } finally {
    delete Object.prototype.value;
    delete Object.prototype.get;
    delete Object.prototype.set;
  }
});
