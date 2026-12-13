import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  credentialsPath,
  loadCredentials,
  promptForToken,
  saveCredentials,
  validateToken,
} from '../bin/registry/credentials.mjs';
import { validatePackManifest } from '../bin/registry/manifest.mjs';
import { classifyPin, runHubOutdated } from '../bin/registry/outdated.mjs';
import { parsePackName, parsePackSpec } from '../bin/registry/specs.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const PIN = 'a'.repeat(64);
const LATEST = 'b'.repeat(64);
const OTHER = 'c'.repeat(64);

for (const component of [0, 1, 2]) {
  test(`numeric version component ${component} stays ordered beyond Number precision`, () => {
    const older = ['1', '0', '0'];
    const newer = [...older];
    older[component] = '9007199254740992';
    newer[component] = '9007199254740993';
    const pin = { version: older.join('.'), sha256: PIN };
    const next = { version: newer.join('.'), sha256: LATEST };
    assert.equal(classifyPin(pin, next), 'newer');
    assert.equal(classifyPin(next, pin), 'ahead');
  });
}

test('very large numeric versions do not collapse to the same infinity', () => {
  const pin = { version: `1.0.${'9'.repeat(310)}`, sha256: PIN };
  const next = { version: `1.0.1${'0'.repeat(310)}`, sha256: LATEST };
  assert.equal(classifyPin(pin, next), 'newer');
  assert.equal(classifyPin(next, pin), 'ahead');
});

function writeLock(cwd, packs, registry = 'https://hub.example.test') {
  const file = path.join(cwd, 'knolo.lock.json');
  writeFileSync(file, `${JSON.stringify({ registry, packs }, null, 2)}\n`);
  return readFileSync(file, 'utf8');
}

function infoBody(version, sha256, extra = {}) {
  return {
    name: 'acme/refund-policy',
    latest: {
      version,
      sha256,
      url: 'https://blob.example.test/sha256/secret.knolo',
      ...extra,
    },
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

async function runOutdated(args, { cwd, packs, fetchImpl, homeDir, env }) {
  const { runHubOutdated } = await import(
    pathToFileURL(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../bin/registry/outdated.mjs'
      )
    ).href
  );
  const before = writeLock(cwd, packs);
  const printed = [];
  const urls = [];
  const result = await runHubOutdated(args, {
    cwd,
    homeDir,
    env,
    fetchImpl: async (url, init) => {
      urls.push({ url: String(url), init });
      return fetchImpl(url, init);
    },
    print: (value) => printed.push(value),
  });
  return {
    result,
    printed,
    urls,
    before,
    after: readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8'),
  };
}

test('a current pin prints nothing and leaves the lockfile unchanged', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-current-'));
  const { result, printed, urls, before, after } = await runOutdated([], {
    cwd,
    packs: { 'acme/refund-policy': { version: '1.2.0', sha256: PIN } },
    fetchImpl: async () => jsonResponse(infoBody('1.2.0', PIN)),
  });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(printed, []);
  assert.equal(after, before);
  assert.deepEqual(
    urls.map((call) => call.url),
    ['https://hub.example.test/api/v1/packs/acme/refund-policy']
  );
});

test('a higher version reports newer without requesting a download', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-newer-'));
  const { result, printed, urls, before, after } = await runOutdated(
    ['--json'],
    {
      cwd,
      packs: { 'acme/refund-policy': { version: '1.0.0', sha256: PIN } },
      fetchImpl: async () => jsonResponse(infoBody('1.2.0', LATEST)),
    }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.packs[0].status, 'newer');
  assert.equal(result.report.packs[0].latest.sha256, LATEST);
  const body = JSON.parse(printed[0]);
  assert.equal(JSON.stringify(body).includes('url'), false);
  assert.equal(JSON.stringify(body).includes('blob.example.test'), false);
  assert.equal(after, before);
  assert.equal(
    urls.some((call) => call.url.includes('download')),
    false
  );
});

test('a large patch upgrade reports a nonzero exit without changing the lock', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-large-'));
  const { result, printed, urls, before, after } = await runOutdated(
    ['--json'],
    {
      cwd,
      packs: {
        'acme/refund-policy': { version: '1.0.9007199254740992', sha256: PIN },
      },
      fetchImpl: async () =>
        jsonResponse(infoBody('1.0.9007199254740993', LATEST)),
    }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(JSON.parse(printed[0]).packs[0].status, 'newer');
  assert.equal(urls.length, 1);
  assert.equal(after, before);
});

