import test from 'node:test';
import assert from 'node:assert/strict';
import {
  interpretDomainPack,
  regexIsSafe,
} from '../dist/experimental/kar/authoring/domain.js';

test('regexIsSafe rejects overlapping, nullable, and non-literal alternations inside repeated groups', () => {
  const unsafePatterns = [
    '(a|aa)+$',
    '(a|a)+$',
    '(?:foo|foobar)+$',
    '(a|A)+$',
    '(|a)+$',
    '(a|)+$',
    '(?:a|[a-z])+$',
    '(\\w|a)+$',
    '(?:.|a)+$',
    '((a|aa))+$',
    '(?:a|aa)*$',
    '(?:a|aa){2,40}$',
    '(?<x>a|aa)+$',
  ];

  for (const pattern of unsafePatterns) {
    assert.equal(
      regexIsSafe(pattern),
      false,
      `expected unsafe alternation pattern to be rejected: ${pattern}`
    );
  }
});

test('regexIsSafe continues to accept disjoint literal alternations and optional alternations', () => {
  const safePatterns = [
    '(?:may|shall)+ terminate',
    'effective(?: on| from)?',
    '(?:foo|foobar)?',
    '((?:may|shall) not)?',
    '(?:a|b|c)+',
    '(?:\\.|-)+',
  ];

  for (const pattern of safePatterns) {
    assert.equal(
      regexIsSafe(pattern),
      true,
      `expected safe pattern to be accepted: ${pattern}`
    );
  }
});

test('interpretDomainPack rejects domain rules whose regex uses overlapping repeated alternation', () => {
  const result = interpretDomainPack({
    format: 'ceg-domain-1',
    id: 'redos-test',
    version: '1',
    conceptKinds: [],
    concepts: [{ name: 'contract' }],
    relations: ['supports'],
    planTemplates: {},
    rules: [
      {
        id: 'r1',
        kind: 'phrase',
        patternMode: 'regex',
        pattern: '(?:a|aa)+$',
        binding: { concept: 'contract', requirements: [] },
      },
    ],
  });

  assert.equal(result.ok, false);
  assert.ok(
    result.diagnostics.some(
      (d) =>
        d.code === 'CEG_PRODUCER_RULE_INVALID' &&
        d.path === 'rules[0].pattern'
    ),
    `expected CEG_PRODUCER_RULE_INVALID on rules[0].pattern, got: ${JSON.stringify(result.diagnostics)}`
  );
});
