import assert from 'node:assert/strict';
import test from 'node:test';
import { runKarCli } from '../bin/kar.mjs';

test('runKarCli rejects extra positional arguments and cross-subcommand flags', async () => {
  await assert.rejects(
    () => runKarCli(['evaluate', 'stray', '--image', 'a', '--graph', 'b', '--plan', 'c', '--query', 'q']),
    /Unexpected kar evaluate argument "stray"/
  );
  await assert.rejects(
    () => runKarCli(['evaluate', '--image', 'a', '--graph', 'b', '--plan', 'c', '--query', 'q', '--out', 'x']),
    /Unknown kar option "--out" for evaluate/
  );
  await assert.rejects(
    () => runKarCli(['verify', '--image', 'a', '--graph', 'b', '--plan', 'c', '--query', 'q', '--result', 'r', '--auto']),
    /Unknown kar option "--auto" for verify/
  );
  await assert.rejects(
    () => runKarCli(['demo', 'stray']),
    /Unexpected kar demo argument "stray"/
  );
  await assert.rejects(
    () => runKarCli(['conformance', '--out', 'x']),
    /Unknown kar option "--out" for conformance/
  );
  await assert.rejects(
    () => runKarCli(['dossier', 'verify', 'dir1', 'dir2']),
    /Unexpected kar dossier verify argument "dir2"/
  );
  await assert.rejects(
    () => runKarCli(['dossier', 'verify', 'dir1', '--out', 'x']),
    /Unknown kar option "--out" for dossier verify/
  );
  await assert.rejects(
    () => runKarCli(['coverage', 'verify', 'dir1', 'dir2']),
    /Unexpected kar coverage verify argument "dir2"/
  );
  await assert.rejects(
    () => runKarCli(['coverage', 'verify', 'dir1', '--out', 'x']),
    /Unknown kar option "--out" for coverage verify/
  );
  // Unknown options fail in the common parser before subcommand validation.
  await assert.rejects(
    () => runKarCli(['evaluate', '--image', 'a', '--graph', 'b', '--plan', 'c', '--query', 'q', '--__proto__', 'x']),
    { message: /^Unknown kar option "--__proto__"\.\nUsage: knolo kar / }
  );
});
