import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack } from '../dist/index.js';
import { mountPack } from '../dist/node.js';

test('mountPack rejects forged Uint8Array/ArrayBuffer prototypes, throwing Proxies, and reads intrinsic TypedArray byteOffset without Symbol.iterator', async () => {
  const packBytes = await buildPack([{ id: 'd1', text: 'knolo pack node intrinsic test' }]);

  const forgedU8 = Object.create(Uint8Array.prototype);
  await assert.rejects(
    () => mountPack({ src: forgedU8 }),
    (err) => err instanceof TypeError && /must be a string, Uint8Array, or ArrayBuffer/i.test(err.message)
  );

  const forgedAb = Object.create(ArrayBuffer.prototype);
  await assert.rejects(
    () => mountPack({ src: forgedAb }),
    (err) => err instanceof TypeError && /must be a string, Uint8Array, or ArrayBuffer/i.test(err.message)
  );

  const throwingProxy = new Proxy(
    {},
    {
      getPrototypeOf() {
        throw new Error('boom');
      },
    }
  );
  await assert.rejects(
    () => mountPack(throwingProxy),
    (err) => err instanceof TypeError && /plain object/i.test(err.message)
  );

  const padded = new Uint8Array(packBytes.byteLength + 16);
  padded.fill(0x42);
  padded.set(packBytes, 8);
  let iterCalled = false;

  class SpoofedPackUint8Array extends Uint8Array {
    get buffer() {
      return new ArrayBuffer(0);
    }
    get byteOffset() {
      return 0;
    }
    get byteLength() {
      return 4;
    }
    *[Symbol.iterator]() {
      iterCalled = true;
      yield 0;
    }
  }

  const spoofed = new SpoofedPackUint8Array(
    padded.buffer,
    8,
    packBytes.byteLength
  );
  const mounted = await mountPack({ src: spoofed });
  assert.equal(iterCalled, false);
  assert.ok(mounted);
});
