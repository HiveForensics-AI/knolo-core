import {
  buildPack,
  type BuildInputDoc,
  type BuildPackOptions,
} from './builder.js';
import type { Pack } from './pack.runtime.js';
import { mountPack } from './pack.runtime.js';
import {
  query as queryPack,
  validateQueryOptions,
  type Hit,
  type QueryOptions,
} from './query.js';
import type { PatchOpV1 } from './patch_pack.js';

export type LivePackOptions = {
  actor?: string;
  graph?: {
    enabled?: boolean;
    maxEdgesPerDoc?: number;
  };
};

type LiveDoc = BuildInputDoc & { id: string };

type BaseDocEntry = {
  index: number;
  id?: string;
  text: string;
  heading?: string;
  namespace?: string;
};

type NormalizedLivePackOptions = {
  graph: {
    enabled: boolean;
    maxEdgesPerDoc?: number;
  };
};

// Only applyPatchPack supplies normalized, base-checked operations.
const replay = Symbol('replay');

export class LivePack {
  public readonly base: Readonly<Pack>;

  private readonly graph: NormalizedLivePackOptions['graph'];
  private readonly analyzer: BuildPackOptions['analyzer'] | undefined;
  private readonly actor: string;
  private patchClock = 0;
  private patchOps: PatchOpV1[] = [];
  private readonly baseEntries: BaseDocEntry[];
  private readonly baseDocsById: Map<string, BaseDocEntry>;
  private overlay = new Map<string, LiveDoc>();
  private tombstones = new Set<string>();
  // Materialized merged view so BM25 sees one corpus-wide IDF.
  private merged: Pack;
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor(base: Pack, opts: LivePackOptions = {}) {
    assertValidBasePack(base);
    if (!isRecordObject(opts)) {
      throw new Error('LivePack options must be an object.');
    }
    this.base = base;
    this.graph = normalizeLiveGraphOptions(base, opts);
    this.analyzer = extractBaseAnalyzer(base);
    this.actor = normalizeLiveActor(ownField(opts, 'actor'));
    this.baseEntries = extractBaseEntries(base);
    this.baseDocsById = indexBaseEntries(this.baseEntries);
    this.merged = base;
  }

  static async [replay](base: Pack, ops: PatchOpV1[]): Promise<LivePack> {
    const live = new LivePack(base);
    // Fold the log into a fresh overlay. Calling the local mutation methods
    // would assign a new actor and clock, and drop already-absent removals.
    for (const op of ops) {
      if (op.op === 'upsert') {
        live.overlay.set(op.id, op.doc);
        live.tombstones.delete(op.id);
      } else if (live.overlay.delete(op.id) || live.baseDocsById.has(op.id)) {
        live.tombstones.add(op.id);
      }
    }
    // Even a removal with no local effect can cancel an older peer's upsert.
    live.patchOps = ops;
    live.patchClock = Math.max(0, ops[ops.length - 1]?.ts ?? 0);
    if (live.overlay.size || live.tombstones.size) {
      live.merged = await buildMergedPack(
        live.baseEntries,
        live.overlay,
        live.tombstones,
        live.graph,
        base.meta.agents,
        live.analyzer
      );
    }
    return live;
  }

  public async addDocument(doc: LiveDoc): Promise<this> {
    const nextDoc = normalizeLiveDocument(doc);
    return this.enqueueMutation(async () => {
      const nextOverlay = new Map(this.overlay);
      const nextTombstones = new Set(this.tombstones);

      nextOverlay.set(nextDoc.id, nextDoc);
      nextTombstones.delete(nextDoc.id);

      const nextMerged = await buildMergedPack(
        this.baseEntries,
        nextOverlay,
        nextTombstones,
        this.graph,
        this.base.meta.agents,
        this.analyzer
      );
      this.recordPatch({ op: 'upsert', id: nextDoc.id, doc: nextDoc });
      this.overlay = nextOverlay;
      this.tombstones = nextTombstones;
      this.merged = nextMerged;
    });
  }

