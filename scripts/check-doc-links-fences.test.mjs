import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

function audit(t, source, guide) {
  const root = mkdtempSync(join(tmpdir(), 'knolo-doc-fences-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'scripts'));
  const checker = join(root, 'scripts', 'check-doc-links.mjs');
  copyFileSync(new URL('./check-doc-links.mjs', import.meta.url), checker);
  writeFileSync(join(root, 'README.md'), source);
  if (guide !== undefined) writeFileSync(join(root, 'guide.mdx'), guide);
  const result = spawnSync(process.execPath, [checker], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  return result;
}

test('skips example links until a matching fence closes', (t) => {
  const source = [
    '   ````md',
    '```',
    '~~~~',
    '```` not a closing fence',
    '    ````',
    '[sample](missing.md)',
    '  `````  ',
    '## Real',
    '[heading](#real)',
  ].join('\r\n');
  const result = audit(t, source);
  assert.equal(result.status, 0, result.stderr);
});

test('a heading inside a fenced example cannot satisfy a local link', (t) => {
  const result = audit(t, '[bad](#example)\n~~~md\n# Example\n~~~\n');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing anchor #example/);
});

test('cross-file anchors ignore fenced headings in the target', (t) => {
  const result = audit(t, '[bad](guide.mdx#example)', '```md\n# Example\n```');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing anchor guide\.mdx#example/);
});

test('checks real links immediately after a tilde fence', (t) => {
  const result = audit(t, '~~~md\n[sample](fake.md)\n~~~~\n[bad](real.md)');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing target real\.md/);
  assert.doesNotMatch(result.stderr, /missing target fake\.md/);
});

test('a backtick in the info string invalidates a backtick opener', (t) => {
  const result = audit(t, '```example`\n[bad](real.md)');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing target real\.md/);
});

test('an unclosed fence stops at the end of its own document', (t) => {
  const result = audit(t, '~~~\n[sample](fake.md)', '[bad](real.md)');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing target real\.md/);
  assert.doesNotMatch(result.stderr, /missing target fake\.md/);
});
