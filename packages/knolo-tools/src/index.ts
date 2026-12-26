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

export const OPENCLAW_KNOLO_RECEIPT_VERSION = 'openclaw-knolo-query-v1';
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
  version: typeof OPENCLAW_KNOLO_RECEIPT_VERSION;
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
    const query = normalizeQuery(request.query, this.#config.maxQueryBytes);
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
      let plan = textQueryPlan(query, limit);
      let queryResult = queryKnowledgeImageV5(mount.image, plan);
      // Store partial on the plan so a later verify replays the same hits.
      if (
        plan.textQuery?.mode === 'all' &&
        plan.textQuery.terms.length > 0 &&
        queryResult.hits.length === 0
      ) {
        const probe = queryKnowledgeImageV5(
          mount.image,
          textQueryPlan(query, limit, 'any')
        );
        if (probe.hits.length > 0) {
          plan = textQueryPlan(query, limit, 'partial');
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
      receipts.push({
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
        hits.push({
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
      results.push({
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
      receipt = JSON.parse(
        (await readFile(receiptPath, 'utf8')).replace(/^\uFEFF/, '')
      ) as KnoloQueryReceiptV1;
    } catch {
      throw new KnoloPluginError('NOT_FOUND', 'Knolo receipt was not found.');
    }
    try {
      if (
        !receipt ||
        typeof receipt !== 'object' ||
        Array.isArray(receipt) ||
        hasOwnProtoKey(receipt) ||
        !hasOwn(receipt, 'version') ||
        receipt.version !== OPENCLAW_KNOLO_RECEIPT_VERSION ||
        !hasOwn(receipt, 'receiptId') ||
        receipt.receiptId !== receiptId ||
        !hasOwn(receipt, 'createdAt') ||
        typeof receipt.createdAt !== 'string' ||
        !receipt.createdAt.trim()
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt envelope is invalid.'
        );
      }
      const configuredMount = hasOwn(receipt, 'imageId')
        ? this.#mounts.get(receipt.imageId)
        : undefined;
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
      if (
        !hasOwn(receipt, 'stateRoot') ||
        mount.image.stateRoot !== receipt.stateRoot
      ) {
        throw new KnoloPluginError(
          'STATE_ROOT_MISMATCH',
          'The receipt image is not mounted at its recorded root.'
        );
      }
      if (
        !hasOwn(receipt, 'byteSha256') ||
        mount.byteSha256 !== receipt.byteSha256
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'The receipt byte digest does not match the mounted image.'
        );
      }
      const { recordDigest, ...body } = receipt;
      if (
        !hasOwn(receipt, 'recordDigest') ||
        recordDigest !== receiptDigest(body)
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt digest mismatch.'
        );
      }
      verifyKnowledgeQueryResultV5(mount.image, receipt.queryResult);
      const authorization = evaluateKnowledgeQueryPolicyV5(
        mount.image,
        receipt.queryResult,
        mount.policy,
        mount.config.principal,
        'query'
      );
      if (
        JSON.stringify(authorization) !== JSON.stringify(receipt.authorization)
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt authorization mismatch.'
        );
      }
      if (hasOwn(receipt, 'hitCount') && receipt.hitCount !== undefined) {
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
      if (!receiptQueryTextMatchesPlan(receipt)) {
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
        hasOwn(receipt, 'durationMs') &&
        receipt.durationMs !== undefined &&
        (!Number.isSafeInteger(receipt.durationMs) || receipt.durationMs < 0)
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt duration is invalid.'
        );
      }
      if (!hasOwn(receipt, 'returned') || !Array.isArray(receipt.returned)) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          'Knolo receipt returned entries are invalid.'
        );
      }
      for (const entry of receipt.returned) {
        if (
          !entry ||
          typeof entry !== 'object' ||
          Array.isArray(entry) ||
          !hasOwn(entry, 'objectId') ||
          !hasOwn(entry, 'start') ||
          !hasOwn(entry, 'end') ||
          typeof entry.objectId !== 'string' ||
          !Number.isSafeInteger(entry.start) ||
          !Number.isSafeInteger(entry.end)
        ) {
          throw new KnoloPluginError(
            'IMAGE_INVALID',
            'Knolo receipt contains an invalid evidence range.'
          );
        }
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
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Knolo receipt envelope is invalid.'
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
    const safeCaller = snapshotCaller(caller);
    const safeRequest = snapshotKiteRequest(request);
    const prepared = await this.prepareKite(safeRequest, safeCaller);
    const api = await loadKite();
    let evaluation: Omit<KnoloKiteEvaluation, 'receiptId'>;
    let outcome: KnoloEvidenceOutcome;
    try {
      const result = await api.evaluateKiteSession(
        api.createKiteSession(kiteSessionInput(prepared.bytes, safeRequest)),
        kiteOptions(safeRequest)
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
      if (result.certificate !== null && result.certificate !== undefined) {
        assertKiteJsonSize('certificate', result.certificate);
      }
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
      safeCaller,
      'knolo_kite_evaluate',
      outcome
    );
    return { ...evaluation, receiptId: receipt.receiptId };
  }

  async verifyKite(
    request: KnoloKiteVerifyRequest,
    caller: KnoloCaller
  ): Promise<KnoloKiteVerification> {
    const safeCaller = snapshotCaller(caller);
    let certificate: unknown;
    try {
      if (!request || typeof request !== 'object' || Array.isArray(request)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'KITE request must be an object.'
        );
      }
      certificate = snapshotKiteJson(
        'certificate',
        hasOwn(request, 'certificate') ? request.certificate : undefined
      );
    } catch (error) {
      if (error instanceof KnoloPluginError) throw error;
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'KITE request must be an object.'
      );
    }
    const safeRequest = snapshotKiteRequest(request);
    const prepared = await this.prepareKite(safeRequest, safeCaller);
    const api = await loadKite();
    let verification: Omit<KnoloKiteVerification, 'receiptId'>;
    let outcome: KnoloEvidenceOutcome;
    try {
      const verified = await api.verifyKiteCertificate({
        ...kiteSessionInput(prepared.bytes, safeRequest),
        ...kiteOptions(safeRequest),
        certificate,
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
      safeCaller,
      'knolo_kite_verify',
      outcome
    );
    return { ...verification, receiptId: receipt.receiptId };
  }

  private async prepareKite(
    request: KnoloKiteRequest,
    caller: KnoloCaller
  ): Promise<PreparedKite> {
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
    const caller = snapshotCaller(input.caller);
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
    const outcome = snapshotEvidenceOutcome(input.outcome);
    return this.enqueueAudit(() =>
      this.writeEvidenceReceiptUnlocked(
        {
          imageId: input.imageId,
          byteSha256: input.byteSha256,
          stateRoot: input.stateRoot,
          caller,
          tool: input.tool,
          graphSha256: input.graphSha256,
          outcome,
        },
        assertCurrent
      )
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
    const safeInput = {
      ...input,
      caller: snapshotCaller(input.caller),
    };
    return this.enqueueAudit(() =>
      this.writeReceiptUnlocked(safeInput, assertCurrent)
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
      version: OPENCLAW_KNOLO_RECEIPT_VERSION,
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

function normalizeConfig(config: KnoloPluginConfig): NormalizedConfig {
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
    return { ...mount, agents: [...new Set(mount.agents)] };
  });
  if (!mounts.length)
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      'Knolo configuration requires at least one mount.'
    );
  return {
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
  };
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

function normalizeQuery(query: string, maxBytes: number): string {
  if (typeof query !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', 'query must be a string.');
  }
  const normalized = query.normalize('NFKC').trim().replace(/\s+/gu, ' ');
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
  snapshotCaller(caller);
}

function snapshotCaller(caller: KnoloCaller): KnoloCaller {
  try {
    if (!caller || typeof caller !== 'object' || Array.isArray(caller)) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        'Knolo requires a trusted OpenClaw agent identity.'
      );
    }
    const agentId = hasOwn(caller, 'agentId') ? caller.agentId : undefined;
    if (typeof agentId !== 'string' || !agentId) {
      throw new KnoloPluginError(
        'ACCESS_DENIED',
        'Knolo requires a trusted OpenClaw agent identity.'
      );
    }
    const runId = hasOwn(caller, 'runId') ? caller.runId : undefined;
    const sessionId = hasOwn(caller, 'sessionId')
      ? caller.sessionId
      : undefined;
    return {
      agentId,
      ...(typeof runId === 'string' ? { runId } : {}),
      ...(typeof sessionId === 'string' ? { sessionId } : {}),
    };
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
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
  mode?: KnowledgeTextQueryModeV1
): KnowledgeQueryPlanV1 {
  const parsed = parseKnoloSearch(query);
  return {
    version: 1,
    source: 'knowledge-image-v5',
    kind: 'chunk',
    filters: [],
    search: null,
    limit,
    textQuery: {
      mode: mode ?? parsed.mode,
      terms: parsed.terms,
      rank: 'relevance',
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
function receiptQueryTextMatchesPlan(receipt: KnoloQueryReceiptV1): boolean {
  const query: unknown = receipt.query;
  if (typeof query !== 'string' || !query.trim()) return false;
  const terms = receipt.queryResult.plan.textQuery?.terms;
  if (terms === undefined) return true;
  const raw = foldQueryText(query);
  const unescaped = foldQueryText(query.replace(/\\(["\\])/g, '$1'));
  return terms.every(
    (term) => raw.includes(term.text) || unescaped.includes(term.text)
  );
}

function foldQueryText(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, ' ');
}

function receiptMatchAgreesWithResult(receipt: KnoloQueryReceiptV1): boolean {
  if (receipt.match === undefined) return true;
  if (!SEARCH_MATCHES.has(receipt.match)) return false;
  const { plan, hits } = receipt.queryResult;
  if (plan.textQuery) return receipt.match === searchMatch(plan, hits.length);
  if (receipt.hitCount === undefined) return true;
  return (receipt.match === 'none') === (receipt.hitCount === 0);
}

function parseKnoloSearch(query: string): {
  mode: 'all' | 'any';
  terms: KnowledgeTextQueryTermV1[];
} {
  const tokens = tokenizeSearch(query.toLowerCase());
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
    const key = `${token.phrase ? '1' : '0'}\0${token.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(token);
  }
  return { mode, terms };
}

function tokenizeSearch(query: string): KnowledgeTextQueryTermV1[] {
  const tokens: KnowledgeTextQueryTermV1[] = [];
  let cursor = 0;
  let word = '';
  const pushWord = (): void => {
    // Sentence punctuation around an unquoted word is not part of the term:
    // `ledger?` searches for `ledger`. Inner marks stay (`node.js`, `c++`).
    const text = word
      .replace(/\s+/gu, ' ')
      .trim()
      .replace(SEARCH_LEADING_PUNCTUATION, '')
      .replace(SEARCH_TRAILING_PUNCTUATION, '');
    word = '';
    if (text) tokens.push({ text, phrase: false });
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
      const text = phrase.replace(/\s+/gu, ' ').trim();
      if (text) tokens.push({ text, phrase: true });
      continue;
    }
    if (/\s/u.test(char)) {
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

const MAX_JSON_DEPTH = 64;
const hasOwn = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);
const objectToString = Object.prototype.toString;
const errorConstructor = Error as unknown as {
  isError?: (value: unknown) => boolean;
};
const errorIsError =
  typeof errorConstructor.isError === 'function'
    ? errorConstructor.isError
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(
  Uint8Array.prototype
) as Record<PropertyKey, unknown> | null;
const typedArrayTagGetter = typedArrayPrototype
  ? Object.getOwnPropertyDescriptor(typedArrayPrototype, Symbol.toStringTag)
      ?.get
  : undefined;
const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const dataViewByteLengthGetter = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const mapSizeGetter = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const setSizeGetter = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const dateValueOf = Date.prototype.valueOf;
const regExpSourceGetter = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const weakMapHas = WeakMap.prototype.has;
const weakSetHas = WeakSet.prototype.has;
const promiseThen = Promise.prototype.then;
const numberValueOf = Number.prototype.valueOf;
const stringValueOf = String.prototype.valueOf;
const booleanValueOf = Boolean.prototype.valueOf;
const symbolValueOf = Symbol.prototype.valueOf;
const bigIntValueOf =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const weakProbe = {};
const noop = (): void => {};

function hasInternalSlot(
  fn: ((this: unknown) => unknown) | undefined,
  value: object
): boolean {
  if (!fn) return false;
  try {
    fn.call(value);
    return true;
  } catch {
    return false;
  }
}

function isExoticOrBuiltin(value: object): boolean {
  try {
    if (errorIsError?.(value)) return true;
    if (
      value instanceof Error ||
      value instanceof Date ||
      value instanceof RegExp ||
      value instanceof Map ||
      value instanceof Set ||
      value instanceof WeakMap ||
      value instanceof WeakSet ||
      value instanceof Promise ||
      ArrayBuffer.isView(value) ||
      value instanceof ArrayBuffer ||
      (typeof SharedArrayBuffer !== 'undefined' &&
        value instanceof SharedArrayBuffer)
    ) {
      return true;
    }
    if (typedArrayTagGetter) {
      try {
        if (typedArrayTagGetter.call(value) !== undefined) return true;
      } catch {
        /* not a TypedArray */
      }
    }
    if (
      hasInternalSlot(dataViewByteLengthGetter, value) ||
      hasInternalSlot(arrayBufferByteLengthGetter, value) ||
      hasInternalSlot(sharedArrayBufferByteLengthGetter, value) ||
      hasInternalSlot(mapSizeGetter, value) ||
      hasInternalSlot(setSizeGetter, value) ||
      hasInternalSlot(dateValueOf, value) ||
      hasInternalSlot(regExpSourceGetter, value) ||
      hasInternalSlot(numberValueOf, value) ||
      hasInternalSlot(stringValueOf, value) ||
      hasInternalSlot(booleanValueOf, value) ||
      hasInternalSlot(symbolValueOf, value) ||
      hasInternalSlot(bigIntValueOf, value)
    ) {
      return true;
    }
    try {
      weakMapHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakMap */
    }
    try {
      weakSetHas.call(value, weakProbe);
      return true;
    } catch {
      /* not a WeakSet */
    }
    try {
      promiseThen.call(value, noop, noop);
      return true;
    } catch {
      /* not a Promise */
    }
    if (hasOwn(value, Symbol.toStringTag)) return true;
    const proto = Object.getPrototypeOf(value);
    if (
      proto !== null &&
      proto !== Object.prototype &&
      Symbol.toStringTag in value
    ) {
      return true;
    }
    return objectToString.call(value) !== '[object Object]';
  } catch {
    return true;
  }
}

function hasOwnProtoKey(root: unknown): boolean {
  try {
    const stack: unknown[] = [root];
    const seen = new Set<object>();
    while (stack.length > 0) {
      const current = stack.pop();
      if (typeof current !== 'object' || current === null) {
        continue;
      }
      if (seen.has(current)) {
        continue;
      }
      seen.add(current);
      if (hasOwn(current, '__proto__')) {
        return true;
      }
      for (const key of Object.keys(current)) {
        stack.push((current as Record<string, unknown>)[key]);
      }
    }
    return false;
  } catch {
    return true;
  }
}

function cloneJsonValue(
  value: unknown,
  label: string,
  seen: Set<object>,
  depth = 0
): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum nesting depth.`
    );
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON value.`
      );
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON value.`
    );
  }
  if (seen.has(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON value.`
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (hasOwn(value, '__proto__')) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not contain an own __proto__ property.`
        );
      }
      if (
        hasOwn(value, 'toJSON') &&
        typeof (value as { toJSON?: unknown }).toJSON === 'function'
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not define a custom toJSON method.`
        );
      }
      if (value.length > KNOLO_KITE_ARGUMENT_BYTES) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} exceeds ${KNOLO_KITE_ARGUMENT_BYTES} UTF-8 bytes.`
        );
      }
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        if (!hasOwn(value, i)) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${label} must not contain sparse arrays.`
          );
        }
        out[i] = cloneJsonValue(value[i], label, seen, depth + 1);
      }
      return out;
    }
    if (isExoticOrBuiltin(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON value.`
      );
    }
    const source = value as Record<string, unknown>;
    if (hasOwn(source, '__proto__')) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must not contain an own __proto__ property.`
      );
    }
    if (hasOwn(source, 'toJSON') && typeof source.toJSON === 'function') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must not define a custom toJSON method.`
      );
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
      if (key === '__proto__') {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must not contain an own __proto__ property.`
        );
      }
      const rawChild = source[key];
      if (rawChild === undefined) continue;
      const child = cloneJsonValue(rawChild, label, seen, depth + 1);
      Object.defineProperty(out, key, {
        value: child,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON value.`
    );
  } finally {
    seen.delete(value);
  }
}

function snapshotKiteJson(name: string, value: unknown): unknown {
  let snapshot: unknown;
  let encoded: string;
  try {
    snapshot = cloneJsonValue(value, name, new Set());
    const serialized = JSON.stringify(snapshot);
    if (typeof serialized !== 'string') throw new Error('not json');
    encoded = serialized;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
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
  return snapshot;
}

function snapshotKiteRequest(request: KnoloKiteRequest): KnoloKiteRequest {
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'KITE request must be an object.'
      );
    }
    const record = request as Record<string, unknown>;
    const mountId = hasOwn(record, 'mountId') ? record.mountId : undefined;
    const contract = snapshotKiteJson(
      'contract',
      hasOwn(record, 'contract') ? record.contract : undefined
    );
    const rules = snapshotKiteJson(
      'rules',
      hasOwn(record, 'rules') ? record.rules : undefined
    );
    const out: KnoloKiteRequest = {
      mountId: typeof mountId === 'string' ? mountId : '',
      contract,
      rules,
    };
    for (const name of [
      'completeness',
      'changes',
      'bounds',
      'graph',
    ] as const) {
      const raw = hasOwn(record, name) ? record[name] : undefined;
      if (raw !== undefined) {
        out[name] = snapshotKiteJson(name, raw);
      }
    }
    const question = hasOwn(record, 'question') ? record.question : undefined;
    if (question !== undefined) {
      if (typeof question === 'string') {
        assertKiteTextSize('question', question);
      }
      out.question = question as string;
    }
    const asOf = hasOwn(record, 'asOf') ? record.asOf : undefined;
    if (asOf !== undefined) {
      if (typeof asOf === 'string') {
        assertKiteTextSize('asOf', asOf);
      }
      out.asOf = asOf as string | null;
    }
    return out;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KITE request must be an object.'
    );
  }
}

