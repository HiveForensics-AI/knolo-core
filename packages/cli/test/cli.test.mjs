import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  mkdtempSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { csvParts } from '../bin/csv-text.mjs';
import { htmlText } from '../bin/html-text.mjs';
import { numberFormat } from '../bin/number-format.mjs';
import { workbookSheets } from '../bin/sheet-text.mjs';
import { wordText } from '../bin/word-text.mjs';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

for (const phase of ['open', 'write']) {
  test(`artifact ${phase} failure rejects and cancels a stalled input`, () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'knolo-artifact-output-'));
    const script = `
      import fs from 'node:fs';
      import { Writable } from 'node:stream';
      import { syncBuiltinESMExports } from 'node:module';
      const [tempDir, moduleUrl, phase] = process.argv.slice(1);
      const failure = Object.assign(new Error('synthetic disk failure'), { code: 'ENOSPC' });
      const nativeCreate = fs.createWriteStream;
      fs.createWriteStream = (target, options) => {
        if (phase === 'write') {
          const output = nativeCreate(target, options);
          const nativeWrite = output._write;
          output._write = function(chunk, encoding, done) {
            nativeWrite.call(this, chunk, encoding, error => {
              setImmediate(() => done(error || failure));
            });
          };
          return output;
        }
        const output = new Writable({
          write(chunk, encoding, done) { setImmediate(() => done(failure)); }
        });
        if (phase === 'open') queueMicrotask(() => output.destroy(failure));
        return output;
      };
      syncBuiltinESMExports();
      const { downloadBlobToTemp } = await import(moduleUrl);
      let cancelled = false;
      const body = new ReadableStream({
        start(controller) {
          if (phase === 'write') controller.enqueue(new Uint8Array([42]));
        },
        cancel() { cancelled = true; }
      });
      try {
        await downloadBlobToTemp('https://artifact.invalid/pack', {
          tempDir, fetchImpl: async () => new Response(body)
        });
        process.exitCode = 2;
      } catch (error) {
        console.log(JSON.stringify({ code: error.code, cancelled }));
      }
    `;
    try {
      const result = spawnSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          script,
          tempDir,
          pathToFileURL(path.resolve('bin/registry/artifacts.mjs')).href,
          phase,
        ],
        { encoding: 'utf8', timeout: 5000 }
      );
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), {
        code: 'ENOSPC',
        cancelled: true,
      });
      assert.deepEqual(readdirSync(tempDir), []);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
}
for (const phase of ['length-mismatch', 'oversize-header', 'mkdir-failure']) {
  test(`artifact ${phase} cancels an unconsumed response`, async () => {
    const { downloadBlobToTemp, MAX_ARTIFACT_BYTES } = await import(
      '../bin/registry/artifacts.mjs'
    );
    const tempDir = mkdtempSync(path.join(tmpdir(), 'knolo-artifact-preflight-'));
    const blocker = path.join(tempDir, 'existing-file');
    writeFileSync(blocker, 'keep');
    let cancelled = false;
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([42]));
      },
      cancel() {
        cancelled = true;
      },
    });
    const response = new Response(body, {
      headers: {
        'content-length':
          phase === 'oversize-header' ? String(MAX_ARTIFACT_BYTES + 1) : '2',
      },
    });
    try {
      await assert.rejects(
        downloadBlobToTemp('https://artifact.invalid/pack', {
          tempDir: phase === 'mkdir-failure' ? blocker : tempDir,
          expectedSize: phase === 'length-mismatch' ? 1 : 0,
          fetchImpl: async () => response,
        }),
        phase === 'mkdir-failure'
          ? { code: 'EEXIST' }
          : phase === 'length-mismatch'
            ? /Content-Length 2 does not match manifest sizeBytes 1/
            : /250 MB limit/
      );
      assert.equal(cancelled, true);
      assert.equal(readFileSync(blocker, 'utf8'), 'keep');
      assert.deepEqual(readdirSync(tempDir), ['existing-file']);
    } finally {
      if (!body.locked) await body.cancel();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
}

for (const cancellation of ['pending', 'rejecting']) {
  test(`artifact pre-stream error survives ${cancellation} cancellation`, async () => {
    const { downloadBlobToTemp } = await import('../bin/registry/artifacts.mjs');
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
        return cancellation === 'pending'
          ? new Promise(() => {})
          : Promise.reject(new Error('cancellation failed'));
      },
    });
    let failure;
    const operation = downloadBlobToTemp('https://artifact.invalid/pack', {
      tempDir: tmpdir(),
      expectedSize: 1,
      fetchImpl: async () =>
        new Response(body, { headers: { 'content-length': '2' } }),
    }).catch(error => {
      failure = error;
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(cancelled, true);
    assert.match(
      failure?.message ?? 'download has not rejected',
      /Content-Length 2 does not match manifest sizeBytes 1/
    );
    await operation;
  });
}

for (const phase of [
  'no-body-progress',
  'partial-diagnostic',
  'long-diagnostic',
]) {
  test(`artifact error response ${phase} reports HTTP status without waiting for EOF`, async () => {
    const { downloadBlobToTemp } =
      await import('../bin/registry/artifacts.mjs');
    const tempDir = mkdtempSync(
      path.join(tmpdir(), 'knolo-artifact-http-error-')
    );
    let controller;
    let cancelled = false;
    const body = new ReadableStream({
      start(value) {
        controller = value;
        if (phase !== 'no-body-progress') {
          value.enqueue(
            new TextEncoder().encode(
              phase === 'long-diagnostic'
                ? 'retry later '.repeat(800)
                : 'retry\n later'
            )
          );
        }
      },
      cancel() {
        cancelled = true;
        // Cancellation itself must not delay the known HTTP failure.
        if (phase === 'partial-diagnostic') return new Promise(() => {});
        if (phase === 'long-diagnostic')
          return Promise.reject(new Error('cancel failed'));
      },
    });
    const operation = downloadBlobToTemp('https://artifact.invalid/pack', {
      tempDir,
      fetchImpl: async () => new Response(body, { status: 503 }),
    }).then(
      () => ({ resolved: true }),
      (error) => ({ error })
    );
    let timer;
    try {
      const result = await Promise.race([
        operation,
        new Promise((resolve) => {
          timer = setTimeout(() => resolve({ timedOut: true }), 2500);
        }),
      ]);
      assert.equal(
        result.timedOut,
        undefined,
        'HTTP failure waited for an unfinished error body'
      );
      assert.match(
        result.error?.message ?? 'no failure',
        /Artifact download failed with HTTP 503/
      );
      if (phase !== 'no-body-progress')
        assert.match(result.error.message, /retry later/);
      assert.ok(result.error.message.length <= 285, 'diagnostic remains short');
      assert.equal(cancelled, true);
      assert.deepEqual(readdirSync(tempDir), []);
    } finally {
      clearTimeout(timer);
      try {
        controller.close();
      } catch {}
      await operation;
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
}

test('artifact error response keeps a completed short diagnostic', async () => {
  const { downloadBlobToTemp } = await import('../bin/registry/artifacts.mjs');
  await assert.rejects(
    downloadBlobToTemp('https://artifact.invalid/pack', {
      tempDir: tmpdir(),
      fetchImpl: async () => new Response('retry\n later', { status: 503 }),
    }),
    /Artifact download failed with HTTP 503: retry later/
  );
});

const cliPackageJson = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
);

// DFX_BIN is passed to execFileSync, which cannot run a POSIX shim on
// Windows (the real dfx is a native dfx.exe there), so the shim-based
// tests stay POSIX-only.
const dfxShimSkip =
  process.platform === 'win32'
    ? 'DFX_BIN is execFileSync-ed; a POSIX shim cannot run on Windows.'
    : false;

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

// The suite builds POSIX shell command lines. Git for Windows ships bash on
// PATH, but there is no /bin/bash there, so resolve the name instead of the
// absolute Unix path on win32.
const posixShell = process.platform === 'win32' ? 'bash' : '/bin/bash';

function runShellCommand(command, { cwd, env = {} } = {}) {
  const captureDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-shell-'));
  const stdoutFile = path.join(captureDir, 'stdout.txt');
  const stderrFile = path.join(captureDir, 'stderr.txt');

  try {
    try {
      execSync(
        `${command} > ${shellQuote(stdoutFile)} 2> ${shellQuote(stderrFile)}`,
        {
          cwd,
          env: { ...process.env, ...env },
          shell: posixShell,
          encoding: 'utf8',
        }
      );
    } catch (error) {
      if (error?.status !== 0) {
        const stdout = existsSync(stdoutFile)
          ? readFileSync(stdoutFile, 'utf8')
          : '';
        const stderr = existsSync(stderrFile)
          ? readFileSync(stderrFile, 'utf8')
          : '';
        const wrapped = new Error((stderr || stdout || error.message).trim());
        wrapped.cause = error;
        wrapped.stdout = stdout;
        wrapped.stderr = stderr;
        throw wrapped;
      }
    }

    return {
      stdout: existsSync(stdoutFile) ? readFileSync(stdoutFile, 'utf8') : '',
      stderr: existsSync(stderrFile) ? readFileSync(stderrFile, 'utf8') : '',
    };
  } catch (error) {
    throw error;
  } finally {
    rmSync(captureDir, { recursive: true, force: true });
  }
}

function runCli(args, cwd, env = {}) {
  const command = ['node', cliPath, ...args].map(shellQuote).join(' ');
  return runShellCommand(command, { cwd, env }).stdout;
}

function npmPack(workdir, destination) {
  const out = runShellCommand(
    `npm pack --json --pack-destination ${shellQuote(destination)}`,
    {
      cwd: workdir,
      env: {
        ...process.env,
        npm_config_cache: path.join(destination, '.npm-cache'),
      },
    }
  ).stdout;
  // npm 12 keys pack results by package name; earlier releases emit an array.
  const parsed = JSON.parse(out);
  const results = Array.isArray(parsed) ? parsed : Object.values(parsed);
  assert.equal(results.length, 1, 'expected exactly one packed package');
  const [result] = results;
  return path.join(destination, result.filename);
}

function createFakeDfxHarness(prefix) {
  const cwd = mkdtempSync(path.join(tmpdir(), prefix));
  const scriptPath = path.join(cwd, 'fake-dfx.sh');
  const argsFile = path.join(cwd, 'args.txt');
  const didFile = path.join(cwd, 'args.did');

  writeFileSync(
    scriptPath,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$@" > "$FAKE_DFX_ARGS_FILE"
prev=""
for arg in "$@"; do
  if [ "$prev" = "--argument-file" ]; then
    cp "$arg" "$FAKE_DFX_DID_FILE"
  fi
  prev="$arg"
done
printf '{"ok":true}\n'
`,
    'utf8'
  );
  chmodSync(scriptPath, 0o755);

  return {
    env: {
      DFX_BIN: scriptPath,
      FAKE_DFX_ARGS_FILE: argsFile,
      FAKE_DFX_DID_FILE: didFile,
    },
    argsFile,
    didFile,
  };
}

test('packed @knolo/cli tarball includes expected runtime files only', () => {
  const packDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-pack-'));
  const cliDir = process.cwd();
  const tarballPath = npmPack(cliDir, packDir);

  // Use the basename with cwd=packDir so GNU tar does not read the
  // Windows drive letter in an absolute path as a remote host.
  const entries = runShellCommand(`tar -tzf ${shellQuote(path.basename(tarballPath))}`, {
    cwd: packDir,
  })
    .stdout.trim()
    .split('\n')
    .filter(Boolean);

  assert.ok(entries.includes('package/bin/knolo.mjs'));
  assert.ok(entries.includes('package/bin/registry/commands.mjs'));
  assert.ok(entries.includes('package/bin/registry/credentials.mjs'));
  assert.ok(entries.includes('package/bin/registry/http.mjs'));
  assert.ok(entries.includes('package/package.json'));
  assert.ok(
    entries.includes('package/templates/icp-knowledge-canister/dfx.json')
  );
  assert.equal(
    entries.some((entry) => entry.startsWith('package/test/')),
    false
  );
  assert.equal(
    entries.some((entry) => entry.startsWith('package/src/')),
    false
  );

  const packedPackageJson = JSON.parse(
    runShellCommand(
      `tar -xOf ${shellQuote(path.basename(tarballPath))} ${shellQuote('package/package.json')}`,
      { cwd: packDir }
    ).stdout
  );
  assert.equal(packedPackageJson.private, false);
  assert.equal(packedPackageJson.bin.knolo, 'bin/knolo.mjs');
  assert.equal(
    packedPackageJson.dependencies['@knolo/core'],
    cliPackageJson.dependencies['@knolo/core']
  );
});

test('init creates config and sample docs', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-init-'));
  const output = runCli(['init'], cwd);

  assert.match(output, /created knolo\.config\.json/);
  assert.ok(existsSync(path.join(cwd, 'knolo.config.json')));
  assert.ok(existsSync(path.join(cwd, 'docs/hello.md')));
});

test('build produces default pack', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-build-'));
  runCli(['init'], cwd);

  const output = runCli(['build'], cwd);
  assert.match(output, /indexed 1 files/);
  assert.ok(existsSync(path.join(cwd, 'dist/knowledge.knolo')));
});

test('build skips empty source files instead of failing', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-build-empty-'));
  runCli(['init'], cwd);
  writeFileSync(path.join(cwd, 'docs/todo.md'), '');
  writeFileSync(path.join(cwd, 'docs/blank.txt'), '  \n\n');

  const output = runCli(['build'], cwd);
  assert.match(output, /indexed 1 files/);
  assert.match(output, /skipped empty file docs\/blank\.txt/);
  assert.match(output, /skipped empty file docs\/todo\.md/);
  assert.ok(existsSync(path.join(cwd, 'dist/knowledge.knolo')));

  const result = JSON.parse(runCli(['query', 'knolo', '--json'], cwd));
  assert.deepEqual(
    result.hits.map((hit) => hit.source),
    ['docs/hello.md']
  );
});

test('build reports when every source file is empty', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-build-all-empty-'));
  runCli(['init'], cwd);
  writeFileSync(path.join(cwd, 'docs/hello.md'), '\n');

  assert.throws(
    () => runCli(['build'], cwd),
    /every supported file is empty \(docs\/hello\.md\)/i
  );
  assert.equal(existsSync(path.join(cwd, 'dist/knowledge.knolo')), false);
});

test('both CLI builds order relative document IDs by UTF-8 bytes', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-doc-order-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );

  // Byte order differs from linguistic collation, native Windows path order
  // (guides/ vs guides0) and UTF-16 order (U+E000 vs U+20BB7).
  const entries = [
    ['B.txt', 'first'],
    ['a.txt', 'second'],
    ['guides/一.txt', '班次 line 票价 4'],
    ['guides/中.txt', '班次 line 票价 7'],
    ['guides/汉字.txt', '班次 line 票价 9'],
    ['guides0.txt', 'third'],
    ['\uE000.txt', 'fourth'],
    ['𠮷.txt', 'fifth'],
  ];
  mkdirSync(path.join(cwd, 'docs', 'guides'), { recursive: true });
  for (const [id, text] of [...entries].reverse()) {
    writeFileSync(path.join(cwd, 'docs', id), text);
  }
  writeFileSync(
    path.join(cwd, 'knolo.config.json'),
    JSON.stringify({
      version: 1,
      sources: [{ name: 'docs', path: 'docs' }],
      output: { path: 'v4.knolo' },
    })
  );
  writeFileSync(path.join(cwd, 'docs', 'blank.txt'), '');
  writeFileSync(path.join(cwd, 'docs', 'Z.txt'), '  ');
  const v4 = runCli(['build'], cwd);
  const v3 = runCli(['icp', 'build-pack', 'docs', '--out', 'v3.knolo'], cwd);
  for (const report of [v3, v4]) {
    assert.match(
      report,
      /skipped empty file .*Z\.txt[\s\S]*skipped empty file .*blank\.txt/
    );
  }

  for (const format of [3, 4]) {
    const prefix = format === 4 ? 'docs/' : '';
    const docs = entries.map(([id, text]) => ({
      id: prefix + id,
      heading: path.basename(id),
      namespace: 'docs',
      text,
    }));
    const bytes = Uint8Array.from(
      readFileSync(path.join(cwd, 'v' + format + '.knolo'))
    );
    const pack = await core.mountPack({ src: bytes });
    assert.deepEqual(
      pack.docIds,
      docs.map((doc) => doc.id)
    );
    assert.deepEqual(bytes, await core.buildPack(docs, { format }));
    const [first] = core.query(pack, '票价 line', { topK: 1 });
    assert.equal(first.text, '班次 line 票价 4');
  }
});

test('inspect and verify expose the v4 container', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v4-inspect-'));
  runCli(['init'], cwd);
  runCli(['build'], cwd);

  const inspected = JSON.parse(
    runCli(['inspect', './dist/knowledge.knolo'], cwd)
  );
  assert.equal(inspected.format, 'v4');
  assert.ok(
    inspected.container.sections.some((section) => section.name === 'manifest')
  );

  const verified = JSON.parse(
    runCli(['verify', './dist/knowledge.knolo'], cwd)
  );
  assert.equal(verified.verified, true);
});

test('hub search maps filters and renders compact pack rows', async () => {
  const { runHubSearch } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  let requestUrl;
  const printed = [];
  const responseBody = {
    packs: [
      {
        id: 'acme/refund-policy',
        version: '1.2.0',
        format: 'V5',
        license: 'Apache-2.0',
        pulls: 18420,
        description: 'Customer support policy',
      },
    ],
  };
  const output = await runHubSearch(
    [
      'refund policy',
      '--format',
      'v5',
      '--license',
      'Apache-2.0',
      '--official',
      '--agents',
      '--research',
    ],
    {
      env: { KNOLO_HUB_URL: 'https://fixture.example' },
      fetchImpl: async (url) => {
        requestUrl = new URL(url);
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify(responseBody),
        };
      },
      print: (value) => printed.push(value),
    }
  );
  assert.equal(output.registry, 'https://fixture.example');
  assert.equal(requestUrl.pathname, '/api/v1/packs');
  assert.equal(requestUrl.searchParams.get('q'), 'refund policy');
  assert.equal(requestUrl.searchParams.get('format'), 'V5');
  assert.equal(requestUrl.searchParams.get('license'), 'Apache-2.0');
  assert.equal(requestUrl.searchParams.get('official'), 'true');
  assert.equal(requestUrl.searchParams.get('agents'), 'true');
  assert.equal(requestUrl.searchParams.get('research'), 'true');
  assert.match(
    printed[0],
    /NAME\s+VERSION\s+FORMAT\s+LICENSE\s+PULLS\s+DESCRIPTION/
  );
  assert.match(printed[0], /acme\/refund-policy/);
  assert.match(printed[0], /Customer support policy/);
});

test('hub search json mode preserves the response object', async () => {
  const { runHubSearch } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const responseBody = {
    packs: [
      { id: 'knolo/docs', version: '1.0.0', format: 'V5', topics: ['docs'] },
    ],
  };
  const printed = [];
  await runHubSearch(
    ['docs', '--json', '--registry', 'https://fixture.example'],
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(responseBody),
      }),
      print: (value) => printed.push(value),
    }
  );
  assert.deepEqual(JSON.parse(printed[0]), responseBody);
});

test('hub info renders the listing and supports json mode', async () => {
  const { runHubInfo } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const responseBody = {
    name: 'acme/refund-policy',
    publisher: 'acme',
    slug: 'refund-policy',
    description: 'Customer support policy',
    pack: {
      format: 'V5',
      version: '1.2.0',
      license: 'Apache-2.0',
      sizeBytes: 323584,
      docs: 12,
      blocks: 18,
      namespaces: ['support'],
      pulls: 18420,
      stars: 42,
      topics: ['refunds'],
    },
    latest: {
      version: '1.2.0',
      sha256:
        '21a9d04ea66f8a7da0b6427c6936e714d9e6b1f7d5c2a0b319f6e3d7a5b87a12',
      url: 'https://blob.example.test/sha256/21a9.knolo',
    },
  };
  const printed = [];
  await runHubInfo(
    ['acme/refund-policy', '--registry', 'https://fixture.example'],
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(responseBody),
      }),
      print: (value) => printed.push(value),
    }
  );
  assert.match(printed[0], /name\s+acme\/refund-policy/);
  assert.match(printed[0], /format\s+V5/);
  assert.match(
    printed[0],
    /sha256\s+21a9d04ea66f8a7da0b6427c6936e714d9e6b1f7d5c2a0b319f6e3d7a5b87a12/
  );

  await runHubInfo(
    ['acme/refund-policy', '--json', '--registry', 'https://fixture.example'],
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify(responseBody),
      }),
      print: (value) => printed.push(value),
    }
  );
  assert.deepEqual(JSON.parse(printed[1]), responseBody);
});

test('hub info renders a private pack without its Blob URL when the owner token matches', async () => {
  const { runHubLogin, runHubInfo } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-info-private-'));
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_InfoPrivateToken012345678901234567';
  const storedUrl =
    'https://store.private.blob.vercel-storage.com/sha256/21a9d04ea66f8a7da0b6427c6936e714d9e6b1f7d5c2a0b319f6e3d7a5b87a12.knolo';
  const responseBody = {
    name: 'acme/refund-policy',
    publisher: 'acme',
    slug: 'refund-policy',
    description: 'Customer support policy',
    visibility: 'private',
    pack: {
      format: 'V5',
      version: '1.2.0',
      license: 'Apache-2.0',
      visibility: 'private',
      blobUrl: '',
    },
    latest: {
      version: '1.2.0',
      sha256:
        '21a9d04ea66f8a7da0b6427c6936e714d9e6b1f7d5c2a0b319f6e3d7a5b87a12',
      url: '',
      visibility: 'private',
    },
  };
  const calls = [];
  const printed = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  await runHubInfo(['acme/refund-policy'], {
    env,
    homeDir,
    fetchImpl: async (url, init = {}) => {
      calls.push({ url: String(url), init });
      return jsonResponse(responseBody, 200);
    },
    print: (value) => printed.push(value),
  });
  assert.equal(
    calls[0].url,
    'https://hub.example.test/api/v1/packs/acme/refund-policy'
  );
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${token}`);
  assert.match(printed[0], /visibility\s+private/);
  assert.equal(/^url\s/m.test(printed[0]), false);
  assert.equal(printed[0].includes(storedUrl), false);
  assert.equal(printed[0].includes('blob.vercel-storage.com'), false);
});

test('hub info without a token reports a private pack as not found', async () => {
  const { runHubInfo } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-info-private-anon-')
  );
  const calls = [];
  await assert.rejects(
    () =>
      runHubInfo(
        ['acme/refund-policy', '--registry', 'https://fixture.example'],
        {
          homeDir,
          fetchImpl: async (url, init = {}) => {
            calls.push({ url: String(url), init });
            return jsonResponse(
              { error: 'Pack not found.', code: 'not_found' },
              404
            );
          },
          print: () => {},
        }
      ),
    /Pack not found/
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers.Authorization, undefined);
});

