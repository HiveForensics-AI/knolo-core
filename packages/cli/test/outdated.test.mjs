import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { classifyPin, runHubOutdated } from '../bin/registry/outdated.mjs';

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

function packRegistry(pinned, info, overrides = {}, status = 200) {
  const infoUrl = `https://hub.example.test/api/v1/packs/${info.name}`;
  return async (url, init) => {
    assert.equal(init.method, 'GET');
    if (String(url) === infoUrl) return jsonResponse(info);
    assert.equal(String(url), `${infoUrl}/${pinned.version}`);
    return jsonResponse(
      {
        name: info.name,
        ...pinned,
        url: `https://blob.example.test/${pinned.sha256}.knolo`,
        sizeBytes: 128,
        ...overrides,
      },
      status
    );
  };
}

async function runOutdated(args, { cwd, packs, fetchImpl }) {
  const before = writeLock(cwd, packs);
  const printed = [];
  const urls = [];
  const result = await runHubOutdated(args, {
    cwd,
    homeDir: cwd,
    env: {},
    fetchImpl: async (url, init) => {
      urls.push(String(url));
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
  assert.deepEqual(urls, [
    'https://hub.example.test/api/v1/packs/acme/refund-policy',
  ]);
});

test('a higher version reports newer without requesting a download', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-newer-'));
  const pinned = { version: '1.0.0', sha256: PIN };
  const { result, printed, urls, before, after } = await runOutdated(
    ['--json'],
    {
      cwd,
      packs: { 'acme/refund-policy': pinned },
      fetchImpl: packRegistry(pinned, infoBody('1.2.0', LATEST)),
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
    urls.some((url) => url.includes('download')),
    false
  );
});

test('a large patch upgrade reports a nonzero exit without changing the lock', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-large-'));
  const pinned = { version: '1.0.9007199254740992', sha256: PIN };
  const { result, printed, urls, before, after } = await runOutdated(
    ['--json'],
    {
      cwd,
      packs: { 'acme/refund-policy': pinned },
      fetchImpl: packRegistry(pinned, infoBody('1.0.9007199254740993', LATEST)),
    }
  );
  assert.equal(result.exitCode, 1);
  assert.equal(JSON.parse(printed[0]).packs[0].status, 'newer');
  assert.equal(urls.length, 2);
  assert.equal(after, before);
});

test('the same version with a different digest is a pin mismatch', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-mismatch-'));
  const { result, printed, urls } = await runOutdated([], {
    cwd,
    packs: { 'acme/refund-policy': { version: '1.2.0', sha256: PIN } },
    fetchImpl: async () => jsonResponse(infoBody('1.2.0', OTHER)),
  });
  assert.equal(urls.length, 1);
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
    fetchImpl: packRegistry(pinned, infoBody('1.2.0', OTHER)),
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
  const info = infoBody('1.2.0', LATEST, { yanked: true });
  for (const pinned of [
    { version: '1.0.0', sha256: PIN },
    { version: '1.2.0', sha256: LATEST },
  ]) {
    const { result, printed, urls } = await runOutdated([], {
      cwd,
      packs: { [info.name]: pinned },
      fetchImpl: packRegistry(pinned, info),
    });
    assert.equal(urls.length, pinned.version === info.latest.version ? 1 : 2);
    assert.equal(result.exitCode, 1);
    assert.equal(result.report.packs[0].status, 'yanked');
    assert.equal(printed[0].includes('newer'), false);
  }
});

