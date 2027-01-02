import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { listingSession } from './helpers/listing-session.mjs';

test('an early exit fails the pending reply and a late stop completes', async () => {
  const child = spawn(process.execPath, ['-e', 'process.exit(23)']);
  const session = listingSession(child);
  const closed = once(child, 'close');
  try {
    await assert.rejects(session.reply(1), /exit 23/);
    await closed;
    await assert.rejects(session.reply(2), /exit 23/);
  } finally {
    await session.stop();
  }
});

test('a missing launcher fails without an exit event', async () => {
  const session = listingSession(spawn(`knolo-missing-${randomUUID()}`));
  try {
    await assert.rejects(session.reply(1), { code: 'ENOENT' });
  } finally {
    await session.stop();
  }
});

test('the final split response survives close and unrelated notifications', async () => {
  const child = spawn(process.execPath, [
    '-e',
    `process.stderr.write('d'.repeat(256 * 1024));
     process.stdout.write('{"method":"note"}\\n{"id":7,');
     setImmediate(() => process.stdout.end('"result":"done"}\\r\\n'));`,
  ]);
  const session = listingSession(child);
  try {
    await once(child, 'close');
    assert.deepEqual(await session.reply(7), { id: 7, result: 'done' });
    await assert.rejects(session.reply(8), /exit 0/);
  } finally {
    await session.stop();
  }
});

test('a live host still has a response deadline', async () => {
  const child = spawn(process.execPath, ['-e', 'process.stdin.resume()']);
  const session = listingSession(child);
  try {
    await assert.rejects(session.reply(42, 20), /timed out.*42/);
  } finally {
    await session.stop();
  }
});

test('a malformed line fails without echoing its data', async () => {
  const child = spawn(process.execPath, [
    '-e',
    'console.log("not a protocol message"); process.stdin.resume()',
  ]);
  const session = listingSession(child);
  try {
    await assert.rejects(session.reply(1), {
      message: 'Invalid JSON line from MCP host',
    });
  } finally {
    await session.stop();
  }
});
