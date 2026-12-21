import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClaimGraph } from '../dist/index.js';

function definitions(text) {
  const graph = buildClaimGraph([{ id: 'guide', text }]);
  const labels = new Map(graph.nodes.map(({ id, label }) => [id, label]));
  return new Map(
    graph.edges
      .filter((edge) => edge.p === 'defined_as')
      .map((edge) => [labels.get(edge.from), labels.get(edge.to)])
  );
}

test('heading definitions keep the first sentence across line endings', () => {
  const text =
    '# Start\r\n\r\n  Open v2.1 now! Ignore this.\r\n' +
    '## Check\nReady?\tProceed.\n' +
    '### Finish\nSave changes without punctuation';
  assert.deepEqual(
    definitions(text),
    new Map([
      ['start', 'open v2 1 now'],
      ['check', 'ready'],
      ['finish', 'save changes without punctuation'],
    ])
  );
  assert.equal(definitions('# Empty\n \n').size, 0);
});

test('the 240-unit cutoff follows CRLF folding and precedes label whitespace folding', () => {
  const lineBreaks = 'lead' + '\r\n'.repeat(235) + 'z';
  const spaces = 'lead' + ' '.repeat(236);
  assert.equal(
    definitions('# Cut\n' + lineBreaks + 'extra').get('cut'),
    'lead z'
  );
  assert.equal(definitions('# Cut\n' + spaces + 'extra').get('cut'), 'lead');
});

test('each heading in a long reference keeps its own definition', () => {
  const sections = Array.from(
    { length: 400 },
    (_, i) => '# Action ' + i + '\nChoose item ' + i + '. Press return.'
  );
  const found = definitions(sections.join('\n\n'));
  assert.equal(found.size, sections.length);
  for (let i = 0; i < sections.length; i++) {
    assert.equal(found.get('action ' + i), 'choose item ' + i);
  }
});
