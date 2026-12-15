import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  readFile,
  readdir,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import * as path from 'node:path';
import {
  canonicalCbor,
  digestDomain,
  evaluateKnowledgeQueryPolicyV5,
  knowledgePolicyRootV5,
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
  type KnowledgeAuthorizationResultV1,
  type KnowledgeImageV5,
  type KnowledgePolicyV1,
  type KnowledgeQueryPlanV1,
  type KnowledgeQueryResultV1,
  type KnowledgeTextQueryModeV1,
  type KnowledgeTextQueryTermV1,
} from '@knolo/core';
// A namespace import, so an older @knolo/core without the export still links
// and the check below can name the version it needs.
import * as knoloCore from '@knolo/core';

export const OPENCLAW_KNOLO_RECEIPT_VERSION = 'openclaw-knolo-query-v1';
/** Written when textMatcher is 'unicode-nfkc-v2'. The plan carries the matcher. */
export const OPENCLAW_KNOLO_RECEIPT_VERSION_V2 = 'openclaw-knolo-query-v2';
export const KNOLO_TEXT_MATCHER_CORE_REQUIREMENT =
  "@knolo/tools textMatcher 'unicode-nfkc-v2' needs @knolo/core newer than 6.2.5 (a release that exports KNOWLEDGE_TEXT_QUERY_MATCHERS_V1 with 'unicode-nfkc-v2' and foldUnicodeNfkcCasefoldV2). Upgrade @knolo/core.";
/**
 * The textQuery matchers @knolo/tools can write. Declared here rather than
 * imported, so this package's public types still compile (skipLibCheck
 * false) against an @knolo/core that predates the matcher.
 */
export type KnoloTextMatcher = 'legacy-v1' | 'unicode-nfkc-v2';
const CORE_TEXT_QUERY_MATCHERS: readonly unknown[] = (() => {
  const value: unknown = (knoloCore as unknown as Record<string, unknown>)
    .KNOWLEDGE_TEXT_QUERY_MATCHERS_V1;
  return Array.isArray(value) ? value : [];
})();
// The frozen Unicode 17.0 fold from @knolo/core. unicode-nfkc-v2 queries and
// receipt checks use it instead of the host's normalize and toLowerCase.
const CORE_FOLD_V2: {
  fold: (text: string) => string;
  collapse: (text: string) => string;
  isWhiteSpace: (codePoint: number) => boolean;
} | null = (() => {
  const core = knoloCore as unknown as Record<string, unknown>;
  const fold = core.foldUnicodeNfkcCasefoldV2;
  const collapse = core.collapseUnicode17WhiteSpace;
  const isWhiteSpace = core.isUnicode17WhiteSpace;
  return typeof fold === 'function' &&
    typeof collapse === 'function' &&
    typeof isWhiteSpace === 'function'
    ? {
        fold: fold as (text: string) => string,
        collapse: collapse as (text: string) => string,
        isWhiteSpace: isWhiteSpace as (codePoint: number) => boolean,
      }
    : null;
})();
/** True when the installed @knolo/core executes textQuery.matcher 'unicode-nfkc-v2'. */
export const KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2 =
  CORE_TEXT_QUERY_MATCHERS.includes('unicode-nfkc-v2') && CORE_FOLD_V2 !== null;
function coreFoldV2(): NonNullable<typeof CORE_FOLD_V2> {
  if (!KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2 || CORE_FOLD_V2 === null)
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      KNOLO_TEXT_MATCHER_CORE_REQUIREMENT
    );
  return CORE_FOLD_V2;
}
// toNFKC_Casefold (Unicode 17.0) with White_Space runs collapsed and trimmed.
function foldTextV2(text: string): string {
  const core = coreFoldV2();
  return core.collapse(core.fold(text));
}
function assertCoreSupportsMatcher(matcher: unknown): void {
  if (matcher === 'unicode-nfkc-v2' && !KNOLO_CORE_SUPPORTS_UNICODE_NFKC_V2)
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      KNOLO_TEXT_MATCHER_CORE_REQUIREMENT
    );
}
export const KNOLO_SEARCH_DESCRIPTION =
  'Search approved Knolo Knowledge Images. Lowercase the query. A quoted phrase is one contiguous whole phrase. Unquoted OR selects any remaining term. Unquoted stopwords and terms shorter than 3 characters are dropped. A query that drops every term matches nothing. Each kept term must appear as a whole word. match is all when every term hits, any for OR, partial when every-term misses but one term hits, and none when nothing hits. Hits with more matched terms come first, then matches in the path final segment and the first line, then matches in the rest of the text, then object id.';
export const KNOLO_KITE_EVALUATE_DESCRIPTION =
  'Evaluate a KITE contract against a pinned Knowledge Image. A verdict describes that contract. It does not describe real-world truth. SATISFIED is a KAR word and is not a KITE verdict. BOUND_EXCEEDED means the search did not finish and is not a certificate.';
export const KNOLO_KITE_VERIFY_DESCRIPTION =
  'Recompute a KITE certificate against the pinned Knowledge Image. A match is an integrity check. It does not mean the claim is true.';
