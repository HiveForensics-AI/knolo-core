import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RegistryError } from '../bin/registry/errors.mjs';
import {
  REGISTRY_LIST_MAX_PAGES,
  REGISTRY_LIST_PAGE_SIZE,
  describeRegistryListPages,
} from '../bin/registry/pages.mjs';
import { runHubSearch } from '../bin/registry/commands.mjs';
import { listSkills, searchSkills } from '../bin/skill.mjs';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);
const registry = 'https://fixture.example';

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

function scriptedRegistry(responses) {
  const requests = [];
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    requests.push({ url: parsed, init });
    const next = responses[requests.length - 1];
    if (!next) throw new Error(`unexpected request ${parsed.href}`);
    return jsonResponse(next.body, next.status ?? 200);
  };
  return { fetchImpl, requests };
}

function pack(id) {
  return {
    id,
    version: '1.0.0',
    format: 'V5',
    license: 'Apache-2.0',
    pulls: 1,
    description: id,
  };
}

function skill(slug, description) {
  return {
    name: `acme/${slug}`,
    publisher: 'acme',
    slug,
    description,
    skillSha256: 'aa',
    policySha256: 'bb',
    image: null,
  };
}

function authorization(init) {
  const headers = init?.headers ?? {};
  return Object.entries(headers).find(
    ([key]) => key.toLowerCase() === 'authorization'
  );
}

function compact(text) {
  return text.replace(/\s+/g, ' ').trim();
}

test('knolo search follows nextCursor and keeps the filters on every page', async () => {
  const cursor = 'a b/c?d=1&e';
  const { fetchImpl, requests } = scriptedRegistry([
    {
      body: {
        packs: [pack('acme/one')],
        nextCursor: cursor,
        total: 2,
      },
    },
    { body: { packs: [pack('acme/two')] } },
  ]);
  const printed = [];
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
      '--json',
      '--registry',
      registry,
    ],
    { fetchImpl, print: (value) => printed.push(value) }
  );

  assert.equal(requests.length, 2);
  for (const request of requests) {
    assert.equal(request.url.pathname, '/api/v1/packs');
    assert.equal(request.url.searchParams.get('q'), 'refund policy');
    assert.equal(request.url.searchParams.get('format'), 'V5');
    assert.equal(request.url.searchParams.get('license'), 'Apache-2.0');
    assert.equal(request.url.searchParams.get('official'), 'true');
    assert.equal(request.url.searchParams.get('agents'), 'true');
    assert.equal(request.url.searchParams.get('research'), 'true');
    assert.equal(
      request.url.searchParams.get('limit'),
      String(REGISTRY_LIST_PAGE_SIZE)
    );
    assert.equal(authorization(request.init), undefined);
  }
  assert.equal(requests[0].url.searchParams.get('cursor'), null);
  assert.equal(requests[1].url.searchParams.get('cursor'), cursor);
  const body = JSON.parse(printed[0]);
  assert.deepEqual(
    body.packs.map((entry) => entry.id),
    ['acme/one', 'acme/two']
  );
  assert.equal(body.total, 2);
  assert.equal(Object.hasOwn(body, 'nextCursor'), false);
  assert.equal(output.body.packs.length, 2);
  assert.match(printed[0], /acme\/two/);
});

test('knolo search renders every pack from a paginated registry', async () => {
  const { fetchImpl, requests } = scriptedRegistry([
    { body: { packs: [pack('acme/one')], nextCursor: 'page-2' } },
    { body: { packs: [pack('acme/two')], nextCursor: 'page-3' } },
    { body: { packs: [pack('acme/three')] } },
  ]);
  const printed = [];
  await runHubSearch(['refund policy', '--registry', registry], {
    fetchImpl,
    print: (value) => printed.push(value),
  });
  assert.equal(requests.length, 3);
  assert.match(printed[0], /acme\/one/);
  assert.match(printed[0], /acme\/two/);
  assert.match(printed[0], /acme\/three/);
  assert.ok(printed[0].indexOf('acme/one') < printed[0].indexOf('acme/two'));
  assert.ok(printed[0].indexOf('acme/two') < printed[0].indexOf('acme/three'));
});

