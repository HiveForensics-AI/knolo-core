import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { initBox } from '../dist/init.js';

test('initBox snapshots request fields once and rejects prototype-stripped errors, sparse roots, and NUL paths', async () => {
  const strippedErr = Object.setPrototypeOf(new Error('x'), null);
  await assert.rejects(() => initBox(strippedErr), /plain object/);

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-box-init-guard-'));
  try {
    await assert.rejects(
      () => initBox({ configPath: 'bad\0.json', roots: [], home: dir }),
      /NUL-free path/
    );
    await assert.rejects(
      () =>
        initBox({
          configPath: path.join(dir, 'box.json'),
          roots: [],
          home: 'bad\0home',
        }),
      /NUL-free path/
    );

    const sparse = [dir];
    delete sparse[0];
    await assert.rejects(
      () =>
        initBox({
          configPath: path.join(dir, 'box.json'),
          roots: sparse,
          home: dir,
        }),
      /must not be sparse/
    );

    // Single-read TOCTOU: force and merge getters must only be read once
    let forceReads = 0;
    let mergeReads = 0;
    const cfgPath = path.join(dir, 'box.json');
    const hubSkills = path.join(dir, '.knolo', 'skills');
    mkdirSync(path.join(dir, '.knolo'), { recursive: true });

    const req = {
      configPath: cfgPath,
      roots: [],
      home: dir,
      tolerant: true,
      hubSkills,
      get force() {
        forceReads += 1;
        return forceReads === 1 ? true : false;
      },
      get merge() {
        mergeReads += 1;
        return false;
      },
    };
    const res = await initBox(req);
    assert.equal(forceReads, 1);
    assert.equal(mergeReads, 1);
    assert.equal(res.scopes.skills.roots.length, 1);

    // Revoked Proxy and prototype-stripped WeakRef/FinalizationRegistry/Promise fail closed.
    const validShape = { configPath: cfgPath, roots: [], home: dir };
    const { proxy: revokedReq, revoke: revokeReq } = Proxy.revocable(
      validShape,
      {}
    );
    revokeReq();
    const strippedWeakRef = Object.assign(
      Object.setPrototypeOf(new WeakRef({}), null),
      validShape
    );
    const strippedRegistry = Object.assign(
      Object.setPrototypeOf(new FinalizationRegistry(() => {}), null),
      validShape
    );
    const strippedPromise = Object.assign(
      Object.setPrototypeOf(Promise.resolve(1), null),
      validShape
    );
    const strippedRejected = Object.assign(
      Object.setPrototypeOf(Promise.reject(new Error('silent')), null),
      validShape
    );
    Promise.prototype.then.call(
      strippedRejected,
      () => {},
      () => {}
    );
    for (const badReq of [
      revokedReq,
      strippedWeakRef,
      strippedRegistry,
      strippedPromise,
      strippedRejected,
    ]) {
      await assert.rejects(
        () => initBox(badReq),
        (err) => err?.code === 'BOX_CONFIG' && /plain object/.test(err.message)
      );
    }

    const { proxy: revokedRoots, revoke: revokeRoots } = Proxy.revocable(
      [],
      {}
    );
    revokeRoots();
    await assert.rejects(
      () => initBox({ configPath: cfgPath, roots: revokedRoots, home: dir }),
      (err) => err?.code === 'BOX_CONFIG' && /array of paths/.test(err.message)
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