  public async updateDocument(doc: LiveDocumentPatch): Promise<this> {
    const patch = normalizeLivePatch(doc);
    return this.enqueueMutation(async () => {
      const current = this.getMutableDoc(patch.id);
      if (!current) {
        throw new Error(
          `LivePack.updateDocument(...): unknown id "${patch.id}". Use addDocument() to insert new live docs.`
        );
      }

      const nextDoc = mergeLiveDoc(current, patch);
      const nextOverlay = new Map(this.overlay);
      const nextTombstones = new Set(this.tombstones);

      nextOverlay.set(nextDoc.id, nextDoc);
      nextTombstones.delete(nextDoc.id);

      const nextMerged = await buildMergedPack(
        this.baseEntries,
        nextOverlay,
        nextTombstones,
        this.graph,
        this.base.meta.agents,
        this.analyzer
      );
      this.recordPatch({ op: 'upsert', id: nextDoc.id, doc: nextDoc });
      this.overlay = nextOverlay;
      this.tombstones = nextTombstones;
      this.merged = nextMerged;
    });
  }

  public async removeDocument(id: string): Promise<this> {
    const normalizedId = normalizeLiveId(id, 'LivePack.removeDocument(...)');
    return this.enqueueMutation(async () => {
      const current = this.getMutableDoc(normalizedId);
      if (!current) {
        throw new Error(
          `LivePack.removeDocument(...): unknown id "${normalizedId}".`
        );
      }

      const nextOverlay = new Map(this.overlay);
      const nextTombstones = new Set(this.tombstones);

      nextOverlay.delete(normalizedId);
      nextTombstones.add(normalizedId);

      const nextMerged = await buildMergedPack(
        this.baseEntries,
        nextOverlay,
        nextTombstones,
        this.graph,
        this.base.meta.agents,
        this.analyzer
      );
      this.recordPatch({ op: 'remove', id: normalizedId });
      this.overlay = nextOverlay;
      this.tombstones = nextTombstones;
      this.merged = nextMerged;
    });
  }

  public query(q: string, opts: QueryOptions = {}): Hit[] {
    if (typeof q !== 'string') {
      throw new Error('LivePack.query(...): query must be a string.');
    }
    const sanitized = prepareLiveQueryOptions(opts);
    return queryPack(this.merged, q, sanitized);
  }

  public async serialize(): Promise<Uint8Array> {
    await this.mutationQueue;
    const docs = this.collectMergedDocs();
    const buildOpts = createBuildPackOptions(
      this.graph,
      this.base.meta.agents,
      this.analyzer
    );
    return await buildPack(docs, buildOpts);
  }

  /** Return the append-only mutation stream since this LivePack was created. */
  public async serializePatchPack(): Promise<Uint8Array> {
    await this.mutationQueue;
    const { createPatchPack, serializePatchPack } =
      await import('./patch_pack.js');
    return serializePatchPack(createPatchPack(this.base, this.patchOps));
  }

  private recordPatch(input: {
    op: 'upsert' | 'remove';
    id: string;
    doc?: LiveDoc;
  }): void {
    // V1 accepts any finite timestamp. At large magnitudes adding one can
    // round back to the same number, letting a peer win by actor instead.
    const clock = this.patchClock;
    if (clock === Number.MAX_VALUE) {
      throw new RangeError('LivePack cannot append a later finite timestamp.');
    }
    this.patchClock =
      clock + 1 > clock
        ? clock + 1
        : Math.min(Number.MAX_VALUE, clock * (1 + Number.EPSILON));
    if (input.op === 'upsert' && input.doc) {
      this.patchOps.push({
        op: 'upsert',
        id: input.id,
        doc: cloneLiveDoc(input.doc),
        ts: this.patchClock,
        actor: this.actor,
      });
      return;
    }
    this.patchOps.push({
      op: 'remove',
      id: input.id,
      ts: this.patchClock,
      actor: this.actor,
    });
  }

  private async enqueueMutation(task: () => Promise<void>): Promise<this> {
    const run = this.mutationQueue.then(
      () => task(),
      () => task()
    );
    this.mutationQueue = run.then(
      () => undefined,
      () => undefined
    );
    return run.then(() => this);
  }

  private getMutableDoc(id: string): LiveDoc | undefined {
    const overlay = this.overlay.get(id);
    if (overlay) return overlay;
    if (this.tombstones.has(id)) return undefined;

    const base = this.baseDocsById.get(id);
    if (!base) return undefined;
    return baseEntryToDoc(base) as LiveDoc;
  }

  private collectMergedDocs(): BuildInputDoc[] {
    return collectMergedDocsFromState(
      this.baseEntries,
      this.overlay,
      this.tombstones
    );
  }
}

/** Internal factory for patch_pack.ts. */
export const replayPatchOps = LivePack[replay];

