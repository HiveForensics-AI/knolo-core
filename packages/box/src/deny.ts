import path from 'node:path';

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/u;

const DENY_SEGMENTS = new Set([
  '.aws',
  '.git',
  '.gnupg',
  '.knolo',
  '.kube',
  '.ssh',
  '__pycache__',
  'coverage',
  'credentials',
  'dist',
  'downloads',
  'logs',
  'node_modules',
  'secrets',
]);

// Strictly sensitive directories that must never appear anywhere in a
// resolved scope root's ancestor chain (unlike build/user folders such as
// "downloads" or "dist" that may legitimately sit above a workspace).
const SECRET_ROOT_ANCESTOR_SEGMENTS = new Set([
  '.aws',
  '.gnupg',
  '.kube',
  '.ssh',
  'credentials',
  'secrets',
]);

const DENY_BASENAMES = new Set([
  '.netrc',
  '.npmrc',
  'auth.json',
  'config.toml',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  'id_rsa',
  'memory.md',
  'system_prompt.txt',
  'tool_definitions.json',
  'updates.jsonl',
]);

function canHaveDrivePrefix(parts: readonly string[], index: number): boolean {
  for (let cursor = 0; cursor < index; cursor += 1) {
    const prefix = parts[cursor];
    if (prefix === '.' || prefix === '?') continue;
    if (cursor > 0 && prefix?.toLowerCase() === 'global') continue;
    return false;
  }
  return true;
}

function stripDriveAndAds(part: string, allowDrivePrefix = false): string {
  // Strip a Windows drive-relative prefix like "C:.env" on the leading
  // segment (or immediately after "\\?\\", "\\.\\", "./", or "\\?\\GLOBAL\\")
  // while preserving standalone drive roots like "C:".
  const withoutDrive =
    allowDrivePrefix && /^[a-zA-Z]:.+$/u.test(part) ? part.slice(2) : part;
  // Strip NTFS Alternate Data Stream suffixes (":$DATA", ":stream") while
  // keeping Windows drive roots like "C:" intact.
  const colon = withoutDrive.indexOf(':');
  return colon >= 0 && !/^[a-zA-Z]:$/u.test(withoutDrive)
    ? withoutDrive.slice(0, colon)
    : withoutDrive;
}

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

function canonicalSegment(part: string, allowDrivePrefix = false): string {
  const withoutAds = stripDriveAndAds(part, allowDrivePrefix);
  // Strip trailing dots and ASCII spaces that Windows/NTFS ignores when
  // resolving path components.
  return stripTrailingDotsAndSpaces(withoutAds).normalize('NFC').toLowerCase();
}

function isDotOrBlankSegment(part: string, allowDrivePrefix = false): boolean {
  const withoutAds = stripDriveAndAds(part, allowDrivePrefix);
  return stripTrailingDotsAndSpaces(withoutAds).length === 0;
}

function isSecretSegment(lower: string): boolean {
  if (!lower) return false;
  if (SECRET_ROOT_ANCESTOR_SEGMENTS.has(lower)) return true;
  if (lower === '.env' || lower.startsWith('.env.')) return true;
  if (
    lower.includes('connector-secret') ||
    lower.includes('connector_secret')
  ) {
    return true;
  }
  if (lower.startsWith('cookie-seed') || lower.startsWith('cookie_seed')) {
    return true;
  }
  return false;
}

function isDeniedSegment(lower: string): boolean {
  if (!lower) return false;
  if (DENY_SEGMENTS.has(lower)) return true;
  if (DENY_BASENAMES.has(lower)) return true;
  if (isSecretSegment(lower)) return true;
  if (
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    lower.endsWith('.p12') ||
    lower.endsWith('.pfx')
  ) {
    return true;
  }
  if (
    lower.endsWith('.sqlite') ||
    lower.endsWith('.sqlite-wal') ||
    lower.endsWith('.sqlite-shm')
  ) {
    return true;
  }
  if (lower.startsWith('rewind_points') || lower.startsWith('usage.json')) {
    return true;
  }
  return false;
}

function matchesPart(
  part: string,
  predicate: (normalized: string) => boolean,
  allowDrivePrefix = false
): boolean {
  const raw = part.normalize('NFC').toLowerCase();
  if (predicate(raw)) return true;
  const canonical = canonicalSegment(part, allowDrivePrefix);
  return canonical !== raw && predicate(canonical);
}

type ParsedScopeRoot = {
  segments: string[];
  extraAncestors: string[];
  allowDrivePrefixOnFirst: boolean;
};