test('a registry that omits nextCursor stays one response', async () => {
  const packs = Array.from({ length: 120 }, (_, index) =>
    pack(`acme/p${index}`)
  );
  const { fetchImpl, requests } = scriptedRegistry([{ body: { packs } }]);
  const printed = [];
  const output = await runHubSearch(
    ['docs', '--json', '--registry', registry],
    {
      fetchImpl,
      print: (value) => printed.push(value),
    }
  );
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.searchParams.get('cursor'), null);
  assert.equal(
    requests[0].url.searchParams.get('limit'),
    String(REGISTRY_LIST_PAGE_SIZE)
  );
  assert.equal(output.body.packs.length, 120);
  assert.equal(JSON.parse(printed[0]).packs.length, 120);
});

test('null or empty nextCursor ends the pack list', async () => {
  for (const nextCursor of [null, '']) {
    const { fetchImpl, requests } = scriptedRegistry([
      { body: { packs: [pack('acme/only')], nextCursor } },
    ]);
    const output = await runHubSearch(['docs', '--registry', registry], {
      fetchImpl,
      print() {},
    });
    assert.equal(requests.length, 1);
    assert.equal(output.body.packs.length, 1);
  }
});

test('invalid_cursor stops the list and does not print a partial catalog', async () => {
  const bodies = [
    { code: 'invalid_cursor', error: 'bad cursor' },
    { error: 'invalid_cursor' },
    { error: { code: 'invalid_cursor', message: 'nope' } },
  ];
  for (const body of bodies) {
    const cursor = 'cursor-secret-value';
    const { fetchImpl, requests } = scriptedRegistry([
      { body: { packs: [pack('acme/one')], nextCursor: cursor } },
      { status: 400, body },
    ]);
    const printed = [];
    await assert.rejects(
      () =>
        runHubSearch(['docs', '--registry', registry], {
          fetchImpl,
          print: (value) => printed.push(value),
        }),
      (error) => {
        assert.match(error.message, /invalid_cursor/);
        assert.match(error.message, /Refusing to return a partial list/);
        assert.match(error.message, /same filters and sort/);
        assert.equal(error.message.includes(cursor), false);
        return true;
      }
    );
    assert.equal(requests.length, 2);
    assert.deepEqual(printed, []);
  }
});

test('a 400 that is not invalid_cursor keeps the registry error', async () => {
  const { fetchImpl } = scriptedRegistry([
    { body: { packs: [pack('acme/one')], nextCursor: 'page-2' } },
    { status: 400, body: { code: 'invalid_query', error: 'Bad query.' } },
  ]);
  const printed = [];
  await assert.rejects(
    () =>
      runHubSearch(['docs', '--registry', registry], {
        fetchImpl,
        print: (value) => printed.push(value),
      }),
    (error) => {
      assert.equal(error instanceof RegistryError, true);
      assert.equal(error.message, 'Bad query.');
      assert.equal(error.message.includes('invalid_cursor'), false);
      return true;
    }
  );
  assert.deepEqual(printed, []);
});

test('a repeated or non-string cursor does not return a partial pack list', async () => {
  const repeated = scriptedRegistry([
    { body: { packs: [pack('acme/one')], nextCursor: 'again' } },
    { body: { packs: [pack('acme/two')], nextCursor: 'again' } },
  ]);
  const repeatedPrinted = [];
  await assert.rejects(
    () =>
      runHubSearch(['docs', '--registry', registry], {
        fetchImpl: repeated.fetchImpl,
        print: (value) => repeatedPrinted.push(value),
      }),
    /Registry repeated a list cursor/
  );
  assert.deepEqual(repeatedPrinted, []);

  const invalid = scriptedRegistry([
    { body: { packs: [pack('acme/one')], nextCursor: 5 } },
  ]);
  const invalidPrinted = [];
  await assert.rejects(
    () =>
      runHubSearch(['docs', '--registry', registry], {
        fetchImpl: invalid.fetchImpl,
        print: (value) => invalidPrinted.push(value),
      }),
    /Registry returned an invalid list cursor/
  );
  assert.equal(invalid.requests.length, 1);
  assert.deepEqual(invalidPrinted, []);
});