export async function createLivePack(
  base: Pack,
  docs: LiveDoc[] = [],
  opts: LivePackOptions = {}
): Promise<LivePack> {
  if (!Array.isArray(docs)) {
    throw new Error('createLivePack(...): docs must be an array.');
  }
  const normalizedDocs: LiveDoc[] = [];
  for (let i = 0; i < docs.length; i += 1) {
    if (!own(docs, i)) {
      throw new Error('createLivePack(...): docs array must not be sparse.');
    }
    normalizedDocs.push(normalizeLiveDocument(docs[i]));
  }
  const live = new LivePack(base, opts);
  for (const doc of normalizedDocs) {
    await live.addDocument(doc);
  }
  return live;
}

type LiveDocumentPatch = {
  id: string;
  text?: string;
  heading?: string;
  namespace?: string;
};

function own(value: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function ownField(value: object, key: string | number): unknown {
  return own(value, key)
    ? (value as Record<string | number, unknown>)[key]
    : undefined;
}

const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE_GETTER = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const PROMISE_THEN = Promise.prototype.then;

function hasIntrinsicSlot(
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  fn: Function | undefined,
  value: unknown,
  ...args: unknown[]
): boolean {
  if (!fn) return false;
  try {
    Reflect.apply(fn, value, args);
    return true;
  } catch {
    return false;
  }
}

function isExoticBuiltinObject(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE_GETTER, value) ||
    hasIntrinsicSlot(MAP_SIZE_GETTER, value) ||
    hasIntrinsicSlot(SET_SIZE_GETTER, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value) ||
    hasIntrinsicSlot(PROMISE_THEN, value)
  );
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  if (isExoticBuiltinObject(value)) {
    return false;
  }
  return true;
}

function assertValidBasePack(base: unknown): asserts base is Pack {
  if (!isRecordObject(base)) {
    throw new Error('LivePack base must be a mounted Pack object.');
  }
  const meta = ownField(base, 'meta');
  const blocks = ownField(base, 'blocks');
  if (!isRecordObject(meta) || !Array.isArray(blocks)) {
    throw new Error('LivePack base must be a mounted Pack object.');
  }
}

function extractBaseAnalyzer(
  base: Pack
): BuildPackOptions['analyzer'] | undefined {
  const analyzer = ownField(base.meta, 'analyzer');
  if (!isRecordObject(analyzer)) return undefined;
  const id = ownField(analyzer, 'id');
  return typeof id === 'string' && id.trim()
    ? (id as BuildPackOptions['analyzer'])
    : undefined;
}

function normalizeLiveGraphOptions(
  base: Pack,
  opts: LivePackOptions
): NormalizedLivePackOptions['graph'] {
  const rawGraph = ownField(opts, 'graph');
  let graphRequested: boolean | undefined;
  let maxEdgesPerDoc: number | undefined;

  if (rawGraph !== undefined) {
    if (!isRecordObject(rawGraph)) {
      throw new Error('LivePack graph options must be an object.');
    }
    const rawEnabled = ownField(rawGraph, 'enabled');
    if (rawEnabled !== undefined && typeof rawEnabled !== 'boolean') {
      throw new Error('LivePack graph.enabled must be a boolean.');
    }
    graphRequested = rawEnabled;

    const rawMaxEdges = ownField(rawGraph, 'maxEdgesPerDoc');
    if (rawMaxEdges !== undefined) {
      if (
        typeof rawMaxEdges !== 'number' ||
        !Number.isSafeInteger(rawMaxEdges) ||
        rawMaxEdges < 1 ||
        Object.is(rawMaxEdges, -0)
      ) {
        throw new Error(
          'LivePack graph.maxEdgesPerDoc must be a positive safe integer.'
        );
      }
      maxEdgesPerDoc = rawMaxEdges;
    }
  }

  const inferredEnabled =
    graphRequested ??
    (maxEdgesPerDoc !== undefined ? true : Boolean(base.meta.claimGraph));

  if (!inferredEnabled) {
    return { enabled: false };
  }

  return {
    enabled: true,
    ...(maxEdgesPerDoc !== undefined ? { maxEdgesPerDoc } : {}),
  };
}

function extractBaseEntries(base: Pack): BaseDocEntry[] {
  return base.blocks.map((text, index) => ({
    index,
    text,
    heading: base.headings?.[index] ?? undefined,
    namespace: base.namespaces?.[index] ?? undefined,
    id: normalizeBaseDocId(base.docIds?.[index]),
  }));
}