function parseScopeRoot(realRoot: string): ParsedScopeRoot | null {
  const devicePrefix = /^(?:[\\/]{2}[.?])(?:[\\/]+|$)/u.exec(realRoot);
  if (devicePrefix) {
    const rest = realRoot
      .slice(devicePrefix[0].length)
      .split(/[\\/]+/u)
      .filter((part) => part.length > 0);
    while (rest.length > 0 && rest[0]?.toLowerCase() === 'global') {
      rest.shift();
    }
    if (rest.length === 0) return null;
    const head = rest[0]!;
    const headLower = head.toLowerCase();
    if (headLower === 'unc') {
      const uncParts = rest.slice(1);
      if (
        uncParts.length <= 2 ||
        uncParts.some((part) => isDotOrBlankSegment(part, false))
      ) {
        return null;
      }
      return {
        segments: uncParts.slice(2),
        extraAncestors: [uncParts[1]!],
        allowDrivePrefixOnFirst: false,
      };
    }
    if (/^volume\{[^}]+\}$/iu.test(head)) {
      const subpath = rest.slice(1);
      if (subpath.length === 0) return null;
      return {
        segments: subpath,
        extraAncestors: [],
        allowDrivePrefixOnFirst: false,
      };
    }
    if (/^[a-zA-Z]:$/u.test(head)) {
      const subpath = rest.slice(1);
      if (subpath.length === 0) return null;
      return {
        segments: subpath,
        extraAncestors: [],
        allowDrivePrefixOnFirst: false,
      };
    }
    if (/^[a-zA-Z]:.+$/u.test(head)) {
      return {
        segments: rest,
        extraAncestors: [],
        allowDrivePrefixOnFirst: true,
      };
    }
    // Reject raw Windows device roots (GLOBALROOT, \\.\PhysicalDrive0,
    // \\?\<device>, etc.) that do not resolve to a drive, volume, or UNC subpath.
    return null;
  }

  if (/^[\\/]{2}(?![\\/])/u.test(realRoot)) {
    const uncParts = realRoot
      .slice(2)
      .split(/[\\/]+/u)
      .filter((part) => part.length > 0);
    if (
      uncParts.length <= 2 ||
      uncParts.some((part) => isDotOrBlankSegment(part, false))
    ) {
      return null;
    }
    return {
      segments: uncParts.slice(2),
      extraAncestors: [uncParts[1]!],
      allowDrivePrefixOnFirst: false,
    };
  }

  const parts = realRoot.split(/[\\/]+/u).filter((part) => part.length > 0);
  if (parts.length === 0) return null;
  const first = parts[0]!;
  if (/^[a-zA-Z]:$/u.test(first)) {
    const subpath = parts.slice(1);
    if (subpath.length === 0) return null;
    return {
      segments: subpath,
      extraAncestors: [],
      allowDrivePrefixOnFirst: false,
    };
  }
  if (/^[a-zA-Z]:.+$/u.test(first)) {
    return {
      segments: parts,
      extraAncestors: [],
      allowDrivePrefixOnFirst: true,
    };
  }
  return {
    segments: parts,
    extraAncestors: [],
    allowDrivePrefixOnFirst: false,
  };
}

function normalizeExtendedDrivePrefix(filePath: string): string {
  return /^\\\\\?\\[a-zA-Z]:\\/u.test(filePath) ? filePath.slice(4) : filePath;
}

export function isDeniedInitPath(filePath: string): boolean {
  return isDeniedPath(filePath);
}

export function isDeniedPath(filePath: string): boolean {
  if (typeof filePath !== 'string' || CONTROL_CHAR_RE.test(filePath))
    return true;
  const parts = filePath.split(/[\\/]+/u).filter((part) => part.length > 0);
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (
      part &&
      matchesPart(part, isDeniedSegment, canHaveDrivePrefix(parts, index))
    ) {
      return true;
    }
  }
  return false;
}

export function isDeniedScopeRoot(realRoot: string, scope: string): boolean {
  if (
    typeof realRoot !== 'string' ||
    !realRoot ||
    CONTROL_CHAR_RE.test(realRoot)
  )
    return true;
  const parsed = parseScopeRoot(realRoot);
  if (!parsed || parsed.segments.length === 0) return true;
  const { segments, extraAncestors, allowDrivePrefixOnFirst } = parsed;
  for (let index = 0; index < segments.length; index += 1) {
    const part = segments[index];
    if (
      !part ||
      isDotOrBlankSegment(part, allowDrivePrefixOnFirst && index === 0)
    ) {
      return true;
    }
  }
  const base = segments.at(-1)!;
  if (
    matchesPart(
      base,
      isDeniedSegment,
      allowDrivePrefixOnFirst && segments.length === 1
    )
  ) {
    return true;
  }
  const parent = segments.at(-2);
  // Only exact `.knolo/skills` is exempted for the skills scope; never apply
  // lossy ADS/dot canonicalization when granting an allowlist exception.
  const isAllowedHubSkills =
    scope === 'skills' &&
    parent !== undefined &&
    parent.normalize('NFC').toLowerCase() === '.knolo' &&
    base.normalize('NFC').toLowerCase() === 'skills';
  const ancestorParts = isAllowedHubSkills
    ? segments.slice(0, -2)
    : segments.slice(0, -1);
  for (let index = 0; index < ancestorParts.length; index += 1) {
    const part = ancestorParts[index];
    if (!part) continue;
    const allowDrivePrefix = allowDrivePrefixOnFirst && index === 0;
    if (matchesPart(part, isSecretSegment, allowDrivePrefix)) return true;
    if (
      matchesPart(
        part,
        (segment) => segment === '.knolo' || segment === '.git',
        allowDrivePrefix
      )
    ) {
      return true;
    }
  }
  for (const part of extraAncestors) {
    if (matchesPart(part, isSecretSegment, false)) return true;
    if (
      matchesPart(
        part,
        (segment) => segment === '.knolo' || segment === '.git',
        false
      )
    ) {
      return true;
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
    CONTROL_CHAR_RE.test(root) ||
    CONTROL_CHAR_RE.test(candidate)
  ) {
    return false;
  }
  const relative = path.relative(
    path.resolve(normalizeExtendedDrivePrefix(root)),
    path.resolve(normalizeExtendedDrivePrefix(candidate))
  );
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) &&
      relative !== '..' &&
      !path.isAbsolute(relative))
  );
}