test('search stops at the page cap instead of returning a partial catalog', async () => {
  const responses = Array.from(
    { length: REGISTRY_LIST_MAX_PAGES },
    (_, index) => ({
      body: { packs: [pack(`acme/p${index}`)], nextCursor: `c${index}` },
    })
  );
  const { fetchImpl, requests } = scriptedRegistry(responses);
  const printed = [];
  await assert.rejects(
    () =>
      runHubSearch(['docs', '--registry', registry], {
        fetchImpl,
        print: (value) => printed.push(value),
      }),
    new RegExp(
      `Registry list did not finish within ${REGISTRY_LIST_MAX_PAGES} pages`
    )
  );
  assert.equal(requests.length, REGISTRY_LIST_MAX_PAGES);
  assert.deepEqual(printed, []);
});

test('search accepts a catalog that ends on the last allowed page', async () => {
  const responses = Array.from(
    { length: REGISTRY_LIST_MAX_PAGES },
    (_, index) => ({
      body: {
        packs: [pack(`acme/p${index}`)],
        ...(index === REGISTRY_LIST_MAX_PAGES - 1
          ? {}
          : { nextCursor: `c${index}` }),
      },
    })
  );
  const { fetchImpl, requests } = scriptedRegistry(responses);
  const output = await runHubSearch(
    ['docs', '--json', '--registry', registry],
    {
      fetchImpl,
      print() {},
    }
  );
  assert.equal(requests.length, REGISTRY_LIST_MAX_PAGES);
  assert.equal(output.body.packs.length, REGISTRY_LIST_MAX_PAGES);
});

function skillPages() {
  return scriptedRegistry([
    {
      body: {
        skills: [skill('alpha', 'plain alpha')],
        nextCursor: 'skills-2',
      },
    },
    { body: { skills: [skill('beta', 'only-on-page-two')] } },
  ]);
}

function legacySkills() {
  return scriptedRegistry([
    {
      body: {
        skills: [
          skill('alpha', 'plain alpha'),
          skill('beta', 'only-on-page-two'),
        ],
      },
    },
  ]);
}

test('skill list and search follow pages and still filter on this machine', async () => {
  const listedPages = skillPages();
  const listed = [];
  const list = await listSkills({
    registry,
    fetchImpl: listedPages.fetchImpl,
    print: (line) => listed.push(line),
  });
  assert.deepEqual(listed, ['acme/alpha', 'acme/beta']);
  assert.equal(list.skills.length, 2);
  assert.equal(listedPages.requests.length, 2);
  assert.equal(listedPages.requests[0].url.pathname, '/api/v1/skills');
  assert.equal(listedPages.requests[0].url.searchParams.get('cursor'), null);
  assert.equal(
    listedPages.requests[1].url.searchParams.get('cursor'),
    'skills-2'
  );
  assert.equal(listedPages.requests[0].url.searchParams.get('q'), null);
  assert.equal(authorization(listedPages.requests[0].init), undefined);
  assert.equal(authorization(listedPages.requests[1].init), undefined);

  const legacy = legacySkills();
  const legacyList = await listSkills({
    registry,
    fetchImpl: legacy.fetchImpl,
    json: true,
    print() {},
  });
  assert.equal(legacy.requests.length, 1);
  assert.equal(legacyList.skills.length, 2);
  assert.equal(legacy.requests[0].url.searchParams.get('cursor'), null);

  const foundPages = skillPages();
  const foundPrinted = [];
  const found = await searchSkills('only-on-page-two', {
    registry,
    fetchImpl: foundPages.fetchImpl,
    print: (line) => foundPrinted.push(line),
  });
  assert.equal(found.skills.length, 1);
  assert.equal(found.skills[0].slug, 'beta');
  assert.match(foundPrinted.join('\n'), /acme\/beta/);
  assert.equal(foundPages.requests.length, 2);
  assert.equal(foundPages.requests[0].url.searchParams.get('q'), null);
  assert.equal(
    foundPages.requests[1].url.searchParams.get('cursor'),
    'skills-2'
  );

  const legacySearch = legacySkills();
  const legacyFound = await searchSkills('plain alpha', {
    registry,
    fetchImpl: legacySearch.fetchImpl,
    print() {},
  });
  assert.equal(legacySearch.requests.length, 1);
  assert.equal(legacyFound.skills.length, 1);
  assert.equal(legacyFound.skills[0].slug, 'alpha');
});

