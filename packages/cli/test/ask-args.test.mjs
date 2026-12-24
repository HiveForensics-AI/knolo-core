import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAskArgs } from '../bin/registry/ask.mjs';

test('parseAskArgs rejects blank or whitespace-only flag values', () => {
  for (const args of [
    ['refunds', '--all', '--model', ''],
    ['refunds', '--all', '--model', '   '],
    ['refunds', '--all', '--hub', ''],
    ['refunds', '--all', '--registry', '  '],
    ['refunds', '--all', '--base-url', ''],
    ['refunds', '--all', '--limit', ''],
    ['refunds', '--category', '   '],
  ]) {
    assert.throws(() => parseAskArgs(args), /Missing value for --/);
  }
});

test('parseAskArgs rejects duplicate single-value flags including --hub and --registry', () => {
  for (const [args, pattern] of [
    [['refunds', '--all', '--model', 'a', '--model', 'b'], /Duplicate flag for ask: --model/],
    [['refunds', '--all', '--limit', '1', '--limit', '2'], /Duplicate flag for ask: --limit/],
    [['refunds', '--all', '--base-url', 'http://localhost:11434/v1', '--base-url', 'http://127.0.0.1:11434/v1'], /Duplicate flag for ask: --base-url/],
    [['refunds', '--all', '--hub', 'https://a.example', '--registry', 'https://b.example'], /Duplicate flag for ask: --registry/],
  ]) {
    assert.throws(() => parseAskArgs(args), pattern);
  }
});

test('parseAskArgs rejects unknown short flags instead of treating them as question text', () => {
  assert.throws(() => parseAskArgs(['refunds', '--all', '-x']), /Unknown flag for ask: -x/);
  const parsed = parseAskArgs(['why', '-', 'refund', '--category', 'business']);
  assert.equal(parsed.question, 'why - refund');
  assert.deepEqual(parsed.flags.categories, ['business']);
});
