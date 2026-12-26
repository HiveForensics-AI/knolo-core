import assert from 'node:assert/strict';
import test from 'node:test';
import { runKarCli } from '../bin/kar.mjs';

test('runKarCli rejects blank required flags cleanly', async () => {
  await assert.rejects(
    () => runKarCli(['evaluate', '--image', '   ', '--graph', 'g.json', '--plan', 'p.json', '--query', 'q']),
    /Missing --image/
  );
  await assert.rejects(
    () => runKarCli(['unknown-subcommand']),
    /Unknown kar command/
  );
});