test('skill list does not print a partial catalog on invalid_cursor', async () => {
  const { fetchImpl } = scriptedRegistry([
    { body: { skills: [skill('alpha', 'plain alpha')], nextCursor: 'next' } },
    { status: 400, body: { code: 'invalid_cursor' } },
  ]);
  const printed = [];
  await assert.rejects(
    () =>
      listSkills({
        registry,
        fetchImpl,
        print: (line) => printed.push(line),
      }),
    /invalid_cursor/
  );
  assert.deepEqual(printed, []);

  const invalid = scriptedRegistry([{ body: { packs: [] } }]);
  await assert.rejects(
    () =>
      searchSkills('alpha', {
        registry,
        fetchImpl: invalid.fetchImpl,
        print() {},
      }),
    /SKILL_HUB: skill catalog response is invalid/
  );
});

test('command help and the docs describe registry list pagination', () => {
  function run(args) {
    return spawnSync(process.execPath, [cliPath, ...args], {
      encoding: 'utf8',
    });
  }

  const searchHelp = run(['search', '--help']);
  assert.equal(searchHelp.status, 0, searchHelp.stderr);
  assert.ok(
    compact(searchHelp.stdout).includes(describeRegistryListPages('packs'))
  );
  assert.match(searchHelp.stdout, /omits nextCursor/);

  const skillHelp = run(['skill', '--help']);
  assert.equal(skillHelp.status, 0, skillHelp.stderr);
  assert.ok(
    compact(skillHelp.stdout).includes(describeRegistryListPages('skills'))
  );
  assert.match(skillHelp.stdout, /does not send the query/);

  const skillUsage = run(['skill']);
  assert.equal(skillUsage.status, 0, skillUsage.stderr);
  assert.ok(
    compact(skillUsage.stdout).includes(describeRegistryListPages('skills'))
  );

  const docs = [
    'README.md',
    'packages/cli/README.md',
    'packages/cli/CHANGELOG.md',
    'docs/hub/COMMUNITY.md',
    'docs/skills/README.md',
  ];
  for (const relativePath of docs) {
    const text = compact(readFileSync(path.join(root, relativePath), 'utf8'));
    assert.ok(text.includes(describeRegistryListPages('skills')), relativePath);
  }
  const packDocs = [
    'README.md',
    'packages/cli/README.md',
    'packages/cli/CHANGELOG.md',
  ];
  for (const relativePath of packDocs) {
    const text = compact(readFileSync(path.join(root, relativePath), 'utf8'));
    assert.ok(text.includes(describeRegistryListPages('packs')), relativePath);
  }
});

test('RegistryError, RegistryNetworkError, and registryErrorMessage handle falsy causes, missing options, and inherited body.error', async () => {
  const { RegistryNetworkError, registryErrorMessage } = await import(
    '../bin/registry/errors.mjs'
  );
  const errZero = new RegistryError('boom', { status: 500, cause: 0 });
  assert.equal(errZero.cause, 0);
  const errEmpty = new RegistryNetworkError('net', {
    url: 'https://hub.example',
    cause: '',
  });
  assert.equal(errEmpty.cause, '');
  assert.equal(new RegistryError('null-opts', null).status, undefined);
  assert.equal(new RegistryNetworkError('null-opts', null).url, undefined);

  assert.equal(registryErrorMessage(), 'Registry request failed.');
  assert.equal(registryErrorMessage(null), 'Registry request failed.');

  const inheritedBody = Object.create({ error: 'spoofed prototype error' });
  assert.equal(
    registryErrorMessage({ status: 404, body: inheritedBody }),
    'Registry resource not found.'
  );
  const arrayBody = [];
  arrayBody.error = 'array error';
  assert.equal(
    registryErrorMessage({ status: 404, body: arrayBody }),
    'Registry resource not found.'
  );
});

test('multi-page cursor cycles abort immediately without partial output', async () => {
  const { fetchImpl, requests } = scriptedRegistry([
    { body: { packs: [pack('acme/one')], nextCursor: 'c1' } },
    { body: { packs: [pack('acme/two')], nextCursor: 'c2' } },
    { body: { packs: [pack('acme/three')], nextCursor: 'c1' } },
  ]);
  const printed = [];
  await assert.rejects(
    () =>
      runHubSearch(['docs', '--registry', registry], {
        fetchImpl,
        print: (value) => printed.push(value),
      }),
    /Registry repeated a list cursor\. Refusing to return a partial list\./
  );
  assert.equal(requests.length, 3);
  assert.deepEqual(printed, []);
});

