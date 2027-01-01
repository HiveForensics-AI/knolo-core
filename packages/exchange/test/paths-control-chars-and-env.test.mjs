import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contentCachePath,
  endpointPath,
  knoloHome,
} from '../dist/paths.js';

const HEX64 = 'a'.repeat(64);

test('exchange path helpers reject control chars, interior tabs, and lone surrogates while keeping outer whitespace trim', () => {
  for (const bad of [
    '/tmp/home\n/evil',
    '/tmp/home\r\n/evil',
    '/tmp/home\x1f/evil',
    '/tmp/home\t/evil',
    '/tmp/\uD800',
    '/tmp/\uDC00',
  ]) {
    assert.throws(() => contentCachePath(bad, HEX64), /Malformed V5 exchange home directory/);
    assert.throws(() => endpointPath(bad), /Malformed V5 exchange store directory/);
    assert.throws(() => knoloHome({ KNOLO_HOME: bad }, '/tmp/home'), /Malformed V5 exchange KNOLO_HOME/);
  }

  // Blank with disallowed control character still fails closed.
  assert.throws(() => knoloHome({ KNOLO_HOME: '\n' }, '/tmp/home'), /Malformed V5 exchange KNOLO_HOME/);
});

test('knoloHome rejects non-string own KNOLO_HOME and malformed or built-in env objects', () => {
  for (const badEnv of [
    null,
    'bad',
    42,
    Object.assign([], { KNOLO_HOME: '/tmp/evil' }),
    Object.assign(new Date(), { KNOLO_HOME: '/tmp/evil' }),
    Object.assign(new Map(), { KNOLO_HOME: '/tmp/evil' }),
  ]) {
    assert.throws(() => knoloHome(badEnv, '/tmp/home'), /Malformed V5 exchange env/);
  }

  for (const badVal of [123, null, {}, []]) {
    assert.throws(
      () => knoloHome({ KNOLO_HOME: badVal }, '/tmp/home'),
      /Malformed V5 exchange KNOLO_HOME/
    );
  }

  // Default process.env and explicit undefined KNOLO_HOME continue to work.
  assert.equal(typeof knoloHome(), 'string');
  assert.ok(knoloHome({ KNOLO_HOME: undefined }, '/tmp/home').endsWith('.knolo'));
});
