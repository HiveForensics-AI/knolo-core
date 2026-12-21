import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createKnowledgeImageV5 } from '../dist/index.js';
import { digest } from '../dist/experimental/kar/canonicalize.js';
import {
  compareDossierToActual,
  dossierFailure,
  normalizeFailureVerdict,
} from '../dist/experimental/kar/dossier.js';
import {
  createKarDossier,
  renderKarDossier,
  verifyKarDossier,
} from '../dist/experimental/kar/index.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buildFixture() {
  const documents = [
    {
      source: 'front-desk/cancellation-policy',
      text: 'A guest may cancel a lodging reservation before the day of arrival.',
    },
    {
      source: 'contracts/enterprise-lodging',
      text: 'An enterprise customer may not cancel after the contract is signed.',
    },
  ];
  const image = createKnowledgeImageV5({
    actor: 'kar-dossier-hardening',
    sequence: 1,
    objects: documents.map((document) => ({
      kind: 'chunk',
      bytes: encoder.encode(document.text),
      meta: { source: document.source },
    })),
  });
  const evidence = image.objects.map((object) => ({
    id: object.id,
    text: decoder.decode(object.bytes),
  }));
  evidence.sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0
  );
  const knowledgeRoot = digest({ version: 1, evidence });
  const bySource = new Map(
    image.objects.map((object) => [object.meta.source, object.id])
  );
  const graph = {
    version: 1,
    knowledgeRoot,
    provenance: { producer: 'hand', note: 'enterprise-cancel' },
    nodes: [{ id: 'lodging' }, { id: 'policy' }, { id: 'contract' }],
    relations: [
      { id: 'r-support', from: 'lodging', relation: 'supports', to: 'policy' },
      {
        id: 'r-oppose',
        from: 'lodging',
        relation: 'prohibits',
        to: 'contract',
      },
    ],
    bindings: [
      {
        id: 'b-policy',
        nodeId: 'policy',
        evidenceId: bySource.get('front-desk/cancellation-policy'),
        requirements: ['cancel-allowed'],
      },
      {
        id: 'b-contract',
        nodeId: 'contract',
        evidenceId: bySource.get('contracts/enterprise-lodging'),
        requirements: ['cancel-barred'],
      },
    ],
  };
  const sidecar = {
    version: 1,
    stateRoot: image.stateRoot,
    objectRoot: image.commit.objectRoot,
    commitDigest: image.commitDigest,
    knowledgeRoot,
    graph,
  };
  const plan = {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: 'lodging', queryTerm: 'cancel' }],
    },
    frontierMap: { supports: 'F_S', prohibits: 'F_O' },
    depth: 1,
    cardinalityBound: 4,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: ['cancel-barred'],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '1', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-10-10',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 4,
      maxClosureNodes: 16,
      maxClosureEdges: 16,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 1000,
    },
    lexical: null,
  };
  const proposition = 'Can this enterprise customer cancel?';
  const dossier = createKarDossier({
    image: image.bytes,
    graph: sidecar,
    plan,
    proposition,
  });
  return {
    image,
    sidecar,
    plan,
    proposition,
    dossier,
    markdown: renderKarDossier(dossier),
  };
}

function reparentedError() {
  const err = new Error('hidden');
  delete err.stack;
  delete err.message;
  Object.setPrototypeOf(err, Object.prototype);
  return err;
}

function crossRealmReparentedError() {
  return vm.runInNewContext(`
    const err = new Error('cross-realm');
    delete err.stack;
    delete err.message;
    Object.setPrototypeOf(err, Object.prototype);
    err;
  `);
}

function reparentedBuiltIns() {
  const u8 = new Uint8Array(0);
  Object.setPrototypeOf(u8, Object.prototype);
  const args = (function () {
    return arguments;
  })();
  Object.setPrototypeOf(args, Object.prototype);
  return [
    ['Error', reparentedError()],
    ['cross-realm Error', crossRealmReparentedError()],
    ['Date', Object.setPrototypeOf(new Date(), Object.prototype)],
    ['RegExp', Object.setPrototypeOf(/abc/, Object.prototype)],
    ['Number', Object.setPrototypeOf(new Number(1), Object.prototype)],
    ['String', Object.setPrototypeOf(new String('a'), Object.prototype)],
    ['Boolean', Object.setPrototypeOf(new Boolean(true), Object.prototype)],
    ['Arguments', args],
    ['Map', Object.setPrototypeOf(new Map(), Object.prototype)],
    ['Set', Object.setPrototypeOf(new Set(), Object.prototype)],
    ['WeakMap', Object.setPrototypeOf(new WeakMap(), Object.prototype)],
    ['WeakSet', Object.setPrototypeOf(new WeakSet(), Object.prototype)],
    [
      'ArrayBuffer',
      Object.setPrototypeOf(new ArrayBuffer(4), Object.prototype),
    ],
    [
      'DataView',
      Object.setPrototypeOf(new DataView(new ArrayBuffer(4)), Object.prototype),
    ],
    ['Uint8Array', u8],
  ];
}