export const KNOLO_KITE_ARGUMENT_BYTES = 65536;
export const KNOLO_SEARCH_STOPWORDS = [
  'a',
  'about',
  'after',
  'also',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'been',
  'before',
  'being',
  'between',
  'but',
  'by',
  'can',
  'could',
  'do',
  'during',
  'for',
  'from',
  'had',
  'has',
  'have',
  'he',
  'her',
  'here',
  'how',
  'i',
  'if',
  'in',
  'into',
  'is',
  'it',
  'its',
  'just',
  'me',
  'my',
  'not',
  'of',
  'off',
  'on',
  'only',
  'our',
  'out',
  'over',
  'she',
  'should',
  'so',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'they',
  'this',
  'those',
  'through',
  'to',
  'under',
  'up',
  'was',
  'we',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'with',
  'within',
  'without',
  'would',
  'you',
  'your',
] as const;
const SEARCH_STOPWORDS = new Set<string>(KNOLO_SEARCH_STOPWORDS);
const MIN_SEARCH_TERM_LENGTH = 3;
const SEARCH_LEADING_PUNCTUATION = /^[(\[{'\u2018\u201c]+/u;
const SEARCH_TRAILING_PUNCTUATION = /[)\]}'\u2019\u201d?!.,;:]+$/u;

export type KnoloSearchMatch = 'all' | 'any' | 'partial' | 'none';
const SEARCH_MATCHES = new Set<unknown>(['all', 'any', 'partial', 'none']);
export const KNOLO_MCP_EVIDENCE_RECEIPT_VERSION =
  'knolo-mcp-evidence-receipt-v1';

export type KnoloMountConfig = {
  id: string;
  path: string;
  sha256: string;
  stateRoot: string;
  policyPath: string;
  agents: string[];
  principal: string;
  kite?: true;
  builtAt?: string;
  sourceDigest?: string;
  sourceRoots?: string[];
};

export type KnoloPluginConfig = {
  mounts: KnoloMountConfig[];
  maxImageBytes?: number;
  maxHits?: number;
  maxExcerptBytes?: number;
  maxQueryBytes?: number;
  maxAuditRecords?: number;
  maxAuditBytes?: number;
  auditDir: string;
  grokHome?: string;
  /**
   * The textQuery matcher search() writes into its plans. 'legacy-v1' (the
   * default) keeps plans and openclaw-knolo-query-v1 receipts byte-for-byte as
   * before. 'unicode-nfkc-v2' folds text with Unicode 17.0 NFKC_Casefold and
   * writes openclaw-knolo-query-v2 receipts.
   */
  textMatcher?: KnoloTextMatcher;
};

export type KnoloCaller = {
  agentId: string;
  runId?: string;
  sessionId?: string;
};

export type KnoloSearchRequest = {
  query: string;
  imageIds?: string[];
  limit?: number;
};

export type KnoloSearchHit = {
  imageId: string;
  objectId: string;
  kind: string;
  excerpt: string;
  start: number;
  end: number;
  stateRoot: string;
  planRoot: string;
  resultRoot: string;
  receiptId: string;
  match: KnoloSearchMatch;
};

export type KnoloSearchResult = {
  version: 1;
  hits: KnoloSearchHit[];
  receipts: Array<{
    imageId: string;
    receiptId: string;
    stateRoot: string;
    planRoot: string;
    resultRoot: string;
    match: KnoloSearchMatch;
  }>;
};

export type KnoloGetRequest = {
  imageId: string;
  objectId: string;
  stateRoot: string;
  start?: number;
  end?: number;
};

export type KnoloGetResult = {
  imageId: string;
  objectId: string;
  kind: string;
  content: string;
  start: number;
  end: number;
  stateRoot: string;
};

export type KnoloVerification = {
  imageId: string;
  byteSha256: string;
  stateRoot: string;
  commitDigest: string;
  valid: true;
  builtAt?: string;
  stale?: boolean;
};

export type KnoloStatus = {
  imageId: string;
  stateRoot: string;
  source: 'local';
  status: 'ready';
  builtAt?: string;
  stale?: boolean;
};

export type KnoloQueryReceiptV1 = {
  version:
    | typeof OPENCLAW_KNOLO_RECEIPT_VERSION
    | typeof OPENCLAW_KNOLO_RECEIPT_VERSION_V2;
  receiptId: string;
  recordDigest: string;
  createdAt: string;
  imageId: string;
  byteSha256: string;
  stateRoot: string;
  caller: KnoloCaller;
  query: string;
  match?: KnoloSearchMatch;
  hitCount?: number;
  durationMs?: number;
  queryResult: KnowledgeQueryResultV1;
  authorization: KnowledgeAuthorizationResultV1;
  returned: Array<{ objectId: string; start: number; end: number }>;
};

export type KnoloEvidenceTool =
  | 'knolo_kar_evaluate'
  | 'knolo_kar_verify'
  | 'knolo_cortex_verify'
  | 'knolo_kite_evaluate'
  | 'knolo_kite_verify';

export type KnoloKiteRequest = {
  mountId: string;
  contract: unknown;
  rules: unknown;
  completeness?: unknown;
  changes?: unknown;
  bounds?: unknown;
  graph?: unknown;
  question?: string;
  asOf?: string | null;
};

export type KnoloKiteVerifyRequest = KnoloKiteRequest & {
  certificate: unknown;
};

export type KnoloKiteEvaluation = {
  verdict: string | null;
  met: unknown[];
  unmet: unknown[];
  invarianceRoot: string | null;
  certificate: unknown;
  receiptId: string;
  code?: string;
  message?: string;
};

export type KnoloKiteVerification = {
  ok: boolean;
  receiptId: string;
  code?: string;
  message?: string;
  verdict?: string;
  invarianceRoot?: string;
};

export type KnoloEvidenceOutcome = {
  status?: string;
  ok?: boolean;
  code?: string;
  roots?: Record<string, string>;
};

export type KnoloEvidenceReceiptV1 = {
  version: typeof KNOLO_MCP_EVIDENCE_RECEIPT_VERSION;
  receiptId: string;
  recordDigest: string;
  createdAt: string;
  imageId: string;
  byteSha256: string;
  stateRoot: string;
  caller: KnoloCaller;
  tool: KnoloEvidenceTool;
  graphSha256: string | null;
  outcome: KnoloEvidenceOutcome;
};

export type KnoloAuthorizedMount = {
  id: string;
  image: KnowledgeImageV5;
  policy: KnowledgePolicyV1;
  byteSha256: string;
  principal: string;
  stateRoot: string;
};

export class KnoloPluginError extends Error {
  constructor(
    readonly code:
      | 'ACCESS_DENIED'
      | 'AUDIT_UNAVAILABLE'
      | 'IMAGE_INVALID'
      | 'IMAGE_UNAVAILABLE'
      | 'NOT_FOUND'
      | 'QUERY_INVALID'
      | 'STATE_ROOT_MISMATCH',
    message: string
  ) {
    super(message);
    this.name = 'KnoloPluginError';
  }
}

type MountSnapshot = {
  config: KnoloMountConfig;
  image: KnowledgeImageV5;
  policy: KnowledgePolicyV1;
  byteSha256: string;
  size: bigint;
  mtimeNs: bigint;
};

type NormalizedConfig = Required<
  Omit<KnoloPluginConfig, 'mounts' | 'grokHome'>
> & {
  mounts: KnoloMountConfig[];
  grokHome?: string;
};

export const DEFAULT_MAX_IMAGE_BYTES = 250 * 1024 * 1024;
export const DEFAULT_MAX_HITS = 8;
export const DEFAULT_MAX_EXCERPT_BYTES = 1600;
export const DEFAULT_MAX_QUERY_BYTES = 4096;
export const DEFAULT_MAX_AUDIT_RECORDS = 10_000;
export const DEFAULT_MAX_AUDIT_BYTES = 256 * 1024 * 1024;
const RECEIPT_FILE_PATTERN = /^(?:qr|er)_[a-f0-9]{24}\.json$/u;
const EVIDENCE_TOOLS = new Set<KnoloEvidenceTool>([
  'knolo_kar_evaluate',
  'knolo_kar_verify',
  'knolo_cortex_verify',
  'knolo_kite_evaluate',
  'knolo_kite_verify',
]);
const ID_PATTERN = /^[a-zA-Z0-9_.-]+$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;

function isSafeIdentifier(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    ID_PATTERN.test(value) &&
    value !== '.' &&
    value !== '..'
  );
}
// A byte range can start at an in-band U+FEFF, which is part of the evidence.
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export class KnoloOpenClawService {
  #config: NormalizedConfig;
  #mounts = new Map<string, MountSnapshot>();
  #auditWriteTail: Promise<void> = Promise.resolve();

  private constructor(config: NormalizedConfig) {
    this.#config = config;
  }

  static async create(
    config: KnoloPluginConfig
  ): Promise<KnoloOpenClawService> {
    const service = new KnoloOpenClawService(normalizeConfig(config));
    await service.reload();
    return service;
  }

  async reload(config?: KnoloPluginConfig): Promise<void> {
    const nextConfig = config ? normalizeConfig(config) : this.#config;
    const nextMounts = new Map<string, MountSnapshot>();
    for (const mount of nextConfig.mounts) {
      nextMounts.set(
        mount.id,
        await loadMount(mount, nextConfig.maxImageBytes)
      );
    }
    this.#config = nextConfig;
    this.#mounts = nextMounts;
  }

  async search(
    request: KnoloSearchRequest,
    caller: KnoloCaller,
    assertCurrent?: () => void
  ): Promise<KnoloSearchResult> {
    const matcher = this.#config.textMatcher;
    // request.query is read once: the text that is validated is the text the
    // plans are built from, even if request is a Proxy or has a getter.
    const source: unknown = request.query;
    const query = normalizeQuery(
      source as string,
      this.#config.maxQueryBytes,
      matcher
    );
    const written = source as string;
    const limit = normalizeLimit(request.limit, this.#config.maxHits);
    const mounts = this.selectMounts(request.imageIds, caller);
    const hits: KnoloSearchHit[] = [];
    const receipts: KnoloSearchResult['receipts'] = [];

    for (const mount of mounts) {
      if (!authorizeChunkQuery(mount.policy, mount.config.principal)) {
        throw new KnoloPluginError(
          'ACCESS_DENIED',
          `Knolo policy denies query access to image ${mount.config.id}.`
        );
      }
      const started = Date.now();
      let plan = textQueryPlan(query, limit, matcher, undefined, written);
      let queryResult = queryKnowledgeImageV5(mount.image, plan);
      // Store partial on the plan so a later verify replays the same hits.
      if (
        plan.textQuery?.mode === 'all' &&
        plan.textQuery.terms.length > 0 &&
        queryResult.hits.length === 0
      ) {
        const probe = queryKnowledgeImageV5(
          mount.image,
          textQueryPlan(query, limit, matcher, 'any', written)
        );
        if (probe.hits.length > 0) {
          plan = textQueryPlan(query, limit, matcher, 'partial', written);
          queryResult = queryKnowledgeImageV5(mount.image, plan);
        }
      }
      const match = searchMatch(plan, queryResult.hits.length);
      const authorization = evaluateKnowledgeQueryPolicyV5(
        mount.image,
        queryResult,
        mount.policy,
        mount.config.principal,
        'query'
      );
      if (authorization.decision === 'deny' && queryResult.hits.length > 0) {
        throw new KnoloPluginError(
          'ACCESS_DENIED',
          `Knolo policy denies query access to image ${mount.config.id}.`
        );
      }
      const durationMs = Math.max(0, Date.now() - started);
      const hitCount = authorization.allowedHits.length;

      const returned = authorization.allowedHits.map((hit) => {
        const object = mount.image.objects.find(
          (candidate) => candidate.id === hit.objectId
        );
        if (!object) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            `Verified result references missing object ${hit.objectId}.`
          );
        }
        const excerpt = readExcerpt(
          object.bytes,
          0,
          undefined,
          this.#config.maxExcerptBytes
        );
        return {
          objectId: hit.objectId,
          start: excerpt.start,
          end: excerpt.end,
        };
      });
      const receipt = await this.writeReceipt(
        {
          imageId: mount.config.id,
          byteSha256: mount.byteSha256,
          stateRoot: mount.image.stateRoot,
          caller,
          query,
          match,
          hitCount,
          durationMs,
          queryResult,
          authorization,
          returned,
        },
        assertCurrent
      );
      appendOwnV1(receipts, {
        imageId: mount.config.id,
        receiptId: receipt.receiptId,
        stateRoot: queryResult.stateRoot,
        planRoot: queryResult.planRoot,
        resultRoot: queryResult.resultRoot,
        match,
      });
      for (const returnedHit of returned) {
        const hit = authorization.allowedHits.find(
          (candidate) => candidate.objectId === returnedHit.objectId
        );
        const object = mount.image.objects.find(
          (candidate) => candidate.id === returnedHit.objectId
        );
        if (!hit || !object) continue;
        const excerpt = readExcerpt(
          object.bytes,
          returnedHit.start,
          returnedHit.end,
          this.#config.maxExcerptBytes
        );
        appendOwnV1(hits, {
          imageId: mount.config.id,
          objectId: hit.objectId,
          kind: hit.kind,
          excerpt: excerpt.text,
          start: excerpt.start,
          end: excerpt.end,
          stateRoot: queryResult.stateRoot,
          planRoot: queryResult.planRoot,
          resultRoot: queryResult.resultRoot,
          receiptId: receipt.receiptId,
          match,
        });
      }
    }
    return { version: 1, hits, receipts };
  }

  async get(
    request: KnoloGetRequest,
    caller: KnoloCaller
  ): Promise<KnoloGetResult> {
    const mount = this.requireMount(request.imageId, caller);
    if (!canReadAnyObject(mount.policy, mount.config.principal)) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        `Knolo policy denies read access to image ${mount.config.id}.`
      );
    }
    if (
      typeof request.stateRoot !== 'string' ||
      !ROOT_PATTERN.test(request.stateRoot)
    ) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'stateRoot must be a V5 SHA-256 root.'
      );
    }
    if (request.stateRoot !== mount.image.stateRoot) {
      throw new KnoloPluginError(
        'STATE_ROOT_MISMATCH',
        `Image ${request.imageId} is no longer mounted at the requested state root.`
      );
    }
    const result = queryKnowledgeImageV5(
      mount.image,
      `FROM * WHERE id = "${escapeEql(request.objectId)}" LIMIT 1`
    );
    if (!result.hits.length) {
      throw new KnoloPluginError(
        'NOT_FOUND',
        'The requested evidence object does not exist.'
      );
    }
    const authorization = evaluateKnowledgeQueryPolicyV5(
      mount.image,
      result,
      mount.policy,
      mount.config.principal,
      'read'
    );
    if (
      authorization.decision !== 'allow' ||
      authorization.allowedHits.length !== 1
    ) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        `Knolo policy denies read access to object ${request.objectId}.`
      );
    }
    const object = mount.image.objects.find(
      (candidate) => candidate.id === request.objectId
    );
    if (!object) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Verified image object lookup failed.'
      );
    }
    const excerpt = readExcerpt(
      object.bytes,
      request.start,
      request.end,
      this.#config.maxExcerptBytes
    );
    return {
      imageId: mount.config.id,
      objectId: object.id,
      kind: object.kind,
      content: excerpt.text,
      start: excerpt.start,
      end: excerpt.end,
      stateRoot: mount.image.stateRoot,
    };
  }

  async verify(
    imageId: string | undefined,
    caller: KnoloCaller
  ): Promise<KnoloVerification[]> {
    const mounts = imageId
      ? [this.requireMount(imageId, caller)]
      : this.selectMounts(undefined, caller);
    const results: KnoloVerification[] = [];
    for (const mount of mounts) {
      const checked = await loadMount(mount.config, this.#config.maxImageBytes);
      const fresh = await sourceFreshness(
        checked.config,
        this.#config.grokHome
      );
      appendOwnV1(results, {
        imageId: checked.config.id,
        byteSha256: checked.byteSha256,
        stateRoot: checked.image.stateRoot,
        commitDigest: checked.image.commitDigest,
        valid: true,
        ...(fresh ? { builtAt: fresh.builtAt, stale: fresh.stale } : {}),
      });
    }
    return results;
  }

  status(caller: KnoloCaller): KnoloStatus[] {
    return this.selectMounts(undefined, caller).map((mount) => ({
      imageId: mount.config.id,
      stateRoot: mount.image.stateRoot,
      source: 'local',
      status: 'ready',
    }));
  }

  async statusWithFreshness(caller: KnoloCaller): Promise<KnoloStatus[]> {
    const rows = this.status(caller);
    const grokHome = this.#config.grokHome;
    return Promise.all(
      rows.map(async (row) => {
        const mount = this.#mounts.get(row.imageId);
        if (!mount) return row;
        const fresh = await sourceFreshness(mount.config, grokHome);
        return fresh ? { ...row, ...fresh } : row;
      })
    );
  }

  mountedFiles(): Array<{ path: string; size: bigint; mtimeNs: bigint }> {
    return [...this.#mounts.values()].map((mount) => ({
      path: mount.config.path,
      size: mount.size,
      mtimeNs: mount.mtimeNs,
    }));
  }

  async verifyReceipt(receiptId: string): Promise<void> {
    if (!/^qr_[a-f0-9]{24}$/u.test(receiptId)) {
      throw new KnoloPluginError('QUERY_INVALID', 'Invalid Knolo receipt ID.');
    }
    const receiptPath = path.join(this.#config.auditDir, `${receiptId}.json`);
    let receipt: KnoloQueryReceiptV1;
    try {
      // Windows editors and PowerShell save UTF-8 with a byte order mark, which
      // readFile keeps and JSON.parse rejects.
      // Every object is rebuilt with a null prototype, so an optional field
      // absent from the file is never read from a polluted Object.prototype.
      receipt = JSON.parse(
        (await readFile(receiptPath, 'utf8')).replace(/^\uFEFF/, ''),
        nullPrototypeJsonReviver
      ) as KnoloQueryReceiptV1;
    } catch {
      throw new KnoloPluginError('NOT_FOUND', 'Knolo receipt was not found.');
    }
    // A receipt file that holds an array or a primitive has no own fields;
    // reading them would consult Array.prototype or another prototype.
    if (
      receipt === null ||
      typeof receipt !== 'object' ||
      arrayIsArrayV1(receipt)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt must be a JSON object.'
      );
    }
    const configuredMount = this.#mounts.get(receipt.imageId);
    if (!configuredMount) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        'The receipt image is not mounted.'
      );
    }
    const mount = await loadMount(
      configuredMount.config,
      this.#config.maxImageBytes
    );
    if (mount.image.stateRoot !== receipt.stateRoot) {
      throw new KnoloPluginError(
        'STATE_ROOT_MISMATCH',
        'The receipt image is not mounted at its recorded root.'
      );
    }
    if (mount.byteSha256 !== receipt.byteSha256) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'The receipt byte digest does not match the mounted image.'
      );
    }
    const { recordDigest, ...body } = receipt;
    if (recordDigest !== receiptDigest(body)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt digest mismatch.'
      );
    }
    const recordedMatcher = receiptTextMatcher(receipt);
    if (recordedMatcher === null) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt version does not match its text query matcher.'
      );
    }
    assertCoreSupportsMatcher(recordedMatcher);
    verifyKnowledgeQueryResultV5(mount.image, receipt.queryResult);
    const authorization = evaluateKnowledgeQueryPolicyV5(
      mount.image,
      receipt.queryResult,
      mount.policy,
      mount.config.principal,
      'query'
    );
    // JSON text without toJSON lookups: a polluted toJSON cannot make a
    // different recorded authorization serialize like the expected one.
    if (jsonTextOf(authorization) !== jsonTextOf(receipt.authorization)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt authorization mismatch.'
      );
    }
    if (receipt.hitCount !== undefined) {
      if (
        !Number.isSafeInteger(receipt.hitCount) ||
        receipt.hitCount < 0 ||
        receipt.hitCount !== authorization.allowedHits.length
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt hit count does not match the result.'
        );
      }
    }
    if (!receiptQueryTextMatchesPlan(receipt, recordedMatcher)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt query text does not match its plan.'
      );
    }
    if (!receiptMatchAgreesWithResult(receipt)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt match does not agree with its result.'
      );
    }
    if (
      receipt.durationMs !== undefined &&
      (!Number.isSafeInteger(receipt.durationMs) || receipt.durationMs < 0)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt duration is invalid.'
      );
    }
    for (const entry of receipt.returned) {
      if (
        !authorization.allowedHits.some(
          (hit) => hit.objectId === entry.objectId
        )
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt returned an unauthorized object.'
        );
      }
      const object = mount.image.objects.find(
        (candidate) => candidate.id === entry.objectId
      );
      if (
        !object ||
        entry.start < 0 ||
        entry.end < entry.start ||
        entry.end > object.bytes.length
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt contains an invalid evidence range.'
        );
      }
      readExcerpt(
        object.bytes,
        entry.start,
        entry.end,
        this.#config.maxExcerptBytes
      );
    }
  }

  private selectMounts(
    imageIds: string[] | undefined,
    caller: KnoloCaller
  ): MountSnapshot[] {
    assertCaller(caller);
    if (imageIds === undefined) {
      const visible = this.#config.mounts
        .filter((mount) => mount.agents.includes(caller.agentId))
        .map((mount) => this.requireMount(mount.id, caller));
      if (!visible.length) {
        throw new KnoloPluginError(
          'ACCESS_DENIED',
          `Agent ${caller.agentId} cannot access any mounted image.`
        );
      }
      return visible;
    }
    if (!Array.isArray(imageIds) || !imageIds.length) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'At least one mounted image is required.'
      );
    }
    if (new Set(imageIds).size !== imageIds.length) {
      throw new KnoloPluginError('QUERY_INVALID', 'Image IDs must be unique.');
    }
    return imageIds.map((id) => this.requireMount(id, caller));
  }

  private requireMount(imageId: string, caller: KnoloCaller): MountSnapshot {
    assertCaller(caller);
    const mount = this.#mounts.get(imageId);
    if (!mount) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        `Knolo image ${imageId} is not mounted.`
      );
    }
    if (!mount.config.agents.includes(caller.agentId)) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        `Agent ${caller.agentId} cannot access image ${imageId}.`
      );
    }
    return mount;
  }

  readAuthorizedMount(
    imageId: string,
    caller: KnoloCaller
  ): KnoloAuthorizedMount {
    const mount = this.requireMount(imageId, caller);
    if (!authorizeChunkQuery(mount.policy, mount.config.principal)) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        `Knolo policy denies query access to image ${mount.config.id}.`
      );
    }
    return {
      id: mount.config.id,
      image: mount.image,
      policy: mount.policy,
      byteSha256: mount.byteSha256,
      principal: mount.config.principal,
      stateRoot: mount.image.stateRoot,
    };
  }

  hasKiteMount(): boolean {
    return this.#config.mounts.some((mount) => mount.kite === true);
  }

  async evaluateKite(
    request: KnoloKiteRequest,
    caller: KnoloCaller
  ): Promise<KnoloKiteEvaluation> {
    const prepared = await this.prepareKite(request, caller);
    const api = await loadKite();
    let evaluation: Omit<KnoloKiteEvaluation, 'receiptId'>;
    let outcome: KnoloEvidenceOutcome;
    try {
      const result = await api.evaluateKiteSession(
        api.createKiteSession(kiteSessionInput(prepared.bytes, request)),
        kiteOptions(request)
      );
      const invarianceRoot = invarianceOf(result.certificate);
      evaluation = {
        verdict: result.verdict,
        met: asList(result.met),
        unmet: asList(result.unmet),
        invarianceRoot,
        certificate: result.certificate ?? null,
        ...(result.verdict === 'BOUND_EXCEEDED'
          ? { code: 'BOUND_EXCEEDED' }
          : {}),
      };
      outcome = {
        status: result.verdict,
        ...(invarianceRoot ? { roots: { invarianceRoot } } : {}),
        ...(result.verdict === 'BOUND_EXCEEDED'
          ? { code: 'BOUND_EXCEEDED' }
          : {}),
      };
    } catch (error) {
      const failure = kiteFailure(error);
      if (!failure) throw error;
      evaluation = {
        verdict: failure.code === 'BOUND_EXCEEDED' ? 'BOUND_EXCEEDED' : null,
        met: [],
        unmet: [],
        invarianceRoot: null,
        certificate: null,
        code: failure.code,
        message: failure.message,
      };
      outcome = { ok: false, code: failure.code };
    }
    const receipt = await this.writeKiteReceipt(
      prepared,
      caller,
      'knolo_kite_evaluate',
      outcome
    );
    return { ...evaluation, receiptId: receipt.receiptId };
  }

  async verifyKite(
    request: KnoloKiteVerifyRequest,
    caller: KnoloCaller
  ): Promise<KnoloKiteVerification> {
    assertKiteJsonSize('certificate', request.certificate);
    const prepared = await this.prepareKite(request, caller);
    const api = await loadKite();
    let verification: Omit<KnoloKiteVerification, 'receiptId'>;
    let outcome: KnoloEvidenceOutcome;
    try {
      const verified = await api.verifyKiteCertificate({
        ...kiteSessionInput(prepared.bytes, request),
        ...kiteOptions(request),
        certificate: request.certificate,
      });
      if (verified.ok) {
        verification = {
          ok: true,
          verdict: verified.verdict,
          invarianceRoot: verified.invarianceRoot,
        };
        outcome = {
          ok: true,
          ...(verified.verdict ? { status: verified.verdict } : {}),
          roots: { invarianceRoot: verified.invarianceRoot },
        };
      } else {
        verification = {
          ok: false,
          code: verified.code,
          message: verified.message,
        };
        outcome = { ok: false, code: verified.code };
      }
    } catch (error) {
      const failure = kiteFailure(error);
      if (!failure) throw error;
      verification = {
        ok: false,
        code: failure.code,
        message: failure.message,
      };
      outcome = { ok: false, code: failure.code };
    }
    const receipt = await this.writeKiteReceipt(
      prepared,
      caller,
      'knolo_kite_verify',
      outcome
    );
    return { ...verification, receiptId: receipt.receiptId };
  }

  private async prepareKite(
    request: KnoloKiteRequest,
    caller: KnoloCaller
  ): Promise<PreparedKite> {
    for (const name of [
      'contract',
      'rules',
      'completeness',
      'changes',
      'bounds',
      'graph',
    ] as const) {
      if (request[name] !== undefined) assertKiteJsonSize(name, request[name]);
    }
    if (request.question !== undefined) {
      assertKiteTextSize('question', request.question);
    }
    if (typeof request.asOf === 'string')
      assertKiteTextSize('asOf', request.asOf);
    const authorized = this.readAuthorizedMount(request.mountId, caller);
    const mount = this.requireMount(request.mountId, caller);
    if (mount.config.kite !== true) {
      throw new KnoloPluginError(
        'IMAGE_UNAVAILABLE',
        `Mount ${authorized.id} has no KITE opt-in.`
      );
    }
    const graphSha256 = kiteGraphSha256(request.graph);
    const bytes = await readPinnedImage(mount, this.#config.maxImageBytes);
    return { mount, bytes, graphSha256 };
  }

  private async writeKiteReceipt(
    prepared: PreparedKite,
    caller: KnoloCaller,
    tool: 'knolo_kite_evaluate' | 'knolo_kite_verify',
    outcome: KnoloEvidenceOutcome
  ): Promise<KnoloEvidenceReceiptV1> {
    return this.writeEvidenceReceipt({
      imageId: prepared.mount.config.id,
      byteSha256: prepared.mount.byteSha256,
      stateRoot: prepared.mount.image.stateRoot,
      caller,
      tool,
      graphSha256: prepared.graphSha256,
      outcome,
    });
  }

  async writeEvidenceReceipt(
    input: {
      imageId: string;
      byteSha256: string;
      stateRoot: string;
      caller: KnoloCaller;
      tool: KnoloEvidenceTool;
      graphSha256: string | null;
      outcome: KnoloEvidenceOutcome;
    },
    assertCurrent?: () => void
  ): Promise<KnoloEvidenceReceiptV1> {
    assertCaller(input.caller);
    if (!EVIDENCE_TOOLS.has(input.tool)) {
      throw new KnoloPluginError('QUERY_INVALID', 'Unknown evidence tool.');
    }
    if (
      !isSafeIdentifier(input.imageId) ||
      !SHA256_PATTERN.test(input.byteSha256) ||
      !ROOT_PATTERN.test(input.stateRoot)
    ) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Evidence receipt pins are invalid.'
      );
    }
    if (input.graphSha256 !== null && !SHA256_PATTERN.test(input.graphSha256)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Evidence receipt graph hash is invalid.'
      );
    }
    return this.enqueueAudit(() =>
      this.writeEvidenceReceiptUnlocked(input, assertCurrent)
    );
  }

  private enqueueAudit<T>(work: () => Promise<T>): Promise<T> {
    const operation = this.#auditWriteTail.then(work);
    this.#auditWriteTail = operation.then(
      () => undefined,
      () => undefined
    );
    return operation;
  }

  private async writeReceipt(
    input: Omit<
      KnoloQueryReceiptV1,
      'version' | 'receiptId' | 'recordDigest' | 'createdAt'
    >,
    assertCurrent?: () => void
  ): Promise<KnoloQueryReceiptV1> {
    return this.enqueueAudit(() =>
      this.writeReceiptUnlocked(input, assertCurrent)
    );
  }

  private async writeReceiptUnlocked(
    input: Omit<
      KnoloQueryReceiptV1,
      'version' | 'receiptId' | 'recordDigest' | 'createdAt'
    >,
    assertCurrent?: () => void
  ): Promise<KnoloQueryReceiptV1> {
    const createdAt = new Date().toISOString();
    const receiptId = `qr_${randomUUID().replaceAll('-', '').slice(0, 24)}`;
    const body = {
      version:
        input.queryResult.plan.textQuery?.matcher === 'unicode-nfkc-v2'
          ? OPENCLAW_KNOLO_RECEIPT_VERSION_V2
          : OPENCLAW_KNOLO_RECEIPT_VERSION,
      receiptId,
      createdAt,
      ...input,
    } satisfies Omit<KnoloQueryReceiptV1, 'recordDigest'>;
    const receipt = { ...body, recordDigest: receiptDigest(body) };
    let temporary: string | undefined;
    try {
      assertCurrent?.();
      await mkdir(this.#config.auditDir, { recursive: true, mode: 0o700 });
      const serialized = `${JSON.stringify(receipt)}\n`;
      await makeAuditSpace(
        this.#config.auditDir,
        this.#config.maxAuditRecords,
        this.#config.maxAuditBytes,
        new TextEncoder().encode(serialized).byteLength,
        assertCurrent
      );
      const target = path.join(this.#config.auditDir, `${receiptId}.json`);
      temporary = path.join(
        this.#config.auditDir,
        `.${receiptId}.${randomUUID()}.tmp`
      );
      assertCurrent?.();
      await writeFile(temporary, serialized, {
        mode: 0o600,
      });
      assertCurrent?.();
      await rename(temporary, target);
      temporary = undefined;
    } catch (error) {
      throw new KnoloPluginError(
        'AUDIT_UNAVAILABLE',
        `Could not persist the Knolo query record: ${safeErrorMessage(error)}`
      );
    } finally {
      if (temporary) await unlink(temporary).catch(() => {});
    }
    return receipt;
  }

  private async writeEvidenceReceiptUnlocked(
    input: {
      imageId: string;
      byteSha256: string;
      stateRoot: string;
      caller: KnoloCaller;
      tool: KnoloEvidenceTool;
      graphSha256: string | null;
      outcome: KnoloEvidenceOutcome;
    },
    assertCurrent?: () => void
  ): Promise<KnoloEvidenceReceiptV1> {
    const createdAt = new Date().toISOString();
    const receiptId = `er_${randomUUID().replaceAll('-', '').slice(0, 24)}`;
    const body = {
      version: KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
      receiptId,
      createdAt,
      imageId: input.imageId,
      byteSha256: input.byteSha256,
      stateRoot: input.stateRoot,
      caller: input.caller,
      tool: input.tool,
      graphSha256: input.graphSha256,
      outcome: input.outcome,
    } satisfies Omit<KnoloEvidenceReceiptV1, 'recordDigest'>;
    const receipt = { ...body, recordDigest: evidenceReceiptDigest(body) };
    let temporary: string | undefined;
    try {
      assertCurrent?.();
      await mkdir(this.#config.auditDir, { recursive: true, mode: 0o700 });
      const serialized = `${JSON.stringify(receipt)}\n`;
      await makeAuditSpace(
        this.#config.auditDir,
        this.#config.maxAuditRecords,
        this.#config.maxAuditBytes,
        new TextEncoder().encode(serialized).byteLength,
        assertCurrent
      );
      const target = path.join(this.#config.auditDir, `${receiptId}.json`);
      temporary = path.join(
        this.#config.auditDir,
        `.${receiptId}.${randomUUID()}.tmp`
      );
      assertCurrent?.();
      await writeFile(temporary, serialized, { mode: 0o600 });
      assertCurrent?.();
      await rename(temporary, target);
      temporary = undefined;
    } catch (error) {
      throw new KnoloPluginError(
        'AUDIT_UNAVAILABLE',
        `Could not persist the Knolo evidence record: ${safeErrorMessage(error)}`
      );
    } finally {
      if (temporary) await unlink(temporary).catch(() => {});
    }
    return receipt;
  }
}

function normalizeConfig(input: KnoloPluginConfig): NormalizedConfig {
  // Validated and used only through a copy of the caller's own data
  // properties, in null-prototype records: an optional field the caller does
  // not set (grokHome, maxHits, a mount's sourceRoots...) is never read from
  // a polluted Object.prototype, and an accessor is rejected without being
  // called.
  const config = ownConfigDataV1(input) as KnoloPluginConfig;
  if (!config || typeof config !== 'object' || !Array.isArray(config.mounts)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo configuration requires mounts.'
    );
  }
  if (!config.auditDir || typeof config.auditDir !== 'string') {
    throw new KnoloPluginError(
      'AUDIT_UNAVAILABLE',
      'Knolo configuration requires auditDir.'
    );
  }
  const ids = new Set<string>();
  const mounts = config.mounts.map((mount) => {
    if (!mount || !isSafeIdentifier(mount.id) || ids.has(mount.id)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo mount IDs must be unique and safe.'
      );
    }
    ids.add(mount.id);
    if (
      !mount.path ||
      !mount.policyPath ||
      !SHA256_PATTERN.test(mount.sha256) ||
      !ROOT_PATTERN.test(mount.stateRoot)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} has invalid pins.`
      );
    }
    if (
      !Array.isArray(mount.agents) ||
      !mount.agents.length ||
      mount.agents.some((agent) => !agent || typeof agent !== 'string')
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} must allow at least one agent.`
      );
    }
    if (!mount.principal || typeof mount.principal !== 'string') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} requires a principal.`
      );
    }
    if (mount.kite !== undefined && mount.kite !== true) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} has an invalid KITE opt-in.`
      );
    }
    if (
      mount.builtAt !== undefined &&
      (typeof mount.builtAt !== 'string' || mount.builtAt.length === 0)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} has an invalid builtAt.`
      );
    }
    if (
      mount.sourceDigest !== undefined &&
      !SHA256_PATTERN.test(mount.sourceDigest)
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} has an invalid source digest.`
      );
    }
    if (
      mount.sourceRoots !== undefined &&
      (!Array.isArray(mount.sourceRoots) ||
        mount.sourceRoots.some(
          (root) => typeof root !== 'string' || !path.isAbsolute(root)
        ))
    ) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `Knolo mount ${mount.id} source roots must be absolute paths.`
      );
    }
    return ownConfigDataV1({
      ...mount,
      agents: [...new Set(mount.agents)],
    }) as KnoloMountConfig;
  });
  if (!mounts.length)
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo configuration requires at least one mount.'
    );
  return ownConfigDataV1({
    mounts,
    ...(typeof config.grokHome === 'string' && path.isAbsolute(config.grokHome)
      ? { grokHome: config.grokHome }
      : {}),
    auditDir: path.resolve(config.auditDir),
    maxImageBytes: positiveInteger(
      config.maxImageBytes,
      DEFAULT_MAX_IMAGE_BYTES,
      512 * 1024 * 1024,
      'maxImageBytes'
    ),
    maxHits: positiveInteger(config.maxHits, DEFAULT_MAX_HITS, 1000, 'maxHits'),
    maxExcerptBytes: positiveInteger(
      config.maxExcerptBytes,
      DEFAULT_MAX_EXCERPT_BYTES,
      64 * 1024,
      'maxExcerptBytes'
    ),
    maxQueryBytes: positiveInteger(
      config.maxQueryBytes,
      DEFAULT_MAX_QUERY_BYTES,
      16 * 1024,
      'maxQueryBytes'
    ),
    maxAuditRecords: positiveInteger(
      config.maxAuditRecords,
      DEFAULT_MAX_AUDIT_RECORDS,
      1_000_000,
      'maxAuditRecords'
    ),
    maxAuditBytes: positiveInteger(
      config.maxAuditBytes,
      DEFAULT_MAX_AUDIT_BYTES,
      1024 * 1024 * 1024,
      'maxAuditBytes'
    ),
    textMatcher: normalizeTextMatcher(ownTextMatcherField(config)),
  }) as NormalizedConfig;
}

