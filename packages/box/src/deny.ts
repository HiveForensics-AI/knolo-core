import path from 'node:path';

const DENY_SEGMENTS = new Set([
  '.aws',
  '.git',
  '.gnupg',
  '.knolo',
  '.ssh',
  '__pycache__',
  'coverage',
  'credentials',
  'dist',
  'downloads',
  'logs',
  'node_modules',
]);

const DENY_BASENAMES = new Set([
  'auth.json',
  'config.toml',
  'id_ed25519',
  'id_rsa',
  'memory.md',
  'system_prompt.txt',
  'tool_definitions.json',
  'updates.jsonl',
]);

export function isDeniedInitPath(filePath: string): boolean {
  if (typeof filePath !== 'string' || filePath.includes('\0')) return true;
  if (isDeniedPath(filePath)) return true;
  const parts = filePath.split(/[\\/]+/u).filter((part) => part.length > 0);
  for (const part of parts) {
    const lower = part.toLowerCase().replace(/[. ]+$/u, '');
    if (lower === 'secrets' || lower.includes('connector-secret')) return true;
    if (lower.startsWith('cookie-seed') || lower.startsWith('cookie_seed')) {
      return true;
    }
  }
  return false;
}

export function isDeniedPath(filePath: string): boolean {
  if (typeof filePath !== 'string' || filePath.includes('\0')) return true;
  const parts = filePath.split(/[\\/]+/u).filter((part) => part.length > 0);
  for (const part of parts) {
    const lower = part.toLowerCase();
    const trimmed = lower.replace(/[. ]+$/u, '');
    for (const candidate of [lower, trimmed]) {
      if (!candidate) continue;
      if (DENY_SEGMENTS.has(candidate)) return true;
      if (DENY_BASENAMES.has(candidate)) return true;
      if (candidate === '.env' || candidate.startsWith('.env.')) return true;
      if (candidate.endsWith('.pem') || candidate.endsWith('.key')) return true;
      if (
        candidate.endsWith('.sqlite') ||
        candidate.endsWith('.sqlite-wal') ||
        candidate.endsWith('.sqlite-shm')
      ) {
        return true;
      }
      if (
        candidate.startsWith('rewind_points') ||
        candidate.startsWith('usage.json')
      ) {
        return true;
      }
    }
  }
  return false;
}

export function isInsideRoot(root: string, candidate: string): boolean {
  if (
    typeof root !== 'string' ||
    typeof candidate !== 'string' ||
    !root ||
    !candidate ||
    root.includes('\0') ||
    candidate.includes('\0')
  ) {
    return false;
  }
  const relative = path.relative(root, candidate);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  );
}
