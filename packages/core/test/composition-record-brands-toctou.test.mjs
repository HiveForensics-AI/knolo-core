import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import {
  createCompositionRecord,
  parseCompositionRecord,
  verifyCompositionRecord,
} from '../dist/composition/index.js';

const encoder = new TextEncoder();

function makeImage(actor, text) {
  return createKnowledgeImageV5({
    actor,
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(text),
        meta: { source: `${actor}.txt` },
      },
    ],
  });
}

function withSimulatedNode20(fn) {
  const desc = Object.getOwnPropertyDescriptor(Error, 'isError');
  if (desc) {
    delete Error.isError;
  }
  try {
    fn();
  } finally {
    if (desc) {
      Object.defineProperty(Error, 'isError', desc);
    }
  }
}

test('rejects reparented built-ins, cross-realm Errors, arguments, and own Symbol.toStringTag while accepting cross-realm plain objects', () => {
  const img = makeImage('brand-check', 'brand validation payload');
  const valid = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
  }).record;

  const reparented = (value, proto = null) => {
    Object.setPrototypeOf(value, proto);
    return value;
  };
  const argsObj = (function () {
    return arguments;
  })();
  reparented(argsObj, Object.prototype);

  const crossRealmError = vm.runInNewContext(
    'Object.setPrototypeOf(new Error("boom"), null)'
  );
  const ownTagObj = {
    [Symbol.toStringTag]: 'Map',
    availability: 'material',
    members: [],
  };
  const nullTagObj = Object.assign(Object.create(null), {
    [Symbol.toStringTag]: 'Error',
    availability: 'material',
    members: [],
  });

  const exoticObjects = [
    reparented(new Date(), Object.prototype),
    reparented(new Map(), null),
    reparented(new Set(), Object.prototype),
    reparented(/abc/, null),
    reparented(new Uint8Array(4), null),
    reparented(new String('str'), Object.prototype),
    reparented(new Number(42), null),
    reparented(new Error('local'), null),
    crossRealmError,
    argsObj,
    ownTagObj,
    nullTagObj,
  ];

  const checkAll = () => {
    for (const candidate of exoticObjects) {
      assert.throws(
        () => createCompositionRecord(candidate),
        (err) => err.code === 'COMPOSITION_INVALID'
      );
      assert.throws(
        () => parseCompositionRecord(candidate),
        (err) => err.code === 'COMPOSITION_INVALID'
      );
      const res = verifyCompositionRecord(valid, candidate);
      assert.equal(res.ok, false);
      assert.equal(res.code, 'COMPOSITION_INVALID');
    }

    // Legitimate cross-realm plain objects continue to pass.
    const crossRealmInput = vm.runInNewContext(
      '({ availability: "material", members })',
      {
        members: [
          vm.runInNewContext('({ alias: "doc", kind: "v5-image", bytes })', {
            bytes: img.bytes,
          }),
        ],
      }
    );
    const created = createCompositionRecord(crossRealmInput);
    const crossRealmOptions = vm.runInNewContext(
      '({ members: { doc: { bytes } } })',
      {
        bytes: img.bytes,
      }
    );
    const verified = verifyCompositionRecord(created.record, crossRealmOptions);
    assert.equal(verified.ok, true);
  };

  // Run once with native runtime (Error.isError when present).
  checkAll();
  // Run again with Error.isError removed to simulate Node 20/22.
  withSimulatedNode20(checkAll);
});

test('createCompositionRecord ignores own __proto__ mutation and snapshots sibling v5-image bytes before karBinder runs', () => {
  const imgA = makeImage('sibling-a', 'original image A');
  const imgB = makeImage('sibling-b', 'tampered image B');
  assert.equal(imgA.bytes.length, imgB.bytes.length);

  const mutableCallerBytes = new Uint8Array(imgA.bytes);
  const graphBytes = encoder.encode('{"graph":"v1"}');
  const kr = 'sha256-' + '3'.repeat(64);
  const sr = 'sha256-' + '4'.repeat(64);

  let binderSawStateRoot = null;
  const created = createCompositionRecord({
    availability: 'material',
    members: [
      // kar-sidecar precedes its target v5-image member in caller order.
      {
        alias: 'graph',
        kind: 'kar-sidecar',
        bytes: graphBytes,
        bindsTo: 'img',
        knowledgeRoot: kr,
        semanticRoot: sr,
      },
      JSON.parse(
        JSON.stringify({
          alias: 'img',
          kind: 'v5-image',
          knowledgeRoot: kr,
          __proto__: { polluted: true },
        })
      ),
    ].map((entry) =>
      entry.alias === 'img'
        ? Object.assign(entry, { bytes: mutableCallerBytes })
        : entry
    ),
    karBinder: (imageBytes) => {
      // Mutate caller's backing buffer during karBinder callback.
      mutableCallerBytes.set(imgB.bytes);
      binderSawStateRoot = imgA.stateRoot;
      assert.deepEqual(imageBytes, imgA.bytes);
      return {
        knowledgeRoot: kr,
        semanticRoot: sr,
        stateRoot: imgA.stateRoot,
        objectRoot: imgA.commit.objectRoot,
        commitDigest: imgA.commitDigest,
      };
    },
  });

  // The v5-image member must record imgA (the snapshot seen by karBinder), never imgB.
  const imgMember = created.record.members.find((m) => m.alias === 'img');
  assert.equal(binderSawStateRoot, imgA.stateRoot);
  assert.equal(imgMember.stateRoot, imgA.stateRoot);
  assert.notEqual(imgMember.stateRoot, imgB.stateRoot);
  assert.equal({}.polluted, undefined);
});

