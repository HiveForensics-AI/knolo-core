import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createBoundedExcerpt,
  parseExcerpt,
  verifyBoundedExcerpt,
} from '../dist/composition/excerpt.js';

const EXCERPT_MODULE_URL = new URL(
  '../dist/composition/excerpt.js',
  import.meta.url
).href;

function makeImage(text = 'excerpt hardening body') {
  return createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode(text),
        meta: { source: 'doc.md' },
      },
    ],
  });
}

function withOwnTag(obj, tag = 'Map') {
  const copy = Object.assign({}, obj);
  Object.defineProperty(copy, Symbol.toStringTag, {
    value: tag,
    configurable: true,
  });
  return copy;
}

function withThrowingTag(obj) {
  const copy = Object.assign({}, obj);
  Object.defineProperty(copy, Symbol.toStringTag, {
    configurable: true,
    get() {
      throw new Error('Symbol.toStringTag getter must not run');
    },
  });
  return copy;
}

function reparentedError(fields, spoofObjectTag = false) {
  const err = new Error('boom');
  Object.setPrototypeOf(err, Object.prototype);
  Object.assign(err, fields);
  if (spoofObjectTag) {
    Object.defineProperty(err, Symbol.toStringTag, {
      value: 'Object',
      configurable: true,
    });
  }
  return err;
}

