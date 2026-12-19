import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type AnalyzerProfile = {
  id:
    | 'knolo-analyzer/en-technical-v1'
    | 'knolo-analyzer/code-typescript-v1'
    | 'knolo-analyzer/multilingual-general-v1';
  version: 1;
  unicode: 'nfkd-diacritic-fold';
  identifier: 'split-punctuation-preserve-hyphen';
  exactToken: boolean;
  pathTokens: boolean;
};

export const ANALYZER_PROFILES: Readonly<
  Record<AnalyzerProfile['id'], Readonly<AnalyzerProfile>>
> = Object.freeze({
  'knolo-analyzer/en-technical-v1': Object.freeze({
    id: 'knolo-analyzer/en-technical-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/code-typescript-v1': Object.freeze({
    id: 'knolo-analyzer/code-typescript-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
  'knolo-analyzer/multilingual-general-v1': Object.freeze({
    id: 'knolo-analyzer/multilingual-general-v1',
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: true,
    pathTokens: true,
  }),
});

const HAS_OWN = Object.prototype.hasOwnProperty;
const PROFILE_BY_ID: Readonly<Record<string, Readonly<AnalyzerProfile>>> =
  Object.freeze(Object.assign(Object.create(null), ANALYZER_PROFILES));

const DEFAULT_ANALYZER_ID: AnalyzerProfile['id'] =
  'knolo-analyzer/en-technical-v1';
const ANALYZER_PROFILE_KEYS = [
  'id',
  'version',
  'unicode',
  'identifier',
  'exactToken',
  'pathTokens',
] as const;
const ANALYZER_PROFILE_KEY_SET: ReadonlySet<string> = new Set<string>(
  ANALYZER_PROFILE_KEYS
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function assertExactProfileKeys(profile: Record<string, unknown>): void {
  let keys: string[];
  try {
    keys = Object.keys(profile);
  } catch {
    throw new Error('Invalid analyzer profile.');
  }
  if (keys.length !== ANALYZER_PROFILE_KEYS.length) {
    throw new Error('Invalid analyzer profile.');
  }
  const seen = new Set<string>();
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (
      key === '__proto__' ||
      !ANALYZER_PROFILE_KEY_SET.has(key) ||
      seen.has(key)
    ) {
      throw new Error('Invalid analyzer profile.');
    }
    seen.add(key);
  }
  if (seen.size !== ANALYZER_PROFILE_KEYS.length) {
    throw new Error('Invalid analyzer profile.');
  }
}

export function resolveAnalyzerProfile(
  id?: AnalyzerProfile['id']
): AnalyzerProfile {
  const resolvedId = id === undefined ? DEFAULT_ANALYZER_ID : id;
  if (
    typeof resolvedId !== 'string' ||
    !HAS_OWN.call(PROFILE_BY_ID, resolvedId)
  ) {
    const label =
      typeof resolvedId === 'string'
        ? resolvedId
        : resolvedId === null
          ? 'null'
          : typeof resolvedId;
    throw new Error(`Unknown analyzer profile: ${label}.`);
  }
  return { ...PROFILE_BY_ID[resolvedId] };
}

export function analyzerProfileDigest(profile: AnalyzerProfile): string {
  if (!isPlainObject(profile)) {
    throw new Error('Invalid analyzer profile.');
  }
  assertExactProfileKeys(profile);

  const snapshot: Record<string, unknown> = Object.create(null);
  for (let i = 0; i < ANALYZER_PROFILE_KEYS.length; i += 1) {
    const key = ANALYZER_PROFILE_KEYS[i];
    let hasKey: boolean;
    try {
      hasKey = HAS_OWN.call(profile, key);
    } catch {
      throw new Error('Invalid analyzer profile.');
    }
    if (!hasKey) {
      throw new Error('Invalid analyzer profile.');
    }
    try {
      snapshot[key] = profile[key];
    } catch {
      throw new Error('Invalid analyzer profile.');
    }
  }

  // Guard against getter-induced TOCTOU mutations (key deletion or extra-key injection).
  assertExactProfileKeys(profile);

  const id = snapshot.id;
  const version = snapshot.version;
  const unicode = snapshot.unicode;
  const identifier = snapshot.identifier;
  const exactToken = snapshot.exactToken;
  const pathTokens = snapshot.pathTokens;
  if (
    typeof id !== 'string' ||
    !HAS_OWN.call(PROFILE_BY_ID, id) ||
    version !== 1 ||
    unicode !== 'nfkd-diacritic-fold' ||
    identifier !== 'split-punctuation-preserve-hyphen' ||
    typeof exactToken !== 'boolean' ||
    typeof pathTokens !== 'boolean'
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const canonical: AnalyzerProfile = {
    id: id as AnalyzerProfile['id'],
    version,
    unicode,
    identifier,
    exactToken,
    pathTokens,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(canonical)))}`;
}
