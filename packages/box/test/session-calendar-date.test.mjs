import assert from 'node:assert/strict';
import test from 'node:test';
import { selectNewestSessions } from '../dist/index.js';

test('selectNewestSessions rejects impossible calendar dates, accepts leap day', () => {
  const sessions = [
    { path: 'bad', updatedAt: '2026-02-30T00:00:00Z' },
    { path: 'leap', updatedAt: '2024-02-29T00:00:00Z' },
    { path: 'old', updatedAt: '2023-01-01T00:00:00Z' },
  ];
  const selected = selectNewestSessions(sessions, 2).map((s) => s.path);
  assert.deepEqual(selected, ['leap', 'old']);
  assert.equal(selectNewestSessions(sessions, 3)[2].path, 'bad');
});
