import { win32 } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

type Move = (from: string, to: string) => Promise<void>;

const sharingErrors = new Set(['EPERM', 'EACCES', 'EBUSY']);

// A handle outside this queue may still be closing. Only repeat the rename,
// with the same temporary file, and bound the wait for permanent failures.
async function replace(rename: Move, from: string, to: string): Promise<void> {
  for (const ms of [5, 15]) {
    try {
      return await rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (!code || !sharingErrors.has(code)) throw error;
      await delay(ms);
    }
  }
  return rename(from, to);
}

// Overlapping Windows renames onto one file can fail with EPERM even when
// each writer owns a distinct temporary file. Queue only that final step.
export function serializeWindowsRenames(rename: Move): Move {
  const tails = new Map<string, Promise<void>>();
  return async (from, to) => {
    // Normalize the queue key only. Pass the original paths to the filesystem.
    const key = win32.resolve(to).toLowerCase();
    const previous = tails.get(key);
    const move = () => replace(rename, from, to);
    // Each caller sees its own error. A failed predecessor still yields the turn.
    const current = previous ? previous.then(move, move) : move();
    tails.set(key, current);
    try {
      await current;
    } finally {
      if (tails.get(key) === current) tails.delete(key);
    }
  };
}
