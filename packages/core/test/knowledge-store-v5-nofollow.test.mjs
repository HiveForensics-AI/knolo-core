import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { DurableKnowledgeImageStoreV5 } from '../dist/node.js';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeImage(text = 'alpha') {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode(text),
        meta: {},
      },
    ],
  });
}

test('DurableKnowledgeImageStoreV5 refuses live/dangling symlinks and oversized store files cleanly', (t) => {
  const dir = makeTempDir('knolo-img-nofollow-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const realPath = join(dir, 'real-image.v5');
  const seed = DurableKnowledgeImageStoreV5.open(realPath, makeImage());
  seed.close();
  const saved = readFileSync(realPath);

  const linkPath = join(dir, 'link-image.v5');
  symlinkSync(realPath, linkPath);
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(linkPath),
    /regular file/i
  );
  assert.equal(existsSync(`${linkPath}.lock`), false);
  assert.deepEqual(readFileSync(realPath), saved);

  const danglingPath = join(dir, 'dangling-image.v5');
  symlinkSync(join(dir, 'missing-image.v5'), danglingPath);
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(danglingPath, makeImage()),
    /regular file/i
  );
  assert.equal(existsSync(`${danglingPath}.lock`), false);
  assert.equal(existsSync(join(dir, 'missing-image.v5')), false);

  assert.throws(() => DurableKnowledgeImageStoreV5.open(dir), /regular file/i);
  assert.equal(existsSync(`${dir}.lock`), false);
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(`${dir}/..`),
    /directory path/i
  );
  assert.throws(
    () => DurableKnowledgeImageStoreV5.open(tmpdir()),
    /regular file/i
  );

  const bigPath = join(dir, 'oversized-image.v5');
  writeFileSync(bigPath, '');
  truncateSync(bigPath, 64 * 1024 * 1024 + 1);
  assert.throws(() => DurableKnowledgeImageStoreV5.open(bigPath), /exceeds/i);
  assert.equal(existsSync(`${bigPath}.lock`), false);
});

test('DurableKnowledgeImageStoreV5 rejects prototype-stripped exotics, revoked Proxies, and throwing getters as options or initial wrappers', async (t) => {
  const dir = makeTempDir('knolo-img-brands-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  let unhandled = 0;
  const onUnhandled = () => {
    unhandled += 1;
  };
  process.on('unhandledRejection', onUnhandled);
  try {
    const img = makeImage();
    const rejected = Promise.reject(new Error('probe'));
    rejected.catch(() => {});
    const xrRejected = vm.runInNewContext(
      'const p = Promise.reject(new Error("xr")); p.catch(() => {}); Object.setPrototypeOf(p, null); p'
    );
    const revoked = Proxy.revocable({}, {});
    revoked.revoke();

    const makeStripped = (fields = {}) => [
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), null),
        fields
      ),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        fields
      ),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), fields),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), Object.prototype),
        fields
      ),
      Object.assign(Object.setPrototypeOf(new Error('e'), null), fields),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), fields),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        fields
      ),
      Object.assign(Object.setPrototypeOf(rejected, null), fields),
      Object.assign(xrRejected, fields),
      Object.assign(Object.setPrototypeOf(new Date(), null), fields),
      Object.assign(Object.setPrototypeOf(new Map(), null), fields),
    ];

    const optPath = join(dir, 'opts.v5');
    for (const badOpt of [...makeStripped(), revoked.proxy]) {
      assert.throws(
        () => DurableKnowledgeImageStoreV5.open(optPath, img, badOpt),
        /plain object/i
      );
      assert.equal(existsSync(`${optPath}.lock`), false);
    }

    const throwingOpt = {};
    Object.defineProperty(throwingOpt, 'lease', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(optPath, img, throwingOpt),
      /plain object/i
    );
    assert.equal(existsSync(`${optPath}.lock`), false);

    const initPath = join(dir, 'init.v5');
    const rab = new ArrayBuffer(16, { maxByteLength: 64 });
    const shrunkOob = new Uint8Array(rab, 8, 4);
    rab.resize(4);
    for (const badInit of [
      ...makeStripped({ bytes: img.bytes }),
      revoked.proxy,
      shrunkOob,
      { bytes: shrunkOob },
    ]) {
      assert.throws(
        () => DurableKnowledgeImageStoreV5.open(initPath, badInit),
        /initial image|valid image/i
      );
      assert.equal(existsSync(`${initPath}.lock`), false);
    }

    const throwingInit = {};
    Object.defineProperty(throwingInit, 'bytes', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(
      () => DurableKnowledgeImageStoreV5.open(initPath, throwingInit),
      /initial image|valid image/i
    );
    assert.equal(existsSync(`${initPath}.lock`), false);

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
