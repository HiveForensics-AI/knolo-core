import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeniedInitPath, isDeniedPath, isInsideRoot } from '../dist/deny.js';

test('deny path helpers fail closed on ASCII control characters and drive-prefixed ADS streams', () => {
  assert.equal(isDeniedPath('docs/notes\n.md'), true);
  assert.equal(isDeniedPath('docs/notes\r.md'), true);
  assert.equal(isDeniedPath('docs/notes\x7f.md'), true);
  assert.equal(isDeniedInitPath('docs/notes\t.md'), true);
  assert.equal(isDeniedPath('c:auth.json:$DATA'), true);
  assert.equal(isDeniedInitPath('c:secrets:$DATA'), true);
  assert.equal(isInsideRoot('/srv/docs', '/srv/docs/a\nb.md'), false);
  assert.equal(isInsideRoot('/srv/docs\r', '/srv/docs/a.md'), false);
});
