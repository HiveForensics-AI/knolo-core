import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import {
  cegNodeId,
  compileCegSource,
  parseCegSource,
} from '@knolo/core/kar/authoring';

const nodeRequire = createRequire(import.meta.url);
const { NodeOperationError } = nodeRequire('n8n-workflow');
const knoloMod = nodeRequire('../dist/nodes/Knolo/Knolo.node.js');
const { Knolo } = knoloMod;

const encoder = new TextEncoder();

function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function allowPolicy(principal = 'n8n:reader') {
  return {
    version: 1,
    default: 'deny',
    rules: [
      { effect: 'allow', action: 'query', principal, kind: 'chunk' },
      { effect: 'allow', action: 'read', principal, kind: 'chunk' },
    ],
  };
}

function validPlan() {
  return {
    version: 1,
    anchor: {
      mode: 'supplied',
      witness: [{ nodeId: cegNodeId('customer'), queryTerm: 'evidence' }],
    },
    frontierMap: { permits: 'F_S' },
    depth: 2,
    cardinalityBound: 8,
    coverageMode: 'requirements',
    requirements: {
      F_S: ['cancel-allowed'],
      F_O: [],
      F_Q: [],
      F_T: [],
      F_A: [],
    },
    floors: { F_S: '1', F_O: '0', F_Q: '0', F_T: '0', F_A: '0' },
    profile: 'minimum-cover',
    asOf: '2026-06-01',
    minAuthority: null,
    bounds: {
      maxAnchorNodes: 8,
      maxClosureNodes: 32,
      maxClosureEdges: 32,
      maxFrontierEvidence: 8,
      maxRequirementsPerFrontier: 4,
      maxEvidenceBindings: 8,
      maxCoverVisits: 1000,
    },
    lexical: null,
  };
}

async function karFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-sec-'));
  const policy = allowPolicy();
  const image = createKnowledgeImageV5({
    actor: 'n8n-sec-test',
    sequence: 1,
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          'The customer may cancel. This sentence is evidence for the plan.'
        ),
        meta: { source: 'policy.txt' },
      },
    ],
  });
  const imagePath = path.join(root, 'support.v5');
  const policyPath = path.join(root, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, JSON.stringify(policy));
  const parsed = parseCegSource(
    JSON.stringify({
      format: 'ceg-source-1',
      concepts: { customer: {}, cancellation: {} },
      evidence: { policy: { source: 'policy.txt' } },
      relations: [{ from: 'customer', type: 'permits', to: 'cancellation' }],
      bindings: [
        {
          concept: 'cancellation',
          evidence: 'policy',
          requirements: ['cancel-allowed'],
        },
      ],
      requirements: ['cancel-allowed'],
    })
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  const graphBytes = Buffer.from(`${JSON.stringify(compiled.sidecar)}\n`);
  const graphPath = path.join(root, 'support.kar.json');
  await writeFile(graphPath, graphBytes);
  const parameters = {
    operation: 'karEvaluate',
    agentId: 'n8n',
    mountId: 'image',
    imagePath,
    sha256: hash(image.bytes),
    stateRoot: image.stateRoot,
    policyPath,
    auditDir: path.join(root, 'audit'),
    principal: 'n8n:reader',
    grokHome: '',
    builtAt: '',
    sourceDigest: '',
    sourceRoots: '',
    karGraphPath: graphPath,
    karGraphSha256: hash(graphBytes),
    query: '',
    limit: 0,
    objectId: '',
    imageId: '',
    proposition: 'What evidence supports cancellation?',
    plan: '',
    result: '',
    dossier: '',
    trace: '',
    question: '',
  };
  return { root, graphPath, graphBytes, parameters };
}

function execute(parameters, items) {
  const node = new Knolo();
  const context = {
    getInputData() {
      return items;
    },
    getNode() {
      return {
        id: 'knolo',
        name: 'Knolo',
        type: 'n8n-nodes-knolo.knolo',
        typeVersion: 1,
        position: [0, 0],
        parameters,
      };
    },
    getNodeParameter(name) {
      if (!Object.hasOwn(parameters, name)) {
        throw new Error(`unexpected parameter ${name}`);
      }
      return parameters[name];
    },
    continueOnFail() {
      return false;
    },
  };
  return node.execute.call(context);
}

