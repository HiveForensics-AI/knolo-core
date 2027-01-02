import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {
  appendPatch,
  buildPack,
  createPatchPack,
  deserializePatchPack,
  mountPack,
  serializePatchPack,
} from '../dist/index.js';

test('patch_pack uses intrinsic SharedArrayBuffer slots and rejects prototype-stripped exotic built-ins', async () => {
  const bytes = await buildPack(
    [{ id: 'd1', text: 'hello world', heading: 'Intro', namespace: 'default' }],
    { deterministic: true }
  );
  const base = await mountPack({ src: bytes });
  const pack = createPatchPack(base, []);
  const encoded = serializePatchPack(pack);

  // Cross-realm SharedArrayBuffer-backed Uint8Array should deserialize via intrinsic SAB slot
  if (typeof SharedArrayBuffer === 'function') {
    const crossRealmSabView = vm.runInNewContext(
      'const sab = new SharedArrayBuffer(src.byteLength); const view = new Uint8Array(sab); view.set(src); view',
      { src: encoded }
    );
    assert.equal(crossRealmSabView.buffer instanceof SharedArrayBuffer, false);
    assert.deepEqual(deserializePatchPack(crossRealmSabView), pack);
  }

  // Prototype-stripped Date should be rejected as a PatchPack record
  const strippedDate = new Date();
  Object.setPrototypeOf(strippedDate, Object.prototype);
  strippedDate.version = 1;
  strippedDate.baseFingerprint = pack.baseFingerprint;
  strippedDate.ops = [];
  assert.throws(
    () =>
      appendPatch(strippedDate, {
        op: 'remove',
        id: 'd1',
        ts: 1,
        actor: 'alice',
      }),
    /Invalid patch pack/i
  );
});
