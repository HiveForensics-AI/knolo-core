#!/usr/bin/env node
// Keeps the three documents in this pack consistent with each other.
//
//   node --test examples/component-license-obligations/license-coverage.test.mjs
//
// The test does not know which licences are correct. It checks that the
// identifiers the pack answers with are the same identifiers it explains, and
// that every worked example uses one of them. Add a licence to one file and
// forget the others, and this fails.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.join(here, 'skills', 'component-license-obligations');
const read = (name) => readFileSync(path.join(skillDir, name), 'utf8');

// A licence identifier in this pack either carries a version number, or is one
// of the few that have none. That keeps prose words from being read as names.
const WORD_ONLY = new Set(['MIT', 'ISC', 'Unlicense', 'UNLICENSED']);

function isIdentifier(token) {
  const clean = token.replace(/[.,;:()]+$/, '').replace(/^\(+/, '');
  if (!/^[A-Za-z][A-Za-z0-9.+-]*$/.test(clean)) return null;
  if (WORD_ONLY.has(clean)) return clean;
  if (!/[0-9]/.test(clean)) return null;
  return clean;
}

function identifiersExplained(markdown) {
  const ids = new Set();
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('### ')) continue;
    const heading = line.slice(4).trim();
    for (const token of heading.split(/[\s,]+/)) {
      const id = isIdentifier(token);
      if (id) ids.add(id);
    }
  }
  return ids;
}

const obligations = read('obligations.md');
const skill = read('SKILL.md');
const compatibility = read('compatibility.md');

test('every licence explained in obligations.md is reachable from SKILL.md', () => {
  const ids = identifiersExplained(obligations);
  assert.ok(ids.size >= 10, `expected at least 10 identifiers, found ${ids.size}`);
  const missing = [...ids].filter((id) => !skill.includes(id));
  assert.deepEqual(missing, [], `SKILL.md never names: ${missing.join(', ')}`);
});

test('every licence used in compatibility.md is explained in obligations.md', () => {
  const explained = identifiersExplained(obligations);
  const used = new Set();
  for (const line of compatibility.split('\n')) {
    if (!line.startsWith('|')) continue;
    for (const cell of line.split('|')) {
      // Only the first cell of a table names the pair or the single licence
      // being combined; the other cells are prose about the result.
      const id = isIdentifier(cell.trim().split(/\s+/)[0] ?? '');
      if (id) used.add(id);
      for (const token of cell.trim().split(/\s+/)) {
        const inner = isIdentifier(token);
        if (inner && /^[A-Z][a-z]?-/.test(inner)) used.add(inner);
      }
    }
  }
  assert.ok(used.size >= 6, `expected several identifiers, found ${[...used].join(', ')}`);
  const unknown = [...used].filter((id) => !explained.has(id) && id !== 'UNLICENSED');
  assert.deepEqual(unknown, [], `not explained anywhere: ${unknown.join(', ')}`);
});

test('every worked example answers with an explained identifier', () => {
  const explained = identifiersExplained(obligations);
  const sections = skill.split('\n### ').slice(1);
  const examples = sections.filter((section) => section.includes('Use mode:'));
  assert.ok(examples.length >= 5, `expected at least 5 worked examples, found ${examples.length}`);
  for (const section of examples) {
    const title = section.split('\n')[0];
    const mentioned = [...explained].filter((id) => section.includes(id));
    assert.ok(
      mentioned.length > 0,
      `worked example "${title}" does not name a licence explained in obligations.md`
    );
  }
});

test('the trigger table keeps its use modes and licence families', () => {
  const start = skill.indexOf('## Trigger table');
  assert.notEqual(start, -1, 'SKILL.md has no trigger table');
  const table = skill.slice(start, skill.indexOf('\n## ', start + 1));
  for (const mode of [
    'Internal use',
    'Modified, still internal',
    'Network service',
    'Distributed binary',
    'Distributed source drop',
  ]) {
    assert.ok(table.includes(mode), `trigger table lost the row: ${mode}`);
  }
  for (const family of ['Permissive', 'Weak copyleft', 'Strong copyleft', 'Network copyleft']) {
    assert.ok(table.includes(family), `trigger table lost the column: ${family}`);
  }
});

test('the report template asks for the identifier and the use mode', () => {
  const start = skill.indexOf('## Reporting template');
  assert.notEqual(start, -1, 'SKILL.md has no reporting template');
  const template = skill.slice(start, skill.indexOf('\n## ', start + 1));
  for (const field of ['identifier:', 'use mode:', 'triggered:', 'not triggered:']) {
    assert.ok(template.includes(field), `reporting template lost: ${field}`);
  }
});

test('the not-legal-advice warning is present in the pack it applies to', () => {
  assert.ok(/not legal advice/i.test(skill), 'SKILL.md lost the advice warning');
  assert.ok(
    /A receipt proves the pack was used/.test(skill),
    'SKILL.md lost the note that a receipt is not a legal opinion'
  );
});