test('malformed nextCursor values (non-string, whitespace-only, control chars) fail closed with zero partial output', async () => {
  for (const badCursor of [{}, true, ['c1'], '   ', '\t', 'c1\r\n', 'c1\0']) {
    const { fetchImpl, requests } = scriptedRegistry([
      { body: { packs: [pack('acme/one')], nextCursor: badCursor } },
    ]);
    const printed = [];
    await assert.rejects(
      () =>
        runHubSearch(['docs', '--registry', registry], {
          fetchImpl,
          print: (value) => printed.push(value),
        }),
      /Registry returned an invalid list cursor\. Refusing to return a partial list\./
    );
    assert.equal(requests.length, 1);
    assert.deepEqual(printed, []);
  }
});

test('collectRegistryList canonicalizes filter/sort query parameters byte-identically across all pages', async () => {
  const { collectRegistryList } = await import('../bin/registry/pages.mjs');

  async function captureUrls(searchParams) {
    const urls = [];
    let call = 0;
    await collectRegistryList({
      registry,
      segments: ['packs'],
      itemKey: 'packs',
      searchParams,
      fetchImpl: async (url) => {
        urls.push(String(url));
        call += 1;
        return jsonResponse(
          call === 1
            ? { packs: [pack('acme/one')], nextCursor: 'page-2' }
            : { packs: [pack('acme/two')] }
        );
      },
    });
    return urls;
  }

  const urlsA = await captureUrls({
    sort: 'downloads',
    q: 'docs',
    format: 'v5',
    license: 'Apache-2.0',
    unused: undefined,
    blank: '',
  });
  const urlsB = await captureUrls({
    license: 'Apache-2.0',
    format: 'v5',
    q: 'docs',
    sort: 'downloads',
  });

  assert.equal(urlsA[0], urlsB[0]);
  assert.equal(urlsA[1], urlsB[1]);
  assert.equal(
    new URL(urlsA[0]).search,
    '?format=v5&license=Apache-2.0&q=docs&sort=downloads&limit=100'
  );
  assert.equal(
    new URL(urlsA[1]).search,
    '?format=v5&license=Apache-2.0&q=docs&sort=downloads&limit=100&cursor=page-2'
  );
});

test('collectRegistryList rejects non-plain searchParams and non-primitive filter values before issuing any request', async () => {
  const { collectRegistryList } = await import('../bin/registry/pages.mjs');
  let fetchCalls = 0;
  const base = {
    registry,
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl: async () => {
      fetchCalls += 1;
      return jsonResponse({ packs: [] });
    },
  };

  for (const badParams of [new Map([['q', 'docs']]), new Set(['q']), new Date()]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, searchParams: badParams }),
      /searchParams must be an object/
    );
  }
  for (const badValue of [{ nested: true }, ['v5'], Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, searchParams: { q: badValue } }),
      /must be a primitive value/
    );
  }
  assert.equal(fetchCalls, 0);
});

test('collectRegistryList rejects prototype-stripped WeakRef, FinalizationRegistry, built-ins, and revoked Proxy while accepting null-prototype records', async () => {
  const { collectRegistryList } = await import('../bin/registry/pages.mjs');
  let fetchCalls = 0;
  const base = {
    registry,
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl: async () => {
      fetchCalls += 1;
      return jsonResponse({ packs: [pack('acme/one')] });
    },
  };

  const strippedWeakRef = Object.setPrototypeOf(new WeakRef({}), null);
  const strippedFinalizationRegistry = Object.setPrototypeOf(
    new FinalizationRegistry(() => {}),
    null
  );
  const strippedMap = Object.setPrototypeOf(new Map([['q', 'docs']]), null);
  const strippedDate = Object.setPrototypeOf(new Date(), null);
  const revocable = Proxy.revocable({ q: 'docs' }, {});
  revocable.revoke();

  for (const badParams of [
    strippedWeakRef,
    strippedFinalizationRegistry,
    strippedMap,
    strippedDate,
    revocable.proxy,
  ]) {
    await assert.rejects(
      () => collectRegistryList({ ...base, searchParams: badParams }),
      /searchParams must be an object/
    );
  }
  assert.equal(fetchCalls, 0);

  const nullProto = Object.assign(Object.create(null), { q: 'docs' });
  const result = await collectRegistryList({ ...base, searchParams: nullProto });
  assert.equal(result.items.length, 1);
  assert.equal(fetchCalls, 1);
});