test('hub pack specs support omitted, exact, and latest versions', async () => {
  const { parsePackSpec } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/specs.mjs')).href
  );
  assert.deepEqual(parsePackSpec('acme/refund-policy'), {
    name: 'acme/refund-policy',
    publisher: 'acme',
    slug: 'refund-policy',
    version: 'latest',
  });
  assert.equal(parsePackSpec('acme/refund-policy@1.2.0').version, '1.2.0');
  assert.equal(parsePackSpec('acme/refund-policy@latest').version, 'latest');
});

test('hub registry configuration honors overrides and development defaults', async () => {
  const { normalizeRegistryUrl, registryApiUrl, resolveRegistryUrl } =
    await import(
      pathToFileURL(path.resolve(process.cwd(), 'bin/registry/config.mjs')).href
    );
  assert.equal(
    resolveRegistryUrl({ env: { KNOLO_HUB_URL: 'https://example.test/' } }),
    'https://example.test'
  );
  assert.equal(
    resolveRegistryUrl({
      value: 'https://override.test/',
      env: { KNOLO_HUB_URL: 'https://ignored.test' },
    }),
    'https://override.test'
  );
  assert.equal(
    resolveRegistryUrl({ env: { NODE_ENV: 'development' } }),
    'http://localhost:3000'
  );
  assert.equal(
    registryApiUrl('https://example.test', ['packs', 'acme', 'refund-policy'], {
      q: 'refund policy',
    }).toString(),
    'https://example.test/api/v1/packs/acme/refund-policy?q=refund+policy'
  );
  assert.throws(
    () => normalizeRegistryUrl('https://example.test/api'),
    /origin without a path/
  );
  assert.throws(
    () => normalizeRegistryUrl('https://example.test/\r\n'),
    /control characters or backslashes/
  );
  assert.throws(
    () => normalizeRegistryUrl('https://example.test\\evil'),
    /control characters or backslashes/
  );
  const inheritedEnv = Object.create({
    KNOLO_HUB_URL: 'https://evil.example',
    NODE_ENV: 'development',
  });
  assert.equal(resolveRegistryUrl({ env: inheritedEnv }), 'https://hub.knolo.dev');
  for (const badSeg of ['..', '.', '%2e%2e', '%2E', 'a/b', 'a\\b', 'a?b', '']) {
    assert.throws(
      () => registryApiUrl('https://example.test', ['packs', badSeg]),
      /path segment is invalid/
    );
  }
  const sparseSegs = ['packs'];
  sparseSegs.length = 2;
  assert.throws(
    () => registryApiUrl('https://example.test', sparseSegs),
    /must not be sparse/
  );
  const protoParams = JSON.parse('{"q":"ok","__proto__":{"polluted":true}}');
  assert.throws(
    () => registryApiUrl('https://example.test', ['packs'], protoParams),
    /searchParams must be a plain object/
  );
  assert.throws(
    () => registryApiUrl('https://example.test', ['packs'], { bad: {} }),
    /primitive value/
  );
});

test('hub http client preserves structured errors', async () => {
  const { RegistryError } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/errors.mjs')).href
  );
  const { getJson } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/http.mjs')).href
  );
  await assert.rejects(
    () =>
      getJson('https://fixture.example/api/v1/packs/missing', {
        fetchImpl: async () => ({
          ok: false,
          status: 404,
          text: async () =>
            JSON.stringify({ error: 'Pack not found.', code: 'not_found' }),
        }),
      }),
    (error) => {
      assert.equal(error instanceof RegistryError, true);
      assert.equal(error.status, 404);
      assert.equal(error.code, 'not_found');
      assert.equal(error.message, 'Pack not found.');
      return true;
    }
  );
});

test('hub 401 errors explain the Bearer header instead of blaming CLI tokens', async () => {
  const { getJson } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/http.mjs')).href
  );
  await assert.rejects(
    () =>
      getJson('https://fixture.example/api/v1/account', {
        headers: { Authorization: 'Bearer kno_example' },
        fetchImpl: async () =>
          jsonResponse(
            { error: 'Sign in required.', code: 'unauthenticated' },
            401
          ),
      }),
    (error) => {
      assert.match(error.message, /Authorization: Bearer kno_/);
      assert.match(
        error.message,
        /GitHub sign-in is only required to mint tokens/
      );
      assert.doesNotMatch(error.message, /do not accept CLI tokens/);
      return true;
    }
  );
});

test('hub commands are registered without loading the core runtime for help', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-help-'));
  assert.match(runCli(['search', '--help'], cwd), /Usage: knolo search/);
  assert.match(runCli(['ask', '--help'], cwd), /Usage: knolo ask/);
  assert.match(runCli(['ask', '--help'], cwd), /KNOLO_MODEL_API_KEY/);
  assert.match(runCli(['info', '--help'], cwd), /Usage: knolo info/);
  assert.match(runCli(['login', '--help'], cwd), /Usage: knolo login/);
  assert.match(
    runCli(['publish', '--help'], cwd),
    /Authorization: Bearer kno_/
  );
  assert.match(runCli(['publish', '--help'], cwd), /public Blob URL/);
  assert.match(runCli(['publish', '--help'], cwd), /--private/);
  assert.match(runCli(['yank', '--help'], cwd), /Authorization: Bearer kno_/);
});

test('root help lists every registered subcommand', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-root-help-'));
  const source = readFileSync(cliPath, 'utf8');
  const block = source.match(/const SUBCOMMANDS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(block, 'SUBCOMMANDS set not found in bin/knolo.mjs');
  const subcommands = [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(subcommands.length > 0);
  const help = runCli(['help'], cwd);
  const listed = new Set(
    help
      .split('\n')
      .map((line) => line.match(/^  (\S+)/)?.[1])
      .filter(Boolean)
  );
  const missing = subcommands.filter((name) => !listed.has(name));
  assert.deepEqual(
    missing,
    [],
    `missing from root help: ${missing.join(', ')}`
  );
});

test('hub credentials are local, restrictive, and offline', async () => {
  const { runHubLogin, runHubLogout, runHubWhoami } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-credentials-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const printed = [];

  await runHubLogin(['--token', ` ${token} `], {
    env,
    homeDir,
    print: (value) => printed.push(value),
  });

  const credentialsPath = path.join(
    homeDir,
    '.config',
    'knolo',
    'credentials.json'
  );
  // POSIX permission bits are not meaningful on Windows.
  if (process.platform !== 'win32') {
    assert.equal(statSync(credentialsPath).mode & 0o777, 0o600);
  }
  assert.deepEqual(JSON.parse(readFileSync(credentialsPath, 'utf8')), {
    registry: 'https://hub.example.test',
    token,
    prefix: token.slice(0, 12),
  });
  assert.equal(printed.join('\n').includes(token), false);
  assert.match(printed.join('\n'), /Authorization: Bearer kno_…/);

  const whoamiOutput = [];
  const identity = await runHubWhoami([], {
    env,
    homeDir,
    print: (value) => whoamiOutput.push(value),
  });
  assert.deepEqual(identity, {
    registry: 'https://hub.example.test',
    prefix: token.slice(0, 12),
  });
  assert.match(
    whoamiOutput.join('\n'),
    /registry https:\/\/hub\.example\.test/
  );
  assert.equal(whoamiOutput.join('\n').includes(token), false);

  const logoutOutput = [];
  const logout = await runHubLogout([], {
    env,
    homeDir,
    print: (value) => logoutOutput.push(value),
  });
  assert.equal(logout.removed, true);
  assert.equal(existsSync(credentialsPath), false);
  assert.match(logoutOutput[0], /logged out/);
  await assert.rejects(
    () => runHubWhoami([], { env, homeDir, print: () => {} }),
    /Not logged in/
  );
});

test('hub publish uses Bearer auth for Hub calls and never sends the token to Blob', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-publish-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-publish-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PublishToken012345678901234567890';
  const bytes = Buffer.from('tiny knolo artifact');
  const packPath = path.join(cwd, 'tiny.knolo');
  writeFileSync(packPath, bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pathname = `sha256/${digest}.knolo`;
  const grantUrl = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}`;
  const blobUrl = `https://blob-123.public.blob.vercel-storage.com/${pathname}`;
  const calls = [];
  const printed = [];

  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  const result = await runHubPublish(
    [
      './tiny.knolo',
      '--slug',
      'tiny',
      '--version',
      '1.0.0',
      '--license',
      'MIT',
    ],
    {
      env,
      cwd,
      homeDir,
      pollIntervalMs: 1,
      sleep: async (milliseconds) => assert.equal(milliseconds, 1),
      print: (value) => printed.push(value),
      fetchImpl: async (url, init = {}) => {
        const call = { url: String(url), init };
        calls.push(call);
        if (call.url.endsWith('/api/v1/account'))
          return jsonResponse({ account: { handle: 'acme' } }, 200);
        if (call.url.endsWith('/api/upload/token')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            contentLength: bytes.length,
          });
          return jsonResponse(
            { upload: { url: grantUrl, pathname }, pathname },
            201
          );
        }
        if (call.url === grantUrl) {
          assert.equal(init.method, 'PUT');
          assert.equal(init.headers.Authorization, undefined);
          assert.deepEqual(Buffer.from(init.body), bytes);
          return jsonResponse({ url: blobUrl, pathname }, 200);
        }
        if (call.url.endsWith('/api/upload/complete')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            url: blobUrl,
            sizeBytes: bytes.length,
            pathname,
          });
          return jsonResponse({ url: blobUrl }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/verify')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          assert.deepEqual(JSON.parse(init.body), { sha256: digest });
          return jsonResponse({ jobId: 'job-1' }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/jobs/job-1')) {
          return jsonResponse(
            calls.filter(({ url: candidate }) =>
              candidate.endsWith('/api/v1/publish/jobs/job-1')
            ).length === 1
              ? { status: 'running' }
              : { status: 'passed' },
            200
          );
        }
        if (call.url.endsWith('/api/v1/publish/drafts')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            slug: 'tiny',
            version: '1.0.0',
            license: 'MIT',
            attested: true,
          });
          return jsonResponse({ id: 'draft-1' }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/drafts/draft-1/release')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          return jsonResponse({ released: true }, 200);
        }
        throw new Error(`Unexpected Hub request: ${call.url}`);
      },
    }
  );

  assert.equal(result.name, 'acme/tiny');
  assert.equal(result.sha256, digest);
  assert.equal(result.url, blobUrl);
  assert.equal(env.PACKS_READ_WRITE_TOKEN, undefined);
  assert.deepEqual(
    calls.map(({ url }) => url),
    [
      'https://hub.example.test/api/v1/account',
      'https://hub.example.test/api/upload/token',
      grantUrl,
      'https://hub.example.test/api/upload/complete',
      'https://hub.example.test/api/v1/publish/verify',
      'https://hub.example.test/api/v1/publish/jobs/job-1',
      'https://hub.example.test/api/v1/publish/jobs/job-1',
      'https://hub.example.test/api/v1/publish/drafts',
      'https://hub.example.test/api/v1/publish/drafts/draft-1/release',
    ]
  );
  assert.equal(printed.join('\n').includes(token), false);
  assert.match(printed.join('\n'), /published acme\/tiny@1\.0\.0/);
});