// config.textMatcher, read once from its own descriptor: undefined (legacy-v1)
// when it is missing, even if a polluted Object.prototype has one; an accessor
// is rejected without being called.
function ownTextMatcherField(config: object): unknown {
  const descriptor = reflectGetOwnPropertyDescriptorV1(config, 'textMatcher');
  if (descriptor === undefined) return undefined;
  if (!hasOwnPropertyV1(descriptor, 'value'))
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo textMatcher must be a data property, not an accessor.'
    );
  return descriptor.value;
}

function normalizeTextMatcher(value: unknown): KnoloTextMatcher {
  if (value === undefined) return 'legacy-v1';
  if (value !== 'legacy-v1' && value !== 'unicode-nfkc-v2')
    throw new KnoloPluginError(
      'QUERY_INVALID',
      "Knolo textMatcher must be 'legacy-v1' or 'unicode-nfkc-v2'."
    );
  assertCoreSupportsMatcher(value);
  return value;
}

async function loadMount(
  config: KnoloMountConfig,
  maxImageBytes: number
): Promise<MountSnapshot> {
  let size: bigint;
  let mtimeNs: bigint;
  let bytes: Uint8Array;
  try {
    const metadata = await stat(config.path, { bigint: true });
    if (!metadata.isFile() || metadata.size > BigInt(maxImageBytes)) {
      throw new Error(
        `image must be a file no larger than ${maxImageBytes} bytes`
      );
    }
    size = metadata.size;
    mtimeNs = metadata.mtimeNs;
    bytes = new Uint8Array(await readFile(config.path));
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not load image ${config.id}: ${safeErrorMessage(error)}`
    );
  }
  const byteSha256 = sha256(bytes);
  if (byteSha256 !== config.sha256) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Image ${config.id} does not match its SHA-256 pin.`
    );
  }
  let image: KnowledgeImageV5;
  try {
    verifyKnowledgeImageV5(bytes);
    image = mountKnowledgeImageV5(bytes);
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Image ${config.id} failed V5 verification: ${safeErrorMessage(error)}`
    );
  }
  if (image.stateRoot !== config.stateRoot) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Image ${config.id} does not match its state-root pin.`
    );
  }
  let policy: KnowledgePolicyV1;
  try {
    // Windows editors and PowerShell save UTF-8 with a byte order mark, which
    // readFile keeps and JSON.parse rejects.
    policy = JSON.parse(
      (await readFile(config.policyPath, 'utf8')).replace(/^\uFEFF/, '')
    ) as KnowledgePolicyV1;
    if (knowledgePolicyRootV5(policy) !== image.commit.policyRoot) {
      throw new Error('policy root does not match the image commit');
    }
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Policy for image ${config.id} is invalid: ${safeErrorMessage(error)}`
    );
  }
  return { config, image, policy, byteSha256, size, mtimeNs };
}

function normalizeQuery(
  query: string,
  maxBytes: number,
  matcher: KnoloTextMatcher
): string {
  if (typeof query !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', 'query must be a string.');
  }
  // A lone surrogate is rejected here, as a query error, before the core
  // rejects the plan term.
  if (matcher === 'unicode-nfkc-v2' && hasLoneSurrogate(query)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      "query must be well-formed UTF-16 when textMatcher is 'unicode-nfkc-v2'."
    );
  }
  // unicode-nfkc-v2 folds with the frozen Unicode 17.0 tables in @knolo/core,
  // so the plan's terms do not depend on the host's Unicode data.
  const normalized =
    matcher === 'unicode-nfkc-v2'
      ? foldTextV2(query)
      : query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!normalized)
    throw new KnoloPluginError('QUERY_INVALID', 'query must not be empty.');
  if (new TextEncoder().encode(normalized).length > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `query exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
  return normalized;
}

