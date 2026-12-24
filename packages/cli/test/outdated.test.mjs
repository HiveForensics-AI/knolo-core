import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { classifyPin } from '../bin/registry/outdated.mjs';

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

function partialFixture(t) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-outdated-partial-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pin = { version: '1.0.0', sha256: PIN };
  return {
    cwd,
    homeDir: cwd,
    env: {},
    packs: { 'acme/c': pin, 'acme/a': pin, 'acme/b': pin },
    fetchImpl: async (url) => {
      if (String(url).endsWith('/a'))
        return jsonResponse(infoBody('1.0.0', PIN));
      if (String(url).endsWith('/b'))
        return jsonResponse({ error: 'private upstream detail' }, 404);
      return jsonResponse(infoBody('2.0.0', LATEST));
    },
  };
}

test('--keep-going preserves earlier and later rows without copying error bodies', async (t) => {
  const { result, printed, before, after, urls } = await runOutdated(
    ['--keep-going', '--json'],
    partialFixture(t)
  );
  assert.equal(result.exitCode, 2);
  assert.equal(after, before);
  assert.equal(urls.length, 3);
  assert.equal(printed.length, 1);
  assert.doesNotMatch(printed[0], /private upstream detail/);
  const { packs } = JSON.parse(printed[0]);
  assert.deepEqual(
    packs.map((p) => p.status),
    ['current', 'unavailable', 'newer']
  );
  assert.deepEqual(packs[1], {
    name: 'acme/b',
    pinned: { version: '1.0.0', sha256: PIN },
    latest: null,
    status: 'unavailable',
    httpStatus: 404,
  });
});

test('--keep-going table shows failed lookups and drift, omitting current pins', async (t) => {
  const { printed } = await runOutdated(['--keep-going'], partialFixture(t));
  assert.doesNotMatch(printed[0], /acme\/a|private upstream detail/);
  assert.match(printed[0], /acme\/b\s+1\.0\.0\s+-\s+unavailable \(404\)/);
  assert.match(printed[0], /acme\/c\s+1\.0\.0\s+2\.0\.0\s+newer/);
});

test('gone packs require explicit opt-in and never count as current', async (t) => {
  const options = {
    ...partialFixture(t),
    fetchImpl: async () => jsonResponse({}, 410),
  };
  await assert.rejects(runOutdated([], options), { status: 410 });
  const { result } = await runOutdated(['--keep-going'], options);
  assert.equal(result.exitCode, 2);
  assert.deepEqual(
    result.report.packs.map((p) => p.httpStatus),
    [410, 410, 410]
  );
  await assert.rejects(
    runOutdated(['--keep-going', '--keep-going'], options),
    /Duplicate flag/
  );
});

test('--keep-going retains normal exit codes for complete reports', async (t) => {
  for (const [version, expected] of [
    ['1.0.0', 0],
    ['2.0.0', 1],
  ]) {
    const { result } = await runOutdated(['--keep-going'], {
      ...partialFixture(t),
      fetchImpl: async () => jsonResponse(infoBody(version, PIN)),
    });
    assert.equal(result.exitCode, expected);
  }
});

test('--keep-going stops on authentication, throttling or malformed data', async (t) => {
  for (const status of [401, 403, 429, 500, 200]) {
    let calls = 0;
    await assert.rejects(
      runOutdated(['--keep-going'], {
        ...partialFixture(t),
        fetchImpl: async () => {
          calls++;
          return jsonResponse({}, status);
        },
      })
    );
    assert.equal(calls, 1);
  }
});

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
