import assert from 'node:assert/strict';
import test from 'node:test';

import { httpsJson } from '../dist/http.js';

test('httpsJson reports a URL that cannot be parsed with the exchange message', async () => {
  for (const url of ['x', 'https://[::1', 'https://%']) {
    await assert.rejects(
      httpsJson(url, { method: 'GET' }),
      /V5 exchange URL must be a valid https URL\./,
      url
    );
  }
});
