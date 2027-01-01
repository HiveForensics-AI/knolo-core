import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';

import { httpsJson } from '../dist/http.js';

function reparent(obj, proto, extra) {
  Object.setPrototypeOf(obj, proto);
  Object.assign(obj, extra);
  return obj;
}

test('httpsJson rejects prototype-stripped and cross-realm exotic built-ins as options or headers', async () => {
  const optCandidates = [
    reparent(new Date(), Object.prototype, { method: 'GET' }),
    reparent(new Map(), null, { method: 'GET' }),
    reparent(new WeakRef({}), Object.prototype, { method: 'GET' }),
    reparent(new FinalizationRegistry(() => {}), null, { method: 'GET' }),
    reparent(vm.runInNewContext('new Date()'), Object.prototype, {
      method: 'GET',
    }),
  ];
  for (const opts of optCandidates) {
    await assert.rejects(
      () => httpsJson('https://example.com/api', opts),
      /V5 exchange request options must be an object/i
    );
  }
  const hdrCandidates = [
    reparent(new Date(), Object.prototype, { accept: 'application/json' }),
    reparent(new WeakRef({}), null, { accept: 'application/json' }),
  ];
  for (const headers of hdrCandidates) {
    await assert.rejects(
      () => httpsJson('https://example.com/api', { method: 'GET', headers }),
      /V5 exchange request headers must be an object/i
    );
  }
});
