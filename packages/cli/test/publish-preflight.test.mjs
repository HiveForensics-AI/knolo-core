import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cliRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);
const core = await import(
  pathToFileURL(path.join(cliRoot, '../core/dist/index.js')).href
);
const { runHubLogin, runHubPublish } = await import(
  pathToFileURL(path.join(cliRoot, 'bin/registry/commands.mjs')).href
);

const encoder = new TextEncoder();

function v5Image({
  text,
  scope = 'skills',
  path: chunkPath = 'skills/notes/SKILL.md',
}) {
  return core.createKnowledgeImageV5({
    actor: 'knolo-box',
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(
          `source: ${chunkPath}\nlocator: lines 1-1\n\n${text}`
        ),
        meta: { scope, path: chunkPath, locator: 'lines 1-1' },
      },
    ],
  }).bytes;
}

function publishHome() {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-publish-preflight-'));
  const homeDir = mkdtempSync(
    path.join(tmpdir(), 'knolo-publish-preflight-home-')
  );
  const env = {
    KNOLO_HUB_URL: 'https://hub.example.test',
    XDG_CONFIG_HOME: path.join(homeDir, '.config'),
  };
  return { cwd, homeDir, env };
}

async function publish(bytes, args, fetchImpl) {
  const { cwd, homeDir, env } = publishHome();
  const packPath = path.join(cwd, 'skills.v5');
  writeFileSync(packPath, bytes);
  const calls = [];
  const printed = [];
  const run = runHubPublish(
    ['skills.v5', '--slug', 'refund-notes', '--version', '1.0.0', ...args],
    {
      env,
      cwd,
      homeDir,
      print: (value) => printed.push(String(value)),
      fetchImpl: async (url, init) => {
        calls.push(String(url));
        if (fetchImpl) return fetchImpl(url, init);
        throw new Error(`network ${url}`);
      },
    }
  );
  return { run, calls, printed };
}

test('a V5 finding fails before any network request', async () => {
  const bytes = v5Image({
    text: 'The note keeps kno_PublishToken012345678901234567890 in the skill.',
  });
  const { run, calls, printed } = await publish(bytes, [
    '--license',
    'Apache-2.0',
  ]);
  await assert.rejects(
    run,
    /Publish preflight failed before any network request/
  );
  assert.deepEqual(calls, []);
  assert.match(
    printed.join('\n'),
    /preflight finding secret matched hub-token/
  );
  assert.equal(printed.join('\n').includes('kno_PublishToken'), false);
});

test('publish preflight refuses a credential finding in a migrated agent prompt', async () => {
  const placeholder = 'synthetic-fixture-value';
  const v4 = await core.buildPack(
    [{ text: 'Keep the operator handbook up to date.' }],
    {
      agents: [
        {
          id: 'operator',
          version: 1,
          systemPrompt: {
            format: 'markdown',
            template: ['API_KEY', placeholder].join('='),
          },
          retrievalDefaults: { namespace: ['public'] },
        },
      ],
    }
  );
  const { image } = await core.migrateV4ToV5(v4);
  const { run, calls, printed } = await publish(image, [
    '--license',
    'Apache-2.0',
  ]);
  await assert.rejects(
    run,
    /Publish preflight failed before any network request/
  );
  assert.deepEqual(calls, []);
  const output = printed.join('\n');
  assert.match(
    output,
    /preflight finding secret matched env-secret in agents object sha256-[0-9a-f]{64}/
  );
  assert.equal(output.includes(placeholder), false);
});

test('publish preflight refuses a credential finding in CBOR metadata text', async () => {
  const placeholder = 'synthetic-fixture-value';
  const { bytes } = core.createKnowledgeImageV5({
    objects: [
      {
        kind: 'metadata',
        bytes: core.canonicalCbor(['API_KEY', placeholder].join('=')),
        meta: {},
      },
    ],
  });
  const { run, calls, printed } = await publish(bytes, [
    '--license',
    'Apache-2.0',
  ]);
  await assert.rejects(run, {
    message: 'Publish preflight failed before any network request.',
  });
  assert.deepEqual(calls, []);
  const output = printed.join('\n');
  assert.match(
    output,
    /preflight finding secret matched env-secret in metadata object sha256-[0-9a-f]{64}/
  );
  assert.equal(output.includes(placeholder), false);
});

test('a private scope fails before the account request', async () => {
  const bytes = v5Image({
    text: 'A private memory note.',
    scope: 'memory',
    path: 'topics/note.md',
  });
  const { run, calls } = await publish(bytes, ['--license', 'MIT']);
  await assert.rejects(run, /preflight failed/);
  assert.deepEqual(calls, []);
});

test('a clean V5 image reaches the account request', async () => {
  const bytes = v5Image({
    text: 'The packguide refund note says annual enterprise refunds stay within 30 days.',
  });
  const { cwd, homeDir, env } = publishHome();
  const token = 'kno_PublishToken012345678901234567890';
  await runHubLogin(['--token', token], { env, homeDir, print: () => {} });
  writeFileSync(path.join(cwd, 'skills.v5'), bytes);
  const calls = [];
  await assert.rejects(
    runHubPublish(
      [
        'skills.v5',
        '--slug',
        'refund-notes',
        '--version',
        '1.0.0',
        '--license',
        'Apache-2.0',
      ],
      {
        env,
        cwd,
        homeDir,
        print: () => {},
        fetchImpl: async (url) => {
          calls.push(String(url));
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({ account: { handle: 'acme' } }),
            text: async () => '',
          };
        },
      }
    ),
    (error) => {
      assert.equal(/preflight/.test(error.message), false);
      return true;
    }
  );
  assert.equal(calls[0], 'https://hub.example.test/api/v1/account');
});

test('an explicit finding override is printed and then reaches the network', async () => {
  const bytes = v5Image({ text: 'API_KEY=abcd1234' });
  const { cwd, homeDir, env } = publishHome();
  await runHubLogin(['--token', 'kno_PublishToken012345678901234567890'], {
    env,
    homeDir,
    print: () => {},
  });
  writeFileSync(path.join(cwd, 'skills.v5'), bytes);
  const calls = [];
  const printed = [];
  await assert.rejects(
    runHubPublish(
      [
        'skills.v5',
        '--slug',
        'refund-notes',
        '--version',
        '1.0.0',
        '--license',
        'Apache-2.0',
        '--allow-findings',
      ],
      {
        env,
        cwd,
        homeDir,
        print: (value) => printed.push(String(value)),
        fetchImpl: async (url) => {
          calls.push(String(url));
          return {
            ok: true,
            status: 200,
            headers: { get: () => 'application/json' },
            json: async () => ({ account: { handle: 'acme' } }),
            text: async () => '',
          };
        },
      }
    )
  );
  assert.match(printed.join('\n'), /preflight override allow-findings/);
  assert.equal(calls[0], 'https://hub.example.test/api/v1/account');
});
