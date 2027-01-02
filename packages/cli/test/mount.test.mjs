import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  access,
  mkdtemp,
  readFile,
  rm,
  writeFile,
  mkdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runMountCli } from '../bin/mount.mjs';
import { cachePath } from '../bin/registry/lockfile.mjs';

const coreUrl = pathToFileURL(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../core/dist/index.js'
  )
).href;
const core = await import(coreUrl);

const boxPolicy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    { effect: 'allow', action: 'read', principal: 'box:reader', kind: 'chunk' },
  ],
};

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function imageWith(policy, text = 'packguide refund') {
  return core.createKnowledgeImageV5({
    actor: 'knolo-box',
    policy,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from(text),
        meta: { path: 'skills/SKILL.md' },
      },
    ],
  });
}

async function layout() {
  const cwd = await mkdtemp(path.join(tmpdir(), 'knolo-mount-'));
  const home = await mkdtemp(path.join(tmpdir(), 'knolo-mount-home-'));
  return { cwd, home };
}

async function writeImage(dir, image, policy = boxPolicy) {
  const imagePath = path.join(dir, 'skills.v5');
  const policyPath = path.join(dir, 'policy.json');
  await writeFile(imagePath, image.bytes);
  await writeFile(policyPath, `${JSON.stringify(policy)}\n`);
  return { imagePath, policyPath, digest: sha256(image.bytes) };
}

