import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseAddArgs,
  parseInfoArgs,
  parseLoginArgs,
  parsePublishArgs,
  parseSearchArgs,
  parseYankArgs,
} from '../bin/registry/commands.mjs';

test('registry CLI argument parsers reject duplicate flags, whitespace-only values, and unknown single-dash flags', () => {
  assert.throws(
    () =>
      parsePublishArgs([
        'pack.knolo',
        '--slug',
        'a',
        '--slug',
        'b',
        '--version',
        '1.0.0',
        '--license',
        'MIT',
      ]),
    /Duplicate flag for publish: --slug/
  );
  assert.throws(
    () =>
      parsePublishArgs([
        'pack.knolo',
        '--slug',
        'a',
        '--version',
        '1.0.0',
        '--license',
        'MIT',
        '--category',
        '   ',
      ]),
    /Missing value for --category/
  );
  assert.throws(
    () =>
      parsePublishArgs([
        'pack.knolo',
        '--slug',
        'a',
        '--version',
        '1.0.0',
        '--license',
        'MIT',
        '-x',
      ]),
    /Unknown flag for publish: -x/
  );

  assert.throws(
    () =>
      parseYankArgs([
        'acme/docs@1.0.0',
        '--registry',
        'https://a.example',
        '--registry',
        'https://b.example',
      ]),
    /Duplicate flag for yank: --registry/
  );
  assert.throws(
    () => parseYankArgs(['acme/docs@1.0.0', '--registry', '   ']),
    /Missing value for --registry/
  );
  assert.throws(
    () => parseYankArgs(['acme/docs@1.0.0', '-z']),
    /Unknown flag for yank: -z/
  );

  assert.throws(
    () => parseAddArgs(['acme/docs@1.0.0', '--out', 'a', '--out', 'b']),
    /Duplicate flag for add: --out/
  );
  assert.throws(
    () => parseAddArgs(['acme/docs@1.0.0', '--out', '  ']),
    /Missing value for --out/
  );
  assert.throws(
    () => parseAddArgs(['acme/docs@1.0.0', '-q']),
    /Unknown flag for add: -q/
  );

  assert.throws(
    () => parseLoginArgs(['--token', 'kno_a', '--token', 'kno_b']),
    /Duplicate flag for login: --token/
  );
  assert.throws(
    () => parseLoginArgs(['--registry', '   ']),
    /Missing value for --registry/
  );
  assert.throws(() => parseLoginArgs(['-t']), /Unknown flag for login: -t/);

  assert.throws(
    () => parseSearchArgs(['refund', '--format', 'V5', '--format', 'V4']),
    /Duplicate flag for search: --format/
  );
  assert.throws(
    () => parseSearchArgs(['refund', '--license', '   ']),
    /Missing value for --license/
  );
  assert.throws(
    () => parseSearchArgs(['refund', '-x']),
    /Unknown flag for search: -x/
  );

  assert.throws(
    () =>
      parseInfoArgs([
        'acme/docs',
        '--registry',
        'https://a.example',
        '--registry',
        'https://b.example',
      ]),
    /Duplicate flag for info: --registry/
  );
  assert.throws(
    () => parseInfoArgs(['acme/docs', '--registry', '   ']),
    /Missing value for --registry/
  );
  assert.throws(
    () => parseInfoArgs(['acme/docs', '-v']),
    /Unknown flag for info: -v/
  );
});
