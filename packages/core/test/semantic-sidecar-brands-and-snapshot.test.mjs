import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  createPackFingerprint,
  parseSidecar,
  serializeSidecar,
  validateSidecarForPack,
} from '../dist/index.js';

const basePack = {
  meta: { version: 4 },
  docIds: ['doc-1'],
  blocks: ['hello world'],
};

function makeSidecar(overrides = {}) {
  return {
    version: 1,
    packFingerprint: createPackFingerprint(basePack),
    modelId: 'embed-v1',
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-21T00:00:00.000Z',
    blocks: [{ blockId: 0, vector: [0.6, 0.8] }],
    ...overrides,
  };
}

function makeArgumentsObject() {
  return arguments;
}

function withPackFields(target) {
  return Object.assign(target, {
    meta: { version: 4 },
    docIds: ['doc-1'],
    blocks: ['hello world'],
  });
}

function withSidecarFields(target) {
  return Object.assign(target, makeSidecar());
}

test('rejects prototype-stripped built-ins, own Symbol.toStringTag, and revoked proxies', () => {
  const errorNullProto = Object.setPrototypeOf(
    withPackFields(new Error('boom')),
    null
  );
  const errorObjProto = Object.setPrototypeOf(
    withPackFields(new Error('boom')),
    Object.prototype
  );
  const mapNullProto = Object.setPrototypeOf(withPackFields(new Map()), null);
  const setObjProto = Object.setPrototypeOf(
    withPackFields(new Set()),
    Object.prototype
  );
  const weakMapNullProto = Object.setPrototypeOf(
    withPackFields(new WeakMap()),
    null
  );
  const weakSetObjProto = Object.setPrototypeOf(
    withPackFields(new WeakSet()),
    Object.prototype
  );
  const promiseNullProto = Object.setPrototypeOf(
    withPackFields(Promise.resolve()),
    null
  );
  const dateObjProto = Object.setPrototypeOf(
    withPackFields(new Date()),
    Object.prototype
  );
  const regExpNullProto = Object.setPrototypeOf(withPackFields(/abc/), null);
  const arrayBufferNullProto = Object.setPrototypeOf(
    withPackFields(new ArrayBuffer(8)),
    null
  );
  const dataViewObjProto = Object.setPrototypeOf(
    withPackFields(new DataView(new ArrayBuffer(8))),
    Object.prototype
  );
  const typedArrayNullProto = Object.setPrototypeOf(
    withPackFields(new Uint8Array(4)),
    null
  );
  const bufferNullProto = Object.setPrototypeOf(
    withPackFields(Buffer.from([1, 2, 3, 4])),
    null
  );
  const boxedNumber = Object.setPrototypeOf(
    withPackFields(Object(1)),
    Object.prototype
  );
  const boxedString = Object.setPrototypeOf(
    withPackFields(Object('a')),
    Object.prototype
  );
  const boxedBoolean = Object.setPrototypeOf(
    withPackFields(Object(true)),
    Object.prototype
  );
  const boxedSymbol = Object.setPrototypeOf(
    withPackFields(Object(Symbol('s'))),
    Object.prototype
  );
  const boxedBigInt = Object.setPrototypeOf(
    withPackFields(Object(BigInt(1))),
    Object.prototype
  );
  const argsObj = Object.setPrototypeOf(
    withPackFields(makeArgumentsObject()),
    Object.prototype
  );

  const taggedPack = withPackFields({});
  let tagReads = 0;
  Object.defineProperty(taggedPack, Symbol.toStringTag, {
    get() {
      tagReads += 1;
      throw new Error('Symbol.toStringTag getter must not run');
    },
  });

  const exoticPacks = [
    errorNullProto,
    errorObjProto,
    mapNullProto,
    setObjProto,
    weakMapNullProto,
    weakSetObjProto,
    promiseNullProto,
    dateObjProto,
    regExpNullProto,
    arrayBufferNullProto,
    dataViewObjProto,
    typedArrayNullProto,
    bufferNullProto,
    boxedNumber,
    boxedString,
    boxedBoolean,
    boxedSymbol,
    boxedBigInt,
    argsObj,
    taggedPack,
  ];
  if (typeof SharedArrayBuffer === 'function') {
    exoticPacks.push(
      Object.setPrototypeOf(withPackFields(new SharedArrayBuffer(8)), null)
    );
  }

  for (const bad of exoticPacks) {
    assert.throws(
      () => createPackFingerprint(bad),
      /Invalid pack: expected a plain object\./
    );
  }
  assert.equal(tagReads, 0);

  const taggedSidecar = withSidecarFields({});
  Object.defineProperty(taggedSidecar, Symbol.toStringTag, {
    value: 'Object',
  });
  const mapSidecar = Object.setPrototypeOf(withSidecarFields(new Map()), null);
  for (const badSidecar of [taggedSidecar, mapSidecar]) {
    assert.throws(
      () => serializeSidecar(badSidecar),
      /Invalid semantic sidecar: expected a plain object\./
    );
    assert.throws(
      () =>
        validateSidecarForPack({
          sidecar: badSidecar,
          pack: basePack,
          modelId: 'embed-v1',
        }),
      /Invalid semantic sidecar: expected a plain object\./
    );
  }

  // Revoked proxies fail closed with domain errors, not proxy TypeErrors.
  const revokedObj = Proxy.revocable({}, {});
  revokedObj.revoke();
  assert.throws(
    () => createPackFingerprint(revokedObj.proxy),
    /Invalid pack: expected a plain object\./
  );
  assert.throws(
    () => serializeSidecar(revokedObj.proxy),
    /Invalid semantic sidecar: expected a plain object\./
  );
  assert.throws(
    () => validateSidecarForPack(revokedObj.proxy),
    /Invalid semantic sidecar validation input/
  );

  const revokedArr = Proxy.revocable([], {});
  revokedArr.revoke();
  assert.throws(
    () => createPackFingerprint({ blocks: revokedArr.proxy }),
    /Invalid pack: blocks must be an array\./
  );
  assert.throws(
    () => serializeSidecar(makeSidecar({ blocks: revokedArr.proxy })),
    /Invalid semantic sidecar: blocks must be an array\./
  );
  assert.throws(
    () =>
      serializeSidecar(
        makeSidecar({ blocks: [{ blockId: 0, vector: revokedArr.proxy }] })
      ),
    /Invalid semantic sidecar: vector must be an array matching dimension\./
  );
});

