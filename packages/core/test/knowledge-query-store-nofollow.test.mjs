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
import {
  DurableKnowledgeQueryHistoryStoreV5,
  DurableKnowledgeQueryIndexStoreV5,
} from '../dist/node.js';

function makeTempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix));
}

function makeImage(text = 'query-doc') {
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

test('DurableKnowledgeQueryIndexStoreV5 and DurableKnowledgeQueryHistoryStoreV5 refuse live/dangling symlinks and oversized files cleanly', (t) => {
  const dir = makeTempDir('knolo-query-nofollow-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const img = makeImage();

  const realIdx = join(dir, 'real-index.v5');
  const seedIdx = DurableKnowledgeQueryIndexStoreV5.open(realIdx, img.bytes);
  seedIdx.close();
  const savedIdx = readFileSync(realIdx);

  const linkIdx = join(dir, 'link-index.v5');
  symlinkSync(realIdx, linkIdx);
  assert.throws(
    () => DurableKnowledgeQueryIndexStoreV5.open(linkIdx, img.bytes),
    /regular file/i
  );
  assert.equal(existsSync(`${linkIdx}.lock`), false);
  assert.deepEqual(readFileSync(realIdx), savedIdx);

  const danglingIdx = join(dir, 'dangling-index.v5');
  symlinkSync(join(dir, 'missing-index.v5'), danglingIdx);
  assert.throws(
    () => DurableKnowledgeQueryIndexStoreV5.open(danglingIdx, img.bytes),
    /regular file/i
  );
  assert.equal(existsSync(`${danglingIdx}.lock`), false);

  const realHist = join(dir, 'real-history.v5');
  const seedHist = DurableKnowledgeQueryHistoryStoreV5.open(realHist);
  seedHist.close();

  const linkHist = join(dir, 'link-history.v5');
  symlinkSync(realHist, linkHist);
  assert.throws(
    () => DurableKnowledgeQueryHistoryStoreV5.open(linkHist),
    /regular file/i
  );
  assert.equal(existsSync(`${linkHist}.lock`), false);

  const bigIdx = join(dir, 'oversized-index.v5');
  writeFileSync(bigIdx, '');
  truncateSync(bigIdx, 64 * 1024 * 1024 + 1);
  assert.throws(
    () => DurableKnowledgeQueryIndexStoreV5.open(bigIdx, img.bytes),
    /exceeds/i
  );
  assert.equal(existsSync(`${bigIdx}.lock`), false);

  const bigHist = join(dir, 'oversized-history.v5');
  writeFileSync(bigHist, '');
  truncateSync(bigHist, 64 * 1024 * 1024 + 1);
  assert.throws(
    () => DurableKnowledgeQueryHistoryStoreV5.open(bigHist),
    /exceeds/i
  );
  assert.equal(existsSync(`${bigHist}.lock`), false);

  for (const badDir of [dir, `${dir}/`, `${dir}/.`, `${dir}/..`]) {
    assert.throws(
      () => DurableKnowledgeQueryIndexStoreV5.open(badDir, img.bytes),
      /directory path/i
    );
    assert.throws(
      () => DurableKnowledgeQueryHistoryStoreV5.open(badDir),
      /directory path/i
    );
  }
  assert.equal(existsSync(`${dir}.lock`), false);
});

test('DurableKnowledgeQueryIndexStoreV5 rejects prototype-stripped URL/URLSearchParams/WeakRef/FinalizationRegistry/Promise/DOMException wrappers and revoked Proxies', async (t) => {
  const dir = makeTempDir('knolo-query-brands-');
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

    const badWrappers = [
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        { bytes: img.bytes }
      ),
      Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), Object.prototype),
        { bytes: img.bytes }
      ),
      Object.assign(Object.setPrototypeOf(new URLSearchParams('a=1'), null), {
        bytes: img.bytes,
      }),
      Object.assign(
        Object.setPrototypeOf(new URLSearchParams('a=1'), Object.prototype),
        { bytes: img.bytes }
      ),
      Object.assign(Object.setPrototypeOf(new DOMException('d'), null), {
        bytes: img.bytes,
      }),
      Object.assign(
        Object.setPrototypeOf(new DOMException('d'), Object.prototype),
        { bytes: img.bytes }
      ),
      Object.defineProperty(
        Object.assign(Object.setPrototypeOf(new DOMException('d'), null), {
          bytes: img.bytes,
        }),
        Symbol.toStringTag,
        { value: 'Object', configurable: true }
      ),
      Object.assign(Object.setPrototypeOf(new Error('e'), null), {
        bytes: img.bytes,
      }),
      Object.assign(Object.setPrototypeOf(new WeakRef({}), null), {
        bytes: img.bytes,
      }),
      Object.assign(
        Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
        { bytes: img.bytes }
      ),
      Object.assign(Object.setPrototypeOf(rejected, null), {
        bytes: img.bytes,
      }),
      Object.assign(xrRejected, { bytes: img.bytes }),
      revoked.proxy,
    ];

    const storePath = join(dir, 'index-brand.v5');
    for (const bad of badWrappers) {
      assert.throws(() =>
        DurableKnowledgeQueryIndexStoreV5.open(storePath, bad)
      );
      assert.equal(existsSync(`${storePath}.lock`), false);
    }

    const throwingWrapper = {};
    Object.defineProperty(throwingWrapper, 'bytes', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    assert.throws(() =>
      DurableKnowledgeQueryIndexStoreV5.open(storePath, throwingWrapper)
    );
    assert.equal(existsSync(`${storePath}.lock`), false);

    // Valid open + refresh rejecting stripped URL wrapper
    const openStore = DurableKnowledgeQueryIndexStoreV5.open(
      storePath,
      img.bytes
    );
    try {
      const strippedRefresh = Object.assign(
        Object.setPrototypeOf(new URL('https://example.com'), null),
        { bytes: makeImage('doc-2').bytes }
      );
      assert.throws(() => openStore.refresh(strippedRefresh));
    } finally {
      openStore.close();
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(unhandled, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
