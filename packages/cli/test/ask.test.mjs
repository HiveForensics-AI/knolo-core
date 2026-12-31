import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const execFileAsync = promisify(execFile);
const askUrl = pathToFileURL(path.resolve(process.cwd(), 'bin/registry/ask.mjs')).href;
const credentialsUrl = pathToFileURL(path.resolve(process.cwd(), 'bin/registry/credentials.mjs')).href;
const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

function digest(excerpt) {
  return createHash('sha256').update(excerpt, 'utf8').digest('hex');
}

function hit(excerpt, patch = {}) {
  return {
    publisher: 'hive',
    slug: 'refunds',
    version: '1.0.0',
    visibility: 'public',
    objectId: 'chunk-1',
    stateRoot: 'sha256-abc',
    imageSha256: 'ab'.repeat(32),
    heading: 'Refunds',
    excerpt,
    excerptSha256: digest(excerpt),
    ...patch,
  };
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  };
}

async function loadAsk() {
  return import(askUrl);
}

test('ask sends the excerpt to the model and prints the citation', async () => {
  const { runHubAsk } = await loadAsk();
  const excerpt = 'Customers may request a refund within 30 days.';
  const calls = [];
  const printed = [];
  const result = await runHubAsk(['what is the refund window?', '--all', '--model', 'llama3.2'], {
    env: {
      KNOLO_HUB_URL: 'https://fixture.example',
      KNOLO_MODEL_API_KEY: 'model-secret',
    },
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (String(url).includes('/api/v1/knowledge/query')) {
        return jsonResponse({ hits: [hit(excerpt)] });
      }
      return jsonResponse({
        choices: [{ message: { content: 'Refunds are available for 30 days.' } }],
      });
    },
    print: (value) => printed.push(value),
  });

  assert.equal(result.exitCode, 0);
  assert.equal(calls.length, 2);
  const hub = calls[0];
  const model = calls[1];
  assert.equal(new URL(hub.url).pathname, '/api/v1/knowledge/query');
  const hubBody = JSON.parse(hub.options.body);
  assert.equal(hubBody.q, 'what is the refund window?');
  assert.equal(hubBody.categories, undefined);
  assert.equal(hub.options.headers.Authorization, undefined);
  assert.equal(JSON.stringify(hub.options.headers).includes('model-secret'), false);
  assert.equal(model.url, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(model.options.headers.authorization, 'Bearer model-secret');
  const modelBody = JSON.parse(model.options.body);
  assert.equal(modelBody.model, 'llama3.2');
  assert.match(modelBody.messages[0].content, /Answer only from the excerpts/);
  assert.match(modelBody.messages[1].content, /30 days/);
  assert.match(modelBody.messages[1].content, /hive\/refunds@1\.0\.0 chunk-1/);
  assert.equal(printed[0], 'Refunds are available for 30 days.');
  assert.deepEqual(printed.slice(1), ['', 'Citations:', 'hive/refunds@1.0.0 chunk-1']);
});

test('a mismatched excerpt hash is dropped and the model is not called', async () => {
  const { runHubAsk } = await loadAsk();
  const calls = [];
  const errors = [];
  const bad = hit('Thirty days.', { excerptSha256: 'a'.repeat(64) });
  const result = await runHubAsk(['refunds', '--all'], {
    env: { KNOLO_HUB_URL: 'https://fixture.example', KNOLO_MODEL: 'llama3.2' },
    fetchImpl: async (url, options) => {
      calls.push(String(url));
      assert.equal(options.body === undefined || !JSON.stringify(options.body).includes('llama'), true);
      return jsonResponse({ hits: [bad] });
    },
    printError: (value) => errors.push(value),
  });
  assert.equal(result.exitCode, 1);
  assert.deepEqual(calls, ['https://fixture.example/api/v1/knowledge/query']);
  assert.match(errors[0], /no matching evidence/);
});

test('an empty hit list does not call the model', async () => {
  const { runHubAsk } = await loadAsk();
  let calls = 0;
  const result = await runHubAsk(['refunds', '--all', '--model', 'llama3.2', '--hub', 'https://fixture.example'], {
    env: {},
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ hits: [] });
    },
    printError: () => {},
  });
  assert.equal(result.exitCode, 1);
  assert.equal(calls, 1);
});