test('hub publish refuses private Blob upload URLs before sending bytes', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-private-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-private-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PrivateToken012345678901234567890';
  const bytes = Buffer.from('private blob must fail');
  writeFileSync(path.join(cwd, 'private.knolo'), bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pathname = `sha256/${digest}.knolo`;
  const calls = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });

  await assert.rejects(
    () =>
      runHubPublish(
        [
          './private.knolo',
          '--slug',
          'private',
          '--version',
          '1.0.0',
          '--license',
          'MIT',
        ],
        {
          env,
          cwd,
          homeDir,
          fetchImpl: async (url, init = {}) => {
            calls.push({ url: String(url), init });
            if (String(url).endsWith('/api/v1/account'))
              return jsonResponse({ account: { handle: 'acme' } }, 200);
            if (String(url).endsWith('/api/upload/token')) {
              return jsonResponse(
                {
                  pathname,
                  upload: {
                    url: `https://store.private.blob.vercel-storage.com/${pathname}`,
                    pathname,
                  },
                },
                201
              );
            }
            throw new Error(`Unexpected Hub request: ${url}`);
          },
        }
      ),
    /Refusing private Blob URL.*public Blob URL/
  );
  assert.deepEqual(
    calls.map(({ url }) => url),
    [
      'https://hub.example.test/api/v1/account',
      'https://hub.example.test/api/upload/token',
    ]
  );
});

test('hub publish --private uses a private Blob host and omits the stored URL', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-publish-private-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-publish-private-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PrivatePublishToken012345678901234';
  const bytes = Buffer.from('private knolo artifact');
  writeFileSync(path.join(cwd, 'tiny.knolo'), bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pathname = `sha256/${digest}.knolo`;
  const grantUrl = `https://store.private.blob.vercel-storage.com/${pathname}?grant=1`;
  const blobUrl = `https://store.private.blob.vercel-storage.com/${pathname}`;
  const calls = [];
  const printed = [];

  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  const result = await runHubPublish(
    [
      './tiny.knolo',
      '--slug',
      'tiny',
      '--version',
      '1.0.0',
      '--license',
      'MIT',
      '--private',
    ],
    {
      env,
      cwd,
      homeDir,
      pollIntervalMs: 0,
      sleep: async () => {},
      print: (value) => printed.push(value),
      fetchImpl: async (url, init = {}) => {
        const call = { url: String(url), init };
        calls.push(call);
        if (call.url.endsWith('/api/v1/account'))
          return jsonResponse({ account: { handle: 'acme' } }, 200);
        if (call.url.endsWith('/api/upload/token')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            contentLength: bytes.length,
            visibility: 'private',
          });
          return jsonResponse(
            { upload: { url: grantUrl, pathname }, pathname },
            201
          );
        }
        if (call.url === grantUrl) {
          assert.equal(init.method, 'PUT');
          assert.equal(init.headers.Authorization, undefined);
          assert.deepEqual(Buffer.from(init.body), bytes);
          return jsonResponse({ url: blobUrl, pathname }, 200);
        }
        if (call.url.endsWith('/api/upload/complete')) {
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            url: blobUrl,
            sizeBytes: bytes.length,
            pathname,
            visibility: 'private',
          });
          return jsonResponse({ reused: false }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/verify')) {
          return jsonResponse({ jobId: 'job-private' }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/jobs/job-private')) {
          return jsonResponse({ status: 'passed' }, 200);
        }
        if (call.url.endsWith('/api/v1/publish/drafts')) {
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            slug: 'tiny',
            version: '1.0.0',
            license: 'MIT',
            attested: true,
            visibility: 'private',
          });
          return jsonResponse({ id: 'draft-private' }, 200);
        }
        if (
          call.url.endsWith('/api/v1/publish/drafts/draft-private/release')
        ) {
          return jsonResponse({ released: true }, 200);
        }
        throw new Error(`Unexpected Hub request: ${call.url}`);
      },
    }
  );

  assert.equal(result.visibility, 'private');
  assert.equal(Object.hasOwn(result, 'url'), false);
  assert.equal(JSON.stringify(result).includes(blobUrl), false);
  assert.equal(printed.join('\n').includes(blobUrl), false);
  assert.equal(printed.join('\n').includes(token), false);
  assert.match(printed.join('\n'), /visibility private/);
  assert.equal(
    calls.some(
      ({ url, init }) => url === grantUrl && init.headers?.Authorization
    ),
    false
  );
});

test('hub publish --private can complete a reused private artifact without a Blob URL', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-publish-reuse-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-publish-reuse-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PrivateReuseToken0123456789012345';
  const bytes = Buffer.from('reused private artifact');
  writeFileSync(path.join(cwd, 'tiny.knolo'), bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const pathname = `sha256/${digest}.knolo`;
  const calls = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  const result = await runHubPublish(
    [
      './tiny.knolo',
      '--slug',
      'tiny',
      '--version',
      '1.0.0',
      '--license',
      'MIT',
      '--private',
      '--json',
    ],
    {
      env,
      cwd,
      homeDir,
      pollIntervalMs: 0,
      sleep: async () => {},
      print: () => {},
      fetchImpl: async (url, init = {}) => {
        calls.push({ url: String(url), init });
        if (String(url).endsWith('/api/v1/account'))
          return jsonResponse({ account: { handle: 'acme' } }, 200);
        if (String(url).endsWith('/api/upload/token')) {
          return jsonResponse(
            {
              reused: true,
              pathname,
              visibility: 'private',
              artifact: {
                sha256: digest,
                sizeBytes: bytes.length,
                visibility: 'private',
              },
            },
            200
          );
        }
        if (String(url).endsWith('/api/upload/complete')) {
          assert.deepEqual(JSON.parse(init.body), {
            sha256: digest,
            sizeBytes: bytes.length,
            pathname,
            visibility: 'private',
          });
          return jsonResponse({ reused: true }, 200);
        }
        if (String(url).endsWith('/api/v1/publish/verify'))
          return jsonResponse({ jobId: 'job-reuse' }, 200);
        if (String(url).endsWith('/api/v1/publish/jobs/job-reuse'))
          return jsonResponse({ status: 'passed' }, 200);
        if (String(url).endsWith('/api/v1/publish/drafts'))
          return jsonResponse({ id: 'draft-reuse' }, 200);
        if (String(url).endsWith('/api/v1/publish/drafts/draft-reuse/release'))
          return jsonResponse({ released: true }, 200);
        throw new Error(`Unexpected Hub request: ${url}`);
      },
    }
  );
  assert.equal(result.visibility, 'private');
  assert.equal(Object.hasOwn(result, 'url'), false);
  assert.equal(
    calls.some(({ url }) => url.includes('blob.vercel-storage.com')),
    false
  );
});

test('hub publish --private prints the plan limit and writes nothing', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-publish-402-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-publish-402-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PlanLimitToken012345678901234567';
  writeFileSync(path.join(cwd, 'tiny.knolo'), Buffer.from('plan limit'));
  const before = readdirSync(cwd).sort();
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  await assert.rejects(
    () =>
      runHubPublish(
        [
          './tiny.knolo',
          '--slug',
          'tiny',
          '--version',
          '1.0.0',
          '--license',
          'MIT',
          '--private',
        ],
        {
          env,
          cwd,
          homeDir,
          fetchImpl: async (url) => {
            if (String(url).endsWith('/api/v1/account'))
              return jsonResponse({ account: { handle: 'acme' } }, 200);
            if (String(url).endsWith('/api/upload/token')) {
              return jsonResponse(
                {
                  error: 'Private packs require Business.',
                  code: 'plan_limit',
                  plan: 'free',
                  limit: 0,
                  used: 0,
                  upgradeUrl: 'https://hub.knolo.dev/dashboard/billing',
                },
                402
              );
            }
            throw new Error(`Unexpected Hub request: ${url}`);
          },
          print: () => {},
        }
      ),
    /Private packs require Business[\s\S]*dashboard\/billing/
  );
  assert.deepEqual(readdirSync(cwd).sort(), before);
});

test('hub publish requires the public Blob pathname to match the artifact digest', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-pathname-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-pathname-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_PathnameToken01234567890123456789';
  const bytes = Buffer.from('pathname must be checked');
  writeFileSync(path.join(cwd, 'pathname.knolo'), bytes);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const calls = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });

  await assert.rejects(
    () =>
      runHubPublish(
        [
          './pathname.knolo',
          '--slug',
          'pathname',
          '--version',
          '1.0.0',
          '--license',
          'MIT',
        ],
        {
          env,
          cwd,
          homeDir,
          fetchImpl: async (url, init = {}) => {
            calls.push({ url: String(url), init });
            if (String(url).endsWith('/api/v1/account'))
              return jsonResponse({ account: { handle: 'acme' } }, 200);
            if (String(url).endsWith('/api/upload/token')) {
              return jsonResponse(
                {
                  pathname: `sha256/${digest}.knolo.wrong`,
                  upload: {
                    url: 'https://vercel.com/api/blob/?pathname=wrong',
                    pathname: `sha256/${digest}.knolo.wrong`,
                  },
                },
                201
              );
            }
            throw new Error(`Unexpected Hub request: ${url}`);
          },
        }
      ),
    /Hub upload pathname is not locked/
  );
  assert.deepEqual(
    calls.map(({ url }) => url),
    [
      'https://hub.example.test/api/v1/account',
      'https://hub.example.test/api/upload/token',
    ]
  );
});

test('hub publish rejects loopback, private, link-local, and local-only Blob hosts', async () => {
  const { runHubLogin, runHubPublish } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const hosts = [
    'localhost',
    '127.0.0.1',
    '192.168.1.20',
    '169.254.1.20',
    '[::1]',
    'service.internal',
  ];

  for (const host of hosts) {
    const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-local-blob-'));
    const homeDir = mkdtempSync(
      path.join(tmpdir(), 'knolo-cli-hub-local-blob-home-')
    );
    const env = {
      KNOLO_HUB_URL: 'https://hub.example.test',
      XDG_CONFIG_HOME: path.join(homeDir, '.config'),
    };
    const token = 'kno_LocalHostToken0123456789012345678';
    const bytes = Buffer.from(`local Blob host ${host}`);
    writeFileSync(path.join(cwd, 'local.knolo'), bytes);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const pathname = `sha256/${digest}.knolo`;
    const grantUrl = `https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}`;
    await runHubLogin(['--token', token], { env, homeDir, print: () => {} });

    await assert.rejects(
      () =>
        runHubPublish(
          [
            './local.knolo',
            '--slug',
            'local',
            '--version',
            '1.0.0',
            '--license',
            'MIT',
          ],
          {
            env,
            cwd,
            homeDir,
            fetchImpl: async (url) => {
              if (String(url).endsWith('/api/v1/account'))
                return jsonResponse({ account: { handle: 'acme' } }, 200);
              if (String(url).endsWith('/api/upload/token')) {
                return jsonResponse(
                  { pathname, upload: { url: grantUrl, pathname } },
                  201
                );
              }
              if (String(url) === grantUrl) {
                return jsonResponse(
                  {
                    url: `https://${host}/sha256/${digest}.knolo`,
                    pathname,
                  },
                  200
                );
              }
              throw new Error(`Unexpected Hub request: ${url}`);
            },
          }
        ),
      /Blob URL.*public Blob URL|must be a public Vercel Blob pack URL/
    );
  }
});

test('hub write credentials cannot be sent to a different registry', async () => {
  const { runHubLogin, runHubPublish, runHubYank } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-registry-binding-home-')
  );
  const cwd = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-registry-binding-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_RegistryBindingToken01234567890123456';
  writeFileSync(path.join(cwd, 'bound.knolo'), Buffer.from('registry binding'));
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });

  const fetchImpl = async () => {
    throw new Error('The mismatched registry must be rejected before fetch.');
  };
  await assert.rejects(
    () =>
      runHubPublish(
        [
          './bound.knolo',
          '--slug',
          'bound',
          '--version',
          '1.0.0',
          '--license',
          'MIT',
          '--registry',
          'https://other.example.test',
        ],
        {
          env,
          cwd,
          homeDir,
          fetchImpl,
        }
      ),
    /Stored credentials belong to https:\/\/hub\.example\.test; refusing to send them to https:\/\/other\.example\.test/
  );
  await assert.rejects(
    () =>
      runHubYank(
        ['acme/bound@1.0.0', '--registry', 'https://other.example.test'],
        {
          env,
          homeDir,
          fetchImpl,
        }
      ),
    /Stored credentials belong to https:\/\/hub\.example\.test; refusing to send them to https:\/\/other\.example\.test/
  );
});