function snapshotEvidenceOutcome(
  outcome: KnoloEvidenceOutcome
): KnoloEvidenceOutcome {
  try {
    if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Evidence receipt outcome must be an object.'
      );
    }
    return cloneJsonValue(
      outcome,
      'Evidence receipt outcome',
      new Set()
    ) as KnoloEvidenceOutcome;
  } catch (error) {
    if (error instanceof KnoloPluginError) throw error;
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Evidence receipt outcome must be an object.'
    );
  }
}

function invarianceOf(certificate: unknown): string | null {
  try {
    if (
      !certificate ||
      typeof certificate !== 'object' ||
      Array.isArray(certificate)
    )
      return null;
    if (!hasOwn(certificate, 'invarianceRoot')) return null;
    const root = (certificate as { invarianceRoot?: unknown }).invarianceRoot;
    return typeof root === 'string' ? root : null;
  } catch {
    return null;
  }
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
  snapshotKiteJson(name, value);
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

function canonicalizeJson(
  value: unknown,
  seen: Set<object> = new Set(),
  depth = 0
): unknown {
  if (depth > MAX_JSON_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'JSON value exceeds maximum nesting depth.'
    );
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'JSON value must not contain circular references.'
      );
    }
    seen.add(value);
    try {
      return value.map((item) => canonicalizeJson(item, seen, depth + 1));
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    if (seen.has(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'JSON value must not contain circular references.'
      );
    }
    seen.add(value);
    try {
      const source = value as Record<string, unknown>;
      if (hasOwn(source, '__proto__')) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          'JSON value must not contain an own __proto__ property.'
        );
      }
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(source).sort()) {
        if (key === '__proto__') {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            'JSON value must not contain an own __proto__ property.'
          );
        }
        const rawChild = source[key];
        if (rawChild !== undefined) {
          Object.defineProperty(sorted, key, {
            value: canonicalizeJson(rawChild, seen, depth + 1),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
      return sorted;
    } finally {
      seen.delete(value);
    }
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
