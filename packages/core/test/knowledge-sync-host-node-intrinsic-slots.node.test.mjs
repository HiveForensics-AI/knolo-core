import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { InMemoryKnowledgeSyncHostAdapterV5 } from '../dist/node.js';

test('InMemoryKnowledgeSyncHostAdapterV5.requestImage rejects forged/detached Uint8Array, copies via internal slots, and accepts cross-realm bytes', async () => {
  const received = [];
  const adapter = new InMemoryKnowledgeSyncHostAdapterV5([
    {
      peerId: 'peer-1',
      handler: (bytes) => {
        received.push(bytes);
        return {
          responseBytes: new Uint8Array(),
          imageBytes: new Uint8Array(),
        };
      },
    },
  ]);

  // Forged Uint8Array prototype must fail closed.
  const forged = Object.create(Uint8Array.prototype);
  assert.equal(forged instanceof Uint8Array, true);
  await assert.rejects(
    () => adapter.requestImage({ peerId: 'peer-1' }, forged),
    /requestBytes|Uint8Array/i
  );

  // Detached Uint8Array must fail closed.
  const ab = new ArrayBuffer(4);
  const detached = new Uint8Array(ab);
  detached.set([1, 2, 3, 4]);
  structuredClone(ab, { transfer: [ab] });
  await assert.rejects(
    () => adapter.requestImage({ peerId: 'peer-1' }, detached),
    /requestBytes|Uint8Array/i
  );

  // Inherited peerId from prototype must fail closed.
  const inheritedPeer = Object.create({ peerId: 'peer-1' });
  await assert.rejects(
    () => adapter.requestImage(inheritedPeer, Uint8Array.from([1])),
    /peer is invalid/i
  );

  // Cross-realm Uint8Array must be accepted and copied cleanly.
  const crossBytes = vm.runInNewContext('Uint8Array.from([7, 8, 9])');
  assert.equal(crossBytes instanceof Uint8Array, false);
  await adapter.requestImage({ peerId: 'peer-1' }, crossBytes);
  assert.equal(received.length, 1);
  assert.deepEqual([...received[0]], [7, 8, 9]);

  // Shadowed buffer/byteLength/slice/Symbol.iterator on a real Uint8Array must not break or hijack copying.
  const shadowed = Uint8Array.from([10, 11, 12]);
  let sliceCalls = 0;
  Object.defineProperty(shadowed, 'slice', {
    value() {
      sliceCalls += 1;
      return new Uint8Array(0);
    },
  });
  Object.defineProperty(shadowed, 'buffer', {
    get() {
      return new ArrayBuffer(0);
    },
  });
  await adapter.requestImage({ peerId: 'peer-1' }, shadowed);
  assert.equal(sliceCalls, 0);
  assert.deepEqual([...received[1]], [10, 11, 12]);
});