test('hub yank posts to the owner-only Bearer endpoint', async () => {
  const { runHubLogin, runHubYank } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-yank-home-'));
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const token = 'kno_YankToken012345678901234567890';
  const calls = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  const result = await runHubYank(['acme/tiny@1.0.0'], {
    env,
    homeDir,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ yanked: true }, 200);
    },
    print: () => {},
  });

  assert.equal(result.name, 'acme/tiny');
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    'https://hub.example.test/api/v1/packs/acme/tiny/1.0.0/yank'
  );
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${token}`);
  assert.equal(calls[0].init.body, undefined);
});

test('hub add fetches the manifest then Blob, verifies bytes, caches, and locks atomically', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    {
      id: 'refund.md',
      text: '# Refund policy\n\nCustomers may request a refund.',
    },
  ]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'acme/refund-policy',
    version: '1.2.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    license: 'Apache-2.0',
    sizeBytes: bytes.length,
    yanked: false,
    format: 'V4',
  };
  const calls = [];
  const printed = [];
  const warnings = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (calls.length === 1) return jsonResponse(manifest, 200);
    return {
      ok: true,
      status: 200,
      url: manifest.url,
      headers: new Headers({ 'content-length': String(bytes.length) }),
      arrayBuffer: async () =>
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ),
    };
  };
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-'));
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-'));

  const result = await runHubAdd(
    [
      'acme/refund-policy@1.2.0',
      '--registry',
      'https://hub.example.test',
      '--out',
      './dist/refund.knolo',
    ],
    {
      core,
      cwd,
      homeDir,
      fetchImpl,
      print: (value) => printed.push(value),
      warn: (value) => warnings.push(value),
    }
  );

  const cacheFile = path.join(
    homeDir,
    '.knolo',
    'cache',
    'sha256',
    `${digest}.knolo`
  );
  const lockfile = JSON.parse(
    readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8')
  );
  assert.equal(result.version, '1.2.0');
  assert.equal(result.path, path.join(cwd, 'dist/refund.knolo'));
  assert.deepEqual(lockfile, {
    registry: 'https://hub.example.test',
    packs: {
      'acme/refund-policy': {
        version: '1.2.0',
        sha256: digest,
        license: 'Apache-2.0',
      },
    },
  });
  assert.deepEqual(readFileSync(cacheFile), Buffer.from(bytes));
  assert.deepEqual(readFileSync(result.path), Buffer.from(bytes));
  if (process.platform !== 'win32') {
    assert.equal(statSync(cacheFile).mode & 0o777, 0o644);
  }
  assert.equal(calls.length, 2);
  assert.match(
    calls[0].url,
    /^https:\/\/hub\.example\.test\/api\/v1\/packs\/acme\/refund-policy\/1\.2\.0$/
  );
  assert.equal(calls[1].url, manifest.url);
  assert.equal(calls[1].init.headers, undefined);
  assert.match(printed.join('\n'), /added acme\/refund-policy@1\.2\.0/);
  assert.equal(warnings.length, 0);
});

test('hub add downloads a private pack through a signed URL and omits that URL', async () => {
  const { runHubLogin, runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    {
      id: 'refund.md',
      text: '# Refund policy\n\nCustomers may request a refund.',
    },
  ]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'acme/refund-policy',
    version: '1.2.0',
    sha256: digest,
    url: '',
    license: 'Apache-2.0',
    sizeBytes: bytes.length,
    yanked: false,
    format: 'V4',
    visibility: 'private',
  };
  const signedUrl = `https://store.private.blob.vercel-storage.com/sha256/${digest}.knolo?vercel-blob-signature=test`;
  const token = 'kno_AddPrivateToken012345678901234567';
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-private-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-add-private-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  const calls = [];
  const printed = [];
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  const result = await runHubAdd(['acme/refund-policy@1.2.0'], {
      env,
      core,
      cwd,
      homeDir,
      fetchImpl: async (url, init = {}) => {
        const call = { url: String(url), init };
        calls.push(call);
        if (call.url.endsWith('/download')) {
          assert.equal(init.headers.Authorization, `Bearer ${token}`);
          return jsonResponse(
            {
              url: signedUrl,
              expiresAt: '2026-11-15T00:05:00.000Z',
            },
            200
          );
        }
        if (call.url === signedUrl) {
          assert.equal(init.headers?.Authorization, undefined);
          return {
            ok: true,
            status: 200,
            url: signedUrl,
            headers: new Headers({ 'content-length': String(bytes.length) }),
            arrayBuffer: async () =>
              bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength
              ),
          };
        }
        assert.equal(init.headers.Authorization, `Bearer ${token}`);
        return jsonResponse(manifest, 200);
      },
      print: (value) => printed.push(value),
    }
  );
  const lockfile = JSON.parse(
    readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8')
  );
  assert.equal(result.sha256, digest);
  assert.equal(result.visibility, 'private');
  assert.equal(Object.hasOwn(result, 'url'), false);
  assert.deepEqual(lockfile.packs['acme/refund-policy'], {
    version: '1.2.0',
    sha256: digest,
    license: 'Apache-2.0',
  });
  assert.equal(calls.length, 3);
  assert.match(calls[1].url, /\/download$/);
  assert.equal(calls[2].url, signedUrl);
  assert.equal(printed.join('\n').includes(signedUrl), false);
  assert.match(printed.join('\n'), /visibility private/);
});

test('hub add refuses a private pack before download when no token is stored', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-private-anon-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-add-private-anon-home-')
  );
  const calls = [];
  await assert.rejects(
    () =>
      runHubAdd(['acme/refund-policy@1.2.0', '--registry', 'https://hub.example.test'], {
        cwd,
        homeDir,
        core: {},
        fetchImpl: async (url, init = {}) => {
          calls.push({ url: String(url), init });
          return jsonResponse(
            {
              name: 'acme/refund-policy',
              version: '1.2.0',
              sha256: 'a'.repeat(64),
              url: '',
              license: 'Apache-2.0',
              sizeBytes: 1,
              yanked: false,
              format: 'V4',
              visibility: 'private',
            },
            200
          );
        },
        print: () => {},
      }),
    /Private packs require a Hub token/
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.endsWith('/download'), false);
  assert.equal(existsSync(path.join(cwd, 'knolo.lock.json')), false);
});

test('hub add validates and locks a V5 Knowledge Image', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('hub add v5 test'),
        meta: {},
      },
    ],
  });
  const bytes = image.bytes;
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'knolo/v5-test',
    version: '5.0.0',
    sha256: digest,
    stateRoot: image.stateRoot,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    license: 'Apache-2.0',
    sizeBytes: bytes.length,
    yanked: false,
    format: 'V5',
  };
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-v5-'));
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-v5-'));
  const calls = [];
  await runHubAdd(
    ['knolo/v5-test@5.0.0', '--registry', 'https://hub.example.test'],
    {
      core,
      cwd,
      homeDir,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        if (calls.length === 1) return jsonResponse(manifest, 200);
        return {
          ok: true,
          status: 200,
          url: manifest.url,
          headers: new Headers({ 'content-length': String(bytes.length) }),
          arrayBuffer: async () =>
            bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength
            ),
        };
      },
      print: () => {},
    }
  );
  const lockfile = JSON.parse(
    readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8')
  );
  assert.equal(calls.length, 2);
  assert.equal(lockfile.packs['knolo/v5-test'].stateRoot, image.stateRoot);
});

test('hub add rejects V5 manifests without a stateRoot before downloading bytes', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const manifest = {
    name: 'knolo/v5-missing-state-root',
    version: '5.0.0',
    sha256: 'a'.repeat(64),
    url: 'https://blob.example.test/sha256/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.knolo',
    sizeBytes: 1,
    yanked: false,
    format: 'V5',
  };
  const calls = [];
  await assert.rejects(
    () =>
      runHubAdd(
        [
          'knolo/v5-missing-state-root@5.0.0',
          '--registry',
          'https://hub.example.test',
        ],
        {
          core,
          homeDir: mkdtempSync(
            path.join(tmpdir(), 'knolo-cli-hub-home-v5-missing-root-')
          ),
          fetchImpl: async (url, init) => {
            calls.push({ url: String(url), init });
            return jsonResponse(manifest, 200);
          },
        }
      ),
    /stateRoot is required for V5 manifests/
  );
  assert.equal(calls.length, 1);
});

test('hub add rejects a V5 artifact when the manifest omits its stateRoot', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: new TextEncoder().encode('missing manifest state root'),
        meta: {},
      },
    ],
  });
  const bytes = image.bytes;
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'knolo/v5-missing-state-root',
    version: '5.0.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    sizeBytes: bytes.length,
    yanked: false,
  };
  const cwd = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-add-v5-runtime-check-')
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-home-v5-runtime-check-')
  );
  await assert.rejects(
    () =>
      runHubAdd(
        [
          'knolo/v5-missing-state-root@5.0.0',
          '--registry',
          'https://hub.example.test',
        ],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(manifest, 200)
              : {
                  ok: true,
                  status: 200,
                  url: manifest.url,
                  headers: new Headers({
                    'content-length': String(bytes.length),
                  }),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                },
        }
      ),
    /V5 artifact requires manifest stateRoot/
  );
  assert.equal(existsSync(path.join(cwd, 'knolo.lock.json')), false);
  assert.equal(
    existsSync(
      path.join(homeDir, '.knolo', 'cache', 'sha256', `${digest}.knolo`)
    ),
    false
  );
});

test('hub add fails closed on digest mismatch without writing a lockfile', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    { id: 'doc.md', text: 'digest mismatch test' },
  ]);
  const manifest = {
    name: 'acme/digest-test',
    version: '1.0.0',
    sha256: '0'.repeat(64),
    url: 'https://blob.example.test/sha256/0000000000000000000000000000000000000000000000000000000000000000.knolo',
    sizeBytes: bytes.length,
    yanked: false,
  };
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-mismatch-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-home-mismatch-')
  );
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/digest-test@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(manifest, 200)
              : {
                  ok: true,
                  status: 200,
                  url: manifest.url,
                  headers: new Headers({
                    'content-length': String(bytes.length),
                  }),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                },
        }
      ),
    /artifact sha256 mismatch/
  );
  assert.equal(existsSync(path.join(cwd, 'knolo.lock.json')), false);
});

test('hub add rejects advertised and actual Blob size mismatches', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    { id: 'doc.md', text: 'size validation test' },
  ]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const makeManifest = (sizeBytes) => ({
    name: 'acme/size-test',
    version: '1.0.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    sizeBytes,
    yanked: false,
  });
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-size-'));
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-size-'));
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/size-test@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(makeManifest(bytes.length), 200)
              : {
                  ok: true,
                  status: 200,
                  url: makeManifest(bytes.length).url,
                  headers: new Headers({
                    'content-length': String(bytes.length + 1),
                  }),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                },
        }
      ),
    /Content-Length.*does not match manifest/
  );

  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/size-test@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          cwd: mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-body-size-')),
          homeDir: mkdtempSync(
            path.join(tmpdir(), 'knolo-cli-hub-home-body-size-')
          ),
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(makeManifest(bytes.length + 1), 200)
              : {
                  ok: true,
                  status: 200,
                  url: makeManifest(bytes.length + 1).url,
                  headers: new Headers(),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                },
        }
      ),
    /body length.*does not match manifest/
  );
});

test('hub add rejects non-HTTPS Blob URLs and invalid Knowledge Images', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const invalidBytes = Buffer.from('not a Knowledge Image');
  const digest = createHash('sha256').update(invalidBytes).digest('hex');
  const baseManifest = {
    name: 'acme/invalid-test',
    version: '1.0.0',
    sha256: digest,
    sizeBytes: invalidBytes.length,
    yanked: false,
  };

  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/invalid-test@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          homeDir: mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-http-')),
          fetchImpl: async (url) =>
            jsonResponse(
              {
                ...baseManifest,
                url: 'http://blob.example.test/artifact.knolo',
              },
              200
            ),
        }
      ),
    /Blob URL must use HTTPS/
  );

  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-invalid-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-home-invalid-')
  );
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/invalid-test@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(
                  {
                    ...baseManifest,
                    url: `https://blob.example.test/sha256/${digest}.knolo`,
                  },
                  200
                )
              : {
                  ok: true,
                  status: 200,
                  url: `https://blob.example.test/sha256/${digest}.knolo`,
                  headers: new Headers({
                    'content-length': String(invalidBytes.length),
                  }),
                  arrayBuffer: async () =>
                    invalidBytes.buffer.slice(
                      invalidBytes.byteOffset,
                      invalidBytes.byteOffset + invalidBytes.byteLength
                    ),
                },
        }
      ),
    /not a Knowledge Image/
  );
  assert.equal(existsSync(path.join(cwd, 'knolo.lock.json')), false);
  assert.equal(
    existsSync(
      path.join(homeDir, '.knolo', 'cache', 'sha256', `${digest}.knolo`)
    ),
    false
  );
});

test('hub add refuses missing artifacts and does not fetch an empty URL', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const manifest = {
    name: 'acme/not-uploaded',
    version: '1.0.0',
    sha256: '1'.repeat(64),
    url: '',
    sizeBytes: 0,
    yanked: false,
  };
  const calls = [];
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/not-uploaded', '--registry', 'https://hub.example.test'],
        {
          core,
          homeDir: mkdtempSync(
            path.join(tmpdir(), 'knolo-cli-hub-home-empty-')
          ),
          fetchImpl: async (url, init) => {
            calls.push({ url: String(url), init });
            return jsonResponse(manifest, 200);
          },
        }
      ),
    /artifact bytes are not stored yet/
  );
  assert.equal(calls.length, 1);
});

test('hub add refuses yanked versions unless forced', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([{ id: 'doc.md', text: 'yanked test' }]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'acme/yanked',
    version: '1.0.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    sizeBytes: bytes.length,
    yanked: true,
  };
  const response = () => ({
    ok: false,
    status: 410,
    text: async () =>
      JSON.stringify({ ...manifest, error: 'Version yanked.', code: 'yanked' }),
  });
  const refusedCalls = [];
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/yanked@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          homeDir: mkdtempSync(
            path.join(tmpdir(), 'knolo-cli-hub-home-yanked-')
          ),
          fetchImpl: async (url, init) => {
            refusedCalls.push({ url: String(url), init });
            return response();
          },
        }
      ),
    /version yanked.*--force/i
  );
  assert.equal(refusedCalls.length, 1);

  const warnings = [];
  const forcedCalls = [];
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-add-forced-'));
  await runHubAdd(
    ['acme/yanked@1.0.0', '--force', '--registry', 'https://hub.example.test'],
    {
      core,
      cwd,
      homeDir: mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-forced-')),
      fetchImpl: async (url, init) => {
        forcedCalls.push({ url: String(url), init });
        if (forcedCalls.length === 1) return response();
        return {
          ok: true,
          status: 200,
          url: manifest.url,
          headers: new Headers({ 'content-length': String(bytes.length) }),
          arrayBuffer: async () =>
            bytes.buffer.slice(
              bytes.byteOffset,
              bytes.byteOffset + bytes.byteLength
            ),
        };
      },
      warn: (value) => warnings.push(value),
      print: () => {},
    }
  );
  assert.equal(forcedCalls.length, 2);
  assert.match(warnings[0], /downloading yanked version/);
});

test('hub add maps a missing manifest to a stable not-found error', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/missing@9.9.9', '--registry', 'https://hub.example.test'],
        {
          core,
          fetchImpl: async () =>
            jsonResponse(
              { error: 'Pack version not found.', code: 'not_found' },
              404
            ),
          homeDir: mkdtempSync(path.join(tmpdir(), 'knolo-cli-hub-home-404-')),
        }
      ),
    /pack version not found/
  );
});

test('hub add refuses a conflicting lockfile digest without force', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    { id: 'doc.md', text: 'lock conflict test' },
  ]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const cwd = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-add-lock-conflict-')
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-home-lock-conflict-')
  );
  const lockPath = path.join(cwd, 'knolo.lock.json');
  const original = {
    registry: 'https://hub.example.test',
    packs: {
      'acme/locked': {
        version: '0.9.0',
        sha256: 'f'.repeat(64),
        license: 'MIT',
      },
    },
  };
  writeFileSync(lockPath, `${JSON.stringify(original, null, 2)}\n`, 'utf8');
  const manifest = {
    name: 'acme/locked',
    version: '1.0.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    sizeBytes: bytes.length,
    yanked: false,
  };
  const calls = [];
  await assert.rejects(
    () =>
      runHubAdd(
        ['acme/locked@1.0.0', '--registry', 'https://hub.example.test'],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) => {
            calls.push(String(url));
            return String(url).includes('/api/')
              ? jsonResponse(manifest, 200)
              : {
                  ok: true,
                  status: 200,
                  url: manifest.url,
                  headers: new Headers({
                    'content-length': String(bytes.length),
                  }),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                };
          },
          print: () => {},
        }
      ),
    /different digest.*--force/
  );
  assert.equal(calls.length, 1);
  assert.equal(
    existsSync(
      path.join(homeDir, '.knolo', 'cache', 'sha256', `${digest}.knolo`)
    ),
    false
  );
  assert.deepEqual(JSON.parse(readFileSync(lockPath, 'utf8')), original);
});