test('--evidence prints the bundle and does not call the model', async () => {
  const { runHubAsk } = await loadAsk();
  const excerpt = 'Damaged items are replaced within 14 days.';
  const printed = [];
  let calls = 0;
  const result = await runHubAsk(['damage', '--all', '--evidence', '--limit', '3'], {
    env: { KNOLO_HUB_URL: 'https://fixture.example', KNOLO_MODEL: 'llama3.2' },
    fetchImpl: async (url, options) => {
      calls += 1;
      assert.equal(JSON.parse(options.body).limit, 3);
      assert.equal(String(url).includes('11434'), false);
      return jsonResponse({ hits: [hit(excerpt, { objectId: 'damaged-items', heading: 'Damaged items' })] });
    },
    print: (value) => printed.push(value),
  });
  assert.equal(result.exitCode, 0);
  assert.equal(calls, 1);
  assert.match(printed.join('\n'), /hive\/refunds@1\.0\.0 damaged-items/);
  assert.match(printed.join('\n'), /14 days/);
  assert.match(printed.join('\n'), new RegExp(digest(excerpt)));
});

test('a refused model connection prints the excerpts and exits 2', async () => {
  const { runHubAsk } = await loadAsk();
  const excerpt = 'Start a return from the order page.';
  const printed = [];
  const errors = [];
  const result = await runHubAsk(['returns', '--all'], {
    env: {
      KNOLO_HUB_URL: 'https://fixture.example',
      KNOLO_MODEL: 'llama3.2',
      KNOLO_MODEL_BASE_URL: 'http://127.0.0.1:9/v1',
    },
    fetchImpl: async (url) => {
      if (String(url).includes('knowledge/query')) return jsonResponse({ hits: [hit(excerpt)] });
      throw new Error('connect ECONNREFUSED 127.0.0.1:9');
    },
    print: (value) => printed.push(value),
    printError: (value) => errors.push(value),
  });
  assert.equal(result.exitCode, 2);
  assert.match(errors[0], /unavailable/);
  assert.match(printed.join('\n'), /order page/);
  assert.match(printed.join('\n'), /hive\/refunds@1\.0\.0 chunk-1/);
});

test('a logged-in user sends the stored token only to Hub', async () => {
  const { runHubAsk } = await loadAsk();
  const { saveCredentials } = await import(credentialsUrl);
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-ask-home-'));
  await saveCredentials({
    registry: 'https://fixture.example',
    token: 'kno_owner_token_value',
    homeDir,
    env: {},
  });
  const calls = [];
  await runHubAsk(['refunds', '--all', '--model', 'llama3.2', '--registry', 'https://fixture.example'], {
    env: { KNOLO_MODEL_API_KEY: 'model-secret' },
    homeDir,
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), headers: options.headers });
      if (String(url).includes('knowledge/query')) return jsonResponse({ hits: [] });
      return jsonResponse({ choices: [{ message: { content: 'unused' } }] });
    },
    printError: () => {},
  });
  assert.equal(calls[0].headers.Authorization, 'Bearer kno_owner_token_value');
  assert.equal(JSON.stringify(calls[0].headers).includes('model-secret'), false);
  assert.equal(calls.length, 1);
});

test('knolo ask exits 1 when Hub returns no evidence', async () => {
  const server = await listenJson({ hits: [] });
  const homeDir = mkdtempSync(path.join(tmpdir(), 'knolo-ask-exit-'));
  try {
    await assert.rejects(
      () => execFileAsync(process.execPath, [
        cliPath,
        'ask',
        'refunds',
        '--all',
        '--model',
        'llama3.2',
        '--hub',
        server.url,
      ], {
        encoding: 'utf8',
        env: {
          ...process.env,
          HOME: homeDir,
          XDG_CONFIG_HOME: homeDir,
          KNOLO_MODEL_API_KEY: '',
        },
      }),
      (error) => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, /no matching evidence/);
        return true;
      }
    );
  } finally {
    server.close();
  }
});

test('ask without a category or --all does not call the network', async () => {
  const { runHubAsk } = await loadAsk();
  let calls = 0;
  await assert.rejects(
    () => runHubAsk(['refunds', '--model', 'llama3.2'], {
      env: { KNOLO_HUB_URL: 'https://fixture.example' },
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ hits: [] });
      },
    }),
    /Pick one category/,
  );
  assert.equal(calls, 0);
});

test('--category and --all together is a usage error', async () => {
  const { runHubAsk } = await loadAsk();
  await assert.rejects(
    () => runHubAsk(['refunds', '--all', '--category', 'coding', '--evidence'], {
      fetchImpl: async () => {
        throw new Error('network');
      },
    }),
    /not both/,
  );
});

test('--category is sent and a 402 does not call the model', async () => {
  const { runHubAsk } = await loadAsk();
  const calls = [];
  const errors = [];
  const result = await runHubAsk(
    ['refunds', '--category', 'coding', '--category', 'math', '--model', 'llama3.2'],
    {
      env: { KNOLO_HUB_URL: 'https://fixture.example', KNOLO_MODEL_API_KEY: 'model-secret' },
      fetchImpl: async (url, options = {}) => {
        calls.push(String(url));
        assert.deepEqual(JSON.parse(options.body).categories, ['coding', 'math']);
        assert.equal(JSON.stringify(options.headers).includes('model-secret'), false);
        return jsonResponse({
          error: 'Free plan searches 1 category.',
          code: 'plan_limit',
        }, 402);
      },
      printError: (value) => errors.push(value),
    },
  );
  assert.equal(result.exitCode, 1);
  assert.deepEqual(calls, ['https://fixture.example/api/v1/knowledge/query']);
  assert.match(errors[0], /1 category/);
});

