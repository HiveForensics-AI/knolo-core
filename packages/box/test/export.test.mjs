import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
} from '@knolo/core';
import { BoxError, boxPolicy, buildBox, exportBox } from '../dist/index.js';
import { main } from '../dist/cli.js';
import { sliceText } from '../dist/chunk.js';

const CLEAN =
  'The packguide refund note says annual enterprise refunds stay within 30 days.\n';

function quietEnv() {
  const env = { ...process.env };
  for (const name of [
    'GROK_HOME',
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
  ]) {
    delete env[name];
  }
  return env;
}

async function builtBox({ skill = CLEAN, memory, file } = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), 'knolo-box-export-'));
  const skills = path.join(home, 'skills', 'refund-notes');
  await mkdir(skills, { recursive: true });
  await writeFile(path.join(skills, 'SKILL.md'), skill);
  const memoryRoot = path.join(home, 'memory');
  if (memory) {
    await mkdir(path.join(memoryRoot, 'topics'), { recursive: true });
    await writeFile(path.join(memoryRoot, 'topics', 'note.md'), memory);
  }
  const output = path.join(home, 'box');
  const files = path.join(home, 'files');
  if (file) {
    await mkdir(files);
    await writeFile(path.join(files, 'note.md'), file);
  }
  const config = {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['publisher', 'box'],
    agentId: 'publisher',
    scopes: {
      files: { roots: file ? [files] : [] },
      skills: { roots: [path.join(home, 'skills')] },
      memory: { roots: memory ? [memoryRoot] : [] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(config);
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { home, output, configPath, config };
}

async function runExport(home, args) {
  const lines = [];
  const errors = [];
  const log = console.log;
  const error = console.error;
  console.log = (value) => lines.push(String(value));
  console.error = (value) => errors.push(String(value));
  try {
    const code = await main(args, quietEnv(), home);
    return { code, stdout: lines.join('\n'), stderr: errors.join('\n') };
  } finally {
    console.log = log;
    console.error = error;
  }
}

/**
 * Create a directory link. Windows junctions need no admin privilege, so this
 * keeps the `--out` symlink branch exercised on unprivileged Windows runners
 * instead of skipping it. Both entry types report `isSymbolicLink()` to lstat.
 */
async function linkDirectory(target, link) {
  try {
    await symlink(target, link, 'dir');
  } catch (error) {
    if (process.platform !== 'win32') throw error;
    if (!['EPERM', 'EACCES', 'ENOSYS', 'EINVAL'].includes(error?.code)) {
      throw error;
    }
    await symlink(target, link, 'junction');
  }
}

async function assertMarkdownCitations(lines, ranges) {
  const endings = { LF: '\n', CRLF: '\r\n', CR: '\r' };
  const source = 'source: skills/refund-notes/SKILL.md';
  const expected = ranges.map(([start, end]) => {
    const locator = `lines ${start}-${end}`;
    const body = lines.slice(start - 1, end).join('\n');
    return { locator, text: `${source}\nlocator: ${locator}\n\n${body}` };
  });
  for (const [name, eol] of Object.entries(endings)) {
    const { home, output } = await builtBox({ skill: lines.join(eol) });
    try {
      const image = mountKnowledgeImageV5(
        await readFile(path.join(output, 'skills.v5'))
      );
      const chunks = image.objects
        .map(({ meta, bytes }) => ({
          locator: meta.locator,
          text: Buffer.from(bytes).toString('utf8'),
        }))
        .sort((a, b) => a.locator.localeCompare(b.locator));
      assert.deepEqual(chunks, expected, name);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
}

test('Markdown citations preserve line ranges and text for LF, CRLF, and lone CR', async () => {
  await assertMarkdownCitations(
    ['# First', 'Alpha', '## Second', 'Beta'],
    [
      [1, 2],
      [3, 4],
    ]
  );
});

test('Markdown citations keep shell comments with their fenced example', async () => {
  await assertMarkdownCitations(
    [
      '## Build',
      '```bash',
      '# Step: upstream',
      'npm ci',
      '```',
      '## Next',
      'Done',
    ],
    [
      [1, 5],
      [6, 7],
    ]
  );
});

function markdownRanges(lines) {
  return sliceText(lines.join('\n'), true).map(({ startLine, endLine }) => [
    startLine,
    endLine,
  ]);
}

test('Markdown fences close only on a matching run with optional whitespace', () => {
  for (const marker of ['`', '~']) {
    const fence = marker.repeat(4);
    const lines = [
      `   ${fence}sh`,
      '# comment',
      marker.repeat(3),
      '## shorter',
      marker === '`' ? '~~~~' : '````',
      '## different marker',
      `${fence} text`,
      '## trailing text',
      `    ${fence}`,
      '## too indented',
      `  ${marker.repeat(5)} \t`,
      '## Heading',
    ];
    assert.deepEqual(markdownRanges(lines), [
      [1, 11],
      [12, 12],
    ]);
  }
});

test('Markdown fence lookalikes do not swallow later headings', () => {
  for (const line of ['    ```', '~~', '```bad`info', 'inline ```']) {
    assert.deepEqual(markdownRanges([line, '## Heading']), [
      [1, 1],
      [2, 2],
    ]);
  }
});

test('Markdown unclosed fences still respect the 80-line window', () => {
  const lines = ['~~~sh', ...Array(80).fill('# comment'), 'echo done'];
  assert.deepEqual(markdownRanges(lines), [
    [1, 80],
    [81, 82],
  ]);
});

test('export copies the pinned skills bytes and leaves memory behind', async () => {
  const { home, output, configPath } = await builtBox({
    memory: 'A private memory note.\n',
  });
  const out = path.join(home, 'export');
  try {
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(
      report.images.map((item) => item.scope),
      ['skills']
    );
    const source = await readFile(path.join(output, 'skills.v5'));
    const copy = await readFile(path.join(out, 'skills.v5'));
    assert.deepEqual(copy, source);
    const pins = JSON.parse(
      await readFile(path.join(output, 'pins.json'), 'utf8')
    );
    assert.equal(report.images[0].sha256, pins.scopes.skills.sha256);
    assert.equal(report.images[0].stateRoot, pins.scopes.skills.stateRoot);
    assert.equal(report.images[0].path, path.join(out, 'skills.v5'));
    assert.equal(Object.hasOwn(report, 'policy'), false);
    assert.deepEqual((await readdir(out)).sort(), [
      'export-report.json',
      'skills.v5',
    ]);
    await assert.rejects(readFile(path.join(out, 'memory.v5')));
    const saved = JSON.parse(
      await readFile(path.join(out, 'export-report.json'), 'utf8')
    );
    assert.equal(saved.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

function portableArgs(configPath, out) {
  return [
    'export',
    '--portable',
    '--config',
    configPath,
    '--out',
    out,
    '--license',
    'MIT',
  ];
}

test('portable export generates only the standard reader policy and public scope artifacts', async (t) => {
  const { home, output, configPath } = await builtBox({
    file: 'A guide for the receiver.',
    memory: 'Private memory.',
  });
  t.after(() => rm(home, { recursive: true, force: true }));
  const out = path.join(home, 'exports', 'pack');
  const pins = JSON.parse(
    await readFile(path.join(output, 'pins.json'), 'utf8')
  );
  // The local policy file can have unrelated data. Never distribute it.
  await writeFile(path.join(output, 'policy.json'), '{"local":"private"}');
  const result = await runExport(home, portableArgs(configPath, out));
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual((await readdir(out)).sort(), [
    'export-report.json',
    'files.v5',
    'policy.json',
    'skills.v5',
  ]);
  const report = JSON.parse(
    await readFile(path.join(out, 'export-report.json'), 'utf8')
  );
  assert.deepEqual(report, JSON.parse(result.stdout));
  assert.equal(report.ok, true);
  assert.deepEqual(report.policy, {
    path: 'policy.json',
    policyRoot: knowledgePolicyRootV5(boxPolicy()),
  });
  const policy = JSON.parse(
    await readFile(path.join(out, report.policy.path), 'utf8')
  );
  assert.deepEqual(policy, boxPolicy());
  assert.deepEqual(
    report.images.map((image) => image.scope),
    ['skills', 'files']
  );
  for (const item of report.images) {
    assert.equal(item.path, item.scope + '.v5');
    const bytes = await readFile(path.join(out, item.path));
    assert.deepEqual(bytes, await readFile(path.join(output, item.path)));
    assert.equal(item.sha256, pins.scopes[item.scope].sha256);
    assert.equal(item.stateRoot, pins.scopes[item.scope].stateRoot);
    assert.equal(
      mountKnowledgeImageV5(bytes).commit.policyRoot,
      report.policy.policyRoot
    );
  }
});

test('portable exports never silently widen a requested scope', async (t) => {
  const { home, configPath } = await builtBox({ file: 'Unselected note.' });
  t.after(() => rm(home, { recursive: true, force: true }));
  const out = path.join(home, 'pack');
  const args = portableArgs(configPath, out);
  for (const flags of [
    ['--scope=skills'],
    ['--scopes', 'skills'],
    ['--scope', 'skills', 'files'],
  ]) {
    const result = await runExport(home, [...args, ...flags]);
    assert.equal(result.code, 1, flags.join(' '));
    assert.match(result.stderr, /--scope/);
    await assert.rejects(readdir(out), { code: 'ENOENT' });
  }
  const result = await runExport(home, [...args, '--scope', 'skills']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual((await readdir(out)).sort(), [
    'export-report.json',
    'policy.json',
    'skills.v5',
  ]);
});

test('portable export refuses private scopes, overrides and existing destinations', async (t) => {
  const { home, configPath } = await builtBox({ memory: 'Private memory.' });
  t.after(() => rm(home, { recursive: true, force: true }));
  const out = path.join(home, 'pack');
  const args = portableArgs(configPath, out);
  for (const flags of [
    ['--scope', 'memory'],
    ['--allow-private'],
    ['--allow-findings'],
  ]) {
    const result = await runExport(home, [...args, ...flags]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /--portable/);
    await assert.rejects(readdir(out), { code: 'ENOENT' });
  }
  await mkdir(out);
  await writeFile(path.join(out, 'memory.v5'), 'private');
  await writeFile(path.join(out, 'policy.json'), 'unrelated');
  const blocked = await runExport(home, args);
  assert.equal(blocked.code, 1);
  assert.match(blocked.stderr, /new directory/);
  assert.deepEqual((await readdir(out)).sort(), ['memory.v5', 'policy.json']);
  assert.equal(
    await readFile(path.join(out, 'policy.json'), 'utf8'),
    'unrelated'
  );
});

test('portable exports racing for one directory publish exactly one complete selection', async (t) => {
  const { home, config } = await builtBox({ file: 'Public note.' });
  t.after(() => rm(home, { recursive: true, force: true }));
  const parent = path.join(home, 'exports');
  const out = path.join(parent, 'pack');
  const options = { config, out, license: 'MIT', portable: true };
  const results = await Promise.allSettled(
    ['files', 'skills'].map((scope) =>
      exportBox({ ...options, scopes: [scope] })
    )
  );
  const winners = results.filter((result) => result.status === 'fulfilled');
  assert.equal(winners.length, 1);
  const saved = JSON.parse(
    await readFile(path.join(out, 'export-report.json'), 'utf8')
  );
  assert.deepEqual(saved, winners[0].value);
  assert.equal(saved.images.length, 1);
  assert.deepEqual(await readdir(parent), ['pack']);
  assert.deepEqual(
    (await readdir(out)).sort(),
    ['export-report.json', 'policy.json', saved.images[0].path].sort()
  );
});

test('portable export checks every image and omits rejected source paths', async (t) => {
  const { home, output, config } = await builtBox({ file: 'Public note.' });
  t.after(() => rm(home, { recursive: true, force: true }));
  const out = path.join(home, 'pack');
  const pinsPath = path.join(output, 'pins.json');
  const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
  const deny = { version: 1, default: 'deny', rules: [] };
  for (const [policy, scope, source, problem] of [
    [deny, 'files', 'files/note.md', /policyRoot/],
    [boxPolicy(), 'skills', 'skills/note.md', /only files chunks/],
    [boxPolicy(), 'files', '/home/publisher/note.md', /not relative/],
  ]) {
    const image = createKnowledgeImageV5({
      actor: 'knolo-box',
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode('Public note.'),
          meta: { scope, path: source },
        },
      ],
    });
    pins.scopes.files.sha256 = createHash('sha256')
      .update(image.bytes)
      .digest('hex');
    pins.scopes.files.stateRoot = image.stateRoot;
    await writeFile(path.join(output, 'files.v5'), image.bytes);
    await writeFile(pinsPath, JSON.stringify(pins));
    const report = await exportBox({
      config,
      out,
      license: 'MIT',
      scopes: [],
      portable: true,
    });
    assert.equal(report.ok, false);
    assert.match(report.findings[0].detail, problem);
    assert.equal(report.findings[0].scope, 'files');
    assert.equal(report.images.length, 2);
    assert.equal(
      report.images.some((image) => 'path' in image),
      false
    );
    assert.equal('policy' in report, false);
    assert.equal(JSON.stringify(report).includes('/home/publisher/'), false);
    await assert.rejects(readdir(out), { code: 'ENOENT' });
  }
});

test('refuses an --out that is an existing regular file and leaves it untouched', async () => {
  const { home, configPath } = await builtBox();
  const out = path.join(home, 'export-is-a-file');
  try {
    await writeFile(out, 'not a directory');
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /BOX_EXPORT/);
    assert.match(result.stderr, /must be a directory or absent/);
    assert.match(
      result.stderr,
      /Nothing was written|No export image or report/
    );
    assert.equal(await readFile(out, 'utf8'), 'not a directory');
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('refuses a symlinked --out, live or dangling, and writes nothing through it', async (t) => {
  for (const dangling of [false, true]) {
    const { home, configPath } = await builtBox();
    const out = path.join(home, 'export-out-link');
    const target = path.join(home, dangling ? 'missing-dir' : 'linked-dir');
    try {
      if (!dangling) await mkdir(target);
      try {
        await linkDirectory(target, out);
      } catch (error) {
        if (
          error?.code === 'EPERM' ||
          error?.code === 'EACCES' ||
          error?.code === 'ENOSYS'
        ) {
          t.skip('symlink privilege unavailable on Windows');
          return;
        }
        throw error;
      }
      const result = await runExport(home, [
        'export',
        '--config',
        configPath,
        '--out',
        out,
        '--license',
        'Apache-2.0',
      ]);
      assert.equal(result.code, 1, `dangling=${dangling}`);
      assert.match(result.stderr, /BOX_EXPORT/);
      assert.match(result.stderr, /must be a directory or absent/);
      await assert.rejects(readFile(path.join(out, 'skills.v5')));
      if (!dangling) {
        assert.deepEqual(await readdir(target), []);
      } else {
        await assert.rejects(readFile(target));
      }
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('refuses a directory at an image or report destination before writing any other file', async (t) => {
  for (const name of ['skills.v5', 'export-report.json']) {
    const { home, configPath } = await builtBox();
    const out = path.join(home, 'export');
    try {
      await mkdir(path.join(out, name), { recursive: true });
      const result = await runExport(home, [
        'export',
        '--config',
        configPath,
        '--out',
        out,
        '--license',
        'Apache-2.0',
      ]);
      assert.equal(result.code, 1, name);
      assert.match(result.stderr, /BOX_EXPORT/);
      assert.ok(result.stderr.includes(name));
      assert.match(result.stderr, /must be a regular file or absent/);
      // The other artifact was never created: nothing partial is left behind.
      const others = ['skills.v5', 'export-report.json'].filter(
        (other) => other !== name
      );
      for (const other of others) {
        await assert.rejects(readFile(path.join(out, other)), undefined, other);
      }
      assert.deepEqual(await readdir(out), [name]);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  }
});

test('refuses a symlink, live or dangling, at an image or report destination', async (t) => {
  for (const name of ['skills.v5', 'export-report.json']) {
    for (const dangling of [false, true]) {
      const { home, configPath } = await builtBox();
      const out = path.join(home, 'export');
      const target = path.join(
        home,
        dangling ? 'absent-target' : 'unrelated.txt'
      );
      try {
        await mkdir(out);
        if (!dangling) await writeFile(target, 'keep this file');
        try {
          await symlink(target, path.join(out, name), 'file');
        } catch (error) {
          if (
            error?.code === 'EPERM' ||
            error?.code === 'EACCES' ||
            error?.code === 'ENOSYS'
          ) {
            t.skip('symlink privilege unavailable on Windows');
            return;
          }
          throw error;
        }
        const result = await runExport(home, [
          'export',
          '--config',
          configPath,
          '--out',
          out,
          '--license',
          'Apache-2.0',
        ]);
        assert.equal(result.code, 1, `${name} dangling=${dangling}`);
        assert.match(result.stderr, /BOX_EXPORT/);
        assert.ok(result.stderr.includes(name));
        // Nothing was written through the link, and nothing else was created.
        if (!dangling) {
          assert.equal(await readFile(target, 'utf8'), 'keep this file');
        } else {
          await assert.rejects(readFile(target));
        }
        const others = ['skills.v5', 'export-report.json'].filter(
          (other) => other !== name
        );
        for (const other of others) {
          await assert.rejects(
            readFile(path.join(out, other)),
            undefined,
            other
          );
        }
        assert.deepEqual(await readdir(out), [name]);
      } finally {
        await rm(home, { recursive: true, force: true });
      }
    }
  }
});

test('a private scope is refused unless the flag records it', async () => {
  const { home, output, configPath } = await builtBox({
    memory: 'A private memory note.\n',
  });
  const out = path.join(home, 'export');
  try {
    const refused = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
      '--scope',
      'memory',
    ]);
    assert.equal(refused.code, 1);
    const refusedReport = JSON.parse(refused.stdout);
    assert.equal(refusedReport.ok, false);
    assert.equal(
      refusedReport.findings.some(
        (finding) => finding.code === 'private-scope'
      ),
      true
    );
    await assert.rejects(readFile(path.join(out, 'memory.v5')));

    const allowed = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
      '--scope',
      'memory',
      '--allow-private',
    ]);
    assert.equal(allowed.code, 0, allowed.stderr);
    const report = JSON.parse(allowed.stdout);
    assert.equal(report.ok, true);
    assert.match(report.confirmations.join('\n'), /memory/);
    assert.deepEqual(report.overrides, ['allow-private']);
    const source = await readFile(path.join(output, 'memory.v5'));
    const copy = await readFile(path.join(out, 'memory.v5'));
    assert.deepEqual(copy, source);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a hub token is refused at build time and export also stops if a pre-built image holds one', async () => {
  const token = 'kno_PublishToken012345678901234567890';
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export');
  try {
    const blockedHome = await mkdtemp(
      path.join(os.tmpdir(), 'knolo-box-secret-')
    );
    try {
      const blockedSkills = path.join(blockedHome, 'skills', 'refund-notes');
      await mkdir(blockedSkills, { recursive: true });
      await writeFile(
        path.join(blockedSkills, 'SKILL.md'),
        `The note keeps ${token} in the skill text.\n`
      );
      await assert.rejects(
        () =>
          buildBox({
            output: path.join(blockedHome, 'box'),
            grokHome: path.join(blockedHome, 'grok'),
            agents: ['box'],
            scopes: {
              files: { roots: [] },
              skills: { roots: [path.join(blockedHome, 'skills')] },
              memory: { roots: [] },
              transcripts: { roots: [] },
            },
          }),
        (error) => error instanceof BoxError && error.code === 'BOX_SECRET'
      );
    } finally {
      await rm(blockedHome, { recursive: true, force: true });
    }

    const legacy = createKnowledgeImageV5({
      actor: 'knolo-box',
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            `source: skills/refund-notes/SKILL.md\nlocator: lines 1-1\n\nThe note keeps ${token} in the skill text.\n`
          ),
          meta: {
            scope: 'skills',
            path: 'skills/refund-notes/SKILL.md',
            locator: 'lines 1-1',
          },
        },
      ],
    });
    const sha256 = createHash('sha256').update(legacy.bytes).digest('hex');
    await writeFile(path.join(output, 'skills.v5'), legacy.bytes);
    const pinsPath = path.join(output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.skills.sha256 = sha256;
    pins.scopes.skills.stateRoot = legacy.stateRoot;
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);

    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, false);
    assert.equal(
      report.findings.some((finding) => finding.detail === 'matched hub-token'),
      true
    );
    assert.equal(result.stdout.includes(token), false);
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a pin mismatch writes nothing', async () => {
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export');
  try {
    const pinsPath = path.join(output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.skills.sha256 = '0'.repeat(64);
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(
      report.findings.some((finding) => finding.code === 'pin'),
      true
    );
    assert.match(result.stderr, /pins\.json/);
    assert.match(result.stderr, /knolo-box (verify|build)/);
    assert.match(result.stderr, /Nothing was written/);
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('missing --license fails with an actionable message and writes nothing', async () => {
  const { home, configPath } = await builtBox();
  const out = path.join(home, 'export');
  try {
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
    ]);
    assert.equal(result.code, 1);
    assert.match(result.stderr, /--license/);
    assert.match(result.stderr, /SPDX|Apache-2\.0/);
    assert.match(result.stderr, /Nothing was written/);
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('a stateRoot pin mismatch against pins.json reports actionable remediation and writes nothing', async () => {
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export');
  try {
    const pinsPath = path.join(output, 'pins.json');
    const pins = JSON.parse(await readFile(pinsPath, 'utf8'));
    pins.scopes.skills.stateRoot = `sha256-${'f'.repeat(64)}`;
    await writeFile(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    const pinFinding = report.findings.find(
      (finding) => finding.code === 'pin'
    );
    assert.ok(pinFinding);
    assert.match(pinFinding.detail, /stateRoot does not match pins\.json/);
    assert.match(pinFinding.detail, /knolo-box (verify|build)/);
    assert.match(result.stderr, /stateRoot does not match pins\.json/);
    assert.match(result.stderr, /Nothing was written/);
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('build, verify, and export accept UTF-8 BOM-prefixed box config and pins.json', async () => {
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export-bom');
  try {
    const rawCfg = await readFile(configPath, 'utf8');
    await writeFile(configPath, `\uFEFF${rawCfg}`);
    const pinsPath = path.join(output, 'pins.json');
    const rawPins = await readFile(pinsPath, 'utf8');
    await writeFile(pinsPath, `\uFEFF${rawPins}`);

    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('blocked multi-scope export omits path from every image entry because nothing is written', async () => {
  const { home, configPath } = await builtBox({
    memory: 'Private memory entry.\n',
  });
  const out = path.join(home, 'export-blocked');
  try {
    const result = await runExport(home, [
      'export',
      '--config',
      configPath,
      '--out',
      out,
      '--license',
      'Apache-2.0',
      '--scope',
      'skills',
      '--scope',
      'memory',
    ]);
    assert.equal(result.code, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, false);
    assert.equal(report.images.length, 2);
    for (const image of report.images) {
      assert.equal(Object.hasOwn(image, 'path'), false);
    }
    await assert.rejects(readFile(path.join(out, 'skills.v5')));
    await assert.rejects(readFile(path.join(out, 'memory.v5')));
    await assert.rejects(readFile(path.join(out, 'export-report.json')));
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects array scopes and malformed scope pin entries in pins.json with BOX_EXPORT', async () => {
  const { home, output, configPath } = await builtBox();
  const out = path.join(home, 'export-malformed-pins');
  const pinsPath = path.join(output, 'pins.json');
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  try {
    await writeFile(pinsPath, JSON.stringify({ version: 1, scopes: [] }));
    await assert.rejects(
      () =>
        exportBox({
          config,
          out,
          license: 'Apache-2.0',
          scopes: ['skills'],
        }),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_EXPORT' &&
        /not a box pin file/.test(error.message)
    );

    for (const badEntry of [
      null,
      'corrupt',
      [],
      { sha256: 123, stateRoot: 'sha256-abc' },
      { sha256: 'abc', stateRoot: '' },
    ]) {
      await writeFile(
        pinsPath,
        JSON.stringify({ version: 1, scopes: { skills: badEntry } })
      );
      await assert.rejects(
        () =>
          exportBox({
            config,
            out,
            license: 'Apache-2.0',
            scopes: ['skills'],
          }),
        (error) =>
          error instanceof BoxError &&
          error.code === 'BOX_EXPORT' &&
          /pins\.json entry for scope skills is malformed/.test(error.message)
      );
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test('rejects whitespace-only --out directory with BOX_EXPORT', async () => {
  const { home, configPath } = await builtBox();
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  try {
    await assert.rejects(
      () =>
        exportBox({
          config,
          out: '   ',
          license: 'Apache-2.0',
          scopes: ['skills'],
        }),
      (error) =>
        error instanceof BoxError &&
        error.code === 'BOX_EXPORT' &&
        /Missing --out/.test(error.message)
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