test('createKarDossier and verifyKarDossier reject reparented built-ins across input, graph, and manifest', () => {
  const fx = buildFixture();
  for (const [label, target] of reparentedBuiltIns()) {
    const forgedInput = Object.assign(target, {
      image: fx.image.bytes,
      graph: structuredClone(fx.sidecar),
      plan: structuredClone(fx.plan),
      proposition: fx.proposition,
    });
    assert.throws(
      () => createKarDossier(forgedInput),
      (err) => err?.name === 'KarError' && err?.code === 'KAR_RESULT_INVALID',
      `createKarDossier should reject reparented ${label} input`
    );

    const forgedGraph = Object.assign(
      label === 'Error'
        ? reparentedError()
        : Object.setPrototypeOf(
            label === 'cross-realm Error'
              ? crossRealmReparentedError()
              : Object.create(null),
            Object.prototype
          ),
      structuredClone(fx.sidecar)
    );
    if (label === 'Error' || label === 'cross-realm Error') {
      assert.throws(
        () =>
          createKarDossier({
            image: fx.image.bytes,
            graph: forgedGraph,
            plan: structuredClone(fx.plan),
            proposition: fx.proposition,
          }),
        (err) => err?.name === 'KarError' && err?.code === 'KAR_GRAPH_INVALID',
        `createKarDossier should reject reparented ${label} graph`
      );
      const verdict = verifyKarDossier({
        image: fx.image.bytes,
        graph: forgedGraph,
        plan: structuredClone(fx.plan),
        proposition: fx.proposition,
        manifest: structuredClone(fx.dossier.manifest),
        certificate: structuredClone(fx.dossier.certificate),
      });
      assert.equal(verdict.ok, false);
      assert.equal(verdict.code, 'KAR_RESULT_INVALID');
    }

    const verifyTarget =
      label === 'Error'
        ? reparentedError()
        : label === 'cross-realm Error'
          ? crossRealmReparentedError()
          : label === 'Map'
            ? Object.setPrototypeOf(new Map(), Object.prototype)
            : label === 'Set'
              ? Object.setPrototypeOf(new Set(), Object.prototype)
              : label === 'Date'
                ? Object.setPrototypeOf(new Date(), Object.prototype)
                : null;
    if (verifyTarget) {
      Object.assign(verifyTarget, structuredClone(fx.dossier.manifest));
      const verdict = verifyKarDossier({
        image: fx.image.bytes,
        graph: structuredClone(fx.sidecar),
        plan: structuredClone(fx.plan),
        proposition: fx.proposition,
        manifest: verifyTarget,
        certificate: structuredClone(fx.dossier.certificate),
      });
      assert.equal(
        verdict.ok,
        false,
        `verifyKarDossier should reject reparented ${label} manifest`
      );
      assert.equal(verdict.code, 'KAR_RESULT_INVALID');
    }
  }
});

test('createKarDossier and verifyKarDossier reject own and forged-prototype Symbol.toStringTag without invoking tag getter', () => {
  const fx = buildFixture();
  let tagGetterCalls = 0;
  const taggedInput = {
    image: fx.image.bytes,
    graph: structuredClone(fx.sidecar),
    plan: structuredClone(fx.plan),
    proposition: fx.proposition,
  };
  Object.defineProperty(taggedInput, Symbol.toStringTag, {
    enumerable: false,
    configurable: true,
    get() {
      tagGetterCalls += 1;
      return 'Map';
    },
  });
  assert.throws(
    () => createKarDossier(taggedInput),
    (err) => err?.name === 'KarError' && err?.code === 'KAR_RESULT_INVALID'
  );
  assert.equal(tagGetterCalls, 0);

  // Forged cross-realm prototype carrying Symbol.toStringTag.
  const forgedProto = Object.create(null);
  function FakeObject() {}
  FakeObject.prototype = forgedProto;
  Object.defineProperty(forgedProto, 'constructor', {
    value: FakeObject,
    configurable: true,
  });
  Object.defineProperty(forgedProto, 'toString', {
    value: Object.prototype.toString,
    configurable: true,
  });
  Object.defineProperty(forgedProto, 'hasOwnProperty', {
    value: Object.prototype.hasOwnProperty,
    configurable: true,
  });
  Object.defineProperty(forgedProto, Symbol.toStringTag, {
    value: 'Error',
    configurable: true,
  });
  const forgedObj = Object.create(forgedProto);
  Object.assign(forgedObj, structuredClone(fx.sidecar));
  assert.throws(
    () =>
      createKarDossier({
        image: fx.image.bytes,
        graph: forgedObj,
        plan: structuredClone(fx.plan),
        proposition: fx.proposition,
      }),
    (err) => err?.name === 'KarError' && err?.code === 'KAR_GRAPH_INVALID'
  );
  const verdict = verifyKarDossier({
    image: fx.image.bytes,
    graph: forgedObj,
    plan: structuredClone(fx.plan),
    proposition: fx.proposition,
    manifest: structuredClone(fx.dossier.manifest),
    certificate: structuredClone(fx.dossier.certificate),
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'KAR_RESULT_INVALID');
});

test('createKarDossier pre-captures top-level descriptors before invoking getters', () => {
  const fx = buildFixture();
  let imageReads = 0;
  let propReads = 0;
  const input = {
    graph: structuredClone(fx.sidecar),
    plan: structuredClone(fx.plan),
  };
  Object.defineProperty(input, 'proposition', {
    enumerable: true,
    configurable: true,
    get() {
      propReads += 1;
      return fx.proposition;
    },
  });
  Object.defineProperty(input, 'image', {
    enumerable: true,
    configurable: true,
    get() {
      imageReads += 1;
      // Attempt to swap proposition descriptor after createKarDossier started.
      Object.defineProperty(input, 'proposition', {
        enumerable: true,
        configurable: true,
        value: 'TAMPERED PROPOSITION',
      });
      return fx.image.bytes;
    },
  });
  const created = createKarDossier(input);
  assert.equal(created.proposition, fx.proposition);
  assert.equal(imageReads, 1);
  assert.equal(propReads, 1);

  // Absent field at pre-capture time must not be materialized by an earlier getter.
  const absentInput = {
    graph: structuredClone(fx.sidecar),
    plan: structuredClone(fx.plan),
  };
  Object.defineProperty(absentInput, 'image', {
    enumerable: true,
    configurable: true,
    get() {
      Object.defineProperty(absentInput, 'proposition', {
        enumerable: true,
        configurable: true,
        value: fx.proposition,
      });
      return fx.image.bytes;
    },
  });
  assert.throws(
    () => createKarDossier(absentInput),
    (err) => err?.name === 'KarError' && err?.code === 'KAR_RESULT_INVALID'
  );
});

test('dossierFailure handles cross-realm/reparented Errors and rejects spoofed Error.prototype objects', () => {
  const crossRealmErr = vm.runInNewContext('new Error("xr-boom")');
  assert.deepStrictEqual(dossierFailure(crossRealmErr), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'xr-boom',
  });

  const reparented = new Error('reparented-boom');
  Object.setPrototypeOf(reparented, Object.prototype);
  assert.deepStrictEqual(dossierFailure(reparented), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'reparented-boom',
  });

  const spoofed = Object.create(Error.prototype);
  spoofed.message = 'spoofed-boom';
  assert.deepStrictEqual(dossierFailure(spoofed), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'Dossier verification failed.',
  });
});

