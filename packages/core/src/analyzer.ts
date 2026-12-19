import { getTextEncoder } from './utils/utf8.js';
import { sha256Hex } from './utils/sha256.js';

export type AnalyzerProfile = {
  id: 'knolo-analyzer/en-technical-v1' | 'knolo-analyzer/code-typescript-v1' | 'knolo-analyzer/multilingual-general-v1';
  version: 1;
  unicode: 'nfkd-diacritic-fold';
  identifier: 'split-punctuation-preserve-hyphen';
  exactToken: boolean;
  pathTokens: boolean;
};

export const ANALYZER_PROFILES: Readonly<Record<AnalyzerProfile['id'], Readonly<AnalyzerProfile>>> = Object.freeze({
  'knolo-analyzer/en-technical-v1': Object.freeze({ id: 'knolo-analyzer/en-technical-v1', version: 1, unicode: 'nfkd-diacritic-fold', identifier: 'split-punctuation-preserve-hyphen', exactToken: true, pathTokens: true }),
  'knolo-analyzer/code-typescript-v1': Object.freeze({ id: 'knolo-analyzer/code-typescript-v1', version: 1, unicode: 'nfkd-diacritic-fold', identifier: 'split-punctuation-preserve-hyphen', exactToken: true, pathTokens: true }),
  'knolo-analyzer/multilingual-general-v1': Object.freeze({ id: 'knolo-analyzer/multilingual-general-v1', version: 1, unicode: 'nfkd-diacritic-fold', identifier: 'split-punctuation-preserve-hyphen', exactToken: true, pathTokens: true }),
});

const DEFAULT_ANALYZER_ID: AnalyzerProfile['id'] = 'knolo-analyzer/en-technical-v1';
const ANALYZER_PROFILE_KEYS = ['id', 'version', 'unicode', 'identifier', 'exactToken', 'pathTokens'] as const;
const ANALYZER_PROFILE_KEY_SET: ReadonlySet<string> = new Set<string>(ANALYZER_PROFILE_KEYS);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function resolveAnalyzerProfile(id?: AnalyzerProfile['id']): AnalyzerProfile {
  const resolvedId = id === undefined ? DEFAULT_ANALYZER_ID : id;
  if (
    typeof resolvedId !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ANALYZER_PROFILES, resolvedId)
  ) {
    const label =
      typeof resolvedId === 'string'
        ? resolvedId
        : resolvedId === null
          ? 'null'
          : typeof resolvedId;
    throw new Error(`Unknown analyzer profile: ${label}.`);
  }
  return { ...ANALYZER_PROFILES[resolvedId as AnalyzerProfile['id']] };
}

export function analyzerProfileDigest(profile: AnalyzerProfile): string {
  if (!isPlainObject(profile)) {
    throw new Error('Invalid analyzer profile.');
  }
  const keys = Object.keys(profile);
  if (
    keys.length !== ANALYZER_PROFILE_KEYS.length ||
    !keys.every((key) => ANALYZER_PROFILE_KEY_SET.has(key))
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const id = profile.id;
  const version = profile.version;
  const unicode = profile.unicode;
  const identifier = profile.identifier;
  const exactToken = profile.exactToken;
  const pathTokens = profile.pathTokens;
  if (
    typeof id !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ANALYZER_PROFILES, id) ||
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