function normalizeLimit(limit: number | undefined, maximum: number): number {
  const value = limit ?? maximum;
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `limit must be an integer between 1 and ${maximum}.`
    );
  }
  return value;
}

function readExcerpt(
  bytes: Uint8Array,
  requestedStart: number | undefined,
  requestedEnd: number | undefined,
  maximum: number
) {
  const start = requestedStart ?? 0;
  const requested = requestedEnd ?? bytes.length;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(requested) ||
    start < 0 ||
    requested < start ||
    requested > bytes.length
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Evidence byte range is invalid.'
    );
  }
  if (requested === start) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Evidence byte range must not be empty.'
    );
  }
  const end = Math.min(requested, start + maximum);
  const excerpt = bytes.slice(start, end);
  try {
    return { text: decoder.decode(excerpt), start, end };
  } catch {
    if (end === requested) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Evidence object is not valid UTF-8.'
      );
    }
    const trim = incompleteUtf8SuffixLength(excerpt);
    if (!trim || trim >= excerpt.length) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Evidence object is not valid UTF-8.'
      );
    }
    const safeEnd = end - trim;
    try {
      return {
        text: decoder.decode(bytes.slice(start, safeEnd)),
        start,
        end: safeEnd,
      };
    } catch {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Evidence object is not valid UTF-8.'
      );
    }
  }
}