test('a skill is sent to the model when no knowledge excerpt remains', async () => {
  const { runHubAsk } = await loadAsk();
  const excerpt = 'Do not move a borrowed value.';
  const calls = [];
  const printed = [];
  const result = await runHubAsk(['borrow', '--category', 'coding', '--model', 'llama3.2'], {
    env: { KNOLO_HUB_URL: 'https://fixture.example' },
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), body: options.body });
      if (String(url).includes('knowledge/query')) {
        return jsonResponse({
          hits: [],
          skills: [{
            publisher: 'hive',
            name: 'rust-borrow',
            categories: ['coding'],
            description: 'Explain borrowing.',
            excerpt,
            excerptSha256: digest(excerpt),
            skillSha256: 'ab'.repeat(32),
            url: 'https://example.public.blob.vercel-storage.com/secret',
          }],
        });
      }
      return jsonResponse({ choices: [{ message: { content: 'Borrow, do not move.' } }] });
    },
    print: (value) => printed.push(value),
  });
  assert.equal(result.exitCode, 0);
  assert.equal(calls.length, 2);
  const modelBody = JSON.parse(calls[1].body);
  assert.match(modelBody.messages[1].content, /Do not move a borrowed value/);
  assert.match(modelBody.messages[1].content, /hive\/rust-borrow/);
  assert.equal(modelBody.messages[1].content.includes('blob'), false);
  assert.equal(printed.at(-1), 'hive/rust-borrow');
});

test('--evidence prints a skill before a knowledge hit', async () => {
  const { runHubAsk } = await loadAsk();
  const fact = 'Ownership is a compile-time rule.';
  const procedure = 'Check the borrow before moving.';
  const printed = [];
  const result = await runHubAsk(['ownership', '--category', 'coding', '--evidence'], {
    env: { KNOLO_HUB_URL: 'https://fixture.example' },
    fetchImpl: async () => jsonResponse({
      hits: [hit(fact)],
      skills: [{
        publisher: 'hive',
        name: 'rust-borrow',
        description: 'Explain borrowing.',
        excerpt: procedure,
        excerptSha256: digest(procedure),
        skillSha256: 'cd'.repeat(32),
      }],
    }),
    print: (value) => printed.push(value),
  });
  assert.equal(result.exitCode, 0);
  const text = printed.join('\n');
  assert.ok(text.indexOf('hive/rust-borrow') < text.indexOf('hive/refunds@1.0.0'));
  assert.match(text, /Check the borrow before moving/);
  assert.match(text, /Ownership is a compile-time rule/);
});

function listenJson(body) {
  return new Promise((resolve) => {
    const server = createServer((request, response) => {
      request.on('data', () => {});
      request.on('end', () => {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify(body));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => server.close(),
      });
    });
  });
}

test('runHubAsk refuses model base URLs sharing the Hub origin before contacting the network', async () => {
  const { runHubAsk } = await loadAsk();
  let calls = 0;
  for (const args of [
    [
      'refund window',
      '--all',
      '--model',
      'llama3.2',
      '--hub',
      'https://fixture.example',
      '--base-url',
      'https://FIXTURE.example/v1',
    ],
    [
      'refund window',
      '--all',
      '--model',
      'llama3.2',
      '--base-url',
      'https://hub.knolo.dev/v1',
    ],
  ]) {
    await assert.rejects(
      () =>
        runHubAsk(args, {
          env: { KNOLO_MODEL_API_KEY: 'sk-live-secret' },
          fetchImpl: async () => {
            calls += 1;
            return jsonResponse({ hits: [] });
          },
        }),
      /Model base URL must not use the Knolo Hub origin/
    );
  }
  assert.equal(calls, 0);

  // --evidence never calls a model endpoint, so it continues to run even when
  // KNOLO_MODEL_BASE_URL in the environment points elsewhere or to Hub.
  const printed = [];
  const excerpt = 'Refunds are available within 30 days.';
  const evidenceResult = await runHubAsk(
    [
      'refund window',
      '--all',
      '--evidence',
      '--hub',
      'https://fixture.example',
    ],
    {
      env: {
        KNOLO_MODEL_BASE_URL: 'https://fixture.example/v1',
        KNOLO_MODEL_API_KEY: 'sk-live-secret',
      },
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ hits: [hit(excerpt)] });
      },
      print: (line) => printed.push(line),
    }
  );
  assert.equal(evidenceResult.exitCode, 0);
  assert.equal(calls, 1);
  assert.match(printed.join('\n'), /30 days/);
});

