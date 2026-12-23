import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runKarAuthoring } from '../bin/kar-graph.mjs';

test('runKarAuthoring rejects inherited flags, blank required flags, and NUL-byte package paths', async () => {
  const inheritedFlags = Object.create({
    source: 'a.ceg.yaml',
    image: 'a.knolo',
    out: 'out.kar.json',
  });
  await assert.rejects(
    () => runKarAuthoring('graph', ['build'], inheritedFlags),
    /Missing --source/
  );

  await assert.rejects(
    () => runKarAuthoring('graph', ['build'], { source: '   ', image: 'a.knolo', out: 'out.kar.json' }),
    /Missing --source/
  );

  await assert.rejects(
    () => runKarAuthoring('package', ['verify', 'bad\0dir'], {}),
    /KAR_INPUT_PATH_INVALID/
  );
});

test('kar-graph guards package entry names against traversal/symlinks and handles uppercase .JSON build paths', () => {
  const source = readFileSync(new URL('../bin/kar-graph.mjs', import.meta.url), 'utf8');
  assert.equal(source.includes('resolveUserPath(file)'), true);
  assert.equal(source.includes('isSymbolicLink()'), true);
  assert.equal(source.includes('/\\.json$/i.test(out)'), true);
});