function incompleteUtf8SuffixLength(bytes: Uint8Array): number {
  let index = bytes.length - 1;
  let continuations = 0;
  while (index >= 0 && (bytes[index] & 0xc0) === 0x80) {
    continuations++;
    index--;
  }
  if (index < 0) return 0;
  const lead = bytes[index];
  const expectedContinuations =
    lead >= 0xc2 && lead <= 0xdf
      ? 1
      : lead >= 0xe0 && lead <= 0xef
        ? 2
        : lead >= 0xf0 && lead <= 0xf4
          ? 3
          : 0;
  return continuations < expectedContinuations ? continuations + 1 : 0;
}

async function makeAuditSpace(
  auditDir: string,
  maxRecords: number,
  maxBytes: number,
  incomingBytes: number,
  assertCurrent?: () => void
): Promise<void> {
  if (incomingBytes > maxBytes) {
    throw new Error('receipt exceeds configured maxAuditBytes');
  }
  const entries = await readdir(auditDir, { withFileTypes: true });
  const receipts = await Promise.all(
    entries
      .filter(
        (entry) => entry.isFile() && RECEIPT_FILE_PATTERN.test(entry.name)
      )
      .map(async (entry) => {
        const receiptPath = path.join(auditDir, entry.name);
        const metadata = await stat(receiptPath);
        return {
          name: entry.name,
          size: metadata.size,
          modified: metadata.mtimeMs,
        };
      })
  );
  receipts.sort(
    (left, right) =>
      left.modified - right.modified || left.name.localeCompare(right.name)
  );
  let totalBytes = receipts.reduce((total, receipt) => total + receipt.size, 0);
  while (
    receipts.length >= maxRecords ||
    totalBytes + incomingBytes > maxBytes
  ) {
    const oldest = receipts.shift();
    if (!oldest) break;
    assertCurrent?.();
    await unlink(path.join(auditDir, oldest.name));
    totalBytes -= oldest.size;
  }
  if (receipts.length >= maxRecords || totalBytes + incomingBytes > maxBytes) {
    throw new Error('configured audit retention cannot make space for receipt');
  }
}

