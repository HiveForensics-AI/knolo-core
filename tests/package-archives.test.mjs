import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkArchives } from '../scripts/check-package-archives.mjs';

const npmCli = 'C:\\Program Files\\nodejs\\npm-cli.js';
const pkg = { name: '@knolo/mastra', expected: ['dist/index.js'] };
const crate = {
  manifest: 'packages/core-rust/Cargo.toml',
  expected: ['src/lib.rs'],
};

function pack(name, files) {
  return JSON.stringify([{ name, files: files.map((path) => ({ path })) }]);
}

test('uses the running Node and the npm CLI without a shell, then checks Cargo', () => {
  const calls = [];
  checkArchives([pkg], [crate], {
    npmCli,
    run(file, args, options) {
      assert.ok(!options.shell);
      calls.push([file, args]);
      return file === 'cargo'
        ? 'Cargo.toml\r\nsrc\\lib.rs\r\n'
        : pack(pkg.name, pkg.expected);
    },
  });
  const [[node, args], cargo] = calls;
  assert.equal(node, process.execPath);
  assert.equal(args[0], npmCli);
  assert.deepEqual(args.slice(-5), [
    'pack',
    '--workspace',
    pkg.name,
    '--dry-run',
    '--json',
  ]);
  assert.deepEqual(cargo, [
    'cargo',
    [
      'package',
      '--manifest-path',
      crate.manifest,
      '--allow-dirty',
      '--no-verify',
      '--list',
    ],
  ]);
});

test('rejects a successful dry run that omits a required file or packs another workspace', () => {
  for (const [output, reason] of [
    [
      pack(pkg.name, ['other/dist/index.js']),
      /archive is missing dist\/index\.js/,
    ],
    [pack('other', pkg.expected), /Expected a single npm archive/],
    ['[]', /Expected a single npm archive/],
  ]) {
    assert.throws(
      () => checkArchives([pkg], [], { npmCli, run: () => output }),
      reason
    );
  }
});

test('checks the actual Cargo listing', () => {
  assert.throws(
    () => checkArchives([], [crate], { npmCli, run: () => 'Cargo.toml\n' }),
    /archive is missing src\/lib\.rs/
  );
});

test('a failed pack stops before any subsequent command', () => {
  let count = 0;
  assert.throws(
    () =>
      checkArchives([pkg, pkg], [crate], {
        npmCli,
        run() {
          count++;
          throw new Error('pack failed');
        },
      }),
    /pack failed/
  );
  assert.equal(count, 1);
});
