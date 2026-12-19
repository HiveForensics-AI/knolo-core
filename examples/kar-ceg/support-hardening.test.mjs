import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  compileCegSource,
  parseCegSource,
} from '../../packages/core/dist/experimental/kar/authoring/index.js';
import {
  cancelPlan,
  chunkImage,
  evaluateCompiled,
  writeKarOutputs,
} from './support.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const manualDir = path.join(here, 'manual');

function makeValidCompiled() {
  const image = chunkImage('test:hardening', [
    {
      source: 'policy.md',
      text: readFileSync(path.join(manualDir, 'docs/policy.md'), 'utf8'),
    },
    {
      source: 'contract.md',
      text: readFileSync(path.join(manualDir, 'docs/contract.md'), 'utf8'),
    },
  ]);
  const parsed = parseCegSource(
    readFileSync(path.join(manualDir, 'knowledge.ceg.yaml'), 'utf8')
  );
  assert.equal(parsed.ok, true);
  const compiled = compileCegSource({
    source: parsed.source,
    image: image.bytes,
  });
  assert.equal(compiled.ok, true);
  return { image, compiled };
}

test('chunkImage validates actor, documents, extra, prototype inheritance, and revoked Proxies', () => {
  for (const badActor of [null, undefined, '', '   ', 123, {}]) {
    assert.throws(() => chunkImage(badActor, []), TypeError);
  }
  for (const badDocs of [null, undefined, 'docs', 42, {}]) {
    assert.throws(() => chunkImage('actor:1', badDocs), TypeError);
  }
  // Missing or prototype-inherited text/source must fail instead of encoding empty bytes
  assert.throws(() => chunkImage('actor:1', [{ source: 'a.md' }]), TypeError);
  assert.throws(() => chunkImage('actor:1', [{ text: 'hello' }]), TypeError);
  const inheritedDoc = Object.create({
    text: 'inherited',
    source: 'inherited.md',
  });
  assert.throws(() => chunkImage('actor:1', [inheritedDoc]), TypeError);

  const revoked = Proxy.revocable({ text: 'ok', source: 'a.md' }, {});
  revoked.revoke();
  assert.throws(() => chunkImage('actor:1', [revoked.proxy]), TypeError);
  assert.throws(() => chunkImage('actor:1', [], [revoked.proxy]), TypeError);
  assert.throws(() => chunkImage('actor:1', [], 'not-array'), TypeError);

  const oversized = new Array(10_001).fill({ text: 'x', source: 'x.md' });
  assert.throws(() => chunkImage('actor:1', oversized), RangeError);

  // Proxy get traps on valid document must still work
  const proxiedDoc = new Proxy(
    { text: 'raw', source: 'raw.md' },
    {
      get(target, prop, receiver) {
        if (prop === 'text') return 'trapped text';
        return Reflect.get(target, prop, receiver);
      },
    }
  );
  const img = chunkImage('actor:proxy', [proxiedDoc]);
  assert.equal(new TextDecoder().decode(img.objects[0].bytes), 'trapped text');
});

test('writeKarOutputs validates directory, image, compiled, SharedArrayBuffer views, and avoids partial writes', () => {
  const { image, compiled } = makeValidCompiled();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'kar-ceg-support-test-'));
  try {
    for (const badDir of [null, undefined, '', '   ', 'bad\0dir', 42]) {
      assert.throws(() => writeKarOutputs(badDir, image, compiled), TypeError);
    }

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    assert.throws(
      () => writeKarOutputs(dir, revoked.proxy, compiled),
      TypeError
    );
    assert.throws(() => writeKarOutputs(dir, image, revoked.proxy), TypeError);

    const sabView = new Uint8Array(new SharedArrayBuffer(8));
    assert.throws(
      () => writeKarOutputs(dir, { bytes: sabView }, compiled),
      TypeError
    );

    const crossRealmSabView = vm.runInNewContext(
      'new Uint8Array(new SharedArrayBuffer(8))'
    );
    assert.throws(
      () => writeKarOutputs(dir, { bytes: crossRealmSabView }, compiled),
      TypeError
    );

    // Invalid compiled.buildInfo must fail before writing any files to dir
    assert.throws(
      () =>
        writeKarOutputs(dir, image, {
          bytes: compiled.bytes,
          buildInfo: null,
        }),
      TypeError
    );
    assert.deepEqual(readdirSync(dir), []);

    // Valid call writes all 4 files
    writeKarOutputs(dir, image, compiled);
    assert.deepEqual(readdirSync(dir).sort(), [
      'knowledge.kar.build.json',
      'knowledge.kar.json',
      'knowledge.knolo',
      'plan.json',
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('evaluateCompiled validates inputs, rejects prototype-inherited fields and revoked Proxies, and passes on valid data', () => {
  const { image, compiled } = makeValidCompiled();
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();

  assert.throws(() => evaluateCompiled(null, compiled), TypeError);
  assert.throws(() => evaluateCompiled(revoked.proxy, compiled), TypeError);
  assert.throws(() => evaluateCompiled(image, null), TypeError);
  assert.throws(() => evaluateCompiled(image, revoked.proxy), TypeError);

  const inheritedImage = Object.create({ bytes: image.bytes });
  assert.throws(() => evaluateCompiled(inheritedImage, compiled), TypeError);
  const inheritedCompiled = Object.create({ sidecar: compiled.sidecar });
  assert.throws(() => evaluateCompiled(image, inheritedCompiled), TypeError);

  const sabView = new Uint8Array(new SharedArrayBuffer(8));
  assert.throws(
    () => evaluateCompiled({ bytes: sabView }, compiled),
    TypeError
  );

  const { result, verdict } = evaluateCompiled(image, compiled);
  assert.equal(result.status, 'SATISFIED');
  assert.equal(verdict.ok, true);
  assert.notEqual(cancelPlan(), cancelPlan());
});

test('rejects boxed primitives and Symbol.toStringTag-spoofed TypedArrays', () => {
  assert.throws(
    () => chunkImage('actor:1', [new String('boxed')]),
    TypeError
  );
  const spoofed = new Int8Array(8);
  Object.defineProperty(spoofed, Symbol.toStringTag, { value: 'Uint8Array' });
  assert.throws(
    () => evaluateCompiled({ bytes: spoofed }, { sidecar: {} }),
    TypeError
  );
  const sab = new SharedArrayBuffer(8);
  Object.defineProperty(sab, Symbol.toStringTag, { value: 'ArrayBuffer' });
  assert.throws(
    () => evaluateCompiled({ bytes: new Uint8Array(sab) }, { sidecar: {} }),
    TypeError
  );
});
