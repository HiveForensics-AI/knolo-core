import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { splitAtHeadings } from '../bin/sections.mjs';

const cli = fileURLToPath(new URL('../bin/knolo.mjs', import.meta.url));

function outline(markdown) {
  const sections = splitAtHeadings(markdown);
  // Nothing of the file is lost or changed.
  assert.equal(sections.map((s) => s.text).join(''), markdown);
  return sections.map((s) => [s.anchor, s.titles.join(' > ')]);
}

test('each heading starts a section that knows its parents', () => {
  assert.deepEqual(
    outline(
      'Intro.\n# Returns\nText.\n## Refunds\nText.\n### Digital goods\nText.\n## Exchange\nText.\n# Contact\nText.'
    ),
    [
      ['', ''],
      ['returns', 'Returns'],
      ['refunds', 'Returns > Refunds'],
      ['digital-goods', 'Returns > Refunds > Digital goods'],
      ['exchange', 'Returns > Exchange'],
      ['contact', 'Contact'],
    ]
  );
});

test('a heading without text stays with the section next to it', () => {
  assert.deepEqual(outline('# Returns\n\n## Refunds\n\nText.\n\n## Later\n'), [
    ['refunds', 'Returns > Refunds'],
  ]);
  assert.deepEqual(outline('# Only a title\n'), [
    ['only-a-title', 'Only a title'],
  ]);
  assert.deepEqual(outline('No heading.\r\nTwo lines.'), [['', '']]);
  assert.deepEqual(outline(''), [['', '']]);
});

test('a comment in a code block or in the front matter is not a heading', () => {
  assert.deepEqual(
    outline(
      '---\n# owner\ntitle: Setup\n---\n# Setup\r\n```sh\r\n# install\r\nnpm i\r\n```\r\n~~~~\n# a\n~~~\n# b\n~~~~\n    # indented\n#hashtag\n####### seven\n## Next\nText.\n'
    ),
    [
      ['setup', 'Setup'],
      ['next', 'Setup > Next'],
    ]
  );
  assert.deepEqual(outline('# A\n```\n# open until the end\n'), [['a', 'A']]);
});

test('anchors are the ones of GitHub', () => {
  const titles = [
    ['What is `--out`?', 'what-is---out', 'What is --out?'],
    [
      'The [guide](./guide.md) & more ##',
      'the-guide--more',
      'The guide & more',
    ],
    ['환불 정책', '환불-정책', '환불 정책'],
    ['C#', 'c', 'C#'],
    ['Setup', 'setup', 'Setup'],
    ['Setup', 'setup-1', 'Setup'],
  ];
  assert.deepEqual(
    outline(titles.map(([title]) => `# ${title}\nText.\n`).join('')),
    titles.map(([, anchor, plain]) => [anchor, plain])
  );
});

test('knolo build splits the Markdown files of a source with "split"', (t) => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-sections-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  const configure = (split) =>
    writeFileSync(
      path.join(cwd, 'knolo.config.json'),
      JSON.stringify({
        version: 1,
        sources: [
          { name: 'docs', path: './docs', split },
          { name: 'notes', path: './notes' },
        ],
        output: { path: './dist/knowledge.knolo' },
      })
    );
  const pack = path.join(cwd, 'dist', 'knowledge.knolo');
  mkdirSync(path.join(cwd, 'docs'));
  mkdirSync(path.join(cwd, 'notes'));
  const text =
    '# Returns\nSend the parcel back.\n## Refunds\nThe money comes after 30 days.\n';
  writeFileSync(path.join(cwd, 'docs', 'returns.md'), text);
  writeFileSync(
    path.join(cwd, 'docs', 'log.txt'),
    '# One\nText.\n# Two\nText.'
  );
  writeFileSync(path.join(cwd, 'notes', 'shop.md'), '# A\nText.\n# B\nText.');

  configure(undefined);
  const plain = run('build');
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(plain.stdout, /sections/);
  const before = readFileSync(pack);

  configure('headings');
  const built = run('build');
  assert.equal(built.status, 0, built.stderr);
  assert.match(built.stdout, /indexed 3 files\n✔ split them into 4 sections\n/);
  assert.notDeepEqual(readFileSync(pack), before);
  const query = run('query', 'when does the money come', '--json');
  assert.equal(query.status, 0, query.stderr);
  const [hit] = JSON.parse(query.stdout).hits;
  assert.equal(hit.title, 'Returns > Refunds');
  assert.equal(hit.source, 'docs/returns.md#refunds');
  assert.equal(hit.snippet.trim(), '## Refunds The money comes after 30 days.');

  configure('pages');
  const wrong = run('build');
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /sources\[0\]\.split must be "headings"/);
});