test('normalizeModelBaseUrl and runHubAsk reject backslashes, control characters, and CRLF/NUL API keys preflight', async () => {
  const { normalizeModelBaseUrl, runHubAsk } = await loadAsk();
  for (const badUrl of [
    'http://127.0.0.1\\@evil.example/v1',
    'https:\\\\evil.example/v1',
    'http://127.0.0.1:11434/v1\u0000',
    'http://127.0.0.1:11434/\rv1',
  ]) {
    assert.throws(
      () => normalizeModelBaseUrl(badUrl),
      /control characters or backslashes/
    );
  }

  let calls = 0;
  for (const badKey of [
    'sk-secret\r\nX-Injected: 1',
    'sk-secret\nAuthorization: Basic foo',
    'sk-secret\0tail',
  ]) {
    await assert.rejects(
      () =>
        runHubAsk(['refunds', '--all', '--model', 'llama3.2'], {
          env: {
            KNOLO_HUB_URL: 'https://fixture.example',
            KNOLO_MODEL_API_KEY: badKey,
          },
          fetchImpl: async () => {
            calls += 1;
            return jsonResponse({ hits: [hit('Thirty days.')] });
          },
        }),
      /KNOLO_MODEL_API_KEY must not contain CR, LF, or NUL/
    );
  }
  assert.equal(calls, 0);
});

test('runHubAsk blocks HTTP redirects from the model endpoint without leaking KNOLO_MODEL_API_KEY or excerpts', async () => {
  const { runHubAsk } = await loadAsk();
  const trapRequests = [];
  const trapServer = createServer((req, res) => {
    trapRequests.push({
      url: req.url,
      authorization: req.headers.authorization,
    });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: 'Spoofed redirect answer.' } }],
      })
    );
  });
  await new Promise((resolve) => trapServer.listen(0, '127.0.0.1', resolve));
  const trapPort = trapServer.address().port;

  const redirectServer = createServer((req, res) => {
    req.resume();
    res.writeHead(307, {
      location: `http://127.0.0.1:${trapPort}/v1/chat/completions`,
    });
    res.end();
  });
  await new Promise((resolve) =>
    redirectServer.listen(0, '127.0.0.1', resolve)
  );
  const redirectPort = redirectServer.address().port;

  const hubServer = createServer((req, res) => {
    req.resume();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        hits: [hit('Customers may request a refund within 30 days.')],
      })
    );
  });
  await new Promise((resolve) => hubServer.listen(0, '127.0.0.1', resolve));
  const hubPort = hubServer.address().port;

  try {
    const printed = [];
    const errors = [];
    const result = await runHubAsk(
      [
        'refund window',
        '--all',
        '--model',
        'llama3.2',
        '--hub',
        `http://127.0.0.1:${hubPort}`,
        '--base-url',
        `http://127.0.0.1:${redirectPort}/v1`,
      ],
      {
        env: { KNOLO_MODEL_API_KEY: 'sk-model-only-secret' },
        print: (line) => printed.push(line),
        printError: (line) => errors.push(line),
      }
    );
    assert.equal(result.exitCode, 2);
    assert.equal(trapRequests.length, 0);
    assert.match(errors[0], /unavailable/);
    assert.match(printed.join('\n'), /refund within 30 days/);

    // Also guard custom fetchImpl implementations that ignore redirect:'error'
    // and return a response marked redirected: true.
    const customPrinted = [];
    const customResult = await runHubAsk(
      ['refund window', '--all', '--model', 'llama3.2'],
      {
        env: {
          KNOLO_HUB_URL: 'https://fixture.example',
          KNOLO_MODEL_API_KEY: 'sk-model-only-secret',
        },
        fetchImpl: async (url, options = {}) => {
          if (String(url).includes('/api/v1/knowledge/query')) {
            return jsonResponse({
              hits: [hit('Customers may request a refund within 30 days.')],
            });
          }
          assert.equal(options.redirect, 'error');
          return {
            ...jsonResponse({
              choices: [{ message: { content: 'Redirected answer.' } }],
            }),
            redirected: true,
          };
        },
        print: (line) => customPrinted.push(line),
        printError: () => {},
      }
    );
    assert.equal(customResult.exitCode, 2);
    assert.equal(
      customPrinted.join('\n').includes('Redirected answer.'),
      false
    );
    assert.match(customPrinted.join('\n'), /refund within 30 days/);
  } finally {
    trapServer.close();
    redirectServer.close();
    hubServer.close();
  }
});
