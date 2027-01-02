import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { startKnoloMcpCli } from '../dist/cli.js';

const isQueryInvalid = (pattern) => (err) =>
  err instanceof KnoloPluginError &&
  err.code === 'QUERY_INVALID' &&
  pattern.test(err.message);

test('startKnoloMcpCli rejects revoked Proxy argv and env with QUERY_INVALID', async () => {
  const revokedArgv = Proxy.revocable([], {});
  revokedArgv.revoke();
  await assert.rejects(
    () => startKnoloMcpCli(revokedArgv.proxy, {}),
    isQueryInvalid(/argv/i)
  );

  const revokedEnv = Proxy.revocable({}, {});
  revokedEnv.revoke();
  await assert.rejects(
    () => startKnoloMcpCli([], revokedEnv.proxy),
    isQueryInvalid(/environment/i)
  );
});

test('startKnoloMcpCli rejects throwing Proxy traps on argv and env with QUERY_INVALID', async () => {
  const throwingLength = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        throw new Error('length trap exploded');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => startKnoloMcpCli(throwingLength, {}),
    isQueryInvalid(/argv/i)
  );

  const throwingElement = new Proxy(['--config', path.resolve('a.json')], {
    getOwnPropertyDescriptor(target, prop) {
      if (prop === '0') {
        throw new Error('descriptor trap exploded');
      }
      return Reflect.getOwnPropertyDescriptor(target, prop);
    },
  });
  await assert.rejects(
    () => startKnoloMcpCli(throwingElement, {}),
    isQueryInvalid(/argv/i)
  );

  const throwingConfigValue = new Proxy(['--config', path.resolve('a.json')], {
    get(target, prop, receiver) {
      if (prop === '1') {
        throw new Error('value trap exploded');
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => startKnoloMcpCli(throwingConfigValue, {}),
    isQueryInvalid(/argv/i)
  );

  const throwingEnv = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new Error('env trap exploded');
      },
    }
  );
  await assert.rejects(
    () => startKnoloMcpCli([], throwingEnv),
    isQueryInvalid(/environment/i)
  );

  const throwingEnvGetter = {};
  Object.defineProperty(throwingEnvGetter, 'KNOLO_MCP_CONFIG', {
    enumerable: true,
    get() {
      throw new Error('env getter exploded');
    },
  });
  await assert.rejects(
    () => startKnoloMcpCli([], throwingEnvGetter),
    isQueryInvalid(/environment/i)
  );
});

test('startKnoloMcpCli reads each argv entry once before passing to configPathFromArgs', async () => {
  let reads = 0;
  const absMissing = path.resolve('nonexistent-knolo-mcp-single-read.json');
  const mutatingArgv = ['--config'];
  Object.defineProperty(mutatingArgv, 1, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? absMissing : 'relative-second-read.json';
    },
  });

  await assert.rejects(
    () => startKnoloMcpCli(mutatingArgv, {}),
    (err) => err instanceof KnoloPluginError && err.code === 'IMAGE_UNAVAILABLE'
  );
  assert.equal(reads, 1, 'config argument must be read exactly once');
});
