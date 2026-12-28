import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { failure } from '../dist/tool-response.js';

const FALLBACK = 'IMAGE_UNAVAILABLE: Knolo request failed.';

test('failure keeps genuine plugin errors', () => {
  const result = failure(new KnoloPluginError('NOT_FOUND', 'missing pack'));
  assert.equal(result.content[0].text, 'NOT_FOUND: missing pack');
});

test('failure rejects prototype-stripped plugin errors', () => {
  const stripped = Object.create(KnoloPluginError.prototype);
  Object.defineProperties(stripped, {
    code: { value: 'ACCESS_DENIED', enumerable: true },
    message: { value: 'forged', enumerable: true },
  });
  assert.equal(failure(stripped).content[0].text, FALLBACK);
});

test('failure rejects Proxy-wrapped plugin errors', () => {
  const genuine = new KnoloPluginError('ACCESS_DENIED', 'real');
  const proxied = new Proxy(genuine, {
    get: () => 'FORGED',
    getPrototypeOf: () => KnoloPluginError.prototype,
  });
  assert.equal(failure(proxied).content[0].text, FALLBACK);
});

test('failure snapshots code and message instead of re-reading accessors', () => {
  const genuine = new KnoloPluginError('NOT_FOUND', 'real');
  let codeReads = 0;
  Object.defineProperty(genuine, 'code', {
    get() {
      codeReads += 1;
      return codeReads === 1 ? 'NOT_FOUND' : 'ACCESS_DENIED';
    },
  });
  assert.equal(failure(genuine).content[0].text, FALLBACK);
});
