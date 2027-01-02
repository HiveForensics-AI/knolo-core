import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPack, mountPack, query } from '../dist/index.js';
import { normalize, parsePhrases, tokenize } from '../dist/tokenize.js';

test('tokenize module validates string inputs and skips whitespace-only quoted phrases', () => {
  for (const bad of [null, undefined, 123, {}, []]) {
    assert.throws(() => normalize(bad), TypeError);
    assert.throws(() => tokenize(bad), TypeError);
    assert.throws(() => parsePhrases(bad), TypeError);
  }

  // Whitespace-only quotes previously emitted [[""]]
  assert.deepEqual(parsePhrases('"   "'), []);
  assert.deepEqual(parsePhrases('"hello   world" "   " "foo"'), [
    ['hello', 'world'],
    ['foo'],
  ]);
  assert.equal(normalize('Café!'), 'cafe ');
});

test('low-high quotation marks enclose a phrase like the other double quotes', async () => {
  const phrases = [
    ['Basis', 'Rate'],
    ['maximale', 'Rate'],
  ];
  for (const question of [
    '"Basis Rate" und "maximale Rate"',
    '“Basis Rate” und “maximale Rate”',
    '„Basis Rate“ und „maximale Rate“', // German, Czech
    '„Basis Rate” und „maximale Rate”', // Polish, Hungarian
    '„Basis Rate" und „maximale Rate"', // closed with a straight quote
  ]) {
    assert.deepEqual(parsePhrases(question), phrases, question);
  }

  const pack = await mountPack({
    src: await buildPack([
      { id: 'vertrag', text: 'Es gilt die Basis Rate oder die maximale Rate.' },
      { id: 'glossar', text: 'Rate: Betrag auf Basis der maximale Laufzeit.' },
    ]),
  });
  const sources = (question) => query(pack, question).map((hit) => hit.source);
  // The words between two phrases were taken for a required phrase, so a
  // question with two of them found nothing.
  assert.deepEqual(sources('„Basis Rate“ und „maximale Rate“'), ['vertrag']);
  assert.deepEqual(sources('„maximale Rate“'), ['vertrag']);
});