test('the same version with a different digest is a pin mismatch', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-mismatch-'));
  const { result, printed } = await runOutdated([], {
    cwd,
    packs: { 'acme/refund-policy': { version: '1.2.0', sha256: PIN } },
    fetchImpl: async () => jsonResponse(infoBody('1.2.0', OTHER)),
  });
  assert.equal(result.exitCode, 1);
  assert.match(printed[0], /pin-mismatch/);
  assert.equal(printed[0].includes('blob.example.test'), false);
});

test('equivalent dotted versions still require matching digests', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-padded-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pinned = { version: '1.02.0', sha256: PIN };
  const { result, printed, before, after } = await runOutdated(['--json'], {
    cwd,
    packs: { 'acme/refund-policy': pinned },
    fetchImpl: async () => jsonResponse(infoBody('1.2.0', OTHER)),
  });
  assert.equal(result.exitCode, 1);
  const [row] = JSON.parse(printed[0]).packs;
  assert.equal(row.status, 'pin-mismatch');
  assert.deepEqual(row.pinned, pinned);
  assert.deepEqual(row.latest, { version: '1.2.0', sha256: OTHER });
  assert.equal(after, before);
  assert.equal(classifyPin(pinned, infoBody('1.2.0', PIN).latest), 'current');
});

test('a yanked latest version is not reported as newer', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-yanked-'));
  const { result, printed } = await runOutdated([], {
    cwd,
    packs: { 'acme/refund-policy': { version: '1.0.0', sha256: PIN } },
    fetchImpl: async () =>
      jsonResponse(infoBody('1.2.0', LATEST, { yanked: true })),
  });
  assert.equal(result.exitCode, 1);
  assert.equal(result.report.packs[0].status, 'yanked');
  assert.equal(printed[0].includes('newer'), false);
});

test('a registry error prints no report and leaves the lockfile unchanged', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-error-'));
  const before = writeLock(cwd, {
    'acme/refund-policy': { version: '1.0.0', sha256: PIN },
    'acme/other-notes': { version: '1.0.0', sha256: PIN },
  });
  const { runHubOutdated } = await import(
    pathToFileURL(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../bin/registry/outdated.mjs'
      )
    ).href
  );
  const printed = [];
  let calls = 0;
  await assert.rejects(() =>
    runHubOutdated([], {
      cwd,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) return jsonResponse(infoBody('2.0.0', LATEST));
        return jsonResponse({ error: 'unavailable' }, 500);
      },
      print: (value) => printed.push(value),
    })
  );
  assert.deepEqual(printed, []);
  assert.equal(readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8'), before);
});

test('a missing lockfile and a foreign registry throw before a report', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-missing-'));
  const { runHubOutdated } = await import(
    pathToFileURL(
      path.resolve(
        path.dirname(fileURLToPath(import.meta.url)),
        '../bin/registry/outdated.mjs'
      )
    ).href
  );
  const printed = [];
  await assert.rejects(
    () => runHubOutdated([], { cwd, print: (value) => printed.push(value) }),
    /knolo\.lock\.json is missing/
  );
  writeLock(cwd, { 'acme/refund-policy': { version: '1.0.0', sha256: PIN } });
  let called = false;
  await assert.rejects(
    () =>
      runHubOutdated(['--registry', 'https://other.example'], {
        cwd,
        fetchImpl: async () => {
          called = true;
          return jsonResponse(infoBody('1.0.0', PIN));
        },
        print: (value) => printed.push(value),
      }),
    /refusing to ask/
  );
  assert.equal(called, false);
  assert.deepEqual(printed, []);
});