test('hub add leaves cache and lockfile unchanged when output staging cannot replace a directory', async () => {
  const { runHubAdd } = await import(
    pathToFileURL(path.resolve(process.cwd(), 'bin/registry/commands.mjs')).href
  );
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const bytes = await core.buildPack([
    { id: 'doc.md', text: 'transactional install test' },
  ]);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const manifest = {
    name: 'acme/transactional',
    version: '1.0.0',
    sha256: digest,
    url: `https://blob.example.test/sha256/${digest}.knolo`,
    sizeBytes: bytes.length,
    yanked: false,
  };
  const cwd = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-add-transactional-')
  );
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-cli-hub-home-transactional-')
  );
  const lockPath = path.join(cwd, 'knolo.lock.json');
  const original = {
    registry: 'https://hub.example.test',
    packs: {
      'acme/transactional': {
        version: '0.9.0',
        sha256: 'f'.repeat(64),
        license: 'MIT',
      },
    },
  };
  writeFileSync(lockPath, `${JSON.stringify(original, null, 2)}\n`, 'utf8');
  mkdirSync(path.join(cwd, 'dist'));

  await assert.rejects(
    () =>
      runHubAdd(
        [
          'acme/transactional@1.0.0',
          '--force',
          '--out',
          './dist',
          '--registry',
          'https://hub.example.test',
        ],
        {
          core,
          cwd,
          homeDir,
          fetchImpl: async (url) =>
            String(url).includes('/api/')
              ? jsonResponse(manifest, 200)
              : {
                  ok: true,
                  status: 200,
                  url: manifest.url,
                  headers: new Headers({
                    'content-length': String(bytes.length),
                  }),
                  arrayBuffer: async () =>
                    bytes.buffer.slice(
                      bytes.byteOffset,
                      bytes.byteOffset + bytes.byteLength
                    ),
                },
        }
      ),
    /Cannot replace directory/
  );

  assert.deepEqual(JSON.parse(readFileSync(lockPath, 'utf8')), original);
  assert.equal(
    existsSync(
      path.join(homeDir, '.knolo', 'cache', 'sha256', `${digest}.knolo`)
    ),
    false
  );
  assert.equal(statSync(path.join(cwd, 'dist')).isDirectory(), true);
});

function jsonResponse(value, status) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(value),
  };
}

test('v5 info and health expose verified runtime diagnostics', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-diagnostics-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('cli v5'), meta: {} },
    ],
  });
  const imagePath = path.join(cwd, 'knowledge.v5');
  writeFileSync(imagePath, image.bytes);

  const info = JSON.parse(runCli(['v5', 'info', './knowledge.v5'], cwd));
  assert.equal(info.valid, true);
  assert.equal(info.image.stateRoot, image.stateRoot);
  assert.equal(info.image.objectCount, 1);

  const health = JSON.parse(
    runCli(['v5', 'health', '--image', './knowledge.v5'], cwd)
  );
  assert.equal(health.healthy, true);
  assert.equal(health.diagnosticsRoot, info.diagnosticsRoot);

  const studio = JSON.parse(runCli(['v5', 'studio', './knowledge.v5'], cwd));
  assert.equal(studio.valid, true);
  assert.equal(studio.surface, 'studio-management');
  assert.equal(studio.readOnly, true);
  assert.equal(studio.diagnostics.diagnosticsRoot, info.diagnosticsRoot);
  assert.equal(studio.capabilities.mutateImage, false);
});

test('v5 compress rejects --index and points to --attach-index', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-compress-index-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('cli v5'), meta: {} },
    ],
  });
  writeFileSync(path.join(cwd, 'knowledge.v5'), image.bytes);

  assert.throws(
    () => runCli(['v5', 'compress', './knowledge.v5'], cwd),
    /--attach-index\]/
  );
  for (const args of [
    ['--out', './after.v5', '--index'],
    ['--index', '--out', './before.v5'],
  ]) {
    assert.throws(
      () => runCli(['v5', 'compress', './knowledge.v5', ...args], cwd),
      /v5 compress does not take --index\. Use --attach-index/
    );
  }
  assert.equal(existsSync(path.join(cwd, 'after.v5')), false);

  runCli(['v5', 'compress', './knowledge.v5', '--out', './plain.v5'], cwd);
  runCli(
    [
      'v5',
      'compress',
      './knowledge.v5',
      '--out',
      './indexed.v5',
      '--attach-index',
    ],
    cwd
  );
  const plain = JSON.parse(runCli(['v5', 'info', './plain.v5'], cwd));
  const indexed = JSON.parse(runCli(['v5', 'info', './indexed.v5'], cwd));
  assert.equal(indexed.image.stateRoot, image.stateRoot);
  assert.equal(indexed.image.segmentCount, plain.image.segmentCount + 1);
});

test('v5 query uses the verified EQL contract through both CLI entry points', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-query-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha billing policy'),
        meta: { source: 'policy.md' },
      },
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('unrelated text'),
        meta: { source: 'other.md' },
      },
    ],
  });
  const imagePath = path.join(cwd, 'knowledge.knolo');
  writeFileSync(imagePath, image.bytes);
  const expression = 'FROM chunk SEARCH "billing" LIMIT 5';

  const topLevel = JSON.parse(
    runCli(['query', expression, '--pack', './knowledge.knolo', '--json'], cwd)
  );
  assert.equal(topLevel.contract, 'v5-knowledge-image');
  assert.equal(topLevel.stateRoot, image.stateRoot);
  assert.equal(topLevel.hits.length, 1);
  assert.equal(topLevel.hits[0].source, 'policy.md');

  const receiptPath = path.join(cwd, 'query-result.json');
  const v5Command = JSON.parse(
    runCli(
      [
        'v5',
        'query',
        './knowledge.knolo',
        expression,
        '--receipt',
        './query-result.json',
        '--json',
      ],
      cwd
    )
  );
  assert.equal(v5Command.resultRoot, topLevel.resultRoot);

  const imageFlagCommand = JSON.parse(
    runCli(
      ['v5', 'query', '--image', './knowledge.knolo', expression, '--json'],
      cwd
    )
  );
  assert.equal(imageFlagCommand.resultRoot, topLevel.resultRoot);

  assert.ok(existsSync(receiptPath));
  const explained = JSON.parse(
    runCli(
      ['explain', './query-result.json', '--pack', './knowledge.knolo'],
      cwd
    )
  );
  assert.equal(explained.verified, true);
  assert.equal(explained.contract, 'v5-knowledge-image');
});

test('inspect and verify recognize V5 images without mounting them as V4 packs', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-verify-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      { kind: 'metadata', bytes: new TextEncoder().encode('v5'), meta: {} },
    ],
  });
  writeFileSync(path.join(cwd, 'knowledge.knolo'), image.bytes);

  const inspected = JSON.parse(runCli(['inspect', './knowledge.knolo'], cwd));
  assert.equal(inspected.format, 'v5-knowledge-image');
  assert.equal(inspected.stateRoot, image.stateRoot);
  const verified = JSON.parse(runCli(['verify', './knowledge.knolo'], cwd));
  assert.equal(verified.verified, true);
  assert.equal(verified.format, 'v5-knowledge-image');
});

test('v5 compress and decompress are explicit and report byte statistics', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-compress-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'source',
        bytes: new TextEncoder().encode('repeated '.repeat(200)),
        meta: { owner: 'cli' },
      },
    ],
  });
  writeFileSync(path.join(cwd, 'input.v5'), image.bytes);
  const compressed = JSON.parse(
    runCli(
      [
        'v5',
        'compress',
        './input.v5',
        '--out',
        './compressed.v5',
        '--mode',
        'balanced',
        '--attach-index',
      ],
      cwd
    )
  );
  assert.equal(compressed.operation, 'compress');
  assert.equal(compressed.stateRoot, image.stateRoot);
  assert.ok(existsSync(path.join(cwd, 'compressed.v5')));
  const decompressed = JSON.parse(
    runCli(
      ['v5', 'decompress', './compressed.v5', '--out', './decompressed.v5'],
      cwd
    )
  );
  assert.equal(decompressed.operation, 'decompress');
  assert.equal(decompressed.stateRoot, image.stateRoot);
  assert.equal(
    core.mountKnowledgeImageV5(readFileSync(path.join(cwd, 'decompressed.v5')))
      .stateRoot,
    image.stateRoot
  );
});

test('migrate converts an ICP-compatible legacy pack to v4', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v4-migrate-'));
  const docsDir = path.join(cwd, 'docs');
  mkdirSync(docsDir);
  writeFileSync(path.join(docsDir, 'alpha.txt'), 'alpha legacy text', 'utf8');
  runCli(['icp', 'build-pack', './docs', '--out', './legacy.knolo'], cwd);
  runCli(
    ['migrate', './legacy.knolo', '--out', './migrated.knolo', '--to', '4'],
    cwd
  );
  const verified = JSON.parse(runCli(['verify', './migrated.knolo'], cwd));
  assert.equal(verified.format, 'v4');
});

for (const version of ['v4', 'v5']) {
  test(`${version} query snippets preserve Unicode at the length limit`, async (t) => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-snippet-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const core = await import(
      pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
    );
    const pack = path.join(cwd, 'knowledge.knolo');
    const question =
      version === 'v5' ? 'FROM chunk SEARCH "billing" LIMIT 1' : 'billing';
    const args = ['query', question, '--pack', pack];

    for (const length of [198, 199, 200]) {
      const prefix = 'billing '.padEnd(length, 'x');
      const text = prefix.replace(' ', '   ') + '📚 end';
      const bytes =
        version === 'v5'
          ? core.createKnowledgeImageV5({
              objects: [
                {
                  kind: 'chunk',
                  bytes: new TextEncoder().encode(text),
                  meta: { source: 'notes.md' },
                },
              ],
            }).bytes
          : await core.buildPack([{ id: 'notes.md', text }]);
      writeFileSync(pack, bytes);
      const expected = length === 198 ? prefix + '📚' : prefix;
      const { hits } = JSON.parse(runCli([...args, '--json'], cwd));
      assert.equal(hits[0].snippet, expected);
      const output = runCli(args, cwd);
      assert.equal(output.trimEnd().split('snippet: ').at(-1), expected);
    }
  });
}

test('query rejects missing flag values before using the default pack', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-query-flags-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  runCli(['build'], cwd);

  for (const flag of ['--pack', '--k', '--receipt']) {
    for (const tail of [[], [''], ['--json']]) {
      const result = spawnSync(
        process.execPath,
        [cliPath, 'query', 'hello', flag, ...tail],
        { cwd, encoding: 'utf8' }
      );
      assert.equal(result.status, 1, flag);
      assert.equal(result.stderr.trim(), `knolo: Missing value for ${flag}`);
      assert.equal(result.stdout, '');
    }
  }
  assert.equal(existsSync(path.join(cwd, '--json')), false);
});

test('query returns hit from sample doc', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-query-'));
  runCli(['init'], cwd);
  runCli(['build'], cwd);

  const output = runCli(['query', 'hello'], cwd);
  assert.match(output, /Top 1 hit\(s\)/);
  assert.match(output, /docs\/hello\.md/);
});

test('query receipts can be explained and verified', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-receipt-'));
  runCli(['init'], cwd);
  runCli(['build'], cwd);
  runCli(['query', 'hello', '--receipt', './receipt.json', '--json'], cwd);
  assert.ok(existsSync(path.join(cwd, 'receipt.json')));
  const explained = runCli(
    ['explain', './receipt.json', '--pack', './dist/knowledge.knolo'],
    cwd
  );
  assert.match(explained, /"verified": true/);
});

test('add updates existing source path', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-add-'));
  runCli(['init'], cwd);
  mkdirSync(path.join(cwd, 'knowledge-base'));
  writeFileSync(path.join(cwd, 'knowledge-base', 'a.txt'), 'alpha', 'utf8');

  runCli(['add', 'docs', './knowledge-base'], cwd);

  const config = JSON.parse(
    readFileSync(path.join(cwd, 'knolo.config.json'), 'utf8')
  );
  assert.equal(config.sources[0].path, './knowledge-base');
});

test('icp init copies the bundled scaffold', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-init-'));
  const target = path.join(cwd, 'demo');

  const output = runCli(['icp', 'init', target], cwd);

  assert.match(output, /created .*demo/);
  assert.ok(existsSync(path.join(target, 'dfx.json')));
  assert.ok(existsSync(path.join(target, 'knowledge/alpha.md')));
  assert.ok(
    existsSync(path.join(target, 'canisters/knolo-icp-canister/Cargo.toml'))
  );
});

test('build and icp build-pack read .mdx and .markdown files', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-mdx-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  rmSync(path.join(cwd, 'docs', 'hello.md'));
  mkdirSync(path.join(cwd, 'docs', 'guides'));
  writeFileSync(
    path.join(cwd, 'docs', 'guides', 'caching.mdx'),
    "import { Note } from '../note'\n\n# Caching\n\n<Note>Call revalidatePath to refresh a page.</Note>\n",
    'utf8'
  );
  writeFileSync(
    path.join(cwd, 'docs', 'Routing.MARKDOWN'),
    '# Routing\n\nA folder becomes a route segment.\n',
    'utf8'
  );

  assert.match(runCli(['build'], cwd), /indexed 2 files/);
  const mdx = JSON.parse(runCli(['query', 'revalidatePath', '--json'], cwd));
  assert.equal(mdx.hits[0].source, 'docs/guides/caching.mdx');
  assert.match(mdx.hits[0].snippet, /Call revalidatePath to refresh a page/);
  const markdown = JSON.parse(
    runCli(['query', 'route segment', '--json'], cwd)
  );
  assert.equal(markdown.hits[0].source, 'docs/Routing.MARKDOWN');

  assert.match(
    runCli(['icp', 'build-pack', './docs', '--out', './dist/icp.knolo'], cwd),
    /indexed 2 files/
  );
  assert.match(
    runCli(
      ['icp', 'build-pack', './docs/guides/caching.mdx', '--out', './one.knolo'],
      cwd
    ),
    /indexed 1 files/
  );
});

function notebook(cells, metadata = {}) {
  return JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata, cells });
}

test('build reads the text and code of a notebook, not its outputs', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-notebook-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  rmSync(path.join(cwd, 'docs', 'hello.md'));
  writeFileSync(
    path.join(cwd, 'docs', 'tuning.ipynb'),
    notebook(
      [
        {
          cell_type: 'markdown',
          metadata: {},
          source: ['# Tuning\n', '\n', 'Lower the warmup first.'],
        },
        {
          cell_type: 'code',
          metadata: { secretplan: 'hiddenmetadata' },
          execution_count: 3,
          source: 'trainer.fit(\n    model)\n',
          outputs: [
            {
              output_type: 'stream',
              name: 'stdout',
              text: ['progressbar 12%'],
            },
            {
              output_type: 'display_data',
              metadata: {},
              data: { 'image/png': 'iVBORw0KGgo' },
            },
          ],
        },
        {
          cell_type: 'code',
          metadata: {},
          execution_count: null,
          source: [],
          outputs: [],
        },
        { cell_type: 'raw', metadata: {}, source: 'A raw remark.' },
      ],
      { language_info: { name: 'python' } }
    )
  );
  writeFileSync(path.join(cwd, 'docs', 'blank.ipynb'), notebook([]));

  const built = runCli(['build'], cwd);
  assert.match(built, /skipped empty file docs\/blank\.ipynb/);
  assert.match(built, /indexed 1 files/);
  const found = JSON.parse(runCli(['query', 'warmup', '--json'], cwd));
  assert.equal(found.hits[0].source, 'docs/tuning.ipynb');
  assert.equal(
    found.hits[0].snippet.replace(/\s+/g, ' ').trim(),
    '# Tuning Lower the warmup first. ```python trainer.fit( model) ``` A raw remark.'
  );
  for (const word of [
    'progressbar',
    'iVBORw0KGgo',
    'hiddenmetadata',
    'nbformat',
  ]) {
    assert.equal(
      JSON.parse(runCli(['query', word, '--json'], cwd)).hits.length,
      0,
      word
    );
  }
});