function indexBaseEntries(entries: BaseDocEntry[]): Map<string, BaseDocEntry> {
  const index = new Map<string, BaseDocEntry>();
  for (const entry of entries) {
    if (entry.id === undefined) continue;
    if (index.has(entry.id)) {
      throw new Error(
        `LivePack requires stable doc ids. Duplicate base doc id "${entry.id}" is not supported.`
      );
    }
    index.set(entry.id, entry);
  }
  return index;
}

function normalizeBaseDocId(id: string | null | undefined): string | undefined {
  if (id === undefined || id === null) return undefined;
  const normalized = normalizeLiveId(id, 'base pack');
  return normalized;
}

function normalizeLiveDocument(doc: LiveDoc): LiveDoc {
  if (!isRecordObject(doc)) {
    throw new Error('LivePack expects document objects with stable ids.');
  }

  const id = normalizeLiveId(ownField(doc, 'id'), 'LivePack document');
  const text = normalizeLiveText(
    ownField(doc, 'text'),
    `LivePack document "${id}"`
  );
  const heading = validateOptionalString(
    ownField(doc, 'heading'),
    'heading',
    id
  );
  const namespace = validateOptionalString(
    ownField(doc, 'namespace'),
    'namespace',
    id
  );

  return {
    id,
    text,
    ...(heading !== undefined ? { heading } : {}),
    ...(namespace !== undefined ? { namespace } : {}),
  };
}

function normalizeLivePatch(patch: LiveDocumentPatch): LiveDocumentPatch {
  if (!isRecordObject(patch)) {
    throw new Error(
      'LivePack.updateDocument(...) expects an object with an id.'
    );
  }

  const id = normalizeLiveId(
    ownField(patch, 'id'),
    'LivePack.updateDocument(...)'
  );
  const out: LiveDocumentPatch = { id };

  const rawText = ownField(patch, 'text');
  if (rawText !== undefined) {
    out.text = normalizeLiveText(rawText, `LivePack.updateDocument("${id}")`);
  }
  const rawHeading = ownField(patch, 'heading');
  if (rawHeading !== undefined) {
    out.heading = validateOptionalString(rawHeading, 'heading', id);
  }
  const rawNamespace = ownField(patch, 'namespace');
  if (rawNamespace !== undefined) {
    out.namespace = validateOptionalString(rawNamespace, 'namespace', id);
  }
  return out;
}

function mergeLiveDoc(current: LiveDoc, patch: LiveDocumentPatch): LiveDoc {
  const next: LiveDoc = {
    id: current.id,
    text: current.text,
    ...(current.heading !== undefined ? { heading: current.heading } : {}),
    ...(current.namespace !== undefined
      ? { namespace: current.namespace }
      : {}),
  };

  if (patch.text !== undefined) next.text = patch.text;
  if (patch.heading !== undefined) next.heading = patch.heading;
  if (patch.namespace !== undefined) next.namespace = patch.namespace;

  return cloneLiveDoc(next);
}

function cloneLiveDoc(doc: LiveDoc): LiveDoc {
  return {
    id: doc.id,
    text: doc.text,
    ...(doc.heading !== undefined ? { heading: doc.heading } : {}),
    ...(doc.namespace !== undefined ? { namespace: doc.namespace } : {}),
  };
}

function baseEntryToDoc(entry: BaseDocEntry): BuildInputDoc {
  return {
    id: entry.id,
    text: entry.text,
    ...(entry.heading !== undefined ? { heading: entry.heading } : {}),
    ...(entry.namespace !== undefined ? { namespace: entry.namespace } : {}),
  };
}

