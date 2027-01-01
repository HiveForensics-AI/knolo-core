import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { callerFrom, failure, success } from '../dist/tool-response.js';

test('callerFrom handles non-function/throwing getClientVersion, inherited name, control chars, lone surrogates, and post-slice trailing spaces', () => {
  assert.deepEqual(callerFrom({ server: { getClientVersion: 'bad' } }, 'mcp'), {
    agentId: 'mcp',
  });
  assert.deepEqual(
    callerFrom(
      {
        server: {
          getClientVersion() {
            throw new Error('boom');
          },
        },
      },
      'mcp'
    ),
    { agentId: 'mcp' }
  );
  assert.deepEqual(
    callerFrom(
      {
        server: {
          getClientVersion: () => Object.create({ name: 'spoofed' }),
        },
      },
      'mcp'
    ),
    { agentId: 'mcp' }
  );

  for (const badSession of ['foo\r\nbar', 'foo\0bar', 'foo\uD800bar']) {
    assert.deepEqual(callerFrom({}, 'mcp', badSession), { agentId: 'mcp' });
  }

  const padded = `${'a'.repeat(250)}      tail`;
  const caller = callerFrom({}, 'mcp', padded);
  assert.equal(caller.sessionId, 'a'.repeat(250));
});

test('success rejects non-object values and returns matching text and structured content', () => {
  for (const bad of [undefined, null, [1, 2], 'text', 42]) {
    assert.throws(() => success(bad), TypeError);
  }
  assert.deepEqual(success({ ok: true }), {
    content: [{ type: 'text', text: '{"ok":true}' }],
    structuredContent: { ok: true },
  });
});

test('failure includes only the plugin code in metadata and preserves the error text', () => {
  const error = new KnoloPluginError('QUERY_INVALID', 'Invalid query: empty.');
  assert.deepEqual(failure(error), {
    isError: true,
    _meta: { 'io.github.HiveForensics-AI/knolo.errorCode': 'QUERY_INVALID' },
    content: [{ type: 'text', text: 'QUERY_INVALID: Invalid query: empty.' }],
  });
});

test('failure uses the same safe fallback in metadata and text for unknown or malformed errors', () => {
  const mutated = new KnoloPluginError('IMAGE_INVALID', 'bad');
  mutated.code = Symbol('bad');
  for (const error of [mutated, new Error('unexpected details')]) {
    assert.deepEqual(failure(error), {
      isError: true,
      _meta: {
        'io.github.HiveForensics-AI/knolo.errorCode': 'IMAGE_UNAVAILABLE',
      },
      content: [
        { type: 'text', text: 'IMAGE_UNAVAILABLE: Knolo request failed.' },
      ],
    });
  }
});