function positiveInteger(
  value: number | undefined,
  fallback: number,
  maximum: number,
  name: string
): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > maximum) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${name} must be an integer between 1 and ${maximum}.`
    );
  }
  return resolved;
}

function assertCaller(caller: KnoloCaller): void {
  if (!caller || typeof caller.agentId !== 'string' || !caller.agentId) {
    throw new KnoloPluginError(
      'ACCESS_DENIED',
      'Knolo requires a trusted OpenClaw agent identity.'
    );
  }
}

const BOX_SOURCE_SCOPES = new Set(['files', 'skills', 'memory', 'transcripts']);

async function sourceFreshness(
  mount: KnoloMountConfig,
  grokHome: string | undefined
): Promise<{ builtAt: string; stale: boolean } | undefined> {
  if (
    !grokHome ||
    !mount.builtAt ||
    !mount.sourceDigest ||
    !mount.sourceRoots?.length ||
    !BOX_SOURCE_SCOPES.has(mount.id)
  ) {
    return undefined;
  }
  let digestScopeSources: (input: {
    scope: 'files' | 'skills' | 'memory' | 'transcripts';
    roots: readonly string[];
    grokHome: string;
  }) => Promise<{ sourceDigest: string | null; missingRoot: boolean }>;
  try {
    const specifier = '@knolo/box';
    const loaded = (await import(specifier)) as {
      digestScopeSources?: typeof digestScopeSources;
    };
    if (typeof loaded.digestScopeSources !== 'function') return undefined;
    digestScopeSources = loaded.digestScopeSources;
  } catch {
    return undefined;
  }
  const digest = await digestScopeSources({
    scope: mount.id as 'files' | 'skills' | 'memory' | 'transcripts',
    roots: mount.sourceRoots,
    grokHome,
  });
  return {
    builtAt: mount.builtAt,
    stale:
      digest.sourceDigest === null ||
      digest.sourceDigest !== mount.sourceDigest,
  };
}

function escapeEql(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function textQueryPlan(
  query: string,
  limit: number,
  matcher: KnoloTextMatcher,
  mode?: KnowledgeTextQueryModeV1,
  source?: string
): KnowledgeQueryPlanV1 {
  const parsed = parseKnoloSearch(query, matcher, source);
  return {
    // unicode-nfkc-v2 plans use plan version 2, which cores up to 6.2.5 reject.
    version: matcher === 'unicode-nfkc-v2' ? 2 : 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: {
      mode: mode ?? parsed.mode,
      terms: parsed.terms,
      rank: 'relevance',
      // legacy-v1 plans omit the key, so their bytes and planRoot stay as
      // they were before textQuery.matcher existed.
      ...(matcher === 'unicode-nfkc-v2'
        ? { matcher: 'unicode-nfkc-v2' as const }
        : {}),
    },
  };
}

function searchMatch(
  plan: KnowledgeQueryPlanV1,
  hitCount: number
): KnoloSearchMatch {
  const terms = plan.textQuery?.terms.length ?? 0;
  if (hitCount === 0 || terms === 0 || !plan.textQuery) return 'none';
  return plan.textQuery.mode;
}

// The record digest is not keyed, so it cannot bind the human-readable query
// and match on its own. These are the same checks verifyKnoloReceiptBundleV1
// in @knolo/core applies: every term the replayed plan searched for must come
// from the query text, and match must be the value the replayed result
// implies. Dropped words, stopwords and OR may be absent from the plan.
// openclaw-knolo-query-v1 records never carry textQuery.matcher;
// openclaw-knolo-query-v2 records carry 'unicode-nfkc-v2'. Returns the
// recorded matcher, or null when the version and the plan disagree.
function receiptTextMatcher(
  receipt: KnoloQueryReceiptV1
): KnoloTextMatcher | null {
  // Own data fields of records only, with intrinsics captured at load: a
  // plan or textQuery that is an array or a primitive has no matcher.
  const textQuery = ownRecordField(
    ownRecordField(ownRecordField(receipt, 'queryResult'), 'plan'),
    'textQuery'
  );
  const hasMatcher =
    textQuery !== null &&
    typeof textQuery === 'object' &&
    !arrayIsArrayV1(textQuery) &&
    hasOwnPropertyV1(textQuery, 'matcher');
  const version = ownRecordField(receipt, 'version');
  if (version === OPENCLAW_KNOLO_RECEIPT_VERSION)
    return hasMatcher ? null : 'legacy-v1';
  if (
    version === OPENCLAW_KNOLO_RECEIPT_VERSION_V2 &&
    ownRecordField(textQuery, 'matcher') === 'unicode-nfkc-v2'
  )
    return 'unicode-nfkc-v2';
  return null;
}

function receiptQueryTextMatchesPlan(
  receipt: KnoloQueryReceiptV1,
  matcher: KnoloTextMatcher
): boolean {
  const query: unknown = receipt.query;
  const terms = receipt.queryResult.plan.textQuery?.terms;
  if (typeof query !== 'string' || terms === undefined) return true;
  const unescaped = query.replace(/\\(["\\])/g, '$1');
  const v2 = matcher === 'unicode-nfkc-v2';
  // The recorded query and its unescaped form are folded once each, before
  // the loop; each term is folded once inside it.
  const fold = v2 ? foldTextV2 : foldTextLegacy;
  const foldedQuery = fold(query);
  const foldedUnescaped = fold(unescaped);
  // An indexed loop over the replayed terms: no array iterator or method.
  for (let index = 0; index < terms.length; index++) {
    const text = terms[index].text;
    const found = v2
      ? queryTextHasTermV2(query, unescaped, foldedQuery, foldedUnescaped, text)
      : foldedQuery.includes(text) || foldedUnescaped.includes(text);
    if (!found) return false;
  }
  return true;
}

function foldTextLegacy(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ');
}

// Same rule as verifyKnoloReceiptBundleV1 in @knolo/core: the fold of the term
// is in the fold of the recorded query, or the term is a word that folding
// changes again and the recorded query holds it folded.
// It is a necessary consistency check on substrings, not a proof that the
// plan was derived from the query: it does not check whole words, the mode,
// the phrase flags or the set of terms.
function queryTextHasTermV2(
  query: string,
  unescaped: string,
  foldedQuery: string,
  foldedUnescaped: string,
  term: string
): boolean {
  const folded = foldTextV2(term);
  // A term that folds to nothing matches nothing, so it never comes from a
  // query word.
  if (folded === '') return false;
  if (foldedQuery.includes(folded) || foldedUnescaped.includes(folded))
    return true;
  // The plan may hold the word as the caller wrote it, because folding the
  // folded word again would change it (more than 30 combining marks in a
  // row). The recorded query is already folded. Only then is the folded form
  // of the term compared with the recorded text as it is.
  return (
    foldTextV2(folded) !== folded &&
    (query.includes(folded) || unescaped.includes(folded))
  );
}

function receiptMatchAgreesWithResult(receipt: KnoloQueryReceiptV1): boolean {
  if (receipt.match === undefined) return true;
  if (!SEARCH_MATCHES.has(receipt.match)) return false;
  const { plan, hits } = receipt.queryResult;
  if (plan.textQuery) return receipt.match === searchMatch(plan, hits.length);
  if (receipt.hitCount === undefined) return true;
  return (receipt.match === 'none') === (receipt.hitCount === 0);
}

function parseKnoloSearch(
  query: string,
  matcher: KnoloTextMatcher,
  source?: string
): {
  mode: 'all' | 'any';
  terms: KnowledgeTextQueryTermV1[];
} {
  // A unicode-nfkc-v2 query is already folded and collapsed by normalizeQuery.
  const v2 = matcher === 'unicode-nfkc-v2';
  const tokens = tokenizeSearch(v2 ? query : query.toLowerCase(), v2);
  // The core folds every plan term once more. A folded word that folding
  // changes again (possible past 30 combining marks) is replaced by the word
  // as the caller wrote it, whose fold is that folded word, so the core folds
  // the term once, like the object text. When no such word exists, the query
  // is rejected: no term is ever left for the core to fold twice.
  let preimages: Map<string, string> | undefined;
  const executable = (
    token: KnowledgeTextQueryTermV1
  ): KnowledgeTextQueryTermV1 => {
    if (foldTextV2(token.text) === token.text) return token;
    if (preimages === undefined) {
      preimages = new Map();
      for (const raw of tokenizeSearch(source ?? query, true, false)) {
        const folded = foldTextV2(raw.text);
        if (!preimages.has(folded)) preimages.set(folded, raw.text);
      }
    }
    const text = preimages.get(token.text);
    if (text === undefined)
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'A search word with more than 30 combining marks in a row cannot be searched when no word of the query, as written, folds to it (folding can split or change words, for example through compatibility characters or fullwidth quotes). Remove or shorten the combining marks.'
      );
    return { text, phrase: token.phrase };
  };
  let mode: 'all' | 'any' = 'all';
  const terms: KnowledgeTextQueryTermV1[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!token.phrase && token.text === 'or') {
      mode = 'any';
      continue;
    }
    if (
      !token.phrase &&
      (token.text.length < MIN_SEARCH_TERM_LENGTH ||
        SEARCH_STOPWORDS.has(token.text))
    ) {
      continue;
    }
    const key = token.phrase ? '1\0' + token.text : '0\0' + token.text;
    if (seen.has(key)) continue;
    seen.add(key);
    appendOwnV1(terms, v2 ? executable(token) : token);
  }
  return { mode, terms };
}

function tokenizeSearch(
  query: string,
  v2: boolean,
  foldWords = true
): KnowledgeTextQueryTermV1[] {
  // legacy-v1 keeps the host's \s. A folded unicode-nfkc-v2 query is already
  // collapsed to U+0020 by the frozen fold. The caller's own text (foldWords
  // false) is split on Unicode 17.0 White_Space from @knolo/core, never on the
  // host's \s or String.prototype.trim, which differ for U+0085.
  const isSpace = v2
    ? foldWords
      ? (char: string) => char === ' '
      : (char: string) => coreFoldV2().isWhiteSpace(char.charCodeAt(0))
    : (char: string) => /\s/u.test(char);
  const tidy = v2
    ? (text: string) => coreFoldV2().collapse(text)
    : (text: string) => text.replace(/\s+/gu, ' ').trim();
  const tokens: KnowledgeTextQueryTermV1[] = [];
  let cursor = 0;
  let word = '';
  const pushWord = (): void => {
    // Sentence punctuation around an unquoted word is not part of the term:
    // `ledger?` searches for `ledger`. Inner marks stay (`node.js`, `c++`).
    const text = tidy(word)
      .replace(SEARCH_LEADING_PUNCTUATION, '')
      .replace(SEARCH_TRAILING_PUNCTUATION, '');
    word = '';
    if (text) appendOwnV1(tokens, { text, phrase: false });
  };
  while (cursor < query.length) {
    const char = query[cursor] ?? '';
    if (char === '"') {
      pushWord();
      cursor += 1;
      let phrase = '';
      let closed = false;
      while (cursor < query.length) {
        const next = query[cursor] ?? '';
        cursor += 1;
        if (next === '"') {
          closed = true;
          break;
        }
        if (next === '\\') {
          const escaped = query[cursor];
          if (escaped !== '"' && escaped !== '\\') {
            throw new KnoloPluginError(
              'QUERY_INVALID',
              'Search quotes only escape quotes and backslashes.'
            );
          }
          cursor += 1;
          phrase += escaped ?? '';
          continue;
        }
        phrase += next;
      }
      if (!closed) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'Search phrase is missing its closing quote.'
        );
      }
      const text = tidy(phrase);
      if (text) appendOwnV1(tokens, { text, phrase: true });
      continue;
    }
    if (isSpace(char)) {
      pushWord();
      cursor += 1;
      continue;
    }
    word += char;
    cursor += 1;
  }
  pushWord();
  return tokens;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

type PreparedKite = {
  mount: MountSnapshot;
  bytes: Uint8Array;
  graphSha256: string | null;
};

type KiteSessionResult = {
  verdict: string;
  met: unknown;
  unmet: unknown;
  certificate: unknown;
};

type KiteVerificationResult =
  | { ok: true; invarianceRoot: string; verdict?: string }
  | { ok: false; code: string; message: string };

type KiteModule = {
  createKiteSession: (input: {
    image: Uint8Array;
    contract: unknown;
    rules: unknown;
    completeness?: unknown;
    changes?: unknown;
    bounds?: unknown;
    graph?: unknown;
  }) => unknown;
  evaluateKiteSession: (
    session: unknown,
    options: { question?: string; asOf?: string | null }
  ) => Promise<KiteSessionResult>;
  verifyKiteCertificate: (input: {
    image: Uint8Array;
    contract: unknown;
    rules: unknown;
    certificate: unknown;
    completeness?: unknown;
    changes?: unknown;
    bounds?: unknown;
    graph?: unknown;
    question?: string;
    asOf?: string | null;
  }) => Promise<KiteVerificationResult>;
};

async function loadKite(): Promise<KiteModule> {
  // This package resolves modules as CommonJS-style Node. A literal
  // import() of the kite export is rejected by that setting, and a
  // top-level import would load KITE for hosts that never call it.
  const specifier = '@knolo/core/kite';
  const loaded = (await import(specifier)) as Partial<KiteModule>;
  if (
    !loaded.createKiteSession ||
    !loaded.evaluateKiteSession ||
    !loaded.verifyKiteCertificate
  ) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      'Could not load @knolo/core/kite.'
    );
  }
  return loaded as KiteModule;
}

function kiteSessionInput(bytes: Uint8Array, request: KnoloKiteRequest) {
  return {
    image: bytes,
    contract: request.contract,
    rules: request.rules,
    ...(present(request.completeness)
      ? { completeness: request.completeness }
      : {}),
    ...(present(request.changes) ? { changes: request.changes } : {}),
    ...(present(request.bounds) ? { bounds: request.bounds } : {}),
    ...(present(request.graph) ? { graph: request.graph } : {}),
  };
}

function kiteOptions(request: KnoloKiteRequest): {
  question?: string;
  asOf?: string | null;
} {
  return {
    ...(typeof request.question === 'string'
      ? { question: request.question }
      : {}),
    ...(typeof request.asOf === 'string' || request.asOf === null
      ? { asOf: request.asOf }
      : {}),
  };
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function invarianceOf(certificate: unknown): string | null {
  if (!certificate || typeof certificate !== 'object') return null;
  const root = (certificate as { invarianceRoot?: unknown }).invarianceRoot;
  return typeof root === 'string' ? root : null;
}

function kiteFailure(error: unknown): { code: string; message: string } | null {
  if (!error || typeof error !== 'object') return null;
  const record = error as { name?: unknown; code?: unknown; message?: unknown };
  if (record.name !== 'KiteError' || typeof record.code !== 'string') {
    return null;
  }
  return {
    code: record.code,
    message: typeof record.message === 'string' ? record.message : record.code,
  };
}

function assertKiteJsonSize(name: string, value: unknown): void {
  let encoded: string;
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== 'string') throw new Error('not json');
    encoded = serialized;
  } catch {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} must be a JSON value.`
    );
  }
  if (new TextEncoder().encode(encoded).length > KNOLO_KITE_ARGUMENT_BYTES) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${KNOLO_KITE_ARGUMENT_BYTES} UTF-8 bytes.`
    );
  }
}

function assertKiteTextSize(name: string, value: string): void {
  if (new TextEncoder().encode(value).length > KNOLO_KITE_ARGUMENT_BYTES) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} exceeds ${KNOLO_KITE_ARGUMENT_BYTES} UTF-8 bytes.`
    );
  }
}

