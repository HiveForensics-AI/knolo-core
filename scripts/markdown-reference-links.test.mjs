import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMarkdownReferenceLinks } from './markdown-reference-links.mjs';

test('resolves full and collapsed reference links case-insensitively', () => {
  const parsed = parseMarkdownReferenceLinks(
    '[Guide][setup guide] and [Quick start][]\n' +
      '[SETUP GUIDE]: docs/setup.md#Install "Setup"\n' +
      '[Quick start]: <docs/quick-start.md>\n'
  );

  assert.deepEqual(parsed.missing, []);
  assert.deepEqual(parsed.links, [
    {
      label: 'Guide',
      reference: 'setup guide',
      target: 'docs/setup.md#Install',
    },
    {
      label: 'Quick start',
      reference: 'Quick start',
      target: 'docs/quick-start.md',
    },
  ]);
});

test('reports unresolved explicit references and ignores image references', () => {
  const parsed = parseMarkdownReferenceLinks(
    '[Missing][not defined] ![Diagram][not an audit link]'
  );

  assert.deepEqual(parsed.links, []);
  assert.deepEqual(parsed.missing, [
    { label: 'Missing', reference: 'not defined' },
  ]);
});

test('uses the first definition and leaves shortcut bracket prose alone', () => {
  const parsed = parseMarkdownReferenceLinks(
    '[Guide][ref] [ref]\n[ref]: first.md\n[REF]: second.md\n'
  );

  assert.deepEqual(parsed.missing, []);
  assert.deepEqual(parsed.links, [
    { label: 'Guide', reference: 'ref', target: 'first.md' },
  ]);
});

test('ignores reference-like brackets in inline and fenced code examples', () => {
  const parsed = parseMarkdownReferenceLinks(
    '`[inline][example]`\n' +
      '```markdown\n' +
      '[fenced][example]\n' +
      '[example]: code-only.md\n' +
      '```\n' +
      '[real][example]\n' +
      '[example]: guide.md\n'
  );

  assert.deepEqual(parsed.missing, []);
  assert.deepEqual(parsed.links, [
    { label: 'real', reference: 'example', target: 'guide.md' },
  ]);
});
