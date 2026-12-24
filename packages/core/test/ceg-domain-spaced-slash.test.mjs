import assert from 'node:assert/strict';
import test from 'node:test';
import { interpretDomainPack } from '../dist/kar/authoring/index.js';

function pack({ description, phrase, heading, pattern }) {
  return {
    format: 'ceg-domain-1',
    id: 'fees',
    version: '1',
    description: description ?? 'Fee rules.',
    conceptKinds: [{ id: 'clause', label: 'Clause' }],
    concepts: [{ name: 'fee', kind: 'clause', phrases: [phrase ?? 'fee'] }],
    relations: ['requires'],
    rules: [
      {
        id: 'fee-phrase',
        kind: 'phrase',
        pattern: pattern ?? 'fee',
        concept: 'fee',
        headingContext: heading ?? 'Fees',
      },
    ],
    planTemplates: {},
  };
}

test('a slash between spaced words is text, not a path', () => {
  for (const fields of [
    { description: 'Rules for fees / charges.' },
    { phrase: 'terms / conditions' },
    { heading: 'Fees / Charges' },
    { pattern: 'fee / charge' },
  ]) {
    const result = interpretDomainPack(pack(fields));
    assert.deepEqual(result.diagnostics, [], JSON.stringify(fields));
    assert.equal(result.ok, true);
  }
});

test('absolute paths and URLs are still rejected', () => {
  for (const value of [
    '/etc/passwd',
    'see /home/ana/rules',
    '(/srv/rules)',
    '//files/rules',
    '/',
    'C:\\Users\\ana',
    'https://example.com/a',
  ]) {
    for (const field of ['description', 'phrase', 'heading', 'pattern']) {
      const result = interpretDomainPack(pack({ [field]: value }));
      assert.equal(result.ok, false, `${field} ${value}`);
    }
  }
});