test('verifyCompositionRecord reads options.members, bytes, options.nested, and nested child members at most once', () => {
  const img = makeImage('toctou-img', 'single read image');
  const other = makeImage('toctou-other', 'decoy image');
  const graphBytes = encoder.encode('{"graph":"toctou"}');
  const kr = 'sha256-' + '5'.repeat(64);
  const sr = 'sha256-' + '6'.repeat(64);

  const binder = () => ({
    knowledgeRoot: kr,
    semanticRoot: sr,
    stateRoot: img.stateRoot,
    objectRoot: img.commit.objectRoot,
    commitDigest: img.commitDigest,
  });

  const child = createCompositionRecord({
    availability: 'material',
    members: [
      {
        alias: 'graph',
        kind: 'kar-sidecar',
        bytes: graphBytes,
        bindsTo: 'img',
      },
      { alias: 'img', kind: 'v5-image', bytes: img.bytes, knowledgeRoot: kr },
    ],
    karBinder: binder,
  });

  const parent = createCompositionRecord({
    availability: 'digest',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });

  let imgMemberReads = 0;
  let imgBytesReads = 0;
  let graphMemberReads = 0;
  let nestedTargetReads = 0;
  let nestedUnrelatedReads = 0;
  let nestedRecordReads = 0;
  let nestedMembersReads = 0;
  let nestedHostBytesReads = 0;

  const childMembers = {};
  Object.defineProperties(childMembers, {
    img: {
      enumerable: true,
      get() {
        imgMemberReads += 1;
        const mat = {};
        Object.defineProperty(mat, 'bytes', {
          enumerable: true,
          get() {
            imgBytesReads += 1;
            // A second read would hand back the wrong image and fail verification.
            return imgBytesReads === 1
              ? new Uint8Array(img.bytes)
              : new Uint8Array(other.bytes);
          },
        });
        return mat;
      },
    },
    graph: {
      enumerable: true,
      get() {
        graphMemberReads += 1;
        return { bytes: graphBytes };
      },
    },
  });

  const nestedSupply = {};
  Object.defineProperties(nestedSupply, {
    record: {
      enumerable: true,
      get() {
        nestedRecordReads += 1;
        return child.record;
      },
    },
    members: {
      enumerable: true,
      get() {
        nestedMembersReads += 1;
        return childMembers;
      },
    },
    hostBytes: {
      enumerable: true,
      get() {
        nestedHostBytesReads += 1;
        return undefined;
      },
    },
  });

  const nestedMap = {};
  Object.defineProperties(nestedMap, {
    [child.compositionRoot]: {
      enumerable: true,
      get() {
        nestedTargetReads += 1;
        return nestedSupply;
      },
    },
    ['sha256-' + 'f'.repeat(64)]: {
      enumerable: true,
      get() {
        nestedUnrelatedReads += 1;
        throw new Error('unrelated nested getter must not be invoked');
      },
    },
  });

  const verified = verifyCompositionRecord(parent.record, {
    nested: nestedMap,
    karBinder: (imageBytes, gBytes) => {
      // Even if a binder mutates the buffer passed to it, sibling v5-image
      // verification still checks a clean slice of the original snapshot.
      imageBytes[0] ^= 0xff;
      assert.deepEqual(gBytes, graphBytes);
      return binder();
    },
  });

  assert.equal(verified.ok, true);
  assert.equal(nestedTargetReads, 1);
  assert.equal(nestedUnrelatedReads, 0);
  assert.equal(nestedRecordReads, 1);
  assert.equal(nestedMembersReads, 1);
  assert.equal(nestedHostBytesReads, 1);
  assert.equal(imgMemberReads, 1);
  assert.equal(imgBytesReads, 1);
  assert.equal(graphMemberReads, 1);
});

test('verifyCompositionRecord does not read options.nested when member material is supplied by alias', () => {
  const img = makeImage('alias-precedence', 'alias material');
  const child = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'doc', kind: 'v5-image', bytes: img.bytes }],
  });
  const parent = createCompositionRecord({
    availability: 'material',
    members: [{ alias: 'inner', kind: 'composition', record: child.record }],
  });

  let nestedReads = 0;
  const nestedMap = {};
  Object.defineProperty(nestedMap, child.compositionRoot, {
    enumerable: true,
    get() {
      nestedReads += 1;
      return { record: child.record, members: { doc: { bytes: img.bytes } } };
    },
  });

  const verified = verifyCompositionRecord(parent.record, {
    members: {
      inner: {
        record: child.record,
        members: { doc: { bytes: img.bytes } },
      },
    },
    nested: nestedMap,
  });

  assert.equal(verified.ok, true);
  assert.equal(nestedReads, 0);
});

test('requireDenseArray rejects over-limit dense arrays before inspecting elements and rejects invalid Proxy lengths', () => {
  let elementReads = 0;
  const overLimit = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') return 33;
      if (prop === '0') {
        elementReads += 1;
      }
      return Reflect.get(target, prop, receiver);
    },
  });

  assert.throws(
    () =>
      createCompositionRecord({ availability: 'material', members: overLimit }),
    (err) => err.code === 'COMPOSITION_INVALID' && err.path === 'members'
  );
  assert.equal(elementReads, 0);

  for (const badLength of [-0, -1, 1.5, Number.POSITIVE_INFINITY, Number.NaN]) {
    const badProxy = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') return badLength;
        return Reflect.get(target, prop, receiver);
      },
    });
    assert.throws(
      () =>
        createCompositionRecord({
          availability: 'material',
          members: badProxy,
        }),
      (err) => err.code === 'COMPOSITION_INVALID' && err.path === 'members'
    );
  }
});