for (const [version, sha256, activeStatus] of [
  ['1.2.0', LATEST, 'newer'],
  ['1.00.0', PIN, 'current'],
]) {
  test(`a yanked pin is distinct from an active pin with latest ${version}`, async (t) => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-pin-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const pinned = { version: '1.0.0', sha256: PIN };
    const info = infoBody(version, sha256, { yanked: false });
    const infoUrl = `https://hub.example.test/api/v1/packs/${info.name}`;
    for (const [manifest, httpStatus, status] of [
      [{ yanked: false }, 200, activeStatus],
      [{ yanked: true }, 200, 'pin-yanked'],
      [{ code: 'yanked' }, 410, 'pin-yanked'],
    ]) {
      const { result, printed, urls, before, after } = await runOutdated(
        ['--json'],
        {
          cwd,
          packs: { [info.name]: pinned },
          fetchImpl: packRegistry(pinned, info, manifest, httpStatus),
        }
      );
      assert.equal(after, before);
      assert.deepEqual(urls, [infoUrl, `${infoUrl}/${pinned.version}`]);
      assert.deepEqual(JSON.parse(printed[0]).packs, [
        { name: info.name, pinned, latest: { version, sha256 }, status },
      ]);
      assert.equal(result.exitCode, status === 'current' ? 0 : 1);
    }
  });
}

test('the table shows a withdrawn pin even when it is ahead of latest', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-ahead-yank-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pinned = { version: '2.0.0', sha256: PIN };
  const info = infoBody('1.0.0', LATEST);
  const { printed, result } = await runOutdated([], {
    cwd,
    packs: { [info.name]: pinned },
    fetchImpl: packRegistry(pinned, info, { yanked: true }),
  });
  assert.equal(result.exitCode, 1);
  assert.match(
    printed[0],
    /acme\/refund-policy\s+2\.0\.0\s+1\.0\.0\s+pin-yanked$/
  );
});

test('a missing or mismatched manifest cannot establish a yanked pin', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-bad-pin-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pinned = { version: '1.0.0', sha256: PIN };
  const info = infoBody('1.2.0', LATEST);
  const before = writeLock(cwd, { [info.name]: pinned });
  const printed = [];
  for (const [manifest, status, message] of [
    [{ code: 'not_found' }, 404, /pack version not found/],
    [{ name: 'acme/other', yanked: true }, 410, /name mismatch/],
    [{ version: '1.1.0', yanked: true }, 200, /version mismatch/],
    [{ yanked: 'true' }, 200, /yanked must be a boolean/],
  ]) {
    await assert.rejects(
      runHubOutdated(['--json'], {
        cwd,
        homeDir: cwd,
        env: {},
        fetchImpl: packRegistry(pinned, info, manifest, status),
        print: (value) => printed.push(value),
      }),
      message
    );
  }
  assert.deepEqual(printed, []);
  assert.equal(readFileSync(path.join(cwd, 'knolo.lock.json'), 'utf8'), before);
});

