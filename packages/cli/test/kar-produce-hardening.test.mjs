import assert from 'node:assert/strict';
import test from 'node:test';
import { runKarProduce } from '../bin/kar-produce.mjs';

test('runKarProduce rejects inherited/whitespace flag values and unprintable subcommands cleanly', async () => {
  const inheritedFlags = Object.create({ image: 'inherited.knolo', domain: 'd', out: 'o.json' });
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], inheritedFlags),
    /Missing --image/
  );
  await assert.rejects(
    () => runKarProduce('produce', ['rules'], { image: '   ', domain: 'd', out: 'o.json' }),
    /Missing --image/
  );
  await assert.rejects(
    () => runKarProduce('produce', [Object.create(null)], {}),
    /Unknown kar produce command "\[unprintable\]"/
  );
});
