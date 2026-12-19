import assert from 'node:assert/strict';
import test from 'node:test';
import { importJsonGraph } from '../dist/experimental/kar/authoring/index.js';

const FMT = 'ceg-import-map-1';

test('importJsonGraph fails closed on revoked Proxies at every nesting level', () => {
  const validMap = {
    format: FMT,
    concepts: { path: 'nodes', name: 'id', label: 'label' },
  };
  const validInput = { nodes: [{ id: 'c1', label: 'Concept 1' }] };

  const revokedMapping = Proxy.revocable(validMap, {});
  revokedMapping.revoke();
  const resMap = importJsonGraph(validInput, revokedMapping.proxy);
  assert.equal(resMap.ok, false);
  assert.ok(resMap.diagnostics.some((d) => d.severity === 'error'));

  const revokedInput = Proxy.revocable(validInput, {});
  revokedInput.revoke();
  const resInput = importJsonGraph(revokedInput.proxy, validMap);
  assert.equal(resInput.ok, false);
  assert.ok(resInput.diagnostics.some((d) => d.severity === 'error'));

  const revokedSection = Proxy.revocable({ path: 'nodes', name: 'id' }, {});
  revokedSection.revoke();
  const resSection = importJsonGraph(validInput, {
    format: FMT,
    concepts: revokedSection.proxy,
  });
  assert.equal(resSection.ok, false);
  assert.ok(resSection.diagnostics.some((d) => d.severity === 'error'));

  const revokedRows = Proxy.revocable([{ id: 'c1' }], {});
  revokedRows.revoke();
  const resRows = importJsonGraph({ nodes: revokedRows.proxy }, validMap);
  assert.equal(resRows.ok, false);
  assert.ok(resRows.diagnostics.some((d) => d.severity === 'error'));

  const revokedRow = Proxy.revocable({ id: 'c1' }, {});
  revokedRow.revoke();
  const resRow = importJsonGraph({ nodes: [revokedRow.proxy] }, validMap);
  assert.equal(resRow.ok, false);
  assert.ok(resRow.diagnostics.some((d) => d.severity === 'error'));

  const revokedReqs = Proxy.revocable(['r1'], {});
  revokedReqs.revoke();
  const resReqs = importJsonGraph(
    { b: [{ c: 'a', e: 'ev', reqs: revokedReqs.proxy }] },
    {
      format: FMT,
      bindings: {
        path: 'b',
        concept: 'c',
        evidence: 'e',
        requirements: 'reqs',
      },
    }
  );
  assert.equal(resReqs.ok, false);
  assert.ok(resReqs.diagnostics.some((d) => d.severity === 'error'));
});

test('importJsonGraph fails closed on throwing getters, Symbol.toStringTag, and ownKeys traps', () => {
  const validMap = {
    format: FMT,
    concepts: { path: 'nodes', name: 'id', label: 'label' },
  };

  const throwingTag = {
    get [Symbol.toStringTag]() {
      throw new Error('boom tag');
    },
  };
  const resTag = importJsonGraph({ nodes: [throwingTag] }, validMap);
  assert.equal(resTag.ok, false);
  assert.ok(resTag.diagnostics.some((d) => d.severity === 'error'));

  const throwingRow = {};
  Object.defineProperty(throwingRow, 'id', {
    enumerable: true,
    get() {
      throw new Error('boom getter');
    },
  });
  const resGetter = importJsonGraph({ nodes: [throwingRow] }, validMap);
  assert.equal(resGetter.ok, false);
  assert.ok(resGetter.diagnostics.some((d) => d.severity === 'error'));

  const throwingPath = {};
  Object.defineProperty(throwingPath, 'nodes', {
    enumerable: true,
    get() {
      throw new Error('boom path');
    },
  });
  const resPath = importJsonGraph(throwingPath, validMap);
  assert.equal(resPath.ok, false);
  assert.ok(resPath.diagnostics.some((d) => d.severity === 'error'));

  const throwingOwnKeys = new Proxy(
    { format: FMT, concepts: { path: 'nodes', name: 'id' } },
    {
      ownKeys() {
        throw new Error('boom ownKeys');
      },
    }
  );
  const resKeys = importJsonGraph({ nodes: [{ id: 'c1' }] }, throwingOwnKeys);
  assert.equal(resKeys.ok, false);
  assert.ok(resKeys.diagnostics.some((d) => d.severity === 'error'));
});

test('importJsonGraph reads getters once (no TOCTOU) and rejects invalid Proxy array lengths', () => {
  let idReads = 0;
  let labelReads = 0;
  const row = {};
  Object.defineProperty(row, 'id', {
    enumerable: true,
    get() {
      idReads += 1;
      return idReads === 1 ? 'c1' : 999;
    },
  });
  Object.defineProperty(row, 'label', {
    enumerable: true,
    get() {
      labelReads += 1;
      return labelReads === 1 ? 'Label' : 999;
    },
  });
  const res = importJsonGraph(
    { nodes: [row] },
    { format: FMT, concepts: { path: 'nodes', name: 'id', label: 'label' } }
  );
  assert.equal(res.ok, true);
  assert.equal(idReads, 1);
  assert.equal(labelReads, 1);
  assert.equal(res.source.concepts.c1.label, 'Label');

  for (const badLen of [-0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    const badLenProxy = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') {
          return {
            value: badLen,
            writable: true,
            enumerable: false,
            configurable: false,
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
      get(target, prop, receiver) {
        if (prop === 'length') return badLen;
        return Reflect.get(target, prop, receiver);
      },
    });
    const badRes = importJsonGraph(
      { nodes: badLenProxy },
      { format: FMT, concepts: { path: 'nodes', name: 'id' } }
    );
    assert.equal(badRes.ok, false);
    assert.ok(badRes.diagnostics.some((d) => d.severity === 'error'));
  }
});
