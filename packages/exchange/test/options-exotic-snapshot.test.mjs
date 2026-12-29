import assert from 'node:assert/strict';
import test from 'node:test';
import { startExchangeServer } from '../dist/server.js';

const dummyConfig = {
  listen: { host: '127.0.0.1', port: 0 },
};

function makeExoticInstances() {
  const reparentedDate = Object.setPrototypeOf(new Date(), Object.prototype);
  const reparentedMap = Object.setPrototypeOf(new Map(), Object.prototype);
  const reparentedSet = Object.setPrototypeOf(new Set(), Object.prototype);
  const reparentedRegExp = Object.setPrototypeOf(/abc/g, Object.prototype);
  const reparentedBuffer = Object.setPrototypeOf(
    new ArrayBuffer(4),
    Object.prototype
  );
  const reparentedView = Object.setPrototypeOf(
    new Uint8Array(4),
    Object.prototype
  );
  const strippedError = Object.setPrototypeOf(new Error('boom'), null);
  const reparentedError = Object.setPrototypeOf(
    new Error('boom'),
    Object.prototype
  );
  const taggedErrorOwn = Object.defineProperty(
    new Error('boom'),
    Symbol.toStringTag,
    { value: 'Object' }
  );
  const taggedErrorProto = Object.setPrototypeOf(new Error('boom'), {
    [Symbol.toStringTag]: 'Object',
  });
  const boxedNumber = Object.setPrototypeOf(new Number(1), Object.prototype);
  const boxedBoolean = Object.setPrototypeOf(
    new Boolean(true),
    Object.prototype
  );
  const boxedString = Object.setPrototypeOf(new String('x'), Object.prototype);
  const promise = Promise.resolve();

  return [
    new Date(),
    reparentedDate,
    new Map(),
    reparentedMap,
    new Set(),
    reparentedSet,
    /abc/g,
    reparentedRegExp,
    new ArrayBuffer(4),
    reparentedBuffer,
    new Uint8Array(4),
    reparentedView,
    new DataView(new ArrayBuffer(4)),
    new WeakMap(),
    new WeakSet(),
    promise,
    new Error('boom'),
    strippedError,
    reparentedError,
    taggedErrorOwn,
    taggedErrorProto,
    boxedNumber,
    boxedBoolean,
    boxedString,
  ];
}

test('startExchangeServer rejects exotic built-ins and prototype-stripped Errors for options, config, and listen', async () => {
  for (const exotic of makeExoticInstances()) {
    await assert.rejects(
      () => startExchangeServer(dummyConfig, exotic),
      /options must be an object/
    );
    await assert.rejects(
      () => startExchangeServer(exotic, {}),
      /config must be an object/
    );
    await assert.rejects(
      () => startExchangeServer({ listen: exotic }, {}),
      /listen config must be an object/
    );
  }
});

test('startExchangeServer ignores inherited prototype properties on options and config', async () => {
  const inheritedOptions = Object.create({
    now: 'not-a-function',
    homeDir: '   ',
    truncateAfter: -1,
  });
  await assert.rejects(
    () => startExchangeServer(dummyConfig, inheritedOptions),
    /V5 exchange identity config is malformed/
  );

  const inheritedConfig = Object.create({
    listen: { host: '127.0.0.1', port: 0 },
  });
  await assert.rejects(
    () => startExchangeServer(inheritedConfig, {}),
    /listen config must be an object/
  );

  const inheritedListen = Object.create({
    host: '127.0.0.1',
    port: 0,
  });
  await assert.rejects(
    () => startExchangeServer({ listen: inheritedListen }, {}),
    /listen host must be a non-empty string/
  );
});

test('startExchangeServer snapshots options and listen config in a single pass without getter TOCTOU', async () => {
  let nowReads = 0;
  let homeDirReads = 0;
  let truncateReads = 0;
  let hostReads = 0;
  let portReads = 0;

  const getterOptions = {
    get now() {
      nowReads += 1;
      return nowReads === 1 ? () => 1 : 'bad';
    },
    get homeDir() {
      homeDirReads += 1;
      return homeDirReads === 1 ? '/tmp/knolo-home' : '   ';
    },
    get truncateAfter() {
      truncateReads += 1;
      return truncateReads === 1 ? 8 : -1;
    },
  };

  const getterConfig = {
    listen: {
      get host() {
        hostReads += 1;
        return hostReads === 1 ? '127.0.0.1' : '0.0.0.0';
      },
      get port() {
        portReads += 1;
        return portReads === 1 ? 0 : -1;
      },
    },
  };

  await assert.rejects(
    () => startExchangeServer(getterConfig, getterOptions),
    /V5 exchange identity config is malformed/
  );

  assert.equal(nowReads, 1);
  assert.equal(homeDirReads, 1);
  assert.equal(truncateReads, 1);
  assert.equal(hostReads, 1);
  assert.equal(portReads, 1);
});

test('startExchangeServer rejects -0 and out-of-range listen ports', async () => {
  for (const badPort of [-0, -1, 65536, 1.5, Number.NaN, '0']) {
    await assert.rejects(
      () =>
        startExchangeServer({
          listen: { host: '127.0.0.1', port: badPort },
        }),
      /listen port must be an integer/
    );
  }
});
