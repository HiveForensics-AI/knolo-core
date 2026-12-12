import assert from 'node:assert/strict';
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

test('mount add rejects traversal sha256, non-string stateRoot, null packs, and inherited prototype pins', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const auditDir = path.join(home, 'audit');

    // Place a valid image outside the cache dir and attempt path traversal via sha256.
    const outsideTarget = path.join(home, '.knolo', 'escaped.knolo');
    await mkdir(path.dirname(outsideTarget), { recursive: true });
    await writeFile(outsideTarget, image.bytes);

    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `${JSON.stringify({
        packs: {
          'acme/refunds': {
            version: '1.0.0',
            sha256: '../../escaped',
            stateRoot: image.stateRoot,
          },
        },
      })}\n`
    );
    await assert.rejects(
      runMountCli(
        [
          'add',
          'acme/refunds@1.0.0',
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
      /invalid sha256/i
    );
    await assert.rejects(access(configPath));

    // Non-string stateRoot in lockfile fails closed for both pack ref and digest lookup.
    const cached = cachePath(home, files.digest);
    await mkdir(path.dirname(cached), { recursive: true });
    await writeFile(cached, image.bytes);
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `${JSON.stringify({
        packs: {
          'acme/refunds': {
            version: '1.0.0',
            sha256: files.digest,
            stateRoot: 12345,
          },
        },
      })}\n`
    );
    await assert.rejects(
      runMountCli(
        [
          'add',
          'acme/refunds@1.0.0',
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
      /invalid stateRoot/i
    );
    await assert.rejects(
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
      /invalid stateRoot/i
    );
    await assert.rejects(access(configPath));

    // Lockfile with `packs: null` fails closed instead of degrading to empty packs.
    await writeFile(
      path.join(cwd, 'knolo.lock.json'),
      `${JSON.stringify({ packs: null })}\n`
    );
    await assert.rejects(
      runMountCli(
        [
          'add',
          'acme/refunds@1.0.0',
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
      /knolo\.lock\.json\.packs must be an object/i
    );
    await assert.rejects(access(configPath));

    // Inherited Object.prototype keys must never spoof a lockfile pin.
    const protoKey = 'acme/proto-mount-pin';
    Object.defineProperty(Object.prototype, protoKey, {
      value: {
        version: '1.0.0',
        sha256: files.digest,
        stateRoot: image.stateRoot,
      },
      configurable: true,
      writable: true,
    });
    try {
      await writeFile(
        path.join(cwd, 'knolo.lock.json'),
        `${JSON.stringify({ packs: {} })}\n`
      );
      await assert.rejects(
        runMountCli(
          [
            'add',
            `${protoKey}@1.0.0`,
            '--config',
            configPath,
            '--policy',
            files.policyPath,
            '--path',
            cached,
            '--audit-dir',
            auditDir,
          ],
          { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
        ),
        /is not in knolo\.lock\.json/i
      );
      await assert.rejects(access(configPath));
    } finally {
      delete Object.prototype[protoKey];
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});

test('concurrent mount add calls in one process use unique temp files', async () => {
  const { cwd, home } = await layout();
  try {
    const image = imageWith(boxPolicy);
    const files = await writeImage(cwd, image);
    const configPath = path.join(cwd, 'knolo-mcp.json');
    const auditDir = path.join(home, 'audit');
    const results = await Promise.allSettled([
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--id',
          'mount-a',
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
      runMountCli(
        [
          'add',
          `sha256:${files.digest}`,
          '--path',
          files.imagePath,
          '--id',
          'mount-b',
          '--config',
          configPath,
          '--policy',
          files.policyPath,
          '--audit-dir',
          auditDir,
        ],
        { core, cwd, homeDir: home, addPack: forbiddenAdd, print: () => {} }
      ),
    ]);
    assert.ok(results.some((entry) => entry.status === 'fulfilled'));
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    assert.ok(Array.isArray(written.mounts) && written.mounts.length >= 1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(home, { recursive: true, force: true });
  }
});
