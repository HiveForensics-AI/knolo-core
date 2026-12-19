import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs, { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5, mountKnowledgeImageV5 } from '@knolo/core';
import { BoxError, buildBox, exportBox } from '../dist/index.js';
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

async function builtBox({ skill = CLEAN, memory } = {}) {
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
  const config = {
    output,
    grokHome: path.join(home, 'grok'),
    agents: ['publisher', 'box'],
    agentId: 'publisher',
    scopes: {
      files: { roots: [] },
      skills: { roots: [path.join(home, 'skills')] },
      memory: { roots: memory ? [memoryRoot] : [] },
      transcripts: { roots: [] },
    },
  };
  await buildBox(config);
  const configPath = path.join(home, 'box.config.json');
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  return { home, output, configPath };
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
    await assert.rejects(readFile(path.join(out, 'memory.v5')));
    const saved = JSON.parse(
      await readFile(path.join(out, 'export-report.json'), 'utf8')
    );
    assert.equal(saved.ok, true);
  } finally {
    await rm(home, { recursive: true, force: true });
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

test('a late report failure restores the previous export and allows retry', async (t) => {
  const { home, configPath } = await builtBox({
    skill: 'Monday tram service.',
  });
  t.after(() => rm(home, { recursive: true, force: true }));
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const out = path.join(home, 'share');
  const options = { config, out, license: 'MIT', scopes: [] };
  const image = path.join(out, 'skills.v5');
  const report = path.join(out, 'export-report.json');
  assert.equal((await exportBox(options)).ok, true);
  const previous = await readFile(image);
  const originalReport = await readFile(report);
  await writeFile(path.join(out, 'keep.txt'), 'unrelated');

  const docs = path.join(home, 'docs');
  await mkdir(docs);
  config.scopes.files.roots = [docs];
  await writeFile(path.join(docs, 'bus.md'), 'Saturday bus service.');
  await writeFile(
    path.join(home, 'skills', 'refund-notes', 'SKILL.md'),
    'Saturday tram service.'
  );
  const pins = await buildBox(config);
  const { writeFile: write, rename } = fs;
  let failed = false;
  async function failReport(destination) {
    if (failed || destination !== report) return;
    for (const scope of ['skills', 'files']) {
      const bytes = await readFile(path.join(out, `${scope}.v5`));
      assert.equal(
        createHash('sha256').update(bytes).digest('hex'),
        pins.scopes[scope].sha256
      );
    }
    failed = true;
    throw Object.assign(new Error('report publication failed'), {
      code: 'EIO',
    });
  }
  fs.writeFile = async (target, ...args) => {
    await failReport(target);
    return write(target, ...args);
  };
  fs.rename = async (from, to) => {
    await failReport(to);
    return rename(from, to);
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(exportBox(options), /report publication failed/);
  } finally {
    fs.writeFile = write;
    fs.rename = rename;
    syncBuiltinESMExports();
  }
  assert.equal(failed, true);
  assert.deepEqual(await readFile(report), originalReport);
  assert.deepEqual(await readFile(image), previous);
  assert.deepEqual((await fs.readdir(out)).sort(), [
    'export-report.json',
    'keep.txt',
    'skills.v5',
  ]);
  assert.equal(await readFile(path.join(out, 'keep.txt'), 'utf8'), 'unrelated');
  const retried = await exportBox(options);
  assert.equal(retried.ok, true);
  assert.deepEqual(JSON.parse(await readFile(report, 'utf8')), retried);
  for (const item of retried.images) {
    const bytes = await readFile(item.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
    assert.equal(mountKnowledgeImageV5(bytes).stateRoot, item.stateRoot);
  }
});

test('a rollback failure retains the staging directory for recovery', async (t) => {
  const { home, configPath } = await builtBox({
    skill: 'Monday tram service.',
  });
  t.after(() => rm(home, { recursive: true, force: true }));
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  const out = path.join(home, 'share');
  const options = { config, out, license: 'MIT', scopes: [] };
  const image = path.join(out, 'skills.v5');
  const report = path.join(out, 'export-report.json');
  await exportBox(options);
  const originalReport = await readFile(report);
  let reportFailed = false;
  let rollbackFailed = false;
  const { writeFile: write, rename } = fs;
  fs.writeFile = async (target, ...args) => {
    if (target === report && !reportFailed) {
      reportFailed = true;
      throw Object.assign(new Error('report publication failed'), {
        code: 'EIO',
      });
    }
    return write(target, ...args);
  };
  fs.rename = async (from, to) => {
    if (to === report && !reportFailed) {
      reportFailed = true;
      throw Object.assign(new Error('report publication failed'), {
        code: 'EIO',
      });
    }
    if (String(from).endsWith('.prev') && to === image && !rollbackFailed) {
      rollbackFailed = true;
      throw Object.assign(new Error('rollback failed'), { code: 'EACCES' });
    }
    return rename(from, to);
  };
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      exportBox(options),
      /Export rollback failed.*\.knolo-export-/s
    );
  } finally {
    fs.writeFile = write;
    fs.rename = rename;
    syncBuiltinESMExports();
  }
  assert.equal(reportFailed, true);
  assert.equal(rollbackFailed, true);
  assert.deepEqual(await readFile(report), originalReport);
  const entries = await fs.readdir(out, { withFileTypes: true });
  const staging = entries.find(
    (entry) => entry.isDirectory() && entry.name.startsWith('.knolo-export-')
  );
  assert.ok(staging);
  assert.ok(
    (await fs.readdir(path.join(out, staging.name))).some((name) =>
      name.endsWith('.prev')
    )
  );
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
