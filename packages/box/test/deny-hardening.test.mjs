import assert from 'node:assert/strict';
import test from 'node:test';
import { isDeniedInitPath, isDeniedPath } from '../dist/deny.js';

test('isDeniedPath and isDeniedInitPath deny blank, control-char, and lone-surrogate paths', () => {
  for (const bad of ['', '   ', 'skills/foo\nbar.md', 'skills/foo\r.md', 'skills/foo\x7f.md', 'skills/\ud800.md', null, undefined]) {
    assert.equal(isDeniedPath(bad), true);
    assert.equal(isDeniedInitPath(bad), true);
  }
  assert.equal(isDeniedPath('skills/my-skill/SKILL.md'), false);
  assert.equal(isDeniedInitPath('skills/my-skill/SKILL.md'), false);
  assert.equal(isDeniedInitPath('skills/secrets/token.md'), true);
});
