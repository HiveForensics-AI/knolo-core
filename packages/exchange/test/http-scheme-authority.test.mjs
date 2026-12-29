import assert from 'node:assert/strict';
import test from 'node:test';
import { httpsJson } from '../dist/http.js';

test('httpsJson rejects malformed https schemes and backslash/at-sign authority bypasses', async () => {
  for (const badUrl of [
    'https:@peer.example/v1/offers',
    'https:/@peer.example/v1/offers',
    'https:\\\\@peer.example/v1/offers',
    'https:///peer.example/v1/offers',
    'https://\\peer.example/v1/offers',
    'https://peer.example\\@evil.example/v1/offers',
    'https://peer.example\\offers',
  ]) {
    await assert.rejects(
      () => httpsJson(badUrl, { method: 'GET' }),
      /must use https without embedded credentials/
    );
  }
});