test('a non-numeric version is uncomparable and an older registry version is ahead', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-version-'));
  const odd = await runOutdated(['--json'], {
    cwd,
    packs: { 'acme/refund-policy': { version: '1.0.0-beta', sha256: PIN } },
    fetchImpl: async () => jsonResponse(infoBody('1.2.0', LATEST)),
  });
  assert.equal(odd.result.report.packs[0].status, 'uncomparable');
  assert.equal(odd.result.exitCode, 1);

  const aheadDir = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-ahead-'));
  const ahead = await runOutdated([], {
    cwd: aheadDir,
    packs: { 'acme/refund-policy': { version: '2.0.0', sha256: PIN } },
    fetchImpl: async () => jsonResponse(infoBody('1.0.0', LATEST)),
  });
  assert.equal(ahead.result.report.packs[0].status, 'ahead');
  assert.match(ahead.printed[0], /ahead/);
  assert.equal(ahead.printed[0].includes('newer'), false);
});

test('an empty lockfile is a complete current report', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-empty-'));
  const { result, printed, urls } = await runOutdated([], {
    cwd,
    packs: {},
    fetchImpl: async () => {
      throw new Error('fetch should not run');
    },
  });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(printed, []);
  assert.deepEqual(urls, []);
});

test('help and a missing lockfile use the command exit path', () => {
  const help = spawnSync(process.execPath, [cliPath, 'outdated', '--help'], {
    encoding: 'utf8',
  });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /contacts the registry/);
  assert.match(help.stdout, /does not download bytes/);

  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-cli-missing-'));
  const missing = spawnSync(process.execPath, [cliPath, 'outdated'], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(missing.status, 1);
  assert.equal(missing.stdout, '');
  assert.match(missing.stderr, /knolo\.lock\.json is missing/);
});

const VALID_TOKEN = 'kno_0123456789abcdef';
const VALID_ROOT = `sha256-${'b'.repeat(64)}`;

function validManifest(overrides = {}) {
  return {
    name: 'acme/refund-policy',
    version: '1.2.0',
    sha256: PIN,
    stateRoot: VALID_ROOT,
    format: 'V5',
    url: 'https://blobs.example.test/packs/refund-policy.knolo',
    sizeBytes: 1024,
    license: 'Apache-2.0',
    yanked: false,
    ...overrides,
  };
}

test('validateToken and loadCredentials reject CRLF and whitespace token smuggling', async (t) => {
  assert.throws(() => validateToken(`${VALID_TOKEN}\r\nX-Injected: 1`));
  assert.throws(() => validateToken(` ${VALID_TOKEN} `));
  assert.throws(() => validateToken(`${VALID_TOKEN}\n`));

  const homeDir = await mkdtemp(path.join(tmpdir(), 'knolo-cred-smuggle-'));
  t.after(() => rm(homeDir, { recursive: true, force: true }));
  const target = credentialsPath({ env: {}, homeDir });
  await mkdir(path.dirname(target), { recursive: true });

  const smuggled = `${VALID_TOKEN}\r\n`;
  await writeFile(
    target,
    JSON.stringify({
      registry: 'https://hub.example.test',
      token: smuggled,
      prefix: smuggled.slice(0, 12),
    })
  );
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /Token must start with kno_/
  );
});

test('saveCredentials and loadCredentials enforce valid canonical registry URLs', async (t) => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'knolo-cred-registry-'));
  t.after(() => rm(homeDir, { recursive: true, force: true }));

  for (const badRegistry of [
    'javascript:alert(1)',
    'https://hub.example.test/path',
    'https://hub.example.test?x=1',
    'https://user:pass@hub.example.test',
    '   ',
  ]) {
    await assert.rejects(() =>
      saveCredentials({
        registry: badRegistry,
        token: VALID_TOKEN,
        env: {},
        homeDir,
      })
    );
  }

  const saved = await saveCredentials({
    registry: 'https://hub.example.test/',
    token: `  ${VALID_TOKEN}\n`,
    env: {},
    homeDir,
  });
  assert.equal(saved.registry, 'https://hub.example.test');
  const loaded = await loadCredentials({ env: {}, homeDir });
  assert.equal(loaded.registry, 'https://hub.example.test');
  assert.equal(loaded.token, VALID_TOKEN);

  const target = credentialsPath({ env: {}, homeDir });
  await writeFile(
    target,
    JSON.stringify({
      registry: 'https://hub.example.test/evil',
      token: VALID_TOKEN,
      prefix: VALID_TOKEN.slice(0, 12),
    })
  );
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /origin without a path/
  );

  await writeFile(
    target,
    JSON.stringify({
      registry: ' https://hub.example.test ',
      token: VALID_TOKEN,
      prefix: VALID_TOKEN.slice(0, 12),
    })
  );
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /surrounding whitespace/
  );
});

