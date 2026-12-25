import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { decodeSkillArchive, encodeSkillArchive } from '../bin/skill.mjs';

function detachBuffer(bytes) {
  const ab = Uint8Array.from(bytes).buffer;
  const view = new Uint8Array(ab);
  structuredClone(ab, { transfer: [ab] });
  return { ab, view };
}

test('encodeSkillArchive and decodeSkillArchive reject detached buffers, non-byte typed arrays, and spoofed views', () => {
  const validPack = {
    manifestBytes: Buffer.from('{"format":"knolo-skill-pack-v1"}'),
    skillBytes: Buffer.from('# skill\n'),
    policyBytes: Buffer.from('{"version":1}'),
    imageBytes: Buffer.from('img-bytes'),
  };
  const validArchive = encodeSkillArchive(validPack);

  const { ab: detachedAb, view: detachedView } = detachBuffer(validArchive);
  const detachedBufAb = Uint8Array.from(validArchive).buffer;
  const detachedBuf = Buffer.from(detachedBufAb);
  structuredClone(detachedBufAb, { transfer: [detachedBufAb] });
  const detachedZeroAb = new ArrayBuffer(0);
  const detachedZeroView = new Uint8Array(detachedZeroAb);
  structuredClone(detachedZeroAb, { transfer: [detachedZeroAb] });

  for (const badArchive of [
    detachedAb,
    detachedView,
    detachedBuf,
    detachedZeroAb,
    detachedZeroView,
    new Uint16Array([0x6e6b, 0x6c6f]),
    new Int32Array([1, 2, 3]),
    new Uint8ClampedArray(validArchive),
    new DataView(
      validArchive.buffer,
      validArchive.byteOffset,
      validArchive.byteLength
    ),
    validArchive.toString('utf8'),
    Array.from(validArchive),
    new Proxy(validArchive, {}),
    Object.defineProperty(
      {
        buffer: validArchive.buffer,
        byteOffset: validArchive.byteOffset,
        byteLength: validArchive.byteLength,
      },
      Symbol.toStringTag,
      { value: 'Uint8Array' }
    ),
    null,
    undefined,
  ]) {
    assert.throws(
      () => decodeSkillArchive(badArchive),
      (err) =>
        err instanceof TypeError &&
        /non-detached Uint8Array or ArrayBuffer/.test(err.message)
    );
  }

  for (const field of [
    'manifestBytes',
    'skillBytes',
    'policyBytes',
    'imageBytes',
  ]) {
    const { ab, view } = detachBuffer(validPack[field]);
    for (const badValue of [
      ab,
      view,
      new Uint16Array([0x6e6b]),
      new DataView(new ArrayBuffer(4)),
      'not-bytes',
      [1, 2, 3],
      new Proxy(validPack[field], {}),
    ]) {
      assert.throws(
        () => encodeSkillArchive({ ...validPack, [field]: badValue }),
        (err) =>
          err instanceof TypeError &&
          /non-detached Uint8Array or ArrayBuffer/.test(err.message)
      );
    }
  }

  assert.throws(
    () => encodeSkillArchive({ ...validPack, imageBytes: false }),
    TypeError
  );
  assert.throws(
    () => encodeSkillArchive({ ...validPack, imageBytes: '' }),
    TypeError
  );
  assert.throws(() => encodeSkillArchive(null), TypeError);
  const { proxy: revokedPack, revoke: revokePack } = Proxy.revocable(validPack, {});
  revokePack();
  assert.throws(
    () => encodeSkillArchive(revokedPack),
    (err) => err instanceof TypeError && /SKILL_PIN: skill pack must be an object/.test(err.message)
  );
  assert.throws(() => encodeSkillArchive([]), TypeError);
});

test('encodeSkillArchive and decodeSkillArchive accept cross-realm Uint8Array, ArrayBuffer, and sliced subarrays', () => {
  const manifest = Buffer.from('{"format":"knolo-skill-pack-v1"}');
  const skill = Buffer.from('# skill\n');
  const policy = Buffer.from('{"version":1}');
  const image = Buffer.from('img-bytes');

  const padded = Buffer.concat([
    Buffer.from('XXXX'),
    image,
    Buffer.from('YYYY'),
  ]);
  const slicedImage = new Uint8Array(
    padded.buffer,
    padded.byteOffset + 4,
    image.length
  );

  const crossRealmManifest = vm.runInNewContext('new Uint8Array(src)', {
    src: manifest,
  });
  const crossRealmPolicy = vm.runInNewContext('new Uint8Array(src).buffer', {
    src: policy,
  });

  // Own Symbol.toStringTag override on an authentic Uint8Array still preserves its internal slot.
  const retaggedSkill = new Uint8Array(skill);
  Object.defineProperty(retaggedSkill, Symbol.toStringTag, {
    value: 'SpoofedTag',
  });

  const archive = encodeSkillArchive({
    manifestBytes: crossRealmManifest,
    skillBytes: retaggedSkill,
    policyBytes: crossRealmPolicy,
    imageBytes: slicedImage,
  });

  const crossRealmArchive = vm.runInNewContext('new Uint8Array(src)', {
    src: archive,
  });
  const decoded = decodeSkillArchive(crossRealmArchive);
  assert.deepEqual(Buffer.from(decoded.manifestBytes), manifest);
  assert.deepEqual(Buffer.from(decoded.skillBytes), skill);
  assert.deepEqual(Buffer.from(decoded.policyBytes), policy);
  assert.deepEqual(Buffer.from(decoded.imageBytes), image);

  const decodedFromAb = decodeSkillArchive(crossRealmArchive.buffer);
  assert.deepEqual(Buffer.from(decodedFromAb.imageBytes), image);
});