test('excerpt validators reject own Symbol.toStringTag without invoking tag getters', () => {
  const image = makeImage('tag test');
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  // parseExcerpt rejects own Symbol.toStringTag on root, parent, and objects[i]
  for (const candidate of [
    withOwnTag(excerpt),
    withThrowingTag(excerpt),
    { ...excerpt, parent: withOwnTag(excerpt.parent) },
    { ...excerpt, parent: withThrowingTag(excerpt.parent) },
    { ...excerpt, objects: [withOwnTag(excerpt.objects[0])] },
    { ...excerpt, objects: [withThrowingTag(excerpt.objects[0])] },
  ]) {
    assert.throws(
      () => parseExcerpt(candidate),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
  }

  // createBoundedExcerpt rejects own Symbol.toStringTag on input and mounted image
  for (const candidate of [
    withOwnTag({ image, objectIds: [image.objects[0].id] }),
    withThrowingTag({ image, objectIds: [image.objects[0].id] }),
    { image: withOwnTag(image), objectIds: [image.objects[0].id] },
    {
      image: { ...image, commit: withOwnTag(image.commit) },
      objectIds: [image.objects[0].id],
    },
    {
      image: {
        ...image,
        objects: [withOwnTag(image.objects[0])],
      },
      objectIds: [image.objects[0].id],
    },
  ]) {
    assert.throws(
      () => createBoundedExcerpt(candidate),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
  }

  // verifyBoundedExcerpt rejects own Symbol.toStringTag on options and mounted image
  for (const opts of [
    withOwnTag({ image }),
    withThrowingTag({ image }),
    { image: withOwnTag(image) },
    { image: withThrowingTag(image) },
    { image: { ...image, commit: withOwnTag(image.commit) } },
    { image: { ...image, objects: [withOwnTag(image.objects[0])] } },
  ]) {
    const verdict = verifyBoundedExcerpt(excerpt, opts);
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'EXCERPT_INVALID');
  }

  // Null-prototype and cross-realm plain objects remain valid
  const nullProtoExcerpt = Object.assign(Object.create(null), excerpt, {
    parent: Object.assign(Object.create(null), excerpt.parent),
    objects: [Object.assign(Object.create(null), excerpt.objects[0])],
  });
  assert.equal(parseExcerpt(nullProtoExcerpt).excerptRoot, excerpt.excerptRoot);

  const realmOpts = vm.runInNewContext('({ image })', { image });
  assert.equal(verifyBoundedExcerpt(excerpt, realmOpts).ok, true);
});

test('reparented Errors are rejected including under Node 20/22 without Error.isError', () => {
  const image = makeImage('error brand test');
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  // Same-process check
  for (const spoof of [false, true]) {
    assert.throws(
      () => parseExcerpt(reparentedError(excerpt, spoof)),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
    assert.throws(
      () =>
        createBoundedExcerpt(
          reparentedError({ image, objectIds: [image.objects[0].id] }, spoof)
        ),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
    const verdict = verifyBoundedExcerpt(
      excerpt,
      reparentedError({ image }, spoof)
    );
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'EXCERPT_INVALID');
  }

  // Subprocess simulation: delete Error.isError BEFORE importing excerpt module (Node 20/22)
  const script = `
    import assert from 'node:assert/strict';
    delete Error.isError;
    const { createKnowledgeImageV5 } = await import(${JSON.stringify(
      new URL('../dist/index.js', import.meta.url).href
    )});
    const { createBoundedExcerpt, parseExcerpt, verifyBoundedExcerpt } = await import(${JSON.stringify(
      EXCERPT_MODULE_URL
    )});
    const image = createKnowledgeImageV5({
      objects: [{ kind: 'chunk', bytes: new TextEncoder().encode('n20'), meta: { source: 'n20.md' } }],
    });
    const { excerpt } = createBoundedExcerpt({ image, objectIds: [image.objects[0].id] });
    for (const spoof of [false, true]) {
      const makeErr = (fields) => {
        const e = new Error('boom');
        Object.setPrototypeOf(e, Object.prototype);
        Object.assign(e, fields);
        if (spoof) Object.defineProperty(e, Symbol.toStringTag, { value: 'Object', configurable: true });
        return e;
      };
      assert.throws(() => parseExcerpt(makeErr(excerpt)), (err) => err.code === 'EXCERPT_INVALID');
      const v = verifyBoundedExcerpt(excerpt, makeErr({ image }));
      assert.equal(v.ok, false);
      assert.equal(v.code, 'EXCERPT_INVALID');
    }
    assert.equal(verifyBoundedExcerpt(excerpt, { image }).ok, true);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'pipe',
  });
});

test('verifyBoundedExcerpt reads options.image and options.imageBytes at most once', () => {
  const imageA = makeImage('alpha');
  const imageB = makeImage('beta');
  const { excerpt } = createBoundedExcerpt({
    image: imageA,
    objectIds: [imageA.objects[0].id],
  });

  // options.image getter: read 1 returns imageA, read 2 would return imageB / undefined
  let imageReads = 0;
  const imageOpts = {};
  Object.defineProperty(imageOpts, 'image', {
    enumerable: true,
    get() {
      imageReads += 1;
      return imageReads === 1 ? imageA : imageB;
    },
  });
  const resImage = verifyBoundedExcerpt(excerpt, imageOpts);
  assert.equal(resImage.ok, true);
  assert.equal(imageReads, 1);

  // options.imageBytes getter: read 1 returns imageA.bytes, read 2 would return imageB.bytes
  let bytesReads = 0;
  const bytesOpts = {};
  Object.defineProperty(bytesOpts, 'imageBytes', {
    enumerable: true,
    get() {
      bytesReads += 1;
      return bytesReads === 1 ? imageA.bytes : imageB.bytes;
    },
  });
  const resBytes = verifyBoundedExcerpt(excerpt, bytesOpts);
  assert.equal(resBytes.ok, true);
  assert.equal(bytesReads, 1);

  // options.image getter returning undefined on read 1 and imageA on read 2 stays missing
  let missingReads = 0;
  const missingOpts = {};
  Object.defineProperty(missingOpts, 'image', {
    enumerable: true,
    get() {
      missingReads += 1;
      return missingReads === 1 ? undefined : imageA;
    },
  });
  const resMissing = verifyBoundedExcerpt(excerpt, missingOpts);
  assert.equal(resMissing.ok, false);
  assert.equal(resMissing.code, 'EXCERPT_PARENT_MISSING');
  assert.equal(missingReads, 1);
});

test('createBoundedExcerpt snapshots objectIds.length once', () => {
  const image = makeImage('length snapshot');
  const id = image.objects[0].id;
  let lengthReads = 0;
  const proxiedIds = new Proxy([id], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lengthReads += 1;
        return lengthReads === 1 ? 1 : 2;
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  const created = createBoundedExcerpt({ image, objectIds: proxiedIds });
  assert.equal(created.excerpt.objects.length, 1);
  assert.equal(created.excerpt.objects[0].id, id);
  assert.equal(lengthReads, 1);
});

test('excerpt image byte mounting uses isolated intrinsic Uint8Array snapshots', () => {
  const image = makeImage('bytes isolation');
  const { excerpt } = createBoundedExcerpt({
    image,
    objectIds: [image.objects[0].id],
  });

  // Subarray with spoofed own buffer/byteOffset/byteLength still mounts real bytes
  const padded = new Uint8Array(image.bytes.length + 12);
  padded.set(image.bytes, 5);
  const sub = padded.subarray(5, 5 + image.bytes.length);
  const bogus = new Uint8Array(4);
  Object.defineProperty(sub, 'buffer', { get: () => bogus.buffer });
  Object.defineProperty(sub, 'byteOffset', { get: () => 0 });
  Object.defineProperty(sub, 'byteLength', { get: () => 4 });
  assert.equal(verifyBoundedExcerpt(excerpt, { imageBytes: sub }).ok, true);
  assert.equal(
    createBoundedExcerpt({ image: sub, objectIds: [image.objects[0].id] })
      .excerptRoot,
    excerpt.excerptRoot
  );

  // Node Buffer slice works cleanly
  const buf = Buffer.from(image.bytes);
  assert.equal(verifyBoundedExcerpt(excerpt, { imageBytes: buf }).ok, true);

  // SharedArrayBuffer-backed Uint8Array works cleanly
  if (typeof SharedArrayBuffer === 'function') {
    const sab = new SharedArrayBuffer(image.bytes.length);
    const sabView = new Uint8Array(sab);
    sabView.set(image.bytes);
    assert.equal(
      verifyBoundedExcerpt(excerpt, { imageBytes: sabView }).ok,
      true
    );
  }

  // Non-Uint8Array views fail closed with EXCERPT_INVALID
  for (const view of [
    new Int8Array(image.bytes.buffer.slice(0)),
    new DataView(image.bytes.buffer.slice(0)),
  ]) {
    assert.throws(
      () =>
        createBoundedExcerpt({
          image: view,
          objectIds: [image.objects[0].id],
        }),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
    const v = verifyBoundedExcerpt(excerpt, { imageBytes: view });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'EXCERPT_INVALID');
  }

  // Detached ArrayBuffer view fails closed with EXCERPT_INVALID
  const detachable = new ArrayBuffer(image.bytes.length);
  const detachedView = new Uint8Array(detachable);
  detachedView.set(image.bytes);
  if (typeof detachable.transfer === 'function') {
    detachable.transfer();
    assert.throws(
      () =>
        createBoundedExcerpt({
          image: detachedView,
          objectIds: [image.objects[0].id],
        }),
      (err) => err.name === 'CompositionError' && err.code === 'EXCERPT_INVALID'
    );
    const v = verifyBoundedExcerpt(excerpt, { imageBytes: detachedView });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'EXCERPT_INVALID');
  }
});
