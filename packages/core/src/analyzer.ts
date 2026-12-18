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
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    throw new Error('Invalid analyzer profile.');
  }
  const keys = Object.keys(profile);
  if (
    keys.length !== ANALYZER_PROFILE_KEYS.length ||
    !ANALYZER_PROFILE_KEYS.every((key) => Object.prototype.hasOwnProperty.call(profile, key))
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const id = profile.id;
  if (
    typeof id !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ANALYZER_PROFILES, id) ||
    profile.version !== 1 ||
    profile.unicode !== 'nfkd-diacritic-fold' ||
    profile.identifier !== 'split-punctuation-preserve-hyphen' ||
    typeof profile.exactToken !== 'boolean' ||
    typeof profile.pathTokens !== 'boolean'
  ) {
    throw new Error('Invalid analyzer profile.');
  }
  const canonical: AnalyzerProfile = {
    id,
    version: 1,
    unicode: 'nfkd-diacritic-fold',
    identifier: 'split-punctuation-preserve-hyphen',
    exactToken: profile.exactToken,
    pathTokens: profile.pathTokens,
  };
  return `sha256-${sha256Hex(getTextEncoder().encode(JSON.stringify(canonical)))}`;
}
