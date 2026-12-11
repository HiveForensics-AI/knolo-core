import {
  mountKnowledgeImageV5,
  verifyKnowledgeImageV5,
  type KnowledgeObjectV1,
} from './knowledge_image_v5.js';
import { sha256Hex } from './utils/sha256.js';
import { getTextDecoder } from './utils/utf8.js';

const SPDX_LICENSE =
  /^(?:[A-Za-z0-9][A-Za-z0-9.+-]{0,63})(?: (?:AND|OR|WITH) [A-Za-z0-9][A-Za-z0-9.+-]{0,63})*$/u;

const EMAIL_ADDRESS = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/u;

const HOME_PATH =
  /(?:^|[\s"'`=(])(?:~\/|\/home\/|\/Users\/|[A-Za-z]:[\\/]Users[\\/])/u;

const PRIVATE_SCOPES = new Set(['memory', 'transcripts']);

export type KnowledgePublishSecretRuleV5 = {
  id: string;
  pattern: RegExp;
};

/**
 * Shared secret rules enforced at both build time (@knolo/box) and publish/export time.
 */
export const KNOWLEDGE_PUBLISH_SECRET_RULES_V5: ReadonlyArray<KnowledgePublishSecretRuleV5> =
  [
    {
      id: 'private-key',
      pattern: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/u,
    },
    // ghp_ personal, gho_ OAuth, ghu_ user-to-server, ghs_ server-to-server,
    // ghr_ refresh.
    { id: 'github-token', pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/u },
    { id: 'github-fine-grained-pat', pattern: /\bgithub_pat_[A-Za-z0-9_]+\b/u },
    // AKIA long-lived keys and ASIA temporary STS keys.
    { id: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/u },
    { id: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/u },
    { id: 'slack-token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/u },
    { id: 'stripe-live-key', pattern: /\b(?:sk|rk)_live_[0-9A-Za-z]{16,}\b/u },
    {
      id: 'bearer-token',
      pattern: /\bBearer[ \t]+[A-Za-z0-9\-._~+/]{20,}={0,2}\b/u,
    },
    { id: 'hub-token', pattern: /\bkno_[A-Za-z0-9]{16,}\b/u },
    { id: 'npm-token', pattern: /\bnpm_[A-Za-z0-9]{36}\b/u },
    { id: 'gitlab-token', pattern: /\bglpat-[0-9A-Za-z_-]{20,}/u },
    { id: 'ai-api-key', pattern: /\bsk-(?:ant|proj)-[0-9A-Za-z_-]{20,}/u },
    {
      id: 'slack-webhook',
      pattern:
        /\bhooks\.slack\.com\/services\/T[0-9A-Z]+\/B[0-9A-Z]+\/[0-9A-Za-z]{20,}/u,
    },
    {
      id: 'env-secret',
      // A variable whose name says it holds a secret, such as API_KEY,
      // OPENAI_API_KEY, GITHUB_TOKEN or DB_PASSWORD, set to a non-empty value.
      // The name must end in the secret word, so TOKEN_LIMIT=5 is not a hit.
      pattern:
        /^[ \t]*(?:export[ \t]+)?(?:[A-Z][A-Z0-9]*_)*(?:SECRET|SECRET_KEY|API_KEY|API_TOKEN|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_TOKEN|ACCESS_KEY|PRIVATE_KEY|TOKEN|PASSWORD|PASSWD)[ \t]*=[ \t]*\S+|^[ \t]*(?:export[ \t]+)?DATABASE_URL[ \t]*=[ \t]*\S+/mu,
    },
  ];

/**
 * Returns the rule ids of any publish secret rules that match the supplied text.
 * Matched secret text is never copied into the return value.
 */
export function matchKnowledgePublishSecretsV5(text: string): string[] {
  const matched: string[] = [];
  for (const rule of KNOWLEDGE_PUBLISH_SECRET_RULES_V5) {
    if (rule.pattern.test(text)) {
      matched.push(rule.id);
    }
  }
  return matched;
}

export type KnowledgePublishFindingCodeV5 =
  'secret' | 'email' | 'home-path' | 'path' | 'private-scope' | 'license';

export type KnowledgePublishFindingV5 = {
  code: KnowledgePublishFindingCodeV5;
  scope?: string;
  path?: string;
  detail: string;
};

export type KnowledgePublishCheckOptionsV5 = {
  license?: string;
  allowPrivate?: boolean;
  allowFindings?: boolean;
};

export type KnowledgePublishReportV5 = {
  ok: boolean;
  verified: true;
  stateRoot: string;
  sha256: string;
  bytes: number;
  chunks: number;
  scopes: string[];
  license: string | null;
  overrides: string[];
  confirmations: string[];
  findings: KnowledgePublishFindingV5[];
};

export function checkKnowledgePublishV5(
  input: ArrayBufferLike | Uint8Array,
  options: KnowledgePublishCheckOptionsV5 = {}
): KnowledgePublishReportV5 {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const verified = verifyKnowledgeImageV5(bytes);
  const image = mountKnowledgeImageV5(bytes);
  const findings: KnowledgePublishFindingV5[] = [];
  const license = options.license?.trim() ?? '';
  if (!SPDX_LICENSE.test(license)) {
    findings.push({
      code: 'license',
      detail: 'license must be an SPDX expression',
    });
  }

  const boxImage = image.commit.actor === 'knolo-box';
  const chunks = image.objects.filter((object) => object.kind === 'chunk');
  const scopes = new Set<string>();
  const privateScopes = new Set<string>();
  for (const chunk of chunks) {
    const scope = stringField(chunk.meta, 'scope');
    const chunkPath = stringField(chunk.meta, 'path');
    if (scope) scopes.add(scope);
    if (scope && PRIVATE_SCOPES.has(scope)) privateScopes.add(scope);
    const located = chunkPath ?? citationSource(chunk);
    if (boxImage && !chunkPath) {
      findings.push(pathFinding(scope, undefined, 'chunk path is missing'));
    }
    if (chunkPath) {
      const problem = relativePathProblem(chunkPath);
      if (problem) {
        findings.push(
          pathFinding(scope, chunkPath, 'chunk path is not relative')
        );
      }
    }
    const source = citationSource(chunk);
    if (source && source !== chunkPath && relativePathProblem(source)) {
      findings.push(pathFinding(scope, source, 'chunk path is not relative'));
    }
    const headers = headerStrings(chunk);
    if (headers.some((value) => EMAIL_ADDRESS.test(value))) {
      findings.push({
        code: 'email',
        ...(scope ? { scope } : {}),
        ...(located ? { path: located } : {}),
        detail: 'email address in a chunk header',
      });
    }
    if (headers.some((value) => HOME_PATH.test(value))) {
      findings.push({
        code: 'home-path',
        ...(scope ? { scope } : {}),
        ...(located ? { path: located } : {}),
        detail: 'absolute home path in a chunk header',
      });
    }
    const secretText = [getTextDecoder().decode(chunk.bytes), ...headers].join(
      '\n'
    );
    for (const ruleId of matchKnowledgePublishSecretsV5(secretText)) {
      findings.push({
        code: 'secret',
        ...(scope ? { scope } : {}),
        ...(located ? { path: located } : {}),
        detail: `matched ${ruleId}`,
      });
    }
  }

  for (const scope of privateScopes) {
    findings.push({
      code: 'private-scope',
      scope,
      detail: `private scope ${scope}`,
    });
  }

  const overrides: string[] = [];
  if (options.allowPrivate) overrides.push('allow-private');
  if (options.allowFindings) overrides.push('allow-findings');
  const confirmations: string[] = [];
  if (options.allowPrivate && privateScopes.size > 0) {
    confirmations.push(
      `Private scopes included: ${[...privateScopes].sort().join(', ')}.`
    );
  }
  const blocking = findings.filter((finding) => {
    if (finding.code === 'license') return true;
    if (finding.code === 'private-scope') return options.allowPrivate !== true;
    return options.allowFindings !== true;
  });

  return {
    ok: blocking.length === 0,
    verified: true,
    stateRoot: verified.stateRoot,
    sha256: sha256Hex(bytes),
    bytes: bytes.byteLength,
    chunks: chunks.length,
    scopes: [...scopes].sort(),
    license: license || null,
    overrides,
    confirmations,
    findings,
  };
}

function pathFinding(
  scope: string | undefined,
  chunkPath: string | undefined,
  detail: string
): KnowledgePublishFindingV5 {
  return {
    code: 'path',
    ...(scope ? { scope } : {}),
    ...(chunkPath ? { path: chunkPath } : {}),
    detail,
  };
}

function stringField(
  meta: Record<string, unknown>,
  key: string
): string | undefined {
  const value = meta[key];
  return typeof value === 'string' ? value : undefined;
}

function relativePathProblem(value: string): string | undefined {
  if (value.length === 0) return 'empty';
  if (
    value.startsWith('/') ||
    value.startsWith('~') ||
    value.startsWith('\\') ||
    /^[A-Za-z]:[\\/]/u.test(value)
  ) {
    return 'absolute';
  }
  if (value.split(/[\\/]/u).some((part) => part === '' || part === '..')) {
    return 'parent';
  }
  return undefined;
}

function headerStrings(chunk: KnowledgeObjectV1): string[] {
  const values: string[] = [];
  collectStrings(chunk.meta, values);
  const header = citationHeader(getTextDecoder().decode(chunk.bytes));
  if (header) values.push(header);
  return values;
}

function citationHeader(text: string): string | undefined {
  const splitAt = text.indexOf('\n\n');
  if (splitAt <= 0) return undefined;
  const header = text.slice(0, splitAt);
  const lines = header.split('\n');
  if (
    lines.length === 0 ||
    lines.some((line) => !/^(?:source|locator|when|agent): \S/u.test(line))
  ) {
    return undefined;
  }
  return header;
}

function citationSource(chunk: KnowledgeObjectV1): string | undefined {
  const header = citationHeader(getTextDecoder().decode(chunk.bytes));
  if (!header) return undefined;
  const line = header
    .split('\n')
    .find((candidate) => candidate.startsWith('source: '));
  return line?.slice('source: '.length);
}

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
}