test('Node 20/22 simulation (without Error.isError) preserves cross-realm Error detection and rejects reparented Errors and spoofed prototypes', () => {
  const dossierModuleUrl = new URL(
    '../dist/experimental/kar/dossier.js',
    import.meta.url
  ).href;
  const script = `
    import assert from 'node:assert/strict';
    import vm from 'node:vm';
    delete Error.isError;
    const { dossierFailure, createKarDossier } = await import(${JSON.stringify(dossierModuleUrl)});
    const crossRealmErr = vm.runInNewContext('new Error("node20-xr-boom")');
    assert.deepStrictEqual(dossierFailure(crossRealmErr), {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'node20-xr-boom',
    });
    const spoofed = Object.create(Error.prototype);
    spoofed.message = 'spoofed';
    assert.deepStrictEqual(dossierFailure(spoofed), {
      ok: false,
      code: 'KAR_RESULT_INVALID',
      reason: 'Dossier verification failed.',
    });
    const reparented = vm.runInNewContext('const e = new Error("x"); delete e.stack; delete e.message; Object.setPrototypeOf(e, Object.prototype); e;');
    assert.throws(
      () => createKarDossier(reparented),
      (err) => err?.name === 'KarError' && err?.code === 'KAR_RESULT_INVALID'
    );
    console.log('OK');
  `;
  const output = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', script],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      encoding: 'utf8',
    }
  );
  assert.equal(output.trim(), 'OK');
});

test('compareDossierToActual reads evaluation and evidenceMarkdown once and rejects non-object input', () => {
  const fx = buildFixture();
  assert.deepStrictEqual(compareDossierToActual(null, fx.dossier), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'Dossier verification input must be a plain object.',
  });

  let evalReads = 0;
  let mdReads = 0;
  const input = {
    manifest: structuredClone(fx.dossier.manifest),
    certificate: structuredClone(fx.dossier.certificate),
  };
  Object.defineProperty(input, 'evaluation', {
    enumerable: true,
    get() {
      evalReads += 1;
      return evalReads === 1 ? structuredClone(fx.dossier.evaluation) : {};
    },
  });
  Object.defineProperty(input, 'evidenceMarkdown', {
    enumerable: true,
    get() {
      mdReads += 1;
      return mdReads === 1 ? fx.markdown : 'tampered';
    },
  });
  const verdict = compareDossierToActual(input, fx.dossier);
  assert.equal(verdict.ok, true);
  assert.equal(evalReads, 1);
  assert.equal(mdReads, 1);
});

test('normalizeFailureVerdict ignores inherited prototype fields', () => {
  const inherited = Object.create({
    code: 'KAR_IMAGE_REJECTED',
    reason: 'inherited-reason',
    status: 'SATISFIED',
  });
  assert.deepStrictEqual(normalizeFailureVerdict(inherited), {
    ok: false,
    code: 'KAR_RESULT_INVALID',
    reason: 'Dossier verification failed.',
  });
});
