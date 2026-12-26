import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createKnowledgeImageV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '../dist/index.js';

test('textQuery stops probing when inclusion is decided', () => {
  // Distinguish the normalized full text from the title and body.
  const text = 'billing '.repeat(64).trim() + '\nnotes';
  const full = text.replace('\n', ' ');
  const image = createKnowledgeImageV5({
    objects: [
      { kind: 'chunk', bytes: new TextEncoder().encode(text), meta: {} },
    ],
  });

  function run(mode, words, hits, maxProbes, rank = 'id') {
    const terms = words.map((text) => ({ text, phrase: false }));
    const plan = {
      ...parseKnowledgeQueryV5('FROM chunk'),
      textQuery: { mode, rank, terms },
    };
    let probes = 0;
    const { indexOf } = String.prototype;
    let result;
    try {
      String.prototype.indexOf = function (...args) {
        if (this === full) probes++;
        return Reflect.apply(indexOf, this, args);
      };
      result = queryKnowledgeImageV5(image, plan);
    } finally {
      String.prototype.indexOf = indexOf;
    }
    assert.equal(result.hits.length, hits);
    assert.ok(
      probes > 0 && probes <= maxProbes,
      `${mode} ${words}: ${probes} probes`
    );
  }

  run('all', ['missing', 'billing'], 0, 1);
  run('all', ['billing', 'missing'], 0, 2);
  run('any', ['billing', 'missing'], 1, 1);
  run('partial', ['billing', 'missing'], 1, 1);
  // Ranking can check the full text once more to count matched terms.
  run('all', ['billing'], 1, 2, 'relevance');
});

test('partial and any still rank all terms and all whole-word occurrences', () => {
  const image = createKnowledgeImageV5({
    objects: [
      'billing billing billing',
      'billing refund',
      'rebilling billings 💳billing',
      'note\nbilling',
      'note\nbilling billing',
      'rebilling billings',
      'refund refund refund refund',
      'a-a-a',
      'a-a\na-a',
    ].map((text, row) => ({
      kind: 'chunk',
      bytes: new TextEncoder().encode(text),
      meta: { row: String(row) },
    })),
  });
  // Repeated terms count. A later term alone still qualifies.
  // Both occurrences in a-a-a count towards the title score.
  const ids = ['1', '0', '2', '4', '3', '6', '7', '8'].map(
    (row) => image.objects.find((object) => object.meta.row === row).id
  );
  const terms = ['billing', 'billing', 'refund', 'a-a'].map((text) => ({
    text,
    phrase: false,
  }));
  for (const mode of ['partial', 'any']) {
    const result = queryKnowledgeImageV5(image, {
      ...parseKnowledgeQueryV5('FROM chunk'),
      textQuery: { mode, rank: 'relevance', terms },
    });
    assert.deepEqual(
      result.hits.map((hit) => hit.objectId),
      ids
    );
    verifyKnowledgeQueryResultV5(image, result);
  }
});