test('a registry error prints no report and leaves the lockfile unchanged', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-error-'));
  const before = writeLock(cwd, {
    'acme/refund-policy': { version: '1.0.0', sha256: PIN },
    'acme/other-notes': { version: '1.0.0', sha256: PIN },
  });
  const printed = [];
  let calls = 0;
  await assert.rejects(() =>
    runHubOutdated([], {
      cwd,
      homeDir: cwd,
      env: {},
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return jsonResponse({
            ...infoBody('1.0.0', LATEST),
            name: 'acme/other-notes',
          });
        }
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
  const beta = { version: '1.0.0-beta', sha256: PIN };
  const odd = await runOutdated(['--json'], {
    cwd,
    packs: { 'acme/refund-policy': beta },
    fetchImpl: packRegistry(beta, infoBody('1.2.0', LATEST)),
  });
  assert.equal(odd.result.report.packs[0].status, 'uncomparable');
  assert.equal(odd.result.exitCode, 1);

  const aheadDir = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-ahead-'));
  const pinned = { version: '2.0.0', sha256: PIN };
  const ahead = await runOutdated([], {
    cwd: aheadDir,
    packs: { 'acme/refund-policy': pinned },
    fetchImpl: packRegistry(pinned, infoBody('1.0.0', LATEST)),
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
  assert.match(help.stdout, /pin-yanked/);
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

test('collectRegistryList and describeRegistryListPages reject path traversal segments, unsafe maxPages, non-record searchParams, __proto__, and inherited options', async () => {
  const { collectRegistryList, describeRegistryListPages } = await import(
    '../bin/registry/pages.mjs'
  );

  assert.throws(() => describeRegistryListPages(undefined), /non-empty string/);
  assert.throws(() => describeRegistryListPages('   '), /non-empty string/);
  assert.throws(() => describeRegistryListPages('packs\n'), /non-empty string/);
  assert.throws(() => describeRegistryListPages(Symbol('x')), /non-empty string/);

  let fetchCalls = 0;
  const fetchImpl = async () => {
    fetchCalls += 1;
    return jsonResponse({ packs: [] });
  };
  const base = {
    registry: 'https://hub.example.test',
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl,
  };

  await assert.rejects(() => collectRegistryList(null), /options must be an object/);
  await assert.rejects(
    () => collectRegistryList(Object.create(base)),
    /segments must be a non-empty array/
  );

  for (const badSegments of [[], 'packs', ['..', 'admin'], ['.'], ['a/b'], [undefined]]) {
    await assert.rejects(() => collectRegistryList({ ...base, segments: badSegments }));
  }

  for (const badItemKey of [undefined, '   ', Symbol('k')]) {
    await assert.rejects(() => collectRegistryList({ ...base, itemKey: badItemKey }), /itemKey/);
  }

  await assert.rejects(
    () => collectRegistryList({ ...base, maxPages: 1e30 }),
    /page cap must be a positive integer/
  );
  await assert.rejects(
    () => collectRegistryList({ ...base, searchParams: 'abc' }),
    /searchParams must be an object/
  );
  await assert.rejects(
    () => collectRegistryList({ ...base, searchParams: ['a', 'b'] }),
    /searchParams must be an object/
  );
  await assert.rejects(
    () =>
      collectRegistryList({
        ...base,
        searchParams: JSON.parse('{"__proto__":{"a":1},"q":"docs"}'),
      }),
    /__proto__/
  );
  assert.equal(fetchCalls, 0);

  const ok = await collectRegistryList(base);
  assert.deepEqual(ok.items, []);
  assert.equal(fetchCalls, 1);
});

function runFailing(command, args, cwd) {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { cwd, encoding: 'utf8', timeout: 20_000, env: { ...process.env, HOME: cwd, USERPROFILE: cwd } },
      (error, stdout, stderr) => resolve({ status: error?.code ?? 0, signal: error?.signal ?? null, stdout, stderr })
    );
  });
}

test('a registry error after an earlier response exits 1 with its message', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-registry-error-'));
  const server = createServer((request, response) => {
    const found = request.url.endsWith('/refund-policy');
    response.writeHead(found ? 200 : 404, { 'content-type': 'application/json' });
    response.end(JSON.stringify(found ? infoBody('1.0.0', PIN) : { error: 'Pack not found' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
    rmSync(cwd, { recursive: true, force: true });
  });
  writeLock(
    cwd,
    {
      'acme/refund-policy': { version: '1.0.0', sha256: PIN },
      'acme/removed-pack': { version: '1.0.0', sha256: PIN },
    },
    `http://127.0.0.1:${server.address().port}`
  );

  const result = await runFailing(process.execPath, [cliPath, 'outdated'], cwd);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr, 'knolo: Pack not found\n');
});

test('a failed command flushes its message and does not wait for open handles', async (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-open-handle-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const script = `
    setInterval(() => {}, 1000);
    process.stderr.cork();
    await import(${JSON.stringify(pathToFileURL(cliPath).href)});
    process.stderr.uncork();
  `;
  const result = await runFailing(
    process.execPath,
    ['--input-type=module', '-e', script, cliPath, 'outdated'],
    cwd
  );
  assert.equal(result.signal, null);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /knolo\.lock\.json is missing/);
});
