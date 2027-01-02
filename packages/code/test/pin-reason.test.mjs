import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildCodeImage,
  loadCodeImage,
  PACK_NAME,
  PIN_NAME,
} from '../dist/build.js';
import { CodeImageError } from '../dist/errors.js';

async function withBuiltWorkspace(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-code-pin-reason-'));
  try {
    await writeFile(
      path.join(dir, 'sample.ts'),
      'export function add(a: number, b: number) { return a + b; }\n',
      'utf8'
    );
    const pin = await buildCodeImage(dir);
    const knoloDir = path.join(dir, '.knolo');
    return await fn({
      dir,
      pin,
      pinFile: path.join(knoloDir, PIN_NAME),
      packFile: path.join(knoloDir, PACK_NAME),
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('loadCodeImage pin validation names the exact invalid pin field and why', async () => {
  await withBuiltWorkspace(async ({ dir, pin, pinFile, packFile }) => {
    await writeFile(pinFile, '[]', 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is unreadable\. Pin must be a JSON object, got array\./.test(
          err.message
        )
    );

    await writeFile(pinFile, '{bad-json', 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /^The code image pin is not JSON\. .+/.test(err.message)
    );

    await writeFile(pinFile, JSON.stringify({ ...pin, version: 2 }), 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. version must be 1, got 2\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, fileSha256: 123 }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. fileSha256 must be a string, got number\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, fileSha256: 'not-a-sha' }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. fileSha256 must match "sha256-<64 lowercase hex>"\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, packDigest: 'bad-digest' }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. packDigest must match "sha256-<64 lowercase hex>"\./.test(
          err.message
        )
    );

    await writeFile(pinFile, JSON.stringify({ ...pin, docs: -1 }), 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. docs must be a non-negative safe integer, got -1\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, chunkers: 'ts' }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. chunkers must be a non-empty array, got string\./.test(
          err.message
        )
    );

    await writeFile(pinFile, JSON.stringify({ ...pin, chunkers: [] }), 'utf8');
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. chunkers must not be empty\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, chunkers: ['py', 7] }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. chunkers\[1\] must be a string, got number\./.test(
          err.message
        )
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, chunkers: ['py', '   '] }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        /The code image pin is incomplete\. chunkers\[1\] must not be blank\./.test(
          err.message
        )
    );

    const wrongSha = `sha256-${'0'.repeat(64)}`;
    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, fileSha256: wrongSha }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        err.message.includes('The code image bytes do not match the pin.') &&
        err.message.includes(`Expected ${wrongSha}, got ${pin.fileSha256}.`)
    );

    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, packDigest: wrongSha }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PIN_MISMATCH' &&
        err.message.includes('The code image digest does not match the pin.') &&
        err.message.includes(`Expected ${wrongSha}, got ${pin.packDigest}.`)
    );

    // Hostile version string is sanitized (no newlines, ANSI escapes, or unbounded output).
    const hostileVersion = `\n\x1b[31mBADVER\x1b[0m${'v'.repeat(50000)}`;
    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, version: hostileVersion }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) => {
        assert.ok(err instanceof CodeImageError);
        assert.equal(err.code, 'CODE_PIN_MISMATCH');
        assert.match(
          err.message,
          /The code image pin is incomplete\. version must be 1, got "/
        );
        assert.equal(err.message.includes('\n'), false);
        assert.equal(err.message.includes('\x1b'), false);
        assert.ok(err.message.length < 300);
        return true;
      }
    );

    // Restore valid pin, verify corrupted pack reports mount detail.
    const originalPack = await readFile(packFile);
    await writeFile(pinFile, JSON.stringify(pin), 'utf8');
    const badPack = Buffer.from('not-a-knolo-pack', 'utf8');
    await writeFile(packFile, badPack);
    const { sha256 } = await import('../dist/build.js');
    await writeFile(
      pinFile,
      JSON.stringify({ ...pin, fileSha256: sha256(badPack) }),
      'utf8'
    );
    await assert.rejects(
      () => loadCodeImage(dir),
      (err) =>
        err instanceof CodeImageError &&
        err.code === 'CODE_PACK_INVALID' &&
        /^The code image could not be mounted\. .+/.test(err.message)
    );
    await writeFile(packFile, originalPack);
  });
});

test('loadCodeImage pin diagnostics fail closed on revoked Proxy values without throwing TypeError', async () => {
  await withBuiltWorkspace(async ({ dir, pin }) => {
    const { proxy: revoked, revoke } = Proxy.revocable({}, {});
    revoke();
    const realParse = JSON.parse;
    try {
      JSON.parse = () => revoked;
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is unreadable\. Pin must be a JSON object, got object\./.test(
            err.message
          )
      );

      JSON.parse = () => ({ ...pin, version: revoked });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. version must be 1, got object\./.test(
            err.message
          )
      );

      JSON.parse = () => ({ ...pin, chunkers: revoked });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. chunkers must be a non-empty array, got object\./.test(
            err.message
          )
      );
    } finally {
      JSON.parse = realParse;
    }
  });
});

test('loadCodeImage pin diagnostics fail closed on throwing Proxy traps and -0 docs without leaking TypeError', async () => {
  await withBuiltWorkspace(async ({ dir, pin }) => {
    const realParse = JSON.parse;
    try {
      const throwingPinRecord = new Proxy(pin, {
        getOwnPropertyDescriptor(target, prop) {
          if (prop === 'version') throw new TypeError('pin-desc-boom');
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
      });
      JSON.parse = () => throwingPinRecord;
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is unreadable\./.test(err.message)
      );

      const throwingChunkersDesc = new Proxy(['ts'], {
        getOwnPropertyDescriptor(target, prop) {
          if (prop === '0') throw new TypeError('chunkers-desc-boom');
          return Reflect.getOwnPropertyDescriptor(target, prop);
        },
      });
      JSON.parse = () => ({ ...pin, chunkers: throwingChunkersDesc });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. chunkers\[0\] could not be read\./.test(
            err.message
          )
      );

      const throwingChunkersGet = new Proxy(['ts'], {
        get(target, prop, receiver) {
          if (prop === '0') throw new TypeError('chunkers-get-boom');
          return Reflect.get(target, prop, receiver);
        },
      });
      JSON.parse = () => ({ ...pin, chunkers: throwingChunkersGet });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. chunkers\[0\] could not be read\./.test(
            err.message
          )
      );

      const throwingChunkersLen = new Proxy(['ts'], {
        get(target, prop, receiver) {
          if (prop === 'length') throw new TypeError('chunkers-len-boom');
          return Reflect.get(target, prop, receiver);
        },
      });
      JSON.parse = () => ({ ...pin, chunkers: throwingChunkersLen });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. chunkers could not be read\./.test(
            err.message
          )
      );

      JSON.parse = () => ({ ...pin, docs: -0 });
      await assert.rejects(
        () => loadCodeImage(dir),
        (err) =>
          err instanceof CodeImageError &&
          err.code === 'CODE_PIN_MISMATCH' &&
          /The code image pin is incomplete\. docs must be a non-negative safe integer, got -0\./.test(
            err.message
          )
      );
    } finally {
      JSON.parse = realParse;
    }
  });
});