function kiteGraphSha256(graph: unknown): string | null {
  if (!present(graph)) return null;
  try {
    return sha256(canonicalCbor(graph as never));
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', 'graph must be a JSON object.');
  }
}

async function readPinnedImage(
  mount: MountSnapshot,
  maxImageBytes: number
): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try {
    const metadata = await stat(mount.config.path, { bigint: true });
    if (!metadata.isFile() || metadata.size > BigInt(maxImageBytes)) {
      throw new Error(
        `image must be a file no larger than ${maxImageBytes} bytes`
      );
    }
    bytes = new Uint8Array(await readFile(mount.config.path));
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Could not read image ${mount.config.id}: ${safeErrorMessage(error)}`
    );
  }
  if (sha256(bytes) !== mount.byteSha256) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Image ${mount.config.id} does not match its SHA-256 pin.`
    );
  }
  return bytes;
}

function receiptDigest(
  receipt: Omit<KnoloQueryReceiptV1, 'recordDigest'>
): string {
  return digestDomain(
    'openclaw-query-receipt',
    canonicalCbor(receipt as never)
  );
}

function evidenceReceiptDigest(
  receipt: Omit<KnoloEvidenceReceiptV1, 'recordDigest'>
): string {
  return createHash('sha256').update(stableJson(receipt)).digest('hex');
}