test('Node 20/22 simulation (without Error.isError) rejects prototype-stripped and tag-spoofed Errors', () => {
  const distUrl = pathToFileURL(
    new URL('../dist/index.js', import.meta.url).pathname
  ).href;
  const script = `
    import assert from 'node:assert/strict';
    delete Error.isError;
    const { createPackFingerprint, serializeSidecar, validateSidecarForPack } = await import(${JSON.stringify(distUrl)});
    const pack = { meta: { version: 4 }, docIds: ['doc-1'], blocks: ['hello world'] };
    const fp = createPackFingerprint(pack);
    const errNull = Object.setPrototypeOf(Object.assign(new Error('x'), pack), null);
    const errSpoofedTag = Object.setPrototypeOf(
      Object.defineProperty(Object.assign(new Error('x'), pack), Symbol.toStringTag, { value: 'Object' }),
      null
    );
    const errSidecar = Object.setPrototypeOf(
      Object.assign(new Error('x'), {
        version: 1,
        packFingerprint: fp,
        modelId: 'embed-v1',
        dimension: 2,
        metric: 'cosine',
        createdAt: '2026-12-21T00:00:00.000Z',
        blocks: [{ blockId: 0, vector: [1, 0] }],
      }),
      null
    );
    assert.throws(() => createPackFingerprint(errNull), /Invalid pack: expected a plain object\\./);
    assert.throws(() => createPackFingerprint(errSpoofedTag), /Invalid pack: expected a plain object\\./);
    assert.throws(() => serializeSidecar(errSidecar), /Invalid semantic sidecar: expected a plain object\\./);
    assert.throws(
      () => validateSidecarForPack({ sidecar: errSidecar, pack, modelId: 'embed-v1' }),
      /Invalid semantic sidecar: expected a plain object\\./
    );
    assert.equal(createPackFingerprint(Object.assign(Object.create(null), pack)), fp);
  `;
  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    stdio: 'pipe',
  });
});

