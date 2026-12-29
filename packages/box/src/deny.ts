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

function stripTrailingDotsAndSpaces(value: string): string {
  let end = value.length;
  while (end > 0) {
    const code = value.charCodeAt(end - 1);
    if (code === 0x2e || code === 0x20) {
      end -= 1;
    } else {
      break;
    }
  }
  return end === value.length ? value : value.slice(0, end);
}

function segmentCandidates(part: string): string[] {
  const lower = part.toLowerCase();
  const candidates = new Set<string>();
  const add = (value: string): void => {
    if (!value) return;
    candidates.add(value);
    const trimmed = stripTrailingDotsAndSpaces(value);
    if (trimmed) candidates.add(trimmed);
  };
  add(lower);
  const colon = lower.indexOf(':');
  if (colon > 0) {
    const first = lower.charCodeAt(0);
    const isDriveLetter = colon === 1 && first >= 0x61 && first <= 0x7a;
    if (isDriveLetter) {
      if (lower.length > 2) {
        const rest = lower.slice(2);
        add(rest);
        const restColon = rest.indexOf(':');
        if (restColon > 0) add(rest.slice(0, restColon));
      }
    } else {
      add(lower.slice(0, colon));
    }
  }
  return [...candidates];
}

const UNSAFE_PATH_CHARS = /[\u0000-\u001f\u007f]/u;
const LONE_SURROGATE = /(?:^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]|[\uD800-\uDBFF](?:[^\uDC00-\uDFFF]|$)/;

function isMalformedPath(filePath: unknown): boolean {
  return (
    typeof filePath !== 'string' ||
    filePath.trim().length === 0 ||
    UNSAFE_PATH_CHARS.test(filePath) ||
    LONE_SURROGATE.test(filePath)
  );
}

export function isDeniedInitPath(filePath: string): boolean {
  if (isMalformedPath(filePath)) return true;
  if (isDeniedPath(filePath)) return true;
  const parts = filePath.split(/[\\/]+/u).filter((part) => part.length > 0);
  for (const part of parts) {
    for (const candidate of segmentCandidates(part)) {
      if (candidate === 'secrets' || candidate.includes('connector-secret')) {
        return true;
      }
      if (
        candidate.startsWith('cookie-seed') ||
        candidate.startsWith('cookie_seed')
      ) {
        return true;
      }
    }
  }
  return false;
}

export function isDeniedPath(filePath: string): boolean {
  if (isMalformedPath(filePath)) return true;
  const parts = filePath.split(/[\\/]+/u).filter((part) => part.length > 0);
  for (const part of parts) {
    for (const candidate of segmentCandidates(part)) {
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
