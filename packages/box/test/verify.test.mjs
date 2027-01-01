import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const { boxStatus, buildBox, verifyBox } = await import('../dist/index.js');
const { main } = await import('../dist/cli.js');
const { isDeniedInitPath, isDeniedPath } = await import('../dist/deny.js');
const { BoxError } = await import('../dist/errors.js');
const { defaultBoxConfig, loadBoxConfig } = await import('../dist/config.js');

async function setup({ autoRebuild } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-verify-'));
  const grok = path.join(home, 'grok');
  const topicDir = path.join(grok, 'memory-v2', 'topics');
  await mkdir(topicDir, { recursive: true });
  const notePath = path.join(topicDir, 'note.md');
  await writeFile(notePath, 'BOX_VERIFY_PHRASE stays pinned.\n');
  const config = {
    output: path.join(home, 'out'),
    grokHome: grok,
    agents: ['box'],
    ...(autoRebuild ? { autoRebuild: true } : {}),
    scopes: {
      files: { roots: [] },
      skills: { roots: [] },
      memory: { roots: [path.join(grok, 'memory-v2')] },
      transcripts: { roots: [] },
    },
  };
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, JSON.stringify(config));
  return { home, config, configPath, notePath };
}

async function quietMain(argv) {
  const log = console.log;
  const error = console.error;
  const out = [];
  console.log = (line) => out.push(String(line));
  console.error = () => {};
  try {
    const code = await main(argv, {});
    return { code, report: out.length ? JSON.parse(out.join('\n')) : null };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('verify passes when every image matches its pin', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const report = await verifyBox(config);
    assert.equal(report.ok, true);
    assert.equal(report.strict, false);
    assert.equal(report.scopes.length, 1);
    assert.equal(report.scopes[0].id, 'memory');
    assert.equal(report.scopes[0].pinMatches, true);
    assert.equal(report.scopes[0].stale, false);
    assert.equal(report.scopes[0].builtAt, '2026-12-03T00:00:00.000Z');

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 0);
    assert.equal(cli.report.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify, status, and rebuild accept a UTF-8 BOM-prefixed pins.json', async () => {
  const { home, config } = await setup();
  try {
    const first = await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const rawPins = await readFile(pinsPath, 'utf8');
    await writeFile(pinsPath, `\uFEFF${rawPins}`);

    const report = await verifyBox(config);
    assert.equal(report.ok, true);
    assert.equal(report.scopes.length, 1);
    assert.equal(report.scopes[0].id, 'memory');
    assert.equal(report.scopes[0].pinMatches, true);

    const status = await boxStatus(config);
    assert.equal(status.length, 1);
    assert.equal(status[0].id, 'memory');

    // A rebuild must see the previous pins, not treat the box as unbuilt:
    // unchanged sources keep the original builtAt instead of churning.
    const rebuilt = await buildBox(
      config,
      new Date('2026-12-04T00:00:00.000Z')
    );
    assert.deepEqual(rebuilt.scopes.memory, first.scopes.memory);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify fails and names the scope when an image is changed', async () => {
  const { home, config, configPath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const imagePath = path.join(config.output, 'memory.v5');
    const bytes = await readFile(imagePath);
    bytes[Math.min(32, bytes.length - 1)] ^= 0xff;
    await writeFile(imagePath, bytes);

    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.equal(report.scopes[0].pinMatches, false);
    assert.match(report.reason, /memory/);
    const strict = await verifyBox(config, { strict: true });
    assert.equal(strict.ok, false);
    assert.equal(Object.hasOwn(strict, 'staleScopes'), false);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.equal(cli.report.ok, false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build repairs a damaged image even when its sources are unchanged', async (t) => {
  const { home, config } = await setup();
  t.after(() => rm(home, { recursive: true, force: true }));
  const first = await buildBox(config, new Date('2026-12-03T00:00:00Z'));
  const imagePath = path.join(config.output, 'memory.v5');
  const original = await readFile(imagePath);
  const damaged = Buffer.from(original);
  damaged[damaged.length - 1] ^= 1;
  await writeFile(imagePath, damaged);
  assert.equal((await verifyBox(config)).ok, false);

  const repaired = await buildBox(config, new Date('2026-12-04T00:00:00Z'));
  assert.equal((await verifyBox(config, { strict: true })).ok, true);
  assert.deepEqual(await readFile(imagePath), original);
  assert.equal(repaired.scopes.memory.sha256, first.scopes.memory.sha256);

  const reused = await buildBox(config, new Date('2026-12-05T00:00:00Z'));
  assert.deepEqual(reused.scopes.memory, repaired.scopes.memory);
});

test('verify fails when nothing has been built', async () => {
  const { home, config, configPath } = await setup();
  try {
    const report = await verifyBox(config);
    assert.equal(report.ok, false);
    assert.deepEqual(report.scopes, []);
    assert.match(report.reason, /knolo-box build/);

    const cli = await quietMain(['verify', '--config', configPath]);
    assert.equal(cli.code, 1);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('stale sources pass by default and fail with --strict', async () => {
  const { home, config, configPath, notePath } = await setup();
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    await writeFile(notePath, 'BOX_VERIFY_PHRASE changed after build.\n');

    const relaxed = await verifyBox(config);
    assert.equal(relaxed.ok, true);
    assert.equal(relaxed.scopes[0].pinMatches, true);
    assert.equal(relaxed.scopes[0].stale, true);

    const strict = await verifyBox(config, { strict: true });
    assert.equal(strict.ok, false);
    assert.equal(strict.strict, true);
    assert.deepEqual(strict.staleScopes, ['memory']);
    assert.match(strict.reason, /memory/);

    assert.equal((await quietMain(['verify', '--config', configPath])).code, 0);
    assert.equal(
      (await quietMain(['verify', '--strict', '--config', configPath])).code,
      1
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('verify never triggers an auto-rebuild', async () => {
  const { home, config, notePath } = await setup({ autoRebuild: true });
  try {
    await buildBox(config, new Date('2026-12-03T00:00:00.000Z'));
    const pinsPath = path.join(config.output, 'pins.json');
    const pinsBefore = await readFile(pinsPath, 'utf8');
    await writeFile(notePath, 'BOX_VERIFY_PHRASE changed after build.\n');

    const report = await verifyBox(config);
    assert.equal(report.scopes[0].stale, true);
    assert.equal(await readFile(pinsPath, 'utf8'), pinsBefore);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('--strict fails when a scope with no image gains text after the build', async () => {
  const { home, config, configPath } = await setup();
  try {
    const sessionDir = path.join(home, 'sessions', 'one');
    const filesRoot = path.join(home, 'notes');
    await mkdir(filesRoot, { recursive: true });
    const withEmptyScopes = {
      ...config,
      scopes: {
        ...config.scopes,
        files: { roots: [filesRoot] },
        transcripts: { roots: [path.join(home, 'sessions')] },
      },
    };
    await writeFile(configPath, JSON.stringify(withEmptyScopes));
    await buildBox(withEmptyScopes, new Date('2026-12-03T00:00:00.000Z'));

    const fresh = await verifyBox(withEmptyScopes, { strict: true });
    assert.equal(fresh.ok, true);
    assert.deepEqual(fresh.staleScopes, []);
    assert.deepEqual(
      fresh.scopes.map((scope) => scope.id),
      ['memory']
    );

    // files had an empty root, transcripts had a missing root. Both now
    // have text that no image contains.
    await writeFile(path.join(filesRoot, 'plan.md'), 'BOX_VERIFY_NEW plan.\n');
    await mkdir(sessionDir, { recursive: true });
    await writeFile(
      path.join(sessionDir, 'summary.json'),
      JSON.stringify({ session_summary: 'BOX_VERIFY_NEW session' })
    );

    const relaxed = await verifyBox(withEmptyScopes);
    assert.equal(relaxed.ok, true);

    const strict = await verifyBox(withEmptyScopes, { strict: true });
    assert.equal(strict.ok, false);
    assert.match(strict.reason, /files/);
    assert.match(strict.reason, /transcripts/);
    assert.doesNotMatch(strict.reason, /memory/);
    assert.deepEqual(strict.staleScopes, ['files', 'transcripts']);
    assert.ok(strict.scopes.every((scope) => !scope.stale));
    assert.equal(Object.hasOwn(relaxed, 'staleScopes'), false);

    const cli = await quietMain(['verify', '--strict', '--config', configPath]);
    assert.equal(cli.code, 1);
    assert.deepEqual(cli.report.staleScopes, strict.staleScopes);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('deny path filters strip NTFS alternate data streams and avoid quadratic trimming', () => {
  for (const denied of [
    'auth.json::$DATA',
    'auth.json. ::$DATA',
    '.env:$DATA',
    'certs/server.key::$DATA',
    '.ssh::$DATA/config',
    'keys/id_rsa:Zone.Identifier',
    'C:auth.json',
    'C:.env::$DATA',
  ]) {
    assert.equal(isDeniedPath(denied), true, denied);
    assert.equal(isDeniedInitPath(denied), true, denied);
  }

  for (const deniedInit of [
    'secrets::$DATA/token.txt',
    'cookie-seed.txt::$DATA',
    'C:secrets/token.txt',
  ]) {
    assert.equal(isDeniedInitPath(deniedInit), true, deniedInit);
  }

  for (const allowed of [
    'C:\\Users\\alice\\notes.md',
    'docs/2026-01-01T12:00:00Z.md',
    'notes/summary.md',
  ]) {
    assert.equal(isDeniedPath(allowed), false, allowed);
    assert.equal(isDeniedInitPath(allowed), false, allowed);
  }

  const adversarial = `${'. '.repeat(25_000)}x`;
  const started = performance.now();
  assert.equal(isDeniedPath(adversarial), false);
  assert.equal(isDeniedInitPath(adversarial), false);
  assert.ok(performance.now() - started < 500);
});

async function withConfigReasonDir(fn) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-cfg-reason-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function writeConfigReasonFile(dir, name, content) {
  const file = path.join(dir, name);
  await writeFile(file, content, 'utf8');
  return file;
}

test('loadBoxConfig names the offending scope, root index, agent index, and failure reason', async () => {
  await withConfigReasonDir(async (dir) => {
    await assert.rejects(
      () => loadBoxConfig('   ', {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Box config path must be a valid path\. Must not be blank\./.test(
          err.message
        )
    );
    await assert.rejects(
      () => loadBoxConfig('bad\0path', {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Box config path must be a valid path\. Must not contain NUL bytes\./.test(
          err.message
        )
    );
    await assert.rejects(
      () => loadBoxConfig(123, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Box config path must be a valid path\. Got number\./.test(err.message)
    );

    const badJson = await writeConfigReasonFile(dir, 'bad.json', '{not json');
    await assert.rejects(
      () => loadBoxConfig(badJson, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Could not read .*\. Invalid JSON\./.test(err.message)
    );

    const arrayJson = await writeConfigReasonFile(dir, 'array.json', '[]');
    await assert.rejects(
      () => loadBoxConfig(arrayJson, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Box config must be a JSON object\. Got array\./.test(err.message)
    );

    const badScopes = await writeConfigReasonFile(
      dir,
      'bad-scopes.json',
      JSON.stringify({ scopes: [] })
    );
    await assert.rejects(
      () => loadBoxConfig(badScopes, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /scopes must be an object\. Got array\./.test(err.message)
    );

    const unknownScope = await writeConfigReasonFile(
      dir,
      'unknown-scope.json',
      JSON.stringify({ scopes: { notes: { roots: [] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(unknownScope, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Unknown scope "notes"\. Expected one of: files, skills, memory, transcripts\./.test(
          err.message
        )
    );

    const nonObjScope = await writeConfigReasonFile(
      dir,
      'non-obj-scope.json',
      JSON.stringify({ scopes: { memory: 'bad' } })
    );
    await assert.rejects(
      () => loadBoxConfig(nonObjScope, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Each scope must be an object\. scopes\.memory got string\./.test(
          err.message
        )
    );

    const nonArrRoots = await writeConfigReasonFile(
      dir,
      'non-arr-roots.json',
      JSON.stringify({ scopes: { skills: { roots: 'docs' } } })
    );
    await assert.rejects(
      () => loadBoxConfig(nonArrRoots, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Each scope needs a roots list\. scopes\.skills\.roots must be an array, got string\./.test(
          err.message
        )
    );

    const badRootItem = await writeConfigReasonFile(
      dir,
      'bad-root-item.json',
      JSON.stringify({ scopes: { files: { roots: ['./ok', 42] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(badRootItem, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Scope roots must be paths\. scopes\.files\.roots\[1\] is invalid: Got number\./.test(
          err.message
        )
    );

    const blankRootItem = await writeConfigReasonFile(
      dir,
      'blank-root-item.json',
      JSON.stringify({ scopes: { transcripts: { roots: ['  '] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(blankRootItem, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /Scope roots must be paths\. scopes\.transcripts\.roots\[0\] is invalid: Must not be blank\./.test(
          err.message
        )
    );

    const emptyAgents = await writeConfigReasonFile(
      dir,
      'empty-agents.json',
      JSON.stringify({ agents: [] })
    );
    await assert.rejects(
      () => loadBoxConfig(emptyAgents, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /agents must be a non-empty list\. Received an empty array\./.test(
          err.message
        )
    );

    const badAgentItem = await writeConfigReasonFile(
      dir,
      'bad-agent-item.json',
      JSON.stringify({ agents: ['box', '..'] })
    );
    await assert.rejects(
      () => loadBoxConfig(badAgentItem, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /agents\[1\] must not be "\.\."\./.test(err.message)
    );

    const badAgentType = await writeConfigReasonFile(
      dir,
      'bad-agent-type.json',
      JSON.stringify({ agents: ['box', 7] })
    );
    await assert.rejects(
      () => loadBoxConfig(badAgentType, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /agents\[1\] must be a string, got number\./.test(err.message)
    );

    const badAutoRebuild = await writeConfigReasonFile(
      dir,
      'bad-auto.json',
      JSON.stringify({ autoRebuild: 'yes' })
    );
    await assert.rejects(
      () => loadBoxConfig(badAutoRebuild, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /autoRebuild must be true or false\. Got string\./.test(err.message)
    );

    const longSession = await writeConfigReasonFile(
      dir,
      'long-session.json',
      JSON.stringify({ sessionId: 's'.repeat(300) })
    );
    await assert.rejects(
      () => loadBoxConfig(longSession, {}, dir),
      (err) =>
        err instanceof BoxError &&
        err.code === 'BOX_CONFIG' &&
        /sessionId must be 1 to 256 characters\. Got 300 characters\./.test(
          err.message
        )
    );
  });
});

test('defaultBoxConfig and loadBoxConfig report env failures and sanitize hostile strings', async () => {
  assert.throws(
    () => defaultBoxConfig({ KNOLO_BOX_AUTO_REBUILD: 'maybe' }, '/tmp/home'),
    (err) =>
      err instanceof BoxError &&
      err.code === 'BOX_CONFIG' &&
      /KNOLO_BOX_AUTO_REBUILD must be true or false\. Got "maybe"\./.test(
        err.message
      )
  );
  assert.throws(
    () => defaultBoxConfig({ GROK_HOME: 42 }, '/tmp/home'),
    (err) =>
      err instanceof BoxError &&
      err.code === 'BOX_CONFIG' &&
      /GROK_HOME must be a string\. Got number\./.test(err.message)
  );

  await withConfigReasonDir(async (dir) => {
    const hostileScope = `\n\x1b[31mBOOM\x1b[0m${'s'.repeat(50000)}`;
    const file = await writeConfigReasonFile(
      dir,
      'hostile-scope.json',
      JSON.stringify({ scopes: { [hostileScope]: { roots: [] } } })
    );
    await assert.rejects(
      () => loadBoxConfig(file, {}, dir),
      (err) => {
        assert.ok(err instanceof BoxError);
        assert.equal(err.code, 'BOX_CONFIG');
        assert.match(err.message, /Unknown scope "/);
        assert.match(
          err.message,
          /Expected one of: files, skills, memory, transcripts\./
        );
        assert.equal(err.message.includes('\n'), false);
        assert.equal(err.message.includes('\x1b'), false);
        assert.ok(err.message.length < 300);
        return true;
      }
    );
  });
});

test('box config diagnostics fail closed on revoked Proxy inputs without throwing TypeError', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  assert.doesNotThrow(() => defaultBoxConfig(revoked, '/tmp/home'));

  assert.throws(
    () => defaultBoxConfig({ GROK_HOME: revoked }, '/tmp/home'),
    (err) =>
      err instanceof BoxError &&
      err.code === 'BOX_CONFIG' &&
      /GROK_HOME must be a string\. Got object\./.test(err.message)
  );

  await assert.rejects(
    () => loadBoxConfig(revoked, {}, '/tmp/home'),
    (err) =>
      err instanceof BoxError &&
      err.code === 'BOX_CONFIG' &&
      /Box config path must be a valid path\. Got object\./.test(err.message)
  );

  const realParse = JSON.parse;
  await withConfigReasonDir(async (dir) => {
    const file = await writeConfigReasonFile(dir, 'revoked.json', '{}');
    JSON.parse = () => ({ agents: revoked });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /agents must be a non-empty list\. Got object\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }

    JSON.parse = () => ({ scopes: { files: { roots: revoked } } });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /Each scope needs a roots list\. scopes\.files\.roots must be an array, got object\./.test(
            err.message
          )
      );
    } finally {
      JSON.parse = realParse;
    }

    JSON.parse = () => revoked;
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /Box config must be a JSON object\. Got object\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }

    JSON.parse = () => ({ scopes: revoked });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /scopes must be an object\. Got object\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }

    JSON.parse = () => ({ scopes: { files: revoked } });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /Each scope must be an object\. scopes\.files got object\./.test(
            err.message
          )
      );
    } finally {
      JSON.parse = realParse;
    }
  });
});

test('box config diagnostics fail closed on throwing Proxy traps in env, agents, and scopes without leaking TypeError', async () => {
  const throwingEnvDesc = new Proxy(
    {},
    {
      getOwnPropertyDescriptor() {
        throw new TypeError('env-desc-boom');
      },
    }
  );
  assert.doesNotThrow(() => defaultBoxConfig(throwingEnvDesc, '/tmp/home'));

  const throwingEnvGet = {};
  Object.defineProperty(throwingEnvGet, 'GROK_HOME', {
    enumerable: true,
    get() {
      throw new TypeError('env-get-boom');
    },
  });
  assert.doesNotThrow(() => defaultBoxConfig(throwingEnvGet, '/tmp/home'));

  const realParse = JSON.parse;
  await withConfigReasonDir(async (dir) => {
    const file = await writeConfigReasonFile(dir, 'proxy-traps.json', '{}');

    const throwingAgents = new Proxy(['box'], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === '0') throw new TypeError('agents-desc-boom');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    JSON.parse = () => ({ agents: throwingAgents });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /agents\[0\] could not be read\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }

    const throwingRoots = new Proxy(['./ok'], {
      get(target, prop, receiver) {
        if (prop === '0') throw new TypeError('roots-get-boom');
        return Reflect.get(target, prop, receiver);
      },
    });
    JSON.parse = () => ({ scopes: { files: { roots: throwingRoots } } });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /scopes\.files\.roots\[0\] could not be read\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }

    const throwingScopes = new Proxy(
      { files: { roots: [] } },
      {
        ownKeys() {
          throw new TypeError('scopes-ownKeys-boom');
        },
      }
    );
    JSON.parse = () => ({ scopes: throwingScopes });
    try {
      await assert.rejects(
        () => loadBoxConfig(file, {}, dir),
        (err) =>
          err instanceof BoxError &&
          err.code === 'BOX_CONFIG' &&
          /scopes must be an object\./.test(err.message)
      );
    } finally {
      JSON.parse = realParse;
    }
  });
});