test('validateSidecarForPack reads input.sidecar, input.pack, and input.modelId strictly once', () => {
  const validSidecar = makeSidecar();
  const counts = { sidecar: 0, pack: 0, modelId: 0 };
  const input = {
    get sidecar() {
      counts.sidecar += 1;
      return validSidecar;
    },
    get pack() {
      counts.pack += 1;
      return basePack;
    },
    get modelId() {
      counts.modelId += 1;
      return 'embed-v1';
    },
  };
  validateSidecarForPack(input);
  assert.deepEqual(counts, { sidecar: 1, pack: 1, modelId: 1 });

  let mismatchReads = 0;
  const mismatchInput = {
    sidecar: validSidecar,
    pack: basePack,
    get modelId() {
      mismatchReads += 1;
      return mismatchReads === 1 ? 'other-model' : 'spoofed-model';
    },
  };
  assert.throws(
    () => validateSidecarForPack(mismatchInput),
    /query provider is other-model\./
  );
  assert.equal(mismatchReads, 1);
});

test('validateSidecarObject snapshots blocks.length once and rejects dimension above MAX_ARRAY_LENGTH without RangeError', () => {
  const backing = [{ blockId: 0, vector: [1, 0] }];
  let lengthReads = 0;
  const blocksProxy = new Proxy(backing, {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lengthReads += 1;
        return lengthReads === 1 ? 2 : 1;
      }
      return Reflect.get(target, prop, receiver);
    },
    has(target, prop) {
      return Reflect.has(target, prop);
    },
  });
  assert.throws(
    () => serializeSidecar(makeSidecar({ blocks: blocksProxy })),
    /Invalid semantic sidecar: blocks must not contain sparse holes\./
  );
  assert.equal(lengthReads, 1);

  assert.throws(
    () =>
      serializeSidecar(
        makeSidecar({
          dimension: 2 ** 32,
          blocks: [
            {
              blockId: 0,
              vector: new Proxy([], {
                get(target, prop) {
                  if (prop === 'length') return 2 ** 32;
                  return Reflect.get(target, prop);
                },
              }),
            },
          ],
        })
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof RangeError) &&
      err.message ===
        'Invalid semantic sidecar: dimension must be a positive safe integer.'
  );
});

test('serializeSidecar validates schema, rejects -0 blockId and non-finite vectors, normalizes -0 coords, and snapshots getters once', () => {
  assert.throws(
    () => serializeSidecar(undefined),
    /Invalid semantic sidecar: expected a plain object\./
  );
  assert.throws(
    () =>
      serializeSidecar(
        makeSidecar({ blocks: [{ blockId: -0, vector: [1, 0] }] })
      ),
    /blockId must be a unique non-negative safe integer/
  );
  assert.throws(
    () => serializeSidecar(makeSidecar({ dimension: -0 })),
    /dimension must be a positive safe integer/
  );
  assert.throws(
    () =>
      serializeSidecar(
        makeSidecar({ blocks: [{ blockId: 0, vector: [NaN, 1] }] })
      ),
    /vector entries must be finite numbers/
  );

  let modelReads = 0;
  const getterSidecar = {
    version: 1,
    packFingerprint: createPackFingerprint(basePack),
    get modelId() {
      modelReads += 1;
      return modelReads === 1 ? 'embed-v1' : 'mutated';
    },
    dimension: 2,
    metric: 'cosine',
    createdAt: '2026-12-21T00:00:00.000Z',
    blocks: [{ blockId: 0, vector: [-0, 1] }],
  };
  const serialized = serializeSidecar(getterSidecar);
  assert.equal(modelReads, 1);
  const parsed = parseSidecar(serialized);
  assert.equal(parsed.modelId, 'embed-v1');
  assert.ok(Object.is(parsed.blocks[0].vector[0], 0));
  assert.deepEqual(parsed, parseSidecar(serializeSidecar(parsed)));
});