test('loadCredentials enforces regular-file, size, and fatal UTF-8 bounds and accepts BOM', async (t) => {
  const homeDir = await mkdtemp(path.join(tmpdir(), 'knolo-cred-bounds-'));
  t.after(() => rm(homeDir, { recursive: true, force: true }));
  const target = credentialsPath({ env: {}, homeDir });
  await mkdir(path.dirname(target), { recursive: true });

  const validJson = Buffer.from(
    JSON.stringify({
      registry: 'https://hub.example.test',
      token: VALID_TOKEN,
      prefix: VALID_TOKEN.slice(0, 12),
    }),
    'utf8'
  );
  await writeFile(
    target,
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), validJson])
  );
  const bomLoaded = await loadCredentials({ env: {}, homeDir });
  assert.equal(bomLoaded.token, VALID_TOKEN);

  await writeFile(target, Buffer.from([0xff, 0xfe, 0x00]));
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /Invalid UTF-8/
  );

  await writeFile(target, ' '.repeat(70 * 1024));
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /too large/
  );

  await rm(target, { force: true });
  await mkdir(target);
  await assert.rejects(
    () => loadCredentials({ env: {}, homeDir }),
    /regular file/
  );
  await rm(target, { recursive: true, force: true });

  const realFile = path.join(homeDir, 'real-creds.json');
  await writeFile(realFile, validJson);
  let linked = false;
  try {
    await symlink(realFile, target);
    linked = true;
  } catch (error) {
    if (error?.code !== 'EPERM' && error?.code !== 'EACCES') throw error;
  }
  if (linked) {
    await assert.rejects(
      () => loadCredentials({ env: {}, homeDir }),
      /regular file/
    );
  }
});

test('promptForToken bounds non-TTY stdin bytes and rejects invalid UTF-8', async () => {
  const oversized = Readable.from([Buffer.alloc(20 * 1024, 0x61)]);
  await assert.rejects(
    () => promptForToken({ input: oversized, forceStdin: true }),
    /exceeds maximum size/
  );

  const badUtf8 = Readable.from([Buffer.from([0xff, 0xfe, 0x80])]);
  await assert.rejects(
    () => promptForToken({ input: badUtf8, forceStdin: true }),
    /not valid UTF-8/
  );

  const validStream = Readable.from([
    Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from(`  ${VALID_TOKEN}\n`, 'utf8'),
    ]),
  ]);
  const token = await promptForToken({ input: validStream, forceStdin: true });
  assert.equal(token, VALID_TOKEN);
});

test('parsePackSpec and parsePackName reject whitespace, control chars, and slashes in version', () => {
  assert.equal(
    parsePackSpec('acme/refund-policy@1.0.0-beta.1+build.2').version,
    '1.0.0-beta.1+build.2'
  );
  assert.equal(parsePackName('acme/refund-policy').name, 'acme/refund-policy');

  for (const badSpec of [
    'acme/refund-policy@1.0.0 evil',
    'acme/refund-policy@1.0/../../admin',
    'acme/refund-policy@1.0\\evil',
    'acme/refund-policy@1.0.0\r\n',
    'acme/refund-policy@1.0.0\u0000',
  ]) {
    assert.throws(() => parsePackSpec(badSpec), /Invalid pack spec/);
  }
});

