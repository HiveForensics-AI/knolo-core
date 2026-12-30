import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runReceiptCli } from '../bin/receipt.mjs';

test('runReceiptCli validates dense NUL-free argv, rejects duplicate/blank/short flags, and blocks own __proto__ JSON', async () => {
  await assert.rejects(() => runReceiptCli(null), /array of strings/);

  const sparse = ['verify', 'b.json', '--pack', 'p.knolo'];
  delete sparse[1];
  await assert.rejects(() => runReceiptCli(sparse), /must be strings/);

  await assert.rejects(
    () => runReceiptCli(['verify', 'b\0.json', '--pack', 'p.knolo']),
    /NUL bytes/
  );
  await assert.rejects(
    () => runReceiptCli(['verify', 'b.json', '--pack', '   ']),
    /--pack requires a value/
  );
  await assert.rejects(
    () =>
      runReceiptCli([
        'verify',
        'b.json',
        '--pack',
        'a.knolo',
        '--pack',
        'b.knolo',
      ]),
    /Duplicate option --pack/
  );
  await assert.rejects(
    () => runReceiptCli(['verify', '-x', '--pack', 'a.knolo']),
    /Unknown option -x/
  );

  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-receipt-proto-'));
  try {
    const bundlePath = path.join(dir, 'bundle.json');
    writeFileSync(bundlePath, '{"__proto__":{"polluted":true}}', 'utf8');
    await assert.rejects(
      () =>
        runReceiptCli(
          ['verify', bundlePath, '--pack', path.join(dir, 'p.knolo')],
          {
            cwd: dir,
            core: {
              verifyKnoloReceiptBundleV1: () => ({ ok: true }),
              mountKnowledgeImageV5: () => ({}),
            },
          }
        ),
      /must not contain an own __proto__ key/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('receipt.mjs uses lstatSync in refuseOverwrite instead of existsSync', () => {
  const source = readFileSync(
    new URL('../bin/receipt.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(
    source.includes('lstatSync(filePath, { throwIfNoEntry: false })'),
    true
  );
  assert.equal(source.includes('existsSync'), false);
});

test('runReceiptCli rejects revoked Proxy, huge sparse array in O(1), 0->-0 mutating length, and single-reads argv elements', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable(['verify'], {});
  revoke();
  await assert.rejects(() => runReceiptCli(revoked), /array of strings/);

  const hugeSparse = new Array(10_000_000);
  const t0 = performance.now();
  await assert.rejects(() => runReceiptCli(hugeSparse), /must be strings/);
  assert.ok(performance.now() - t0 < 200);

  let lenReads = 0;
  const mutZero = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runReceiptCli(mutZero),
    /must not mutate during parsing/
  );

  let elemReads = 0;
  const singleReadArgs = new Proxy(['verify', '-x'], {
    get(target, prop, receiver) {
      if (prop === '0') elemReads += 1;
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runReceiptCli(singleReadArgs),
    /Unknown option -x/
  );
  assert.equal(elemReads, 1);
});