test('knolo build --mcp turns files into an image that an agent can search', async () => {
  const { cwd, home } = await layout();
  try {
    const long = `오늘은 비가 옵니다. ${'가나다라마바사😀'.repeat(400)} The end.`;
    const files = {
      'docs/returns.md': `# Returns\r\n\r\n## Refunds\n${'The shop is open.\n\n'.repeat(120)}The money comes after 30 days.\n${'The shop is closed.\n'.repeat(120)}`,
      'docs/code.md': `# Code\n\n- a\n  - b\n\n    def f(x):\r\n        return x\r\n`,
      'docs/notes.txt': `# not a heading\n\n${long}\n\nLast line`,
      'docs/data.json': `{"text":"${'a b '.repeat(1_000)}"}`,
    };
    await mkdir(path.join(cwd, 'docs'));
    for (const [name, text] of Object.entries(files))
      await writeFile(path.join(cwd, name), text);
    const project = JSON.stringify({
      version: 1,
      sources: [{ name: 'docs', path: './docs' }],
      output: { path: './dist/my docs.knolo' },
    });
    await writeFile(path.join(cwd, 'knolo.config.json'), project);
    const cli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));
    const build = (...args) =>
      execFileSync(process.execPath, [cli, 'build', ...args], {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, HOME: home, USERPROFILE: home },
      });
    const configPath = path.join(cwd, 'dist', 'knolo-mcp.json');
    const pack = path.join(cwd, 'dist', 'my docs.knolo');

    const plain = build();
    assert.doesNotMatch(plain, /v5|mcp/);
    await assert.rejects(access(configPath));
    const packBytes = await readFile(pack);

    assert.ok(build('--mcp').includes('npx -y @knolo/mcp --config "'));
    assert.deepEqual(await readFile(pack), packBytes);
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    const [mount] = config.mounts;
    const bytes = await readFile(mount.path);
    core.verifyKnowledgeImageV5(bytes);
    const image = core.mountKnowledgeImageV5(bytes);
    assert.equal(config.agentId, 'mcp');
    assert.equal(mount.id, 'my-docs');
    assert.equal(mount.sha256, sha256(bytes));
    assert.equal(mount.stateRoot, image.stateRoot);
    assert.equal(mount.principal, 'docs:reader');
    assert.equal(
      core.knowledgePolicyRootV5(
        JSON.parse(await readFile(mount.policyPath, 'utf8'))
      ),
      image.commit.policyRoot
    );

    // Each passage is short, names its lines, and holds only their text.
    const words = (text) => text.replace(/\s+/gu, '');
    const found = Object.fromEntries(Object.keys(files).map((k) => [k, '']));
    const passages = image.objects.map((object) => {
      assert.ok(object.bytes.length <= 1_600, `${object.bytes.length} bytes`);
      const text = new TextDecoder('utf-8', { fatal: true }).decode(
        object.bytes
      );
      const [, name, from, to, part, section, body] =
        /^source: ([^\n]+)\nlocator: lines (\d+)-(\d+)(?:, part (\d+))?\n(?:section: ([^\n]+)\n)?\n(.+)$/su.exec(
          text
        );
      const lines = files[name].split('\n').slice(from - 1, Number(to));
      assert.ok(words(lines.join('\n')).includes(words(body)), text);
      if (!part) assert.equal(words(lines.join('\n')), words(body));
      return {
        name,
        from: Number(from),
        part: Number(part ?? 0),
        section,
        body,
      };
    });
    passages.sort((a, b) => a.from - b.from || a.part - b.part);
    for (const { name, body } of passages) found[name] += words(body);
    assert.deepEqual(
      found,
      Object.fromEntries(Object.entries(files).map(([k, v]) => [k, words(v)]))
    );
    assert.equal(
      passages.find(({ name }) => name === 'docs/code.md').body,
      '# Code\n\n- a\n  - b\n\n    def f(x):\n        return x'
    );
    const answer = passages.find(({ body }) => body.includes('30 days'));
    assert.equal(answer.section, 'Returns > Refunds');
    assert.ok(answer.from > 100);

    // A project folder as source holds the output too. It does not change it.
    const root = { version: 1, sources: [{ name: 'all', path: '.' }] };
    root.output = { path: './out/all.knolo' };
    await writeFile(path.join(cwd, 'knolo.config.json'), JSON.stringify(root));
    build('--mcp');
    const all = await readFile(path.join(cwd, 'out', 'all.v5'));
    const receipts = path.join(cwd, 'out', 'knolo-receipts', 'mcp');
    await mkdir(receipts, { recursive: true });
    await writeFile(path.join(receipts, 'a.json'), '{"a":1}');
    build('--mcp');
    assert.deepEqual(await readFile(path.join(cwd, 'out', 'all.v5')), all);
    await writeFile(path.join(cwd, 'knolo.config.json'), project);

    // A new build moves the pin and keeps the settings of the user.
    await writeFile(configPath, JSON.stringify({ ...config, maxHits: 3 }));
    await writeFile(path.join(cwd, 'docs/returns.md'), 'No returns.');
    build('--mcp');
    const next = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(next.maxHits, 3);
    assert.equal(next.mounts.length, 1);
    assert.equal(next.mounts[0].sha256, sha256(await readFile(mount.path)));
    assert.notEqual(next.mounts[0].sha256, mount.sha256);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('sha256 and a path write one mount and do not call add', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    let calls = 0;
    const report = await runMountCli(
      [
        'add',
        `sha256:${files.digest}`,
        '--path',
        files.imagePath,
        '--policy',
        files.policyPath,
        '--config',
        'knolo-mcp.json',
        '--id',
        'skills',
        '--agent',
        'receiver',
        '--audit-dir',
        path.join(home, 'audit'),
      ],
      {
        core,
        cwd,
        homeDir: home,
        addPack() {
          calls += 1;
          throw new Error('add should not run');
        },
      }
    );
    assert.equal(calls, 0);
    assert.equal(report.principal, 'box:reader');
    assert.equal(report.sha256, files.digest);
    assert.equal(report.stateRoot, image.stateRoot);
    const config = JSON.parse(
      await readFile(path.join(cwd, 'knolo-mcp.json'), 'utf8')
    );
    assert.equal(config.agentId, 'receiver');
    assert.equal(config.mounts.length, 1);
    assert.equal(config.mounts[0].id, 'skills');
    assert.equal(config.mounts[0].principal, 'box:reader');
    assert.equal(path.isAbsolute(config.mounts[0].path), true);
    assert.equal(path.isAbsolute(config.auditDir), true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('publisher/slug@version resolves from the lockfile cache', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const cached = cachePath(home, files.digest);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      JSON.stringify({
        packs: {
          'hiveforensicsai/refund-notes': {
            version: '1.0.0',
            sha256: files.digest,
            stateRoot: image.stateRoot,
          },
        },
      })
    );
    let calls = 0;
    const report = await runMountCli(
      [
        'add',
        'hiveforensicsai/refund-notes@1.0.0',
        '--policy',
        files.policyPath,
        '--config',
        'knolo-mcp.json',
        '--audit-dir',
        path.join(home, 'audit'),
      ],
      {
        core,
        cwd,
        homeDir: home,
        addPack() {
          calls += 1;
          throw new Error('add should not run');
        },
      }
    );
    assert.equal(calls, 0);
    assert.equal(report.id, 'refund-notes');
    assert.equal(report.path, cached);
    assert.equal(report.principal, 'box:reader');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a pin mismatch writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const bytes = await readFile(files.imagePath);
    bytes[bytes.length - 1] ^= 0xff;
    await writeFile(files.imagePath, bytes);
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /Nothing was written/
    );
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a policy that does not match the image writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image, {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
      ],
    });
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /Policy root does not match/
    );
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a stateRoot pin mismatch writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      JSON.stringify({
        packs: {
          'hiveforensicsai/refund-notes': {
            version: '1.0.0',
            sha256: files.digest,
            stateRoot: `sha256:${'0'.repeat(64)}`,
          },
        },
      })
    );
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /stateRoot does not match the pin/
    );
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('add keeps an existing mount and chooses the first reader principal', async () => {
  const { cwd, home } = await layout();
  try {
    const policy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'zzz:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'zzz:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'query',
          principal: 'aaa:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'aaa:reader',
          kind: 'chunk',
        },
      ],
    };
    const image = imageWith(policy);
    const files = await writeImage(cwd, image, policy);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    await writeFile(
      configPath,
      `${JSON.stringify(
        {
          agentId: 'publisher',
          auditDir: path.join(home, 'audit'),
          mounts: [
            {
              id: 'local',
              path: files.imagePath,
              sha256: files.digest,
              stateRoot: image.stateRoot,
              policyPath: files.policyPath,
              agents: ['publisher'],
              principal: 'aaa:reader',
            },
          ],
        },
        null,
        2
      )}\n`
    );
    const report = await runMountCli(
      [
        'add',
        `sha256:${files.digest}`,
        '--path',
        files.imagePath,
        '--policy',
        files.policyPath,
        '--config',
        configPath,
        '--id',
        'shared',
        '--agent',
        'receiver',
      ],
      { core, cwd, homeDir: home, addPack: forbiddenAdd }
    );
    assert.equal(report.principal, 'aaa:reader');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(config.agentId, 'publisher');
    assert.deepEqual(
      config.mounts.map((mount) => mount.id),
      ['local', 'shared']
    );
    assert.deepEqual(config.mounts[1].agents, ['publisher', 'receiver']);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a missing digest does not contact add', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    let calls = 0;
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${'ab'.repeat(32)}`,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        {
          core,
          cwd,
          homeDir: home,
          addPack() {
            calls += 1;
            throw new Error('add should not run');
          },
        }
      ),
      /local cache/
    );
    assert.equal(calls, 0);
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a second sha256 mount without --id does not replace the first', async () => {
  const { cwd, home } = await layout();
  try {
    const first = imageWith(boxPolicy, 'packguide refund');
    const second = imageWith(boxPolicy, 'packguide shipping');
    const files = await writeImage(cwd, first);
    const secondPath = path.join(cwd, 'second.v5');
    await writeFile(secondPath, second.bytes);
    const secondDigest = sha256(second.bytes);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const add = (digest, imagePath, extra = []) =>
      runMountCli(
        [
          'add',
          `sha256:${digest}`,
          '--path',
          imagePath,
          '--policy',
          files.policyPath,
          '--config',
          configPath,
          '--audit-dir',
          path.join(home, 'audit'),
          ...extra,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print() {} }
      );

    assert.equal((await add(files.digest, files.imagePath)).id, 'pack');
    const before = await readFile(configPath, 'utf8');
    await assert.rejects(
      add(secondDigest, secondPath),
      (error) =>
        error.message.includes(
          `Mount pack already serves sha256:${files.digest}`
        ) &&
        error.message.includes('--id') &&
        error.message.endsWith('Nothing was written.')
    );
    assert.equal(await readFile(configPath, 'utf8'), before);

    // Adding the same image again still refreshes the mount in place.
    assert.equal((await add(files.digest, files.imagePath)).id, 'pack');
    // An explicit --id still adds beside it, or replaces on purpose.
    await add(secondDigest, secondPath, ['--id', 'shipping']);
    let config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(
      config.mounts.map((mount) => [mount.id, mount.sha256]),
      [
        ['pack', files.digest],
        ['shipping', secondDigest],
      ]
    );
    await add(secondDigest, secondPath, ['--id', 'pack']);
    config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(
      config.mounts.map((mount) => [mount.id, mount.sha256]),
      [
        ['shipping', secondDigest],
        ['pack', secondDigest],
      ]
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('mount add prints one JSON report on both a cache miss and a hit', async (t) => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const { digest, policyPath } = await writeImage(cwd, image);
    const registry = 'https://hub.example.test';
    const artifact = 'https://files.example.test/notes.v5';
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url) => {
      requests.push(String(url));
      if (String(url) === artifact) return new Response(image.bytes);
      return Response.json({
        name: 'acme/notes',
        version: '1.0.0',
        format: 'V5',
        sha256: digest,
        stateRoot: image.stateRoot,
        sizeBytes: image.bytes.length,
        url: artifact,
      });
    });

    for (const config of ['first.json', 'second.json']) {
      const stdout = [];
      const report = await runMountCli(
        [
          'add',
          'acme/notes@1.0.0',
          '--config',
          config,
          '--policy',
          policyPath,
          '--audit-dir',
          'audit',
        ],
        {
          core,
          cwd,
          homeDir: home,
          env: { KNOLO_HUB_URL: registry },
          print: (line) => stdout.push(line),
        }
      );
      assert.deepEqual(JSON.parse(stdout.join('\n')), report);
      assert.equal(report.action, 'add');
      assert.equal(report.path, cachePath(home, digest));
      assert.equal(report.stateRoot, image.stateRoot);
    }
    assert.deepEqual(requests, [
      `${registry}/api/v1/packs/acme/notes/1.0.0`,
      artifact,
    ]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a missing pack reference runs add, and a failed add writes nothing', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    let calls = 0;
    await assert.rejects(
      runMountCli(
        [
          'add',
          'hiveforensicsai/refund-notes@1.0.0',
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        {
          core,
          cwd,
          homeDir: home,
          addPack() {
            calls += 1;
            throw new Error('hub down');
          },
        }
      ),
      /hub down/
    );
    assert.equal(calls, 1);
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
    const report = await runMountCli(
      [
        'add',
        'hiveforensicsai/refund-notes@1.0.0',
        '--policy',
        files.policyPath,
        '--config',
        'knolo-mcp.json',
        '--audit-dir',
        path.join(home, 'audit'),
      ],
      {
        core,
        cwd,
        homeDir: home,
        addPack(ref) {
          assert.equal(ref, 'hiveforensicsai/refund-notes@1.0.0');
          return {
            path: files.imagePath,
            sha256: files.digest,
            stateRoot: image.stateRoot,
          };
        },
      }
    );
    assert.equal(report.sha256, files.digest);
    assert.equal(report.id, 'refund-notes');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('list prints mounts and remove refuses the last one', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    await runMountCli(
      [
        'add',
        `sha256:${files.digest}`,
        '--path',
        files.imagePath,
        '--policy',
        files.policyPath,
        '--config',
        configPath,
        '--id',
        'skills',
        '--audit-dir',
        path.join(home, 'audit'),
      ],
      { core, cwd, homeDir: home, addPack: forbiddenAdd }
    );
    const listed = await runMountCli(['list', '--config', configPath], {
      core,
      cwd,
      homeDir: home,
    });
    assert.deepEqual(
      listed.mounts.map((mount) => mount.id),
      ['skills']
    );
    const before = await readFile(configPath);
    await assert.rejects(
      runMountCli(['remove', 'skills', '--config', configPath], {
        core,
        cwd,
        homeDir: home,
      }),
      /last mount/
    );
    assert.deepEqual(await readFile(configPath), before);
    await runMountCli(
      [
        'add',
        `sha256:${files.digest}`,
        '--path',
        files.imagePath,
        '--policy',
        files.policyPath,
        '--config',
        configPath,
        '--id',
        'files',
      ],
      { core, cwd, homeDir: home, addPack: forbiddenAdd }
    );
    const removed = await runMountCli(
      ['remove', 'files', '--config', configPath],
      {
        core,
        cwd,
        homeDir: home,
      }
    );
    assert.equal(removed.id, 'files');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.deepEqual(
      config.mounts.map((mount) => mount.id),
      ['skills']
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('a config saved with a UTF-8 byte order mark is listed and updated', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const addArgs = (id) => [
      'add',
      `sha256:${files.digest}`,
      '--path',
      files.imagePath,
      '--policy',
      files.policyPath,
      '--config',
      configPath,
      '--id',
      id,
    ];
    await runMountCli(
      [...addArgs('skills'), '--audit-dir', path.join(home, 'audit')],
      { core, cwd, homeDir: home, addPack: forbiddenAdd, print() {} }
    );
    const saved = JSON.parse(await readFile(configPath, 'utf8'));
    await writeFile(configPath, `\uFEFF${JSON.stringify(saved, null, 2)}\r\n`);
    const listed = await runMountCli(['list', '--config', configPath], {
      core,
      cwd,
      homeDir: home,
      print() {},
    });
    assert.deepEqual(
      listed.mounts.map((mount) => mount.id),
      ['skills']
    );
    await runMountCli(addArgs('files'), {
      core,
      cwd,
      homeDir: home,
      addPack: forbiddenAdd,
      print() {},
    });
    const removed = await runMountCli(
      ['remove', 'files', '--config', configPath],
      { core, cwd, homeDir: home, print() {} }
    );
    assert.equal(removed.id, 'files');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(config.agentId, saved.agentId);
    assert.equal(config.auditDir, saved.auditDir);
    assert.deepEqual(
      config.mounts.map((mount) => mount.id),
      ['skills']
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('mount add uses unique exclusive temp files and cleans up on write failure', async () => {
  const { default: fsPromises, readdir } = await import('node:fs/promises');
  const { syncBuiltinESMExports } = await import('node:module');
  const { cwd, home } = await layout();
  const { writeFile: origWrite, rename: origRename } = fsPromises;
  try {
    const files = await writeImage(cwd, imageWith(boxPolicy));
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const sentinel = `.knolo-mcp.json.${process.pid}.next`;
    const sentinelPath = path.join(cwd, sentinel);
    await writeFile(sentinelPath, 'keep\n');
    const args = ['add', `sha256:${files.digest}`, '--path', files.imagePath];
    args.push('--policy', files.policyPath, '--config', configPath);
    args.push('--audit-dir', path.join(home, 'audit'));
    const opts = { core, cwd, homeDir: home, print() {} };
    const run = () => runMountCli(args, opts);
    const nextFiles = async () =>
      (await readdir(cwd)).filter((name) => name.endsWith('.next'));
    let release, done;
    const both = new Promise((r) => (release = r));
    const first = new Promise((r) => (done = r));
    let renames = 0;
    fsPromises.rename = async (src, dst) => {
      if (dst !== configPath) return origRename(src, dst);
      if (++renames === 1) {
        await both;
        return origRename(src, dst).finally(done);
      }
      release();
      await first;
      return origRename(src, dst);
    };
    syncBuiltinESMExports();
    await Promise.all([run().finally(release), run().finally(release)]);
    fsPromises.rename = origRename;
    assert.equal(renames, 2);
    assert.equal(await readFile(sentinelPath, 'utf8'), 'keep\n');
    const saved = JSON.parse(await readFile(configPath, 'utf8'));
    assert.equal(saved.mounts[0].id, 'pack');
    assert.deepEqual(await nextFiles(), [sentinel]);
    let collided;
    fsPromises.writeFile = async (target, data, opt) => {
      if (!String(target).endsWith('.next'))
        return origWrite(target, data, opt);
      if (!collided) {
        collided = 'enospc';
        await origWrite(target, '{', opt);
        throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
      }
      collided = String(target);
      await origWrite(target, 'existing\n');
      return origWrite(target, data, opt);
    };
    syncBuiltinESMExports();
    await assert.rejects(run, /disk full/);
    assert.deepEqual(await nextFiles(), [sentinel]);
    await assert.rejects(run, (error) => error?.code === 'EEXIST');
    assert.equal(await readFile(collided, 'utf8'), 'existing\n');
  } finally {
    Object.assign(fsPromises, { writeFile: origWrite, rename: origRename });
    syncBuiltinESMExports();
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('mount add reports actionable guidance on policy root mismatch and leaves existing config untouched', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const wrongPolicy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'other:reader',
          kind: 'chunk',
        },
        {
          effect: 'allow',
          action: 'read',
          principal: 'other:reader',
          kind: 'chunk',
        },
      ],
    };
    const files = await writeImage(cwd, image, wrongPolicy);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const existing = JSON.stringify({
      agentId: 'keep',
      auditDir: path.join(home, 'audit'),
      mounts: [],
    });
    await writeFile(configPath, existing);
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          configPath,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /Policy root does not match the image.*Check that --policy points to the exact policy JSON.*Nothing was written/
    );
    assert.equal(await readFile(configPath, 'utf8'), existing);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('mount add reports actionable guidance when no principal allows both query and read', async () => {
  const { cwd, home } = await layout();
  try {
    const queryOnlyPolicy = {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: 'box:reader',
          kind: 'chunk',
        },
      ],
    };
    const image = imageWith(queryOnlyPolicy);
    const files = await writeImage(cwd, image, queryOnlyPolicy);
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /Policy allows no principal for query and read.*action "query" and action "read".*Nothing was written/
    );
    await assert.rejects(access(path.join(cwd, 'knolo-mcp.json')));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('mount add reads policy and lockfile saved with a UTF-8 byte order mark', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const digestHex = sha256(image.bytes);
    const cached = cachePath(home, digestHex);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    const policyPath = path.join(cwd, 'policy.json');
    await writeFile(policyPath, `\uFEFF${JSON.stringify(boxPolicy)}\n`);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `\uFEFF${JSON.stringify({
        packs: {
          'hiveforensicsai/refund-notes': {
            version: '1.0.0',
            sha256: digestHex,
            stateRoot: image.stateRoot,
          },
        },
      })}\n`
    );
    const report = await runMountCli(
      [
        'add',
        'hiveforensicsai/refund-notes@1.0.0',
        '--policy',
        policyPath,
        '--config',
        'knolo-mcp.json',
        '--audit-dir',
        path.join(home, 'audit'),
      ],
      { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
    );
    assert.equal(report.ok, true);
    assert.equal(report.sha256, digestHex);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

function forbiddenAdd() {
  throw new Error('add should not run');
}

test('mount add selects mcp:reader for wildcard allow policies and default-allow policies with a named deny', async () => {
  const policies = [
    {
      version: 1,
      default: 'deny',
      rules: [
        { effect: 'allow', action: 'query', kind: 'chunk' },
        { effect: 'allow', action: 'read', kind: 'chunk' },
      ],
    },
    {
      version: 1,
      default: 'allow',
      rules: [
        {
          effect: 'deny',
          action: 'query',
          principal: 'blocked:agent',
          kind: 'chunk',
        },
      ],
    },
  ];
  for (const candidatePolicy of policies) {
    const { cwd, home } = await layout();
    try {
      const image = imageWith(candidatePolicy);
      const files = await writeImage(cwd, image, candidatePolicy);
      const report = await runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      );
      assert.equal(report.principal, 'mcp:reader');
      const config = JSON.parse(
        await readFile(path.join(cwd, 'knolo-mcp.json'), 'utf8')
      );
      assert.equal(config.mounts[0].principal, 'mcp:reader');
    } finally {
      await rm(cwd, { recursive: true, force: true });
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('mount add still refuses default-allow policy when mcp:reader is explicitly denied and no other principal qualifies', async () => {
  const { cwd, home } = await layout();
  try {
    const denyReaderPolicy = {
      version: 1,
      default: 'allow',
      rules: [
        {
          effect: 'deny',
          action: 'query',
          principal: 'mcp:reader',
          kind: 'chunk',
        },
      ],
    };
    const image = imageWith(denyReaderPolicy);
    const files = await writeImage(cwd, image, denyReaderPolicy);
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--policy',
          files.policyPath,
          '--config',
          'knolo-mcp.json',
          '--audit-dir',
          path.join(home, 'audit'),
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd }
      ),
      /Policy allows no principal for query and read/
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
