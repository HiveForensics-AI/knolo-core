import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { buildPack, mountPack, query } from '../dist/index.js';

const options = { queryExpansion: { enabled: false } };

async function mount(docs) {
  const src = await buildPack(docs, { format: 4, graph: { enabled: false } });
  return mountPack({ src });
}

test('V4 reads the text of every chunk once, not once per query', () => {
  const url = new URL('../dist/index.js', import.meta.url).href;
  // The wrap needs a child process: this one keeps its built-ins.
  const script = `
    const { buildPack, mountPack, query } = await import(${JSON.stringify(url)});
    const options = ${JSON.stringify(options)};
    ${mount}
    const docs = Array.from({ length: 200 }, (_, i) => ({
      id: 'doc-' + i,
      heading: 'Topic' + i,
      text: 'Shared words and item' + i,
    }));
    const pack = await mount(docs);
    query(pack, 'item1', options);

    const { normalize } = String.prototype;
    let calls = 0;
    String.prototype.normalize = function (...args) {
      calls += 1;
      return Reflect.apply(normalize, this, args);
    };
    const [body] = query(pack, 'item7', options);
    const [field] = query(pack, 'topic9', options);
    const sources = [body.source, field.source];
    console.log(JSON.stringify({ sources, calls }));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', script],
    { encoding: 'utf8' }
  );
  assert.equal(child.status, 0, child.stderr);
  const { sources, calls } = JSON.parse(child.stdout);
  assert.deepEqual(sources, ['doc-7', 'doc-9']);
  // Each query matches one chunk, so neither may read all 200 of them.
  assert.ok(calls < 200, `${calls} texts normalized`);
});

test('V4 sees a chunk that changes after the first query', async () => {
  const pack = await mount([
    { id: 'guide', heading: 'Setup', text: 'Install the app' },
    { id: 'menu', heading: 'Lunch', text: 'Daily specials' },
  ]);
  const sources = (q) => query(pack, q, options).map((hit) => hit.source);
  assert.deepEqual(sources('dinner'), []);

  pack.chunks[1].fieldedText = 'Dinner Daily specials';
  assert.deepEqual(sources('dinner'), ['menu']);
  assert.deepEqual(sources('lunch'), []);

  pack.chunks = [pack.chunks[0]];
  assert.deepEqual(sources('dinner'), []);
});
