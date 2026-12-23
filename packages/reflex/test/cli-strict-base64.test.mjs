import test from 'node:test';
import assert from 'node:assert/strict';

function isValidBase64(value) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value) ||
    (value.endsWith('=') && value.length % 4 !== 0)
  ) return false;
  const stripped = value.replace(/=+$/, '');
  if (stripped.length % 4 === 1) return false;
  const decoded = Buffer.from(value, 'base64');
  return decoded.toString('base64').replace(/=+$/, '') === stripped;
}

test('strict base64 accepts padded and unpadded valid input and rejects malformed input', () => {
  assert.equal(isValidBase64('YQ=='), true);
  assert.equal(isValidBase64('YQ'), true);
  assert.equal(isValidBase64('YWJj'), true);
  assert.equal(isValidBase64('YQ='), false);
  assert.equal(isValidBase64('YQ==='), false);
  assert.equal(isValidBase64('YR'), false);
  assert.equal(isValidBase64('A'), false);
  assert.equal(isValidBase64('YQ =='), false);
});