test('build reads reStructuredText files', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-rst-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  rmSync(path.join(cwd, 'docs', 'hello.md'));
  writeFileSync(
    path.join(cwd, 'docs', 'signals.rst'),
    'Signals\n=======\n\nUse :func:`connect` to subscribe.\n'
  );
  assert.match(runCli(['build'], cwd), /indexed 1 files/);
  const found = JSON.parse(runCli(['query', 'connect', '--json'], cwd));
  assert.equal(found.hits[0].source, 'docs/signals.rst');
});

test('build names a notebook it cannot read', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-notebook-bad-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  const file = path.join(cwd, 'docs', 'broken.ipynb');
  for (const content of [
    '{"cells": [',
    '[]',
    '{"nbformat": 3, "worksheets": []}',
    '{"nbformat": 4, "cells": [{"cell_type": "code", "source": 7}]}',
  ]) {
    writeFileSync(file, content);
    assert.throws(
      () => runCli(['build'], cwd),
      /docs\/broken\.ipynb is not a version 4 Jupyter notebook/
    );
  }
  assert.equal(existsSync(path.join(cwd, 'dist', 'knowledge.knolo')), false);
});

test('build reads HTML pages', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-html-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  rmSync(path.join(cwd, 'docs', 'hello.md'));
  mkdirSync(path.join(cwd, 'docs', '_build'));
  writeFileSync(path.join(cwd, 'docs', '_build', 'copy.html'), 'generated');
  writeFileSync(
    path.join(cwd, 'docs', 'limits.html'),
    '<!doctype html><title>Limits</title><script>var tracker = 1</script><p>Uploads stop at 5&nbsp;GB.'
  );
  // Older tools write pages in Windows-1252.
  writeFileSync(
    path.join(cwd, 'docs', 'fees.HTM'),
    Buffer.from('<meta charset="iso-8859-1"><p>Geb\u00fchr: 5 GB', 'latin1')
  );
  writeFileSync(
    path.join(cwd, 'docs', 'empty.html'),
    '<title>Menu</title><nav>Home</nav>'
  );

  const built = runCli(['build'], cwd);
  assert.match(built, /skipped empty file docs\/empty\.html/);
  assert.match(built, /indexed 2 files/);
  const query = (text) =>
    JSON.parse(runCli(['query', text, '--json'], cwd)).hits;
  assert.equal(query('uploads')[0].source, 'docs/limits.html');
  assert.equal(
    query('uploads')[0].snippet.replace(/\s+/g, ' ').trim(),
    '# Limits Uploads stop at 5 GB.'
  );
  assert.equal(query('Geb\u00fchr')[0].source, 'docs/fees.HTM');
  for (const word of ['tracker', 'doctype', 'generated']) {
    assert.deepEqual(query(word), [], word);
  }
});

test('an HTML page becomes its headings, lists, tables, and code', () => {
  assert.equal(
    htmlText(`<!DOCTYPE html>
<html><head><title>Ignored, the page has a heading</title>
<style>p > a { color: red }</style></head>
<body>
<header><a href="/">Site name</a></header>
<main>
  <h1>Deploy<a class="headerlink" href="#deploy">\u00b6</a></h1>
  <p>Run  <code>app deploy</code>
     from <b>main</b>line, then <a href="x.html">wait</a>.<br>It takes a minute.</p>
  <h2 id="steps">Steps &amp; checks</h2>
  <ol>
    <li>Build
    <li><p>Upload</p>
      <ul><li>the bundle</li><li>the <em>map</em></li></ul>
    <li>Switch
  </ol>
  <table>
    <tr><th>Plan<th>Limit
    <tr><td>Free<td>5 GB
  </table>
  <pre><code class="language-sh">
app deploy \\
  --if "a &lt; b"
</code></pre>
  <details><summary>Rollback</summary>Deploy the last tag.</details>
  <img src="flow.png" alt="Three stages">
  <button>Copy</button><p hidden>Draft<p>java.<wbr>util.Hyphen&shy;ated</p>
  <nav>Next page</nav>
</main>
<footer>All rights reserved</footer>
</body></html>`),
    [
      '# Deploy',
      'Run app deploy from mainline, then wait.\nIt takes a minute.',
      '## Steps & checks',
      '1. Build\n2. Upload\n  - the bundle\n  - the map\n3. Switch',
      'Plan | Limit\nFree | 5 GB',
      '```sh\napp deploy \\\n  --if "a < b"\n```',
      'Rollback\nDeploy the last tag.',
      'Three stages',
      'java.util.Hyphenated',
    ].join('\n\n')
  );
});

/** Writes a ZIP file. Text is compressed, except when `store` is true. */
function zipFile(entries, { store = false, zip64 = false } = {}) {
  const files = [];
  const directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const content = Buffer.from(text);
    const data = store ? content : deflateRawSync(content);
    // Both headers share these fields, from the version to the extra length.
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(store ? 0 : 8, 4);
    fields.writeUInt32LE(data.length, 14);
    fields.writeUInt32LE(content.length, 18);
    fields.writeUInt16LE(Buffer.byteLength(name), 22);
    const local = Buffer.concat([
      Buffer.from('PK\x03\x04'),
      fields,
      Buffer.from(name),
      data,
    ]);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    const extra = Buffer.alloc(zip64 ? 28 : 0);
    const entry = Buffer.concat([
      Buffer.from('PK\x01\x02\x14\x00', 'latin1'),
      fields,
      place,
      Buffer.from(name),
    ]);
    if (zip64) {
      extra.writeUInt32LE(0x180001);
      for (const [index, number] of [
        content.length,
        data.length,
        offset,
      ].entries())
        extra.writeUInt32LE(number, 4 + 8 * index);
      entry.writeUInt16LE(extra.length, 30);
      entry.fill(0xff, 20, 28).fill(0xff, 42, 46);
    }
    directory.push(entry, extra);
    files.push(local);
    offset += local.length;
  }
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}

/** Lists the parts that a part of an Office file refers to, as r0, r1, ... */
function officeRelations(targets) {
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006';
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${targets
    .map(
      ([type, target], index) =>
        `<Relationship Id="r${index}" Type="${office}/relationships/${type}" Target="${target}"/>`
    )
    .join('')}</Relationships>`;
}

/** Makes a Word document from the content of its parts. */
function wordFile({ body, styles = '', numbering = '', notes = '' }, options) {
  const xml = (name, content) =>
    `<?xml version="1.0"?><w:${name} xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${content}</w:${name}>`;
  return zipFile(
    {
      '_rels/.rels': officeRelations([['officeDocument', '/word/main.xml']]),
      'word/main.xml': xml('document', `<w:body>${body}</w:body>`),
      'word/_rels/main.xml.rels': officeRelations([
        ['styles', 'styles.xml'],
        ['numbering', 'numbering.xml'],
        ['footnotes', 'footnotes.xml'],
      ]),
      'word/styles.xml': xml('styles', styles),
      'word/numbering.xml': xml('numbering', numbering),
      'word/footnotes.xml': xml('footnotes', notes),
    },
    options
  );
}

test('source text of a Word document has headings, clause numbers, and tables', () => {
  const run = (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (content, properties = '') =>
    `<w:p><w:pPr>${properties}</w:pPr>${content}</w:p>`;
  const style = (id) => `<w:pStyle w:val="${id}"/>`;
  const list = (id, level) =>
    `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
  const level = (index, format, text) =>
    `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`;
  const cell = (...content) => `<w:tc>${content.join('')}</w:tc>`;

  const document = wordFile({
    styles: `
      <w:style w:styleId="berschrift1"><w:name w:val="heading 1"/><w:pPr>${list(1, 0)}</w:pPr></w:style>
      <w:style w:styleId="Clause"><w:name w:val="Clause"/><w:basedOn w:val="berschrift1"/><w:pPr><w:outlineLvl w:val="9"/>${list(1, 1)}</w:pPr></w:style>
      <w:style w:styleId="Verzeichnis1"><w:name w:val="toc 1"/></w:style>`,
    numbering: `
      <w:abstractNum w:abstractNumId="7">${level(0, 'decimal', '%1.')}${level(1, 'decimal', '%1.%2')}${level(2, 'lowerRoman', '(%3)')}</w:abstractNum>
      <w:abstractNum w:abstractNumId="8">${level(0, 'bullet', '\uf0b7')}${level(1, 'bullet', 'o')}</w:abstractNum>
      <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>
      <w:num w:numId="3"><w:abstractNumId w:val="7"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num>`,
    notes: `
      <w:footnote w:type="separator" w:id="-1">${p('<w:r><w:separator/></w:r>')}</w:footnote>
      <w:footnote w:id="2">${p(`<w:r><w:footnoteRef/></w:r>${run(' Days are calendar days.')}<w:r><w:footnoteReference w:id="2"/></w:r>`)}</w:footnote>`,
    body: [
      p(run('Payment\t3'), style('Verzeichnis1')),
      p(run('Payment'), style('berschrift1')),
      p(
        `${run('Pay in ')}<w:del><w:r><w:delText>60</w:delText></w:r></w:del><w:ins>${run('30')}</w:ins>${run(' days &amp; keep&#160;the receipt.')}<w:r><w:footnoteReference w:id="2"/></w:r>`,
        style('Clause')
      ),
      p(run('by card'), list(1, 2)),
      p(run('by transfer'), list(1, 2)),
      p(run('Late payment has a fee.'), style('Clause')),
      p(run('Refunds'), style('berschrift1')),
      p(run('Within a year.'), style('Clause')),
      p(run('No label'), `${style('Clause')}${list(0, 0)}`),
      p(run('Keep the box'), list(2, 0)),
      p(run('and the label'), list(2, 1)),
      p(run('New count'), list(3, 0)),
      `<w:tbl><w:tr>${cell(p(run('Plan')))}${cell(p(run('Price')))}</w:tr><w:tr>${cell(p(run('Pro')))}${cell(p(run('$20')), p(run('per month')))}</w:tr></w:tbl>`,
      p(
        `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGE </w:instrText></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>hidden</w:t></w:r><w:hyperlink>${run('one')}</w:hyperlink><w:r><w:br/><w:t>two</w:t><w:tab/><w:t>three</w:t><w:noBreakHyphen/><w:t>four</w:t></w:r>`
      ),
      p(
        `<w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${p(run('In a box'))}</w:txbxContent></mc:Choice><mc:Fallback><w:txbxContent>${p(run('In a box'))}</w:txbxContent></mc:Fallback></mc:AlternateContent></w:r>${run('Around it')}`
      ),
      p(run('O'), '<w:framePr w:dropCap="drop" w:lines="3"/>'),
      p(
        `${run('nce the area is ')}<m:oMath><m:r><m:t>a</m:t></m:r><m:r><m:t>b</m:t></m:r></m:oMath><w:r><w:t> or</w:t></w:r><w:r><w:t> more</w:t></w:r>`
      ),
      '<w:sectPr/>',
    ].join(''),
  });
  assert.equal(
    wordText(document),
    `# 1. Payment

  1.1 Pay in 30 days & keep the receipt.[1]
    (i) by card
    (ii) by transfer
  1.2 Late payment has a fee.

# 2. Refunds

  2.1 Within a year.

No label

- Keep the box
  - and the label
5. New count

Plan | Price
Pro | $20
per month

one
two three-four

Around it

In a box

Once the area is a b or more

[1] Days are calendar days.[1]`
  );
});

test('build reads Word documents and names one that it cannot read', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-docx-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  const paragraph = (text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const write = (name, bytes) =>
    writeFileSync(path.join(cwd, 'docs', name), bytes);
  write('leave.docx', wordFile({ body: paragraph('Parental leave is paid.') }));
  write(
    'Travel.DOCX',
    wordFile({ body: paragraph('Hotels need approval.') }, { store: true })
  );
  // Word makes this file while a document is open.
  write('~$leave.docx', 'someone');

  assert.match(runCli(['build'], cwd), /indexed 3 files/);
  for (const [question, source, snippet] of [
    ['parental leave', 'docs/leave.docx', 'Parental leave is paid.'],
    ['hotels', 'docs/Travel.DOCX', 'Hotels need approval.'],
  ]) {
    const { hits } = JSON.parse(runCli(['query', question, '--json'], cwd));
    assert.deepEqual([hits[0].source, hits[0].snippet], [source, snippet]);
  }

  const good = wordFile({ body: paragraph('Text') });
  for (const [bytes, message] of [
    [
      Buffer.from('d0cf11e0a1b11ae1', 'hex'),
      /docs\/leave\.docx has a password or is an old \.doc file\./,
    ],
    [
      good.subarray(0, 300),
      /docs\/leave\.docx is not a readable Word document/,
    ],
    [zipFile({ 'a.txt': 'a' }), /is not a readable Word document/],
    [wordFile({ body: '<w:p' }), /is not a readable Word document/],
    [wordFile({ body: '<w:p>' }), /is not a readable Word document/],
    [wordFile({ body: '<w:p>'.repeat(1e5) }), /is not a readable/],
  ]) {
    write('leave.docx', bytes);
    assert.throws(() => runCli(['build'], cwd), message);
  }
});

