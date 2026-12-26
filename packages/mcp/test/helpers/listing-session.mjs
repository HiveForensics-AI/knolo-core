import { EventEmitter } from 'node:events';
import { createInterface } from 'node:readline';

// Install all listeners before the first request. A launcher can fail while
// the test is waiting for initialize, well before its finally block runs.
export function listingSession(child) {
  const changes = new EventEmitter();
  const replies = new Map();
  let failure;
  function fail(error) {
    failure ??= error;
    changes.emit('change');
  }

  // 'close' follows the last stdout bytes, even if the process exited first.
  const closed = new Promise((resolve) => {
    child.once('close', (code, signal) => {
      fail(new Error(`MCP host closed (${signal ?? 'exit ' + code})`));
      resolve();
    });
  });
  child.once('error', fail);
  child.stdin.on('error', fail);
  child.stdout.on('error', fail);
  child.stderr.resume();
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  lines.on('error', fail);
  lines.on('line', (line) => {
    if (!line.trim()) return;
    try {
      const message = JSON.parse(line);
      if (message?.id == null || replies.has(message.id)) return;
      replies.set(message.id, message);
      changes.emit('change');
    } catch {
      fail(new Error('Invalid JSON line from MCP host'));
    }
  });

  function reply(id, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      function check() {
        if (!replies.has(id) && !failure) return;
        clearTimeout(timer);
        changes.off('change', check);
        if (replies.has(id)) resolve(replies.get(id));
        else reject(failure);
      }
      const timer = setTimeout(() => {
        changes.off('change', check);
        reject(new Error(`timed out waiting for MCP response ${id}`));
      }, timeoutMs);
      changes.on('change', check);
      check();
    });
  }

  return {
    send(message) {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    },
    reply,
    async stop() {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 1000);
      try {
        await closed;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
