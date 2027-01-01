import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readLockfile } from '../bin/registry/lockfile.mjs';

const cli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));
const pin = { version: '1.0.0', sha256: 'a'.repeat(64) };
const registry = 'https://hub.example.test';

function files(t, before, after) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-lock-diff-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const paths = ['before lock.json', 'after lock.json'];
  const contents = [JSON.stringify(before), `\uFEFF${JSON.stringify(after)}`];
  paths.forEach((name, i) => writeFileSync(path.join(cwd, name), contents[i]));
  return {
    paths: paths.map((name) => path.join(cwd, name)),
    diff() {
      const result = spawnSync(
        process.execPath,
        [cli, 'lock', 'diff', ...paths],
        {
          cwd,
          encoding: 'utf8',
          env: { ...process.env, KNOLO_HUB_URL: 'invalid:must-not-be-used' },
        }
      );
      paths.forEach((name, i) =>
        assert.equal(readFileSync(path.join(cwd, name), 'utf8'), contents[i])
      );
      return result;
    },
  };
}

test('lockfile reader accepts both review snapshots', async (t) => {
  const snapshot = { registry, packs: { 'museum/map': pin } };
  const { paths } = files(t, snapshot, snapshot);
  for (const file of paths) {
    assert.deepEqual(await readLockfile(file, { required: true }), snapshot);
  }
});

test('lock diff ignores key order, registry spelling and non-pin metadata', (t) => {
  const { diff } = files(
    t,
    { registry, packs: { 'museum/zoo': pin, 'museum/art': pin } },
    {
      registry: 'https://HUB.example.test:443/',
      packs: {
        'museum/art': { sha256: pin.sha256, version: pin.version },
        'museum/zoo': { ...pin, license: 'MIT' },
      },
    }
  );
  const result = diff();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { registry: null, changes: [] });
});

test('lock diff reports a registry-only change without falling back to the environment', (t) => {
  const packs = { 'museum/map': pin };
  const result = files(t, { packs }, { registry, packs }).diff();
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: { before: null, after: registry },
    changes: [],
  });
});

test('lock diff reports a state-root-only change under the same registry', (t) => {
  const after = { ...pin, stateRoot: `sha256-${pin.sha256}` };
  const { diff } = files(
    t,
    { registry, packs: { 'museum/map': pin } },
    { registry, packs: { 'museum/map': after } }
  );
  const result = diff();
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: null,
    changes: [{ name: 'museum/map', before: pin, after }],
  });
});

test('lock diff rejects a malformed second snapshot without printing partial changes', (t) => {
  for (const after of [
    {},
    { packs: { 'museum/map': { ...pin, sha256: [pin.sha256] } } },
    { packs: { 'museum/map': { ...pin, stateRoot: 'bad' } } },
  ]) {
    const result = files(t, { packs: { 'museum/art': pin } }, after).diff();
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /packs is required|Invalid lockfile pin/);
  }
});

test('lock diff reports a digest-only change at the same version', (t) => {
  const after = { ...pin, sha256: 'b'.repeat(64) };
  const { diff } = files(
    t,
    { registry, packs: { 'museum/map': pin } },
    { registry, packs: { 'museum/map': after } }
  );
  const result = diff();
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: null,
    changes: [{ name: 'museum/map', before: pin, after }],
  });
});

test('lock diff reports a single addition', (t) => {
  const { diff } = files(
    t,
    { registry, packs: {} },
    { registry, packs: { 'museum/map': pin } }
  );
  const result = diff();
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: null,
    changes: [{ name: 'museum/map', before: null, after: pin }],
  });
});

test('lock diff reports a single removal', (t) => {
  const { diff } = files(
    t,
    { registry, packs: { 'museum/map': pin } },
    { registry, packs: {} }
  );
  const result = diff();
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: null,
    changes: [{ name: 'museum/map', before: pin, after: null }],
  });
});

test('lock diff reports a same-version digest change, additions and removals in name order', (t) => {
  const replacement = { ...pin, sha256: 'b'.repeat(64) };
  const { diff } = files(
    t,
    { registry, packs: { 'museum/map': pin, 'museum/zoo': pin } },
    { registry, packs: { 'museum/map': replacement, 'museum/art': pin } }
  );
  const result = diff();
  assert.equal(result.stderr, '');
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), {
    registry: null,
    changes: [
      { name: 'museum/art', before: null, after: pin },
      { name: 'museum/map', before: pin, after: replacement },
      { name: 'museum/zoo', before: pin, after: null },
    ],
  });
});

test('lock diff writes the complete JSON report to a pipe before exiting', (t) => {
  const before = {};
  const after = {};
  const changes = [];
  for (let i = 0; i < 1024; i++) {
    const name = `museum/exhibit-${String(i).padStart(4, '0')}`;
    before[name] = pin;
    after[name] = { ...pin, version: `2.0.${i}` };
    changes.push({ name, before: pin, after: after[name] });
  }
  const { diff } = files(
    t,
    { registry, packs: before },
    { registry, packs: after }
  );
  const result = diff();
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr, '');
  assert.ok(Buffer.byteLength(result.stdout) > 64 * 1024);
  assert.deepEqual(JSON.parse(result.stdout), { registry: null, changes });
});
