import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runResearchCli } from '../bin/research.mjs';

test('runResearchCli rejects duplicate single-value flags, blank values, and unknown short flags', async () => {
  await assert.rejects(
    () =>
      runResearchCli([
        'package',
        '--question',
        'first',
        '--question',
        'second',
        '--agent',
        'a1',
        '--out',
        'out.knolo',
        '--source',
        'a.txt',
      ]),
    /Duplicate option --question/
  );

  await assert.rejects(
    () =>
      runResearchCli([
        'package',
        '--question',
        '   ',
        '--agent',
        'a1',
        '--out',
        'out.knolo',
        '--source',
        'a.txt',
      ]),
    /Missing value for --question/
  );

  await assert.rejects(
    () => runResearchCli(['verify', '-x']),
    /Unknown option -x/
  );

  await assert.rejects(
    () => runResearchCli(['verify', 'pack.knolo', '--cited', '   ']),
    /Missing value for --cited/
  );
});

test('research.mjs inspects outputs via lstatSync before wx writes and does not unlink pre-existing paths on error', () => {
  const source = readFileSync(
    new URL('../bin/research.mjs', import.meta.url),
    'utf8'
  );
  assert.equal(
    source.includes('lstatSync(resolved, { throwIfNoEntry: false })'),
    true
  );
  assert.equal(source.includes('unlinkSync'), false);
});

test('runResearchCli rejects revoked Proxy, huge sparse array in O(1), NUL bytes, and 0->-0 mutating length', async () => {
  const { proxy: revoked, revoke } = Proxy.revocable(['verify'], {});
  revoke();
  await assert.rejects(() => runResearchCli(revoked), /array of strings/);

  const hugeSparse = new Array(10_000_000);
  const t0 = performance.now();
  await assert.rejects(() => runResearchCli(hugeSparse), /must be strings/);
  assert.ok(performance.now() - t0 < 200);

  await assert.rejects(
    () => runResearchCli(['verify', 'bad\0.knolo']),
    /NUL bytes/
  );

  let lenReads = 0;
  const mutZero = new Proxy([], {
    get(target, prop, receiver) {
      if (prop === 'length') {
        lenReads += 1;
        return lenReads === 1 ? 0 : -0;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
  await assert.rejects(
    () => runResearchCli(mutZero),
    /must not mutate during parsing/
  );
});