function prepareLiveQueryOptions(opts: QueryOptions): QueryOptions {
  if (!isRecordObject(opts)) {
    throw new Error('LivePack.query(...): options must be an object.');
  }
  const sanitizedRecord: Record<string, unknown> = {};
  let hasOwnSemantic = false;
  let semantic: unknown = undefined;

  const optsRecord = opts as Record<string, unknown>;
  for (const key of Object.keys(optsRecord)) {
    const value = optsRecord[key];
    if (key === 'semantic') {
      hasOwnSemantic = true;
      semantic = value;
      continue;
    }
    // Define rather than assign: an own "__proto__" option must stay data
    // instead of becoming the sanitized options' prototype.
    Object.defineProperty(sanitizedRecord, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  if (!hasOwnSemantic && own(opts, 'semantic')) {
    hasOwnSemantic = true;
    semantic = (opts as Record<string, unknown>).semantic;
  }

  if (hasOwnSemantic && semantic !== undefined) {
    if (!isRecordObject(semantic)) {
      throw new Error(
        'LivePack.query(...): semantic query options must be an object.'
      );
    }
    const semanticRecord = semantic as Record<PropertyKey, unknown>;
    let enabled: unknown = undefined;
    let hasOtherSemanticOption = false;
    for (const key of Reflect.ownKeys(semanticRecord)) {
      const value = semanticRecord[key];
      if (key === 'enabled') {
        enabled = value;
      } else if (value !== undefined) {
        hasOtherSemanticOption = true;
      }
    }
    if (enabled !== undefined && typeof enabled !== 'boolean') {
      throw new Error(
        'LivePack.query(...): semantic.enabled must be a boolean.'
      );
    }
    if (enabled === true || hasOtherSemanticOption) {
      throw new Error(
        'LivePack.query(...): semantic query options are not supported in v1.'
      );
    }
  }

  sanitizedRecord.semantic = undefined;
  const sanitized = sanitizedRecord as QueryOptions;
  validateQueryOptions(sanitized);
  return sanitized;
}

async function buildMergedPack(
  baseEntries: BaseDocEntry[],
  overlay: Map<string, LiveDoc>,
  tombstones: Set<string>,
  graph: NormalizedLivePackOptions['graph'],
  agents?: BuildPackOptions['agents'],
  analyzer?: BuildPackOptions['analyzer']
): Promise<Pack> {
  const docs = collectMergedDocsFromState(baseEntries, overlay, tombstones);
  const bytes = await buildPack(
    docs,
    createBuildPackOptions(graph, agents, analyzer)
  );
  return await mountPack({ src: bytes });
}

function collectMergedDocsFromState(
  baseEntries: BaseDocEntry[],
  overlay: Map<string, LiveDoc>,
  tombstones: Set<string>
): BuildInputDoc[] {
  const hidden = new Set<string>(tombstones);
  for (const id of overlay.keys()) hidden.add(id);

  const named = new Map<string, BuildInputDoc>();
  const anonymous: BuildInputDoc[] = [];

  for (const entry of baseEntries) {
    if (entry.id === undefined) {
      anonymous.push(baseEntryToDoc(entry));
      continue;
    }
    if (hidden.has(entry.id)) continue;
    named.set(entry.id, baseEntryToDoc(entry));
  }

  for (const [id, doc] of overlay) {
    named.set(id, cloneLiveDoc(doc));
  }

  const sortedNamed = [...named.entries()]
    .sort(([left], [right]) => compareStrings(left, right))
    .map(([, doc]) => doc);

  return [...sortedNamed, ...anonymous];
}

function createBuildPackOptions(
  graph: NormalizedLivePackOptions['graph'],
  agents?: BuildPackOptions['agents'],
  analyzer?: BuildPackOptions['analyzer']
): BuildPackOptions {
  return graph.enabled
    ? {
        graph: {
          enabled: true,
          ...(graph.maxEdgesPerDoc !== undefined
            ? { maxEdgesPerDoc: graph.maxEdgesPerDoc }
            : {}),
        },
        ...(agents ? { agents } : {}),
        ...(analyzer ? { analyzer } : {}),
      }
    : {
        graph: { enabled: false },
        ...(agents ? { agents } : {}),
        ...(analyzer ? { analyzer } : {}),
      };
}

function normalizeLiveId(id: unknown, context: string): string {
  if (typeof id !== 'string') {
    throw new Error(`${context}: id must be a non-empty string.`);
  }
  if (!id.trim()) {
    throw new Error(`${context}: id must be a non-empty string.`);
  }
  return id;
}

function normalizeLiveActor(actor: unknown): string {
  if (actor === undefined) return 'live-pack';
  if (typeof actor !== 'string' || !actor.trim()) {
    throw new Error('LivePack actor must be a non-empty string when provided.');
  }
  return actor;
}

function normalizeLiveText(text: unknown, context: string): string {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error(`${context}: text must be a non-empty string.`);
  }
  return text;
}

function validateOptionalString(
  value: unknown,
  field: 'heading' | 'namespace',
  id: string
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new Error(
      `LivePack document "${id}": ${field} must be a string when provided.`
    );
  }
  return value;
}

function compareStrings(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
