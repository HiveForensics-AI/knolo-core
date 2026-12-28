import test from 'node:test';
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { asciidocToText } from '../bin/asciidoc.mjs';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

function runCli(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    const error = new Error((result.stderr || result.stdout).trim());
    error.status = result.status;
    throw error;
  }
  return result.stdout;
}

function project(files) {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-asciidoc-'));
  runCli(['init'], cwd);
  rmSync(path.join(cwd, 'docs', 'hello.md'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(cwd, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return cwd;
}

function sources(cwd, question) {
  const result = JSON.parse(runCli(['query', question, '--json'], cwd));
  return result.hits.map((hit) => hit.source);
}

const GUIDE = [
  '// Draft notes for the writer',
  '= Mounting Images',
  ':review_by: 2027-03-01',
  ':toc:',
  '',
  'include::shared/intro.adoc[]',
  '',
  '== Pinning an image',
  '',
  'A *pinned* image is mounted _read only_. See https://example.com/pins[pin docs].',
  '',
  'NOTE: Do not edit the mount file by hand.',
  '',
  '* Run the mount command <1>',
  '* Check the pin',
  '',
  '[source,bash]',
  '----',
  'knolo mount add ./dist/knowledge.v5 --id docs',
  '----',
  '',
  '|===',
  '| Field | Meaning',
  '',
  '| sha256 | Image digest',
  '|===',
  '',
  '////',
  'hidden draft paragraph',
  '////',
  '',
  'image::diagram.png[Quokka diagram]',
  '',
].join('\n');

test('asciidocToText keeps the text a reader sees and drops markup', () => {
  const text = asciidocToText(GUIDE);
  assert.equal(
    text,
    [
      'Mounting Images',
      'review_by: 2027-03-01',
      '',
      'Pinning an image',
      '',
      'A pinned image is mounted read only. See pin docs (https://example.com/pins).',
      '',
      'NOTE: Do not edit the mount file by hand.',
      '',
      'Run the mount command',
      'Check the pin',
      '',
      'knolo mount add ./dist/knowledge.v5 --id docs',
      '',
      'Field | Meaning',
      'sha256 | Image digest',
      '',
      'Quokka diagram',
      '',
    ].join('\n')
  );
});

test('asciidocToText handles BOM, CRLF, legacy underlines, and cross references', () => {
  const text = asciidocToText(
    '\uFEFFMounting\r\n--------\r\nSee <<pins,the pin list>> and xref:receipts[].\r\n'
  );
  assert.equal(text, 'Mounting\nSee the pin list and receipts.\n');
});

test('asciidocToText leaves plain plus signs, snake case, and escaped marks alone', () => {
  assert.equal(
    asciidocToText(
      'Use C++ with 1 + 2 + 3, snake_case_name, and \\*stars\\*.\n'
    ),
    'Use C++ with 1 + 2 + 3, snake_case_name, and *stars*.\n'
  );
});

test('asciidocToText returns nothing for a file with only comments', () => {
  assert.equal(
    asciidocToText('// nothing here\n////\nstill nothing\n////\n'),
    ''
  );
  assert.equal(asciidocToText(':toc:\n:sectnums:\n'), '');
});

test('build indexes .adoc, .asciidoc, and .asc files', () => {
  const cwd = project({
    'docs/guide.adoc': GUIDE,
    'docs/notes.asciidoc': '= Notes\n\nThe wombat ledger is append only.\n',
    'docs/legacy.asc':
      'Older files use the .asc extension for pangolin records.\n',
    'docs/upper.ADOC':
      'Upper case extensions count too, like this okapi line.\n',
  });
  try {
    const output = runCli(['build'], cwd);
    assert.match(output, /indexed 4 files/);
    assert.equal(sources(cwd, 'quokka diagram')[0], 'docs/guide.adoc');
    assert.equal(sources(cwd, 'wombat ledger')[0], 'docs/notes.asciidoc');
    assert.equal(sources(cwd, 'pangolin records')[0], 'docs/legacy.asc');
    assert.equal(sources(cwd, 'okapi line')[0], 'docs/upper.ADOC');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('queries match AsciiDoc text, not comments or markup', () => {
  const cwd = project({ 'docs/guide.adoc': GUIDE });
  try {
    runCli(['build'], cwd);
    assert.deepEqual(sources(cwd, 'hidden draft paragraph'), []);
    assert.deepEqual(sources(cwd, 'draft notes writer'), []);
    const hit = JSON.parse(runCli(['query', 'quokka diagram', '--json'], cwd))
      .hits[0];
    assert.equal(hit.source, 'docs/guide.adoc');
    assert.doesNotMatch(hit.snippet, /image::|\|===|\[source/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('an AsciiDoc file with only comments is skipped and named', () => {
  const cwd = project({
    'docs/guide.adoc': GUIDE,
    'docs/todo.adoc': '// write this later\n',
  });
  try {
    const output = runCli(['build'], cwd);
    assert.match(output, /indexed 1 files/);
    assert.match(output, /skipped empty file docs\/todo\.adoc/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('AsciiDoc and Markdown sources build together', () => {
  const cwd = project({
    'docs/guide.adoc': GUIDE,
    'docs/readme.md': '# Readme\n\nA pinned image is mounted read only.\n',
  });
  try {
    const output = runCli(['build'], cwd);
    assert.match(output, /indexed 2 files/);
    assert.deepEqual(sources(cwd, 'pinned image').slice(0, 2).sort(), [
      'docs/guide.adoc',
      'docs/readme.md',
    ]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('icp build-pack reads AsciiDoc files', () => {
  const cwd = project({ 'knowledge/guide.adoc': GUIDE });
  try {
    const output = runCli(
      ['icp', 'build-pack', './knowledge', '--out', './dist/icp.knolo'],
      cwd
    );
    assert.match(output, /indexed 1 files/);
    assert.ok(existsSync(path.join(cwd, 'dist/icp.knolo')));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('an unsupported file still names the accepted types', () => {
  const cwd = project({ 'single/data.csv': 'a,b\n' });
  try {
    assert.throws(
      () =>
        runCli(
          ['icp', 'build-pack', './single/data.csv', '--out', './x.knolo'],
          cwd
        ),
      /Unsupported file type for .*data\.csv\. Expected \.md, \.txt, \.json, \.adoc, \.asciidoc, or \.asc\./
    );
    rmSync(path.join(cwd, 'single'), { recursive: true, force: true });
    mkdirSync(path.join(cwd, 'empty'));
    writeFileSync(path.join(cwd, 'empty', 'data.csv'), 'a,b\n');
    assert.throws(
      () => runCli(['icp', 'build-pack', './empty', '--out', './x.knolo'], cwd),
      /No supported files found \(\.md, \.txt, \.json, \.adoc, \.asciidoc, \.asc\)\./
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