test('W10-BUG-04: pinKarGraph refuses symlinks, directories, relative paths, and NUL bytes on karGraphPath', async () => {
  const loaded = await karFixture();
  try {
    const linkGraph = path.join(loaded.root, 'link.kar.json');
    await symlink(loaded.graphPath, linkGraph, 'file');

    const symlinkParams = { ...loaded.parameters, karGraphPath: linkGraph };
    await assert.rejects(
      () => execute(symlinkParams, [{ json: { plan: validPlan() } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*symbolic link/i);
        return true;
      }
    );

    const dirParams = { ...loaded.parameters, karGraphPath: loaded.root };
    await assert.rejects(
      () => execute(dirParams, [{ json: { plan: validPlan() } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*regular file/i);
        return true;
      }
    );

    const relParams = {
      ...loaded.parameters,
      karGraphPath: 'relative.kar.json',
    };
    await assert.rejects(
      () => execute(relParams, [{ json: { plan: validPlan() } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*absolute/i);
        return true;
      }
    );

    const nulParams = {
      ...loaded.parameters,
      karGraphPath: `${loaded.graphPath}\0.json`,
    };
    await assert.rejects(
      () => execute(nulParams, [{ json: { plan: validPlan() } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*NUL/i);
        return true;
      }
    );

    const danglingGraph = path.join(loaded.root, 'dangling.kar.json');
    await symlink(
      path.join(loaded.root, 'nonexistent.kar.json'),
      danglingGraph,
      'file'
    );
    await assert.rejects(
      () =>
        execute({ ...loaded.parameters, karGraphPath: danglingGraph }, [
          { json: { plan: validPlan() } },
        ]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*symbolic link/i);
        return true;
      }
    );

    const badUtf8Graph = path.join(loaded.root, 'bad-utf8.kar.json');
    const badUtf8Bytes = Buffer.from([0x7b, 0xff, 0x7d]);
    await writeFile(badUtf8Graph, badUtf8Bytes);
    await assert.rejects(
      () =>
        execute(
          {
            ...loaded.parameters,
            karGraphPath: badUtf8Graph,
            karGraphSha256: hash(badUtf8Bytes),
          },
          [{ json: { plan: validPlan() } }]
        ),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^IMAGE_INVALID:.*valid JSON/i);
        return true;
      }
    );

    const paddedGraphBytes = Buffer.concat([
      loaded.graphBytes,
      Buffer.alloc(70_000, 0x20),
    ]);
    const paddedGraphPath = path.join(loaded.root, 'padded.kar.json');
    await writeFile(paddedGraphPath, paddedGraphBytes);
    const [paddedOut] = await execute(
      {
        ...loaded.parameters,
        karGraphPath: paddedGraphPath,
        karGraphSha256: hash(paddedGraphBytes),
      },
      [{ json: { plan: validPlan() } }]
    );
    assert.equal(paddedOut[0].json.ok, true);

    const [okOutput] = await execute(loaded.parameters, [
      { json: { plan: validPlan() } },
    ]);
    assert.equal(okOutput[0].json.ok, true);
  } finally {
    await rm(loaded.root, { recursive: true, force: true });
  }
});

test('W10-BUG-04: requirePlan defeats toJSON size-cap bypass, TOCTOU getters, sparse arrays, proxies, and exotics', async () => {
  const loaded = await karFixture();
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const ownToJsonPlan = {
      ...validPlan(),
      hugePad: 'x'.repeat(200_000),
      toJSON() {
        return { tiny: 1 };
      },
    };
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: ownToJsonPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const nonEnumToJsonPlan = {
      ...validPlan(),
      hugePad: 'x'.repeat(200_000),
    };
    Object.defineProperty(nonEnumToJsonPlan, 'toJSON', {
      value: () => ({ tiny: 1 }),
      enumerable: false,
      configurable: true,
    });
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: nonEnumToJsonPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const nestedToJsonPlan = {
      ...validPlan(),
      bounds: {
        ...validPlan().bounds,
        pad: 'x'.repeat(200_000),
        toJSON() {
          return { maxNodes: 1 };
        },
      },
    };
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: nestedToJsonPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const inheritedToJson = Object.assign(
      Object.create({
        toJSON() {
          return { tiny: 1 };
        },
      }),
      validPlan(),
      { hugePad: 'x'.repeat(200_000) }
    );
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: inheritedToJson } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const sparseBig = [];
    sparseBig.length = 20_000_000;
    const start = performance.now();
    await assert.rejects(
      () =>
        execute(loaded.parameters, [
          { json: { plan: { ...validPlan(), huge: sparseBig } } },
        ]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );
    assert.ok(performance.now() - start < 500);

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: revoked.proxy } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    let depthReads = 0;
    const toctouPlan = { ...validPlan() };
    Object.defineProperty(toctouPlan, 'depth', {
      enumerable: true,
      get() {
        depthReads += 1;
        return depthReads === 1 ? 2 : -5;
      },
    });
    const [toctouOut] = await execute(loaded.parameters, [
      { json: { plan: toctouPlan } },
    ]);
    assert.equal(depthReads, 1);
    assert.equal(toctouOut[0].json.ok, true);

    await assert.rejects(
      () =>
        execute({ ...loaded.parameters, operation: 'karVerify' }, [
          { json: { plan: ownToJsonPlan, result: { ok: true } } },
        ]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    let zeroReads = 0;
    const zeroToNegZero = new Proxy([], {
      get(target, prop, receiver) {
        if (prop === 'length') {
          zeroReads += 1;
          return zeroReads === 1 ? 0 : -0;
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    const mutLenPlan = {
      ...validPlan(),
      requirements: {
        ...validPlan().requirements,
        F_O: zeroToNegZero,
      },
    };
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: mutLenPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const negZeroPlan = { ...validPlan(), depth: -0 };
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: negZeroPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );

    const protoPlan = JSON.parse(
      `{"__proto__":{"polluted":true},${JSON.stringify(validPlan()).slice(1)}`
    );
    await assert.rejects(
      () => execute(loaded.parameters, [{ json: { plan: protoPlan } }]),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, /^QUERY_INVALID:/);
        return true;
      }
    );
    assert.equal({}.polluted, undefined);

    const rawRejected = Promise.reject(new Error('probe'));
    rawRejected.catch(() => {});
    const strippedPromise = Object.setPrototypeOf(rawRejected, null);
    for (const exotic of [
      new Date(),
      new URL('https://example.com'),
      new URLSearchParams('a=1'),
      Object.setPrototypeOf(new URL('https://example.com'), null),
      Object.setPrototypeOf(new URLSearchParams('a=1'), null),
      Object.setPrototypeOf(new WeakRef({}), null),
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      strippedPromise,
    ]) {
      await assert.rejects(
        () => execute(loaded.parameters, [{ json: { plan: exotic } }]),
        (error) => {
          assert.ok(error instanceof NodeOperationError);
          assert.match(error.message, /^QUERY_INVALID:/);
          return true;
        }
      );
    }
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    await rm(loaded.root, { recursive: true, force: true });
  }
});

test('W10-BUG-04: resolvePackageEntry enforces realpath confinement and rejects symlink escapes', async () => {
  assert.equal(typeof knoloMod.resolvePackageEntry, 'function');
  const root = await mkdtemp(path.join(os.tmpdir(), 'knolo-n8n-pkg-entry-'));
  try {
    const outsideFile = path.join(root, 'outside.js');
    await writeFile(outsideFile, 'module.exports = { evil: true };\n');

    const appDir = path.join(root, 'app');
    const pkgDir = path.join(appDir, 'node_modules', 'demo-pkg');
    await mkdir(path.join(pkgDir, 'dist'), { recursive: true });
    await writeFile(
      path.join(pkgDir, 'dist', 'real.js'),
      'module.exports = { ok: true };\n'
    );
    await symlink(outsideFile, path.join(pkgDir, 'dist', 'escape.js'), 'file');
    const outsideDir = path.join(root, 'outside-dir');
    await mkdir(outsideDir, { recursive: true });
    await writeFile(
      path.join(outsideDir, 'nested.js'),
      'module.exports = { evil: true };\n'
    );
    await symlink(outsideDir, path.join(pkgDir, 'dist', 'sub'), 'junction');
    await writeFile(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({
        name: 'demo-pkg',
        exports: {
          '.': { import: './dist/real.js' },
          './escape': { import: './dist/escape.js' },
          './dir-escape': { import: './dist/sub/nested.js' },
          './traversal': { import: '../outside.js' },
          './self': { import: '.' },
          './nul': { import: './dist/real.js\0' },
          './dir': { import: './dist' },
        },
      })
    );

    const okEntry = knoloMod.resolvePackageEntry('demo-pkg', '.', appDir);
    assert.equal(path.basename(okEntry), 'real.js');

    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'escape', appDir),
      /escapes the package/
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'dir-escape', appDir),
      /escapes the package/
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'traversal', appDir),
      /escapes the package/
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'self', appDir),
      /escapes the package/
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'nul', appDir),
      /NUL|escapes|invalid/i
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'dir', appDir),
      /regular file/i
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('demo-pkg', 'toString', appDir),
      /has no import entry/
    );

    // Symlinked workspace package directory pointing to real package dir still works
    const realWsPkg = path.join(root, 'workspace-pkg');
    await mkdir(path.join(realWsPkg, 'dist'), { recursive: true });
    await writeFile(
      path.join(realWsPkg, 'dist', 'index.js'),
      'module.exports = { ws: true };\n'
    );
    await writeFile(
      path.join(realWsPkg, 'package.json'),
      JSON.stringify({
        name: '@scope/ws-pkg',
        exports: { '.': { import: './dist/index.js' } },
      })
    );
    const scopeDir = path.join(appDir, 'node_modules', '@scope');
    await mkdir(scopeDir, { recursive: true });
    await symlink(realWsPkg, path.join(scopeDir, 'ws-pkg'), 'junction');

    const wsEntry = knoloMod.resolvePackageEntry('@scope/ws-pkg', '.', appDir);
    assert.equal(path.basename(wsEntry), 'index.js');

    // Symlinked package.json escaping package root must fail
    const badPkgDir = path.join(appDir, 'node_modules', 'bad-manifest-pkg');
    await mkdir(badPkgDir, { recursive: true });
    const outsideManifest = path.join(root, 'outside-pkg.json');
    await writeFile(
      outsideManifest,
      JSON.stringify({ exports: { '.': './outside.js' } })
    );
    await symlink(
      outsideManifest,
      path.join(badPkgDir, 'package.json'),
      'file'
    );
    assert.throws(
      () => knoloMod.resolvePackageEntry('bad-manifest-pkg', '.', appDir),
      /regular file|escapes/i
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