test('build reads the chapters of an EPUB book', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-epub-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  const book = path.join(cwd, 'docs', 'book.epub');
  const page = (content, title = '<title>Page</title>') =>
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head>${title}</head><body>${content}</body></html>`;
  const files = {
    mimetype: 'application/epub+zip',
    'META-INF/container.xml':
      '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    'OPS/book.opf': `<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <metadata><dc:title>Knots &amp; Ropes</dc:title><dc:title>Subtitle</dc:title></metadata>
      <manifest>
        <item id="two" href="text/two.xhtml" media-type="application/xhtml+xml"/>
        <item id="one" href="text/one%20a.xhtml#start" media-type="application/xhtml+xml"/>
        <item id="part" href="text/part.xhtml" media-type="application/xhtml+xml"/>
        <item id="contents" href="contents.xhtml" media-type="application/xhtml+xml"/>
        <item id="cover" href="cover.svg" media-type="image/svg+xml"/>
        <item id="unused" href="unused.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine><itemref idref="cover"/><itemref idref="contents"/><itemref idref="part"/><itemref idref="one"/><itemref idref="two"/></spine>
    </package>`,
    'OPS/cover.svg': '<svg><text>Cover</text></svg>',
    'OPS/contents.xhtml': page('<nav><ol><li>Bowline</li></ol></nav>'),
    // In XHTML, `<title/>`, `<a/>` and `<script/>` have no content.
    'OPS/text/one a.xhtml': page(
      '<h2><a id="start"/>Bowline</h2><script src="a.js"/><p>Makes a fixed loop.</p>',
      '<title/>'
    ),
    // A page with only a heading has nothing to find.
    'OPS/text/part.xhtml': page('<h1>Part One</h1>'),
    'OPS/text/two.xhtml': page('<h2>Sheet bend</h2><p>Joins two ropes.</p>'),
    'OPS/unused.xhtml': page('<p>Not in the book.</p>'),
  };
  writeFileSync(book, zipFile(files));
  assert.match(runCli(['build'], cwd), /indexed 2 files as 3 documents/);
  for (const [question, title, source, snippet] of [
    [
      'fixed loop',
      'Knots & Ropes: Bowline',
      'docs/book.epub#text/one a.xhtml',
      '## Bowline Makes a fixed loop.',
    ],
    [
      'joins ropes',
      'Knots & Ropes: Sheet bend',
      'docs/book.epub#text/two.xhtml',
      '## Sheet bend Joins two ropes.',
    ],
  ]) {
    const { hits } = JSON.parse(runCli(['query', question, '--json'], cwd));
    assert.deepEqual(
      [hits[0].title, hits[0].source, hits[0].snippet],
      [title, source, snippet]
    );
  }

  const encryption = (algorithm, uri) => ({
    ...files,
    'META-INF/encryption.xml': `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/><enc:CipherData><enc:CipherReference URI="${uri}"/></enc:CipherData></enc:EncryptedData></encryption>`,
  });
  // Publishers obfuscate fonts. That does not lock the text.
  const font = encryption('http://www.idpf.org/2008/embedding', 'OPS/a.otf');
  writeFileSync(book, zipFile(font));
  assert.match(runCli(['build'], cwd), /as 3 documents/);
  const locked = encryption(
    'http://www.w3.org/2001/04/xmlenc#aes256-cbc',
    'OPS/text/one%20a.xhtml'
  );
  writeFileSync(book, zipFile(locked));
  assert.throws(
    () => runCli(['build'], cwd),
    /docs\/book\.epub has copy protection, so its text cannot be read\. Remove it\./
  );
  writeFileSync(book, zipFile({ 'a.txt': 'a' }));
  assert.throws(
    () => runCli(['build'], cwd),
    /docs\/book\.epub is not a readable EPUB book/
  );
});

test('build splits a long table and repeats the names of its columns', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-csv-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  const write = (name, content) =>
    writeFileSync(path.join(cwd, 'docs', name), content);
  const rows = Array.from(
    { length: 300 },
    (_, index) => `part-${index},"Bolt, size ${index}",${index}.50`
  );
  write('parts.csv', ['Prices in EUR', 'Part,Name,Price', ...rows].join('\n'));
  write('regions.TSV', 'Region\tManager\nNorth\tIngrid Berg\n');

  assert.match(runCli(['build'], cwd), /indexed 3 files as 5 documents/);
  const search = (question) =>
    JSON.parse(runCli(['query', question, '--json'], cwd)).hits[0];
  const manager = search('manager north');
  assert.equal(manager.source, 'docs/regions.TSV');
  assert.equal(manager.snippet, 'Region | Manager North | Ingrid Berg');
  const last = search('part-299');
  assert.equal(last.title, 'parts.csv');
  assert.match(last.source, /^docs\/parts\.csv#row=\d+-302$/);
  assert.match(last.snippet, /^Prices in EUR Part \| Name \| Price part-/);

  // No row is lost, and the parts say which rows they have.
  const parts = csvParts(readFileSync(path.join(cwd, 'docs', 'parts.csv')));
  let next = 1;
  for (const { name, text } of parts) {
    const [, first, end] = /^row=(\d+)-(\d+)$/.exec(name).map(Number);
    assert.equal(first, next);
    const own = text.split('\n').slice(first === 1 ? 0 : 2);
    assert.equal(own.length, end - first + 1);
    assert.equal(
      own.at(-1),
      `part-${end - 3} | Bolt, size ${end - 3} | ${end - 3}.50`
    );
    assert.ok(text.length < 4500);
    next = end + 1;
  }
  assert.equal(next, 303);
});

test('tables are read with the delimiter, quotes and encoding that they have', () => {
  const read = (content) => csvParts(Buffer.from(content))[0]?.text;
  for (const [content, text] of [
    ['a,b\r\n1,"x ""y"", z"\r\n', 'a | b\n1 | x "y", z'],
    [
      'Name;Betrag\nMiete;1.200,50\nStrom;80,10',
      'Name | Betrag\nMiete | 1.200,50\nStrom | 80,10',
    ],
    ['id|note\n1|a, b, c\n2|d', 'id | note\n1 | a, b, c\n2 | d'],
    ['a,b\n"two\nlines",2\r3,', 'a | b\ntwo lines | 2\n3'],
    // Spaces before a quote, and a quote that is never closed.
    ['a, "b, c"\n5" pipe,"6', 'a | b, c\n5" pipe | "6'],
    // Columns and rows without text are left out. Other gaps stay.
    [',,\n,name,,city,\n,Ann,,\n,,,Oslo,', 'name | city\nAnn\n | Oslo'],
    ['only one column\nstays text', 'only one column\nstays text'],
    ['', undefined],
  ])
    assert.equal(read(content), text);
  assert.equal(
    read(Buffer.from('Größe,1\nMüller,2', 'latin1')),
    'Größe | 1\nMüller | 2'
  );
  assert.equal(
    read(Buffer.from('\ufeffa\tб\n1\t2', 'utf16le')),
    'a | б\n1 | 2'
  );
  assert.equal(read('\ufeffa,б\n1,2'), 'a | б\n1 | 2');

  // Numbers alone are not the names of columns.
  const numbers = Array.from({ length: 2000 }, (_, index) => `${index},7`);
  const [, second] = csvParts(Buffer.from(numbers.join('\n')));
  assert.match(second.text, /^(\d+) \| 7\n/);
  assert.equal(
    `row=${Number(second.text.split(' ')[0]) + 1}`,
    second.name.split('-')[0]
  );
  // A long text above the table is not in each part, but the names are.
  const notes = [
    `${'Read this first. '.repeat(200)},`,
    'Year,Total',
    ...numbers,
  ];
  const [, afterNotes] = csvParts(Buffer.from(notes.join('\n')));
  assert.match(afterNotes.text, /^Year \| Total\n\d+ \| 7\n/);
});

/** Makes an Excel workbook. Each sheet has a name and its rows. */
function excelFile({ sheets, strings = '', styles = '', settings = '' }) {
  const xml = (name, content) =>
    `<?xml version="1.0"?><${name} xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${content}</${name}>`;
  const files = {
    '_rels/.rels': officeRelations([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml': xml(
      'workbook',
      `${settings}<sheets>${sheets
        .map(
          ({ name, state = '' }, index) =>
            `<sheet name="${name}" sheetId="${index + 7}" ${state} r:id="r${index}"/>`
        )
        .join('')}</sheets>`
    ),
    'xl/_rels/workbook.xml.rels': officeRelations([
      ...sheets.map(({ type = 'worksheet' }, index) => [
        type,
        `sheets/${index}.xml`,
      ]),
      ['sharedStrings', 'strings.xml'],
      ['styles', '/xl/styles.xml'],
    ]),
    'xl/strings.xml': xml('sst', strings),
    'xl/styles.xml': xml('styleSheet', styles),
  };
  for (const [index, { rows }] of sheets.entries())
    files[`xl/sheets/${index}.xml`] = xml(
      'worksheet',
      `<sheetData>${rows}</sheetData>`
    );
  return files;
}

test('source text of an Excel workbook has the cells as they look', () => {
  const files = excelFile({
    strings:
      '<si><t>Plan</t></si><si/><si><r><t>Price </t></r><r><rPr><b/></rPr><t>per &lt;seat&gt;</t></r><rPh sb="0" eb="1"><t>reading</t></rPh></si>',
    styles: `<numFmts count="2"><numFmt numFmtId="0" formatCode=""/><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts>
      <cellStyleXfs><xf numFmtId="9"/></cellStyleXfs>
      <cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/><xf numFmtId="999"/></cellXfs>`,
    sheets: [
      {
        name: 'R&amp;D plans',
        rows: `
          <row r="2"><c r="B2" t="s"><v>0 </v></c><c r="C2" t="s"><v>2</v></c><c r="AA2" t="inlineStr"><is><t>Since</t></is></c></row>
          <row r="3" spans="2:3"/>
          <row r="5"><c r="B5" t="str"><f>A1&amp;"o"</f><v>Pro_x000D_\nTeam</v></c><c r="C5" s="1"><v>1234.5</v></c><c r="AA5" s="2"><v>45366</v></c></row>
          <row r="6" hidden="1"><c r="C6" t="b"><v>1</v></c><c r="D6" s="1"/><c r="AA6" t="e"><v>#N/A</v></c></row>
          <row><c/><c t="b"><v>true</v></c><c s="0"><v>0.30000000000000004</v></c><c r="AA7" s="3"><v>7</v></c></row>`,
      },
      { name: 'Notes', rows: '' },
      {
        name: 'Secret',
        state: 'state="veryHidden"',
        rows: '<row><c><v>1</v></c></row>',
      },
      { name: 'Chart', type: 'chartsheet', rows: '' },
    ],
  });
  const text = `Plan | Price per <seat> | Since
Pro Team | $1,234.50 | 2024-03-15
 | TRUE | #N/A
TRUE | 0.3 | 7`;
  const sheets = [
    { name: 'R&D plans', parts: [{ first: 2, last: 7, text }] },
    { name: 'Notes', parts: [] },
  ];
  assert.deepEqual(workbookSheets(zipFile(files)), sheets);
  assert.deepEqual(workbookSheets(zipFile(files, { zip64: true })), sheets);

  // Some programs write the names of the files in this way.
  const other = Object.entries(files).map(([name, content]) => [
    name.replaceAll('/', '\\'),
    content,
  ]);
  assert.deepEqual(workbookSheets(zipFile(Object.fromEntries(other))), sheets);

  // Excel for the Mac counted the days from 1904.
  const mac = excelFile({
    settings: '<workbookPr date1904="1"/>',
    styles: '<cellXfs><xf numFmtId="0"/><xf numFmtId="22"/></cellXfs>',
    sheets: [{ name: 'A', rows: '<row><c s="1"><v>43904.75</v></c></row>' }],
  });
  const [{ parts }] = workbookSheets(zipFile(mac));
  assert.equal(parts[0].text, '2024-03-15 18:00');
});

test('numbers and dates look like in Excel', () => {
  for (const [code, ...cases] of [
    ['General', [1234567, '1234567'], [-0.1 - 0.2, '-0.3']],
    ['0.00', [1.005, '1.01'], [-2, '-2.00']],
    ['#,##0', [1234567.5, '1,234,568'], [0, '0']],
    ['#', [0, ''], [12, '12']],
    ['0.0#%', [0.12345, '12.35%'], [0.5, '50.0%']],
    ['0.0,,"M"', [12_345_678, '12.3M']],
    ['00000', [742, '00742']],
    ['0.00E+00', [12_345, '1.23E+04'], [0.05, '5.00E-02']],
    ['# ?/?', [1.5, '1.5']],
    ['#,##0\\ [$€-407];[Red]\\-#,##0\\ [$€-407]', [-1500, '-1,500 €']],
    [
      '_($* #,##0.0_);_($* (#,##0.0);_($* "-"??_);_(@_)',
      [5, ' $5.0 '],
      [-5, ' $(5.0)'],
      [0, ' $- '],
    ],
    [
      '[<=9999999]###-####;(###) ###-####',
      [5_551_234, '555-1234'],
      [2_125_551_234, '(212) 555-1234'],
    ],
    ['"yes";"no";"none"', [3, 'yes'], [-3, 'no'], [0, 'none']],
    ['d. mmmm yyyy', [45_366, '15. March 2024']],
    ['ddd mm/dd/yy;@', [45_366, 'Fri 03/15/24'], [59, 'Wed 02/28/00']],
    ['h:mm:ss AM/PM', [0.999, '11:58:34 PM'], [0, '12:00:00 AM']],
    ['mm:ss.0', [0.5432109, '02:13.4']],
    ['[h]:mm', [1.75, '42:00']],
    ['yyyy-mm-dd', [3_000_000, '3000000']],
  ])
    for (const [value, text] of cases)
      assert.equal(numberFormat(code)(value), text, `${value} as ${code}`);
});

test('build reads Excel workbooks and names one that it cannot read', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-xlsx-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  runCli(['init'], cwd);
  const write = (name, bytes) =>
    writeFileSync(path.join(cwd, 'docs', name), bytes);
  const row = (...cells) =>
    `<row>${cells.map((cell) => `<c t="str"><v>${cell}</v></c>`).join('')}</row>`;
  const staff = Array.from({ length: 200 }, (_, index) =>
    row(`Person ${index}`, `person${index}@example.com`, 'Support')
  );
  const sheets = [
    { name: 'Rooms', rows: row('Room', 'Seats') + row('Oslo', 12) },
    { name: 'Staff', rows: row('Name', 'Mail', 'Team') + staff.join('') },
  ];
  write('office.xlsx', zipFile(excelFile({ sheets })));
  const desks = [{ name: 'Desks', rows: row('Floor', 'Desk') + row(2, 'A7') }];
  write('macros.XLSM', zipFile(excelFile({ sheets: desks })));

  assert.match(runCli(['build'], cwd), /indexed 3 files as 6 documents/);
  const search = (question) =>
    JSON.parse(runCli(['query', question, '--json'], cwd)).hits;
  for (const [question, title, source, snippet] of [
    [
      'seats in oslo',
      'office.xlsx: Rooms',
      'docs/office.xlsx#Rooms',
      'Room | Seats Oslo | 12',
    ],
    [
      'desk a7',
      'macros.XLSM: Desks',
      'docs/macros.XLSM#Desks',
      'Floor | Desk 2 | A7',
    ],
  ]) {
    const [hit] = search(question);
    assert.deepEqual(
      [hit.title, hit.source, hit.snippet],
      [title, source, snippet]
    );
  }
  const [person] = search('"Person 199"');
  assert.match(person.source, /^docs\/office\.xlsx#Staff!\d+:201$/);
  assert.match(person.snippet, /^Name \| Mail \| Team Person 1\d\d \| /);

  const long = '<si><t>'.padEnd(1e6, 'x') + '</t></si>';
  const uses = '<row><c t="s"><v>0</v></c></row>'.repeat(1000);
  for (const [bytes, message] of [
    [
      Buffer.from('d0cf11e0a1b11ae1', 'hex'),
      /has a password or is an old \.xls file\. Save it as \.xlsx/,
    ],
    [
      zipFile({ 'a.txt': 'a' }),
      /office\.xlsx is not a readable Excel workbook\. Save it again in Excel/,
    ],
    // One text can be in very many cells.
    [
      zipFile(
        excelFile({ strings: long, sheets: [{ name: 'A', rows: uses }] })
      ),
      /office\.xlsx is not a readable Excel workbook/,
    ],
  ]) {
    write('office.xlsx', bytes);
    assert.throws(() => runCli(['build'], cwd), message);
  }
});

test('HTML that is not well formed keeps its text', () => {
  for (const [html, text] of [
    ['a < b && c<d>e</d> &lt', 'a < b && ce <'],
    [
      '1 &#8211; 2 &#x2F; 3 &#150; 4 &#0; &hellip; &nope; AT&T',
      '1 \u2013 2 / 3 \u2013 4 \ufffd \u2026 &nope; AT&T',
    ],
    ['a<!-- <p>no</p> -->b<!-->c<!bogus>d<?php e ?>f', 'abcdf'],
    ['<p title="a > b" data-x=\'<i>\'>one</p >two</nope>', 'one\n\ntwo'],
    ['<script>if (a < b) "</p>"</script >x<script>never closed <p>y', 'x'],
    ['<h2>Use</h3>one<ul><li>two</ul></p>three', '## Use\n\none\n\n- two\n\nthree'],
    ['<div><p>one<div>two</div>three', 'one\n\ntwo\nthree'],
    ['<p>Loading</p><main></main><p>Skip', ''],
    ['<main hidden>old</main><div role="main">new</div><p>rest', 'new'],
    [
      '<pre>\n\n  a\n</pre>b<pre>`c`\n```\n</pre>',
      '```\n  a\n```\n\nb\n\n````\n`c`\n```\n````',
    ],
    ['<i>a: int</i><a href="#b">\u00a7</a><i>b <a href="c">C#</a></i>', 'a: int b C#'],
    ['cut <a href="off', 'cut'],
  ]) {
    assert.equal(htmlText(html), text, html);
  }
});

test('icp build-pack produces a pack from a docs directory', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-build-pack-'));
  const docsDir = path.join(cwd, 'knowledge');
  mkdirSync(path.join(docsDir, 'guides'), { recursive: true });
  writeFileSync(
    path.join(docsDir, 'alpha.md'),
    '# Alpha\n\nOne two three.\n',
    'utf8'
  );
  writeFileSync(
    path.join(docsDir, 'guides', 'beta.txt'),
    'Beta guide text.\n',
    'utf8'
  );

  const output = runCli(
    ['icp', 'build-pack', './knowledge', '--out', './dist/knowledge.knolo'],
    cwd
  );

  assert.match(output, /indexed 2 files/);
  assert.ok(existsSync(path.join(cwd, 'dist/knowledge.knolo')));
});