function stableJson(value: unknown): string {
  return JSON.stringify(canonicalizeJson(value));
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined)
        sorted[key] = canonicalizeJson(source[key]);
    }
    return sorted;
  }
  return value;
}

// Only rule out reads that no object could satisfy. Kind-specific rules are
// evaluated against the real object after the query.
function canReadAnyObject(
  policy: KnowledgePolicyV1,
  principal: string
): boolean {
  const matches = (policy.rules ?? []).filter(
    (rule) =>
      rule.action === 'read' &&
      (rule.principal === undefined || rule.principal === principal)
  );
  if (
    matches.some((rule) => rule.effect === 'deny' && rule.kind === undefined)
  ) {
    return false;
  }
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function authorizeChunkQuery(
  policy: KnowledgePolicyV1,
  principal: string
): boolean {
  const matches = (policy.rules ?? []).filter(
    (rule) =>
      rule.action === 'query' &&
      (rule.principal === undefined || rule.principal === principal) &&
      (rule.kind === undefined || rule.kind.toLowerCase() === 'chunk')
  );
  if (matches.some((rule) => rule.effect === 'deny')) return false;
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function safeErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

export {
  citeReceiptBundle,
  buildVerifiedAnswer,
  KNOLO_VERIFIED_ANSWER_VERSION,
} from './receipt.js';
export type {
  KnoloVerifiedAnswerV1,
  KnoloReceiptBundleCitation,
} from './receipt.js';

// Captured when the module loads, so the receipt checks above do not depend
// on later changes to these built-ins.
const hasOwnPropertyV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;
// A copy of a configuration value that holds only its own data: records
// become null-prototype records of their own enumerable string keys, arrays
// new arrays of their own indices, both written with Object.defineProperty.
// Each property is read once, through its own descriptor; an accessor is
// rejected without being called. So a key that the input does not own (for
// example an optional key on a polluted Object.prototype, such as grokHome or
// autoRebuild) is never seen by the validation or by the code that uses the
// copy, and no inherited setter runs. Built-ins captured when the module
// loads.
const configOwnKeysV1 = Reflect.ownKeys;
const configDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const configDefineV1 = Object.defineProperty;
const configCreateV1 = Object.create;
const configIsArrayV1 = Array.isArray;
const configHasOwnV1 = Function.prototype.call.bind(
  Object.prototype.hasOwnProperty
) as (value: object, key: PropertyKey) => boolean;
const CONFIG_MAX_DEPTH_V1 = 64;

function failConfigV1(message: string, topKey: string): never {
  if (topKey === 'textMatcher')
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Knolo textMatcher must be a data property, not an accessor.'
    );
  throw new KnoloPluginError('IMAGE_INVALID', 'Knolo configuration ' + message);
}

function defineConfigFieldV1(
  target: object,
  key: string,
  value: unknown
): void {
  const descriptor = configCreateV1(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = true;
  descriptor.configurable = true;
  configDefineV1(target, key, descriptor);
}

function configFieldPathV1(at: string, key: string): string {
  return at ? at + '.' + key : key;
}

function configDataFieldV1(source: object, key: string, at: string): unknown {
  const descriptor = configDescriptorV1(source, key);
  if (descriptor === undefined) return undefined;
  if (!configHasOwnV1(descriptor, 'value'))
    failConfigV1(
      configFieldPathV1(at, key) + ' must be a data property, not an accessor.',
      at === '' ? key : ''
    );
  return descriptor.value;
}

function ownConfigDataV1(value: unknown, at = '', depth = 0): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (depth >= CONFIG_MAX_DEPTH_V1)
    failConfigV1((at || 'config') + ' is nested too deeply.', '');
  if (configIsArrayV1(value)) {
    const length = configDataFieldV1(value, 'length', at) as number;
    const copy: unknown[] = [];
    for (let index = 0; index < length; index++) {
      const key = String(index);
      defineConfigFieldV1(
        copy,
        key,
        ownConfigDataV1(
          configDataFieldV1(value, key, at),
          configFieldPathV1(at, key),
          depth + 1
        )
      );
    }
    return copy;
  }
  const copy = configCreateV1(null) as Record<string, unknown>;
  const keys = configOwnKeysV1(value);
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (typeof key !== 'string') continue;
    const descriptor = configDescriptorV1(value, key);
    if (descriptor === undefined || descriptor.enumerable !== true) continue;
    if (!configHasOwnV1(descriptor, 'value'))
      failConfigV1(
        configFieldPathV1(at, key) +
          ' must be a data property, not an accessor.',
        at === '' ? key : ''
      );
    defineConfigFieldV1(
      copy,
      key,
      ownConfigDataV1(descriptor.value, configFieldPathV1(at, key), depth + 1)
    );
  }
  return copy;
}

// Arrays this package builds are filled with Object.defineProperty and a
// null-prototype descriptor, never with push or an index assignment, so an
// index setter added to Array.prototype never runs on them.
const objectDefinePropertyV1 = Object.defineProperty;
const objectCreateV1 = Object.create;
function appendOwnV1<T>(list: T[], value: T): void {
  const descriptor = objectCreateV1(null) as PropertyDescriptor;
  descriptor.value = value;
  descriptor.writable = true;
  descriptor.enumerable = true;
  descriptor.configurable = true;
  objectDefinePropertyV1(list, list.length, descriptor);
}

const reflectGetOwnPropertyDescriptorV1 = Reflect.getOwnPropertyDescriptor;
const arrayIsArrayV1 = Array.isArray;

// The value of an own data property of a record (an object that is not an
// array), read from its descriptor; undefined for anything else.
function ownRecordField(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object' || arrayIsArrayV1(value))
    return undefined;
  const descriptor = reflectGetOwnPropertyDescriptorV1(value, key);
  return descriptor !== undefined && hasOwnPropertyV1(descriptor, 'value')
    ? descriptor.value
    : undefined;
}

const reflectOwnKeysV1 = Reflect.ownKeys;
const jsonStringifyV1 = JSON.stringify;

// The JSON text JSON.stringify gives for JSON-shaped data (records, arrays,
// JSON primitives), read only through own data descriptors and without any
// toJSON lookup, so a polluted Object.prototype.toJSON or
// Array.prototype.toJSON cannot make two values serialize alike. Same
// function as jsonTextV1 in @knolo/core (internal there). An accessor is
// rejected without being called.
function jsonTextOf(value: unknown): string | undefined {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'string' || type === 'number')
    return jsonStringifyV1(value) as string;
  if (type === 'boolean') return value ? 'true' : 'false';
  if (type === 'bigint')
    throw new TypeError('Do not know how to serialize a BigInt');
  if (type !== 'object') return undefined;
  const source = value as object;
  const own = (key: string): unknown => {
    const descriptor = reflectGetOwnPropertyDescriptorV1(source, key);
    if (descriptor === undefined) return undefined;
    if (!hasOwnPropertyV1(descriptor, 'value'))
      throw new TypeError('JSON input must not hold an accessor.');
    return descriptor.value;
  };
  if (arrayIsArrayV1(source)) {
    const length = own('length') as number;
    let text = '[';
    for (let index = 0; index < length; index++) {
      const item = jsonTextOf(own(`${index}`));
      text += (index > 0 ? ',' : '') + (item === undefined ? 'null' : item);
    }
    return text + ']';
  }
  const keys = reflectOwnKeysV1(source);
  let text = '{';
  let first = true;
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index];
    if (typeof key !== 'string') continue;
    const descriptor = reflectGetOwnPropertyDescriptorV1(source, key);
    if (descriptor === undefined || descriptor.enumerable !== true) continue;
    if (!hasOwnPropertyV1(descriptor, 'value'))
      throw new TypeError('JSON input must not hold an accessor.');
    const item = jsonTextOf(descriptor.value);
    if (item === undefined) continue;
    text += (first ? '' : ',') + (jsonStringifyV1(key) as string) + ':' + item;
    first = false;
  }
  return text + '}';
}

// A UTF-16 code unit in D800-DFFF that is not part of a surrogate pair.
function hasLoneSurrogate(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit < 0xd800 || unit > 0xdfff) continue;
    if (unit <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        index++;
        continue;
      }
    }
    return true;
  }
  return false;
}

// JSON.parse reviver: each parsed object becomes a null-prototype copy of its
// own properties (arrays are kept). JSON.parse only creates own data
// properties, so the copy reads no accessor.
function nullPrototypeJsonReviver(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return value;
  return Object.assign(Object.create(null) as object, value);
}
