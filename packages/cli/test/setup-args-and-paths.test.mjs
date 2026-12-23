import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { resolveGrokHome, runKnoloSetup } from '../bin/setup.mjs';

test('runKnoloSetup rejects whitespace flag values and stray arguments with --help', async () => {
  await assert.rejects(
    () => runKnoloSetup(['--agent', '   ']),
    /Missing value for --agent/
  );
  await assert.rejects(
    () => runKnoloSetup(['--root', '']),
    /Missing value for --root/
  );
  await assert.rejects(
    () => runKnoloSetup(['--registry', '   ']),
    /Missing value for --registry/
  );
  await assert.rejects(
    () => runKnoloSetup(['--help', '--bogus']),
    /Unknown argument for setup: --bogus/
  );
  await assert.rejects(
    () => runKnoloSetup(['--help', 'extra']),
    /Unknown argument for setup: extra/
  );
});

test('resolveGrokHome expands Windows backslash tilde paths and resolves bare tilde', () => {
  const home = path.resolve('custom-home');
  assert.equal(resolveGrokHome({ GROK_HOME: '~' }, 'relative-home'), path.resolve('relative-home'));
  assert.equal(
    resolveGrokHome({ GROK_HOME: '~\\.grok-alt' }, home),
    path.resolve(path.join(home, '.grok-alt'))
  );
});