test('validatePackManifest enforces stateRoot format, canonical name, version, and url hygiene', () => {
  const ok = validatePackManifest(validManifest());
  assert.equal(ok.stateRoot, VALID_ROOT);

  // Empty url remains allowed for private or un-uploaded manifests handled by hub add.
  assert.equal(validatePackManifest(validManifest({ url: '' })).url, '');

  for (const badStateRoot of [
    '',
    'not-a-root',
    `sha256-${'B'.repeat(64)}`,
    `sha256-${'b'.repeat(63)}`,
    123,
  ]) {
    assert.throws(
      () =>
        validatePackManifest(
          validManifest({ format: 'V4', stateRoot: badStateRoot })
        ),
      /stateRoot/
    );
  }

  for (const badName of [
    '../evil',
    'acme/refund-policy@1.2.0',
    ' acme/refund-policy ',
    'ACME/refund-policy',
  ]) {
    assert.throws(
      () => validatePackManifest(validManifest({ name: badName })),
      /name is invalid/
    );
  }

  for (const badVersion of [
    '   ',
    '1.2.0 evil',
    '1.2.0/../../x',
    '1.2.0@latest',
    '1.2.0\r\n',
  ]) {
    assert.throws(
      () => validatePackManifest(validManifest({ version: badVersion })),
      /version/
    );
  }

  for (const badUrl of [
    '   ',
    ' https://blobs.example.test/a ',
    'https://a\r\nb',
  ]) {
    assert.throws(
      () => validatePackManifest(validManifest({ url: badUrl })),
      /url/
    );
  }

  assert.throws(
    () => validatePackManifest(validManifest({ license: 'Apache-2.0\nEvil' })),
    /license/
  );
});

test('knolo outdated fails closed on corrupted lockfile registry, bad entries, mismatched response name, non-boolean yanked, and duplicate flags', async (t) => {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-outdated-harden-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const lockPath = path.join(cwd, 'knolo.lock.json');

  for (const badRegistry of [null, 123, {}, '   ']) {
    await writeFile(
      lockPath,
      JSON.stringify({
        registry: badRegistry,
        packs: { 'acme/refund-policy': { version: '1.0.0', sha256: PIN } },
      })
    );
    let called = false;
    await assert.rejects(
      () =>
        runHubOutdated(['--registry', 'https://hub.example.test'], {
          cwd,
          fetchImpl: async () => {
            called = true;
            return jsonResponse({});
          },
          print: () => {},
        }),
      /registry/i
    );
    assert.equal(called, false);
  }

  for (const badEntry of [
    { version: '', sha256: PIN },
    { version: '   ', sha256: PIN },
    { version: '1.0.0 evil', sha256: PIN },
    { version: '1.0.0\n', sha256: PIN },
    { version: '1.0.0', sha256: [PIN] },
  ]) {
    await writeFile(
      lockPath,
      JSON.stringify({
        registry: 'https://hub.example.test',
        packs: { 'acme/refund-policy': badEntry },
      })
    );
    let called = false;
    await assert.rejects(
      () =>
        runHubOutdated([], {
          cwd,
          fetchImpl: async () => {
            called = true;
            return jsonResponse({});
          },
          print: () => {},
        }),
      /Lockfile entry/
    );
    assert.equal(called, false);
  }

  await writeFile(
    lockPath,
    JSON.stringify({
      registry: 'https://hub.example.test',
      packs: { 'acme/refund-policy': { version: '1.0.0', sha256: PIN } },
    })
  );

  await assert.rejects(
    () =>
      runHubOutdated([], {
        cwd,
        fetchImpl: async () =>
          jsonResponse({
            name: 'acme/different-pack',
            latest: { version: '1.0.0', sha256: PIN },
          }),
        print: () => {},
      }),
    /instead of acme\/refund-policy/
  );

  for (const badYanked of ['true', 1, null]) {
    await assert.rejects(
      () =>
        runHubOutdated([], {
          cwd,
          fetchImpl: async () =>
            jsonResponse({
              name: 'acme/refund-policy',
              latest: { version: '1.0.0', sha256: PIN, yanked: badYanked },
            }),
          print: () => {},
        }),
      /invalid yanked flag/
    );
  }

  for (const badLatest of [
    { version: '', sha256: PIN },
    { version: '1.0.0 evil', sha256: PIN },
    { version: '1.0.0', sha256: [PIN] },
  ]) {
    await assert.rejects(
      () =>
        runHubOutdated([], {
          cwd,
          fetchImpl: async () =>
            jsonResponse({
              name: 'acme/refund-policy',
              latest: badLatest,
            }),
          print: () => {},
        }),
      /invalid latest version/
    );
  }

  await assert.rejects(
    () =>
      runHubOutdated(
        [
          '--registry',
          'https://hub.example.test',
          '--registry',
          'https://hub.example.test',
        ],
        { cwd, print: () => {} }
      ),
    /Duplicate flag/
  );
  await assert.rejects(
    () => runHubOutdated(['--registry', '   '], { cwd, print: () => {} }),
    /Missing value for --registry/
  );
});