test('icp upload shells out through dfx with an argument file', { skip: dfxShimSkip }, () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-upload-'));
  const packPath = path.join(cwd, 'knowledge.knolo');
  writeFileSync(packPath, Buffer.from([1, 2, 3, 255]));
  const harness = createFakeDfxHarness('knolo-cli-fake-dfx-upload-');

  const output = runCli(
    [
      'icp',
      'upload',
      './knowledge.knolo',
      '--canister',
      'knolo_knowledge',
      '--label',
      'sample-pack',
    ],
    cwd,
    harness.env
  );

  const args = readFileSync(harness.argsFile, 'utf8');
  const didArgs = readFileSync(harness.didFile, 'utf8');
  assert.match(output, /\{"ok":true\}/);
  assert.match(args, /canister\ncall\nknolo_knowledge\nset_pack/);
  assert.match(didArgs, /\(vec \{ 1; 2; 3; 255 \}, "sample-pack"\)/);
});

test('icp query rejects invalid --k before invoking dfx', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-k-invalid-'));
  const args = ['icp', 'query', 'alpha', '--canister', 'knolo_knowledge', '--k'];
  const env = { DFX_BIN: path.join(cwd, 'unexpected-dfx') };
  try {
    assert.throws(() => runCli(args, cwd, env), /Missing value for --k/);
    for (const value of ['2.5', '7hits', '1e2', '4294967296', '0', '-1']) {
      assert.throws(
        () => runCli([...args, value], cwd, env),
        /--k must be a positive integer.*4294967295/,
        `unexpected error for --k ${value}`
      );
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test(
  'icp query preserves the default and both positive nat32 boundaries',
  { skip: dfxShimSkip },
  () => {
    const harness = createFakeDfxHarness('knolo-cli-icp-k-valid-');
    const cwd = path.dirname(harness.argsFile);
    try {
      for (const [flags, expected] of [
        [[], 5],
        [['--k', '1'], 1],
        [['--k', ' +007 '], 7],
        [['--k', '4294967295'], 4294967295],
      ]) {
        runCli(
          ['icp', 'query', 'alpha', '--canister', 'knolo_knowledge', ...flags],
          cwd,
          harness.env
        );
        assert.equal(
          readFileSync(harness.didFile, 'utf8').trim(),
          `("alpha", ${expected} : nat32)`
        );
      }
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);

test('icp query shells out through dfx query with top-k', { skip: dfxShimSkip }, () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-query-'));
  const harness = createFakeDfxHarness('knolo-cli-fake-dfx-query-');

  const output = runCli(
    ['icp', 'query', 'alpha beta', '--canister', 'knolo_knowledge', '--k', '7'],
    cwd,
    harness.env
  );

  const args = readFileSync(harness.argsFile, 'utf8');
  const didArgs = readFileSync(harness.didFile, 'utf8');
  assert.match(output, /\{"ok":true\}/);
  assert.match(args, /canister\ncall\nknolo_knowledge\nsearch\n--query/);
  assert.match(didArgs, /\("alpha beta", 7 : nat32\)/);
});

test('icp health and info call query methods', { skip: dfxShimSkip }, () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-health-'));
  const healthHarness = createFakeDfxHarness('knolo-cli-fake-dfx-health-');
  const healthOut = runCli(
    ['icp', 'health', '--canister', 'knolo_knowledge'],
    cwd,
    healthHarness.env
  );
  assert.match(healthOut, /\{"ok":true\}/);
  assert.match(
    readFileSync(healthHarness.argsFile, 'utf8'),
    /canister\ncall\nknolo_knowledge\nhealth\n--query/
  );

  const infoHarness = createFakeDfxHarness('knolo-cli-fake-dfx-info-');
  const infoOut = runCli(
    ['icp', 'info', '--canister', 'knolo_knowledge'],
    cwd,
    infoHarness.env
  );
  assert.match(infoOut, /\{"ok":true\}/);
  assert.match(
    readFileSync(infoHarness.argsFile, 'utf8'),
    /canister\ncall\nknolo_knowledge\npack_info\n--query/
  );
});

test('icp clear shells out to clear_pack', { skip: dfxShimSkip }, () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-icp-clear-'));
  const harness = createFakeDfxHarness('knolo-cli-fake-dfx-clear-');
  const output = runCli(
    ['icp', 'clear', '--canister', 'knolo_knowledge'],
    cwd,
    harness.env
  );
  assert.match(output, /\{"ok":true\}/);
  assert.match(
    readFileSync(harness.argsFile, 'utf8'),
    /canister\ncall\nknolo_knowledge\nclear_pack/
  );
});

test('direct mode embeds a YAML agent that uses a block scalar prompt', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-agents-yaml-'));
  writeFileSync(
    path.join(cwd, 'docs.json'),
    JSON.stringify([
      {
        id: 'reset',
        namespace: 'mobile',
        text: 'Restart the app to reset it.',
      },
    ])
  );
  mkdirSync(path.join(cwd, 'agents'));
  writeFileSync(
    path.join(cwd, 'agents', 'mobile-support.yaml'),
    [
      'id: mobile.support',
      'version: 1',
      'name: Mobile Support Agent',
      'description: >-',
      '  Answers mobile',
      '  support questions.',
      'systemPrompt:',
      '  format: markdown',
      '  template: |',
      '    You are {{team}} support.',
      '    Answer with steps. Keep #tags and key: value text.',
      '',
      '      - indented bullet',
      'retrievalDefaults:',
      '  namespace:',
      '    - mobile',
      '  topK: 5',
      'toolPolicy:',
      '  mode: allow',
      '  tools:',
      '    - search_docs',
      '',
    ].join('\n')
  );

  const output = runCli(
    ['docs.json', 'knowledge.knolo', '--agents', './agents'],
    cwd
  );
  assert.match(output, /wrote knowledge\.knolo/);

  const coreModule = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const pack = await coreModule.mountPack({
    src: Uint8Array.from(readFileSync(path.join(cwd, 'knowledge.knolo'))),
  });
  const agent = coreModule.getAgent(pack, 'mobile.support');
  assert.equal(agent.description, 'Answers mobile support questions.');
  assert.equal(agent.systemPrompt.format, 'markdown');
  assert.equal(
    agent.systemPrompt.template,
    [
      'You are {{team}} support.',
      'Answer with steps. Keep #tags and key: value text.',
      '',
      '  - indented bullet',
      '',
    ].join('\n')
  );
  assert.deepEqual(agent.retrievalDefaults, {
    namespace: ['mobile'],
    topK: 5,
  });
  assert.deepEqual(agent.toolPolicy, { mode: 'allow', tools: ['search_docs'] });
});

test('direct mode builds with the example agents directory', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-agents-example-'));
  writeFileSync(
    path.join(cwd, 'docs.json'),
    JSON.stringify([{ id: 'a', namespace: 'mobile', text: 'hello world' }])
  );
  const output = runCli(
    [
      'docs.json',
      'knowledge.knolo',
      '--agents',
      path.resolve(process.cwd(), '../../examples/agents'),
    ],
    cwd
  );
  assert.match(output, /wrote knowledge\.knolo/);
});

test('semantic:validate succeeds for matching pack/model and fails on mismatch', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-sem-validate-'));
  runCli(['init'], cwd);
  runCli(['build'], cwd);

  const coreModule = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const packPath = path.join(cwd, 'dist/knowledge.knolo');
  const packBytes = readFileSync(packPath);
  const pack = await coreModule.mountPack({ src: Uint8Array.from(packBytes) });
  const sidecarPath = path.join(cwd, 'dist/knowledge.knolo.semantic.json');
  const sidecar = {
    version: 1,
    packFingerprint: coreModule.createPackFingerprint(pack),
    modelId: 'qwen3-embedding:4b',
    dimension: 3,
    metric: 'cosine',
    createdAt: new Date().toISOString(),
    blocks: pack.blocks.map((_, blockId) => ({ blockId, vector: [1, 0, 0] })),
  };
  writeFileSync(sidecarPath, coreModule.serializeSidecar(sidecar), 'utf8');

  const output = runCli(
    [
      'semantic:validate',
      '--pack',
      './dist/knowledge.knolo',
      '--sidecar',
      './dist/knowledge.knolo.semantic.json',
      '--model',
      'qwen3-embedding:4b',
    ],
    cwd
  );
  assert.match(output, /validation passed/);

  assert.throws(
    () =>
      runCli(
        [
          'semantic:validate',
          '--pack',
          './dist/knowledge.knolo',
          '--sidecar',
          './dist/knowledge.knolo.semantic.json',
          '--model',
          'other-model',
        ],
        cwd
      ),
    /Semantic model mismatch/
  );
});

test('semantic:inspect and semantic:validate show usage without --sidecar', () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-sem-no-sidecar-'));
  for (const args of [
    ['semantic:inspect'],
    ['semantic:inspect', '--sidecar'],
    ['semantic:validate', '--model', 'qwen3-embedding:4b'],
  ]) {
    assert.throws(
      () => runCli(args, cwd),
      (error) =>
        /Usage: knolo semantic:(inspect|validate) .*--sidecar <path>/.test(
          error.message
        ) && !/paths\[1\]/.test(error.message)
    );
  }
});

test('knolo v5 rejects missing flag values instead of swallowing the next flag', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-v5-flags-'));
  const core = await import(
    pathToFileURL(path.resolve(process.cwd(), '../core/dist/index.js')).href
  );
  const image = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'chunk',
        bytes: new TextEncoder().encode('alpha billing policy'),
        meta: { source: 'policy.md' },
      },
    ],
  });
  writeFileSync(path.join(cwd, 'input.v5'), image.bytes);

  assert.throws(
    () => runCli(['v5', 'compress', './input.v5', '--out', '--attach-index'], cwd),
    /Missing value for --out/
  );
  assert.equal(existsSync(path.join(cwd, '--attach-index')), false);

  assert.throws(
    () =>
      runCli(['v5', 'compress', './input.v5', '--out', './out.v5', '--mode'], cwd),
    /Missing value for --mode/
  );
  assert.equal(existsSync(path.join(cwd, 'out.v5')), false);

  assert.throws(
    () =>
      runCli(
        [
          'v5',
          'query',
          './input.v5',
          'FROM chunk SEARCH "billing" LIMIT 5',
          '--receipt',
          '--json',
        ],
        cwd
      ),
    /Missing value for --receipt/
  );
  assert.equal(existsSync(path.join(cwd, '--json')), false);

  for (const flag of ['--image', '--index', '--history', '--run', '--replay']) {
    assert.throws(
      () => runCli(['v5', 'info', './input.v5', flag], cwd),
      new RegExp(`Missing value for ${flag}`)
    );
  }
});

test('loadCoreModule retries transient missing transitive imports, validates inputs fail-fast, and handles uppercase URL schemes', async (t) => {
  const { loadCoreModule } = await import('../bin/load-core.mjs');

  await assert.rejects(() => loadCoreModule(null, () => true), TypeError);
  await assert.rejects(() => loadCoreModule(['node:path'], null), TypeError);
  await assert.rejects(() => loadCoreModule([null], () => true), TypeError);
  await assert.rejects(() => loadCoreModule(['   '], () => true), TypeError);

  // Uppercase URL schemes must not be rewritten as relative file paths or given ?knolo-epoch=.
  const loadedNode = await loadCoreModule(['NODE:path'], (m) => typeof m.join === 'function');
  assert.equal(typeof loadedNode.join, 'function');
  await assert.rejects(
    () =>
      loadCoreModule(
        ['DATA:text/javascript,export const a = 1;'],
        (m) => Boolean(m.missing)
      ),
    (err) =>
      err instanceof Error &&
      !(err instanceof SyntaxError) &&
      /did not export the expected API/.test(err.message)
  );

  // An existing entry whose transitive dependency appears mid-build must retry with a new epoch.
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-load-core-transitive-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const distDir = path.join(dir, 'dist');
  mkdirSync(distDir, { recursive: true });
  const entryPath = path.join(distDir, 'entry.mjs');
  const depPath = path.join(distDir, 'dep.mjs');
  writeFileSync(entryPath, "export { ok } from './dep.mjs';\n");

  const timer = setTimeout(() => {
    writeFileSync(depPath, 'export const ok = true;\n');
  }, 15);
  t.after(() => clearTimeout(timer));

  const loaded = await loadCoreModule([entryPath], (m) => m.ok === true);
  assert.equal(loaded.ok, true);

  // A truly missing entry still falls through immediately to the next candidate.
  const fallbackPath = path.join(distDir, 'fallback.mjs');
  writeFileSync(fallbackPath, 'export const ok = true;\n');
  const fromFallback = await loadCoreModule(
    [path.join(distDir, 'does-not-exist.mjs'), fallbackPath],
    (m) => m.ok === true
  );
  assert.equal(fromFallback.ok, true);
});

test('registry http rejects CRLF headers, non-JSON bodies, non-Headers iterables, and handles null-proto URLs and bad responses', async () => {
  const { getJson, postJson, putBytes } = await import(
    '../bin/registry/http.mjs'
  );
  const { RegistryNetworkError } = await import('../bin/registry/errors.mjs');

  let called = 0;
  const trackingFetch = async (_url, init) => {
    called += 1;
    return new Response(JSON.stringify({ headers: init.headers }), {
      status: 200,
    });
  };

  // CRLF/NUL in headers must throw TypeError before fetchImpl is called.
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        headers: { 'X-Test': 'ok\r\nEvil: 1' },
        fetchImpl: trackingFetch,
      }),
    TypeError
  );
  await assert.rejects(
    () =>
      putBytes('https://blob.example/p.knolo', new Uint8Array([1]), {
        headers: { 'X-Bad\nName': 'v' },
        fetchImpl: trackingFetch,
      }),
    TypeError
  );

  // Non-JSON-serializable bodies (circular, BigInt, function) must throw TypeError before fetchImpl.
  const circular = {};
  circular.self = circular;
  for (const badBody of [circular, 1n, () => {}]) {
    await assert.rejects(
      () =>
        postJson('https://hub.example/api/v1/packs', badBody, {
          fetchImpl: trackingFetch,
        }),
      TypeError
    );
  }
  assert.equal(called, 0);

  // Set and Uint8Array headers must not invoke .entries() and inject bogus headers.
  const setRes = await getJson('https://hub.example/api/v1/packs', {
    headers: new Set(['not-a-header']),
    fetchImpl: trackingFetch,
  });
  assert.deepEqual(Object.keys(setRes.headers), ['accept']);
  const bytesRes = await getJson('https://hub.example/api/v1/packs', {
    headers: new Uint8Array([1, 2]),
    fetchImpl: trackingFetch,
  });
  assert.deepEqual(Object.keys(bytesRes.headers), ['accept']);

  // Null-prototype URL must not crash error construction when fetch fails.
  const nullProtoUrl = Object.create(null);
  await assert.rejects(
    () =>
      getJson(nullProtoUrl, {
        fetchImpl: async () => {
          throw new Error('offline');
        },
      }),
    (err) => err instanceof RegistryNetworkError && err.url === '[invalid url]'
  );

  // Non-string response.text() or missing response fails with RegistryNetworkError.
  await assert.rejects(
    () =>
      getJson('https://hub.example/api/v1/packs', {
        fetchImpl: async () => ({ ok: true, status: 200, text: async () => 123 }),
      }),
    RegistryNetworkError
  );

  // Non-string response.url in putBytes falls back to the request URL string.
  const uploaded = await putBytes(
    'https://blob.example/p.knolo',
    new Uint8Array([1]),
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: { bad: true },
        text: async () => '{}',
      }),
    }
  );
  assert.equal(uploaded.url, 'https://blob.example/p.knolo');
});
