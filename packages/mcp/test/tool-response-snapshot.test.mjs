import assert from 'node:assert/strict';
import test from 'node:test';
import { KnoloPluginError } from '@knolo/tools';
import { callerFrom, failure, success } from '../dist/tool-response.js';

test('success rejects objects whose toJSON produces non-object JSON and snapshots structuredContent', () => {
  for (const bad of [
    new Date('2026-12-18T00:00:00Z'),
    { toJSON: () => [1, 2] },
    { toJSON: () => 'plain-string' },
    { toJSON: () => 42 },
    { toJSON: () => null },
  ]) {
    assert.throws(() => success(bad), TypeError);
  }

  const mutable = {
    ok: true,
    nested: { count: 1 },
    toJSON() {
      return { ok: true, nested: { count: 1 }, serialized: true };
    },
  };
  const result = success(mutable);
  mutable.ok = false;
  mutable.nested.count = 99;
  assert.equal(
    result.content[0].text,
    '{"ok":true,"nested":{"count":1},"serialized":true}'
  );
  assert.deepEqual(result.structuredContent, {
    ok: true,
    nested: { count: 1 },
    serialized: true,
  });
});

test('failure snapshots KnoloPluginError fields once and rejects throwing or control-char codes', () => {
  const getterErr = new KnoloPluginError('IMAGE_INVALID', 'initial');
  let codeReads = 0;
  let messageReads = 0;
  Object.defineProperty(getterErr, 'code', {
    get() {
      codeReads += 1;
      return codeReads === 1 ? '  ACCESS_DENIED  ' : 'SPOOFED';
    },
  });
  Object.defineProperty(getterErr, 'message', {
    get() {
      messageReads += 1;
      return messageReads === 1 ? 'blocked' : 'spoofed';
    },
  });
  assert.equal(failure(getterErr).content[0].text, 'ACCESS_DENIED: blocked');
  assert.equal(codeReads, 1);
  assert.equal(messageReads, 1);

  const throwingErr = new KnoloPluginError('IMAGE_INVALID', 'bad');
  Object.defineProperty(throwingErr, 'code', {
    get() {
      throw new Error('getter exploded');
    },
  });
  assert.equal(
    failure(throwingErr).content[0].text,
    'IMAGE_UNAVAILABLE: Knolo request failed.'
  );

  for (const badCode of ['BAD\nCODE', 'BAD\0CODE', 'BAD\uD800CODE']) {
    const ctrlErr = new KnoloPluginError('IMAGE_INVALID', 'bad');
    ctrlErr.code = badCode;
    assert.equal(
      failure(ctrlErr).content[0].text,
      'IMAGE_UNAVAILABLE: Knolo request failed.'
    );
  }
});

test('callerFrom falls back cleanly when server, getClientVersion, or clientInfo.name getters throw', () => {
  const throwingServer = {};
  Object.defineProperty(throwingServer, 'server', {
    get() {
      throw new Error('server getter boom');
    },
  });
  assert.deepEqual(callerFrom(throwingServer, 'mcp'), { agentId: 'mcp' });

  const throwingMethod = { server: {} };
  Object.defineProperty(throwingMethod.server, 'getClientVersion', {
    get() {
      throw new Error('method getter boom');
    },
  });
  assert.deepEqual(callerFrom(throwingMethod, 'mcp'), { agentId: 'mcp' });

  const throwingName = {
    server: {
      getClientVersion() {
        const info = {};
        Object.defineProperty(info, 'name', {
          get() {
            throw new Error('name getter boom');
          },
        });
        return info;
      },
    },
  };
  assert.deepEqual(callerFrom(throwingName, 'mcp'), { agentId: 'mcp' });
});
