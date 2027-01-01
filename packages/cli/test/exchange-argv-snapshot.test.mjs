import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { runExchangeCli } from '../bin/exchange.mjs';

test('runExchangeCli rejects revoked Proxies and invalid Proxy lengths cleanly', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable(['discover', 'alice'], {});
  revoke();

  await assert.rejects(
    () => runExchangeCli(revoked),
    /Exchange arguments must be an array of strings\./
  );

  const negZeroLength = new Proxy(['discover', 'alice'], {
    get(target, prop, receiver) {
      if (prop === 'length') return -0;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runExchangeCli(negZeroLength),
    /Exchange arguments must be an array of strings\./
  );

  const throwingLength = new Proxy(['discover', 'alice'], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('length boom');
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runExchangeCli(throwingLength),
    /Exchange arguments must be an array of strings\./
  );
});

test('runExchangeCli reads each argv element once and rejects throwing getters or mid-loop mutation', async (t) => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        publisher: {
          exchange: [
            {
              url: 'https://peer.example/exchange',
              keyId: 'agent-a-1',
              keyringRoot: `sha256-${'ab'.repeat(32)}`,
            },
          ],
        },
      })
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const registry = `http://127.0.0.1:${server.address().port}`;

  // A getter that alternates types across reads must not bypass string checks.
  let reads = 0;
  const alternating = ['discover', 'alice', '--registry', registry];
  Object.defineProperty(alternating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      reads += 1;
      return reads === 1 ? 'discover' : 123;
    },
  });
  await runExchangeCli(alternating);
  assert.equal(reads, 1);

  const throwingElement = ['discover', 'alice'];
  Object.defineProperty(throwingElement, 0, {
    enumerable: true,
    configurable: true,
    get() {
      throw new Error('element boom');
    },
  });
  await assert.rejects(
    () => runExchangeCli(throwingElement),
    /Exchange arguments must be strings\./
  );

  const mutating = ['discover', 'alice'];
  Object.defineProperty(mutating, 0, {
    enumerable: true,
    configurable: true,
    get() {
      mutating.push('extra');
      return 'discover';
    },
  });
  await assert.rejects(
    () => runExchangeCli(mutating),
    /Exchange arguments must be strings\./
  );
});
