import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  failKnowledgeRunV1,
  knowledgeRunInputRootV1,
  resumeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
  type KnowledgeRunStateV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';
import { V5_MAX_CBOR_DEPTH, type CborValue } from './knowledge_image_v5.js';
import {
  isToolCallV1,
  isToolResultV1,
  type ToolCallV1,
  type ToolResultV1,
} from './tools.js';

export type KnowledgeAgentStepV1 =
  | { kind: 'tool'; call: ToolCallV1 }
  | { kind: 'checkpoint'; state: KnowledgeRunStateV1 }
  | { kind: 'complete'; result?: KnowledgeRunStateV1 };

export type KnowledgeAgentStepContextV1 = {
  run: KnowledgeRunV1;
  input: KnowledgeRunStateV1;
  state: KnowledgeRunStateV1;
  lastToolResult?: ToolResultV1;
};

export type KnowledgeAgentExecutionOptionsV1 = {
  run: KnowledgeRunV1;
  input: KnowledgeRunStateV1;
  executeStep: (
    context: KnowledgeAgentStepContextV1
  ) => KnowledgeAgentStepV1 | Promise<KnowledgeAgentStepV1>;
  executeTool?: (call: ToolCallV1) => ToolResultV1 | Promise<ToolResultV1>;
  agent?: AgentDefinitionV1;
  now?: () => number;
  maxSteps?: number;
  persist?: (run: KnowledgeRunV1) => void | Promise<void>;
};

export type KnowledgeAgentExecutionResultV1 = {
  run: KnowledgeRunV1;
  status: 'paused' | 'completed' | 'failed';
  steps: number;
  toolCalls: ToolCallV1[];
  toolResults: ToolResultV1[];
};

export async function executeKnowledgeAgentRunV1(
  options: KnowledgeAgentExecutionOptionsV1
): Promise<KnowledgeAgentExecutionResultV1> {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new Error('V5 agent execution requires an executeStep function.');
  const optRecord = options as unknown as Record<string, unknown>;
  const executeStep = ownValue(optRecord, 'executeStep');
  if (typeof executeStep !== 'function')
    throw new Error('V5 agent execution requires an executeStep function.');
  const rawNow = ownValue(optRecord, 'now');
  if (rawNow !== undefined && typeof rawNow !== 'function')
    throw new Error('V5 agent execution clock must be a function.');
  const rawExecuteTool = ownValue(optRecord, 'executeTool');
  if (rawExecuteTool !== undefined && typeof rawExecuteTool !== 'function')
    throw new Error('V5 agent execution executeTool must be a function.');
  const rawPersist = ownValue(optRecord, 'persist');
  if (rawPersist !== undefined && typeof rawPersist !== 'function')
    throw new Error('V5 agent execution persist must be a function.');
  const rawAgent = ownValue(optRecord, 'agent');
  if (rawAgent !== undefined && !isPlainObject(rawAgent))
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  if (!hasOwn(optRecord, 'run'))
    throw new Error('V5 agent execution requires an own run.');
  const rawRun = optRecord.run;
  if (!hasOwn(optRecord, 'input'))
    throw new Error('V5 agent execution requires an own input.');
  const rawInput = optRecord.input;
  const initialRun = snapshotRunCandidate(rawRun);
  verifyKnowledgeRunV1(initialRun);
  const baseInput = snapshotRunInput(rawInput);
  if (knowledgeRunInputRootV1(baseInput) !== initialRun.inputRoot)
    throw new Error(
      'V5 agent input does not match the durable run input root.'
    );
  const rawMaxSteps = ownValue(optRecord, 'maxSteps');
  const maxSteps = rawMaxSteps !== undefined ? rawMaxSteps : 64;
  if (
    typeof maxSteps !== 'number' ||
    !Number.isSafeInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > 1000
  )
    throw new Error('V5 agent execution maxSteps must be between 1 and 1000.');
  const now = (rawNow as (() => number) | undefined) ?? (() => Date.now());
  const executeTool = rawExecuteTool as
    ((call: ToolCallV1) => ToolResultV1 | Promise<ToolResultV1>) | undefined;
  const persist = rawPersist as
    ((run: KnowledgeRunV1) => void | Promise<void>) | undefined;
  const agentSnapshot =
    rawAgent !== undefined ? snapshotAgent(rawAgent) : undefined;
  const runStep = executeStep as (
    context: KnowledgeAgentStepContextV1
  ) => KnowledgeAgentStepV1 | Promise<KnowledgeAgentStepV1>;
  let run = cloneKnowledgeRun(initialRun);
  if (run.status === 'pending')
    run = await save(persist, startKnowledgeRunV1(run, timestamp(now)));
  else if (run.status === 'paused')
    run = await save(persist, resumeKnowledgeRunV1(run, timestamp(now)));
  else if (run.status !== 'running')
    throw new Error(`V5 agent execution cannot resume a ${run.status} run.`);

  let state: KnowledgeRunStateV1 = run.checkpoint
    ? (cloneStateValue(run.checkpoint.state) as KnowledgeRunStateV1)
    : {};
  let lastToolResult: ToolResultV1 | undefined;
  const toolCalls: ToolCallV1[] = [];
  const toolResults: ToolResultV1[] = [];
  const callIds = new Set<string>();
  let steps = 0;
  while (steps < maxSteps) {
    steps++;
    let terminal:
      { run: KnowledgeRunV1; status: 'paused' | 'completed' } | undefined;
    try {
      const step = await runStep({
        run: cloneKnowledgeRun(run),
        input: cloneStateValue(
          baseInput as unknown as CborValue
        ) as KnowledgeRunStateV1,
        state,
        ...(lastToolResult
          ? { lastToolResult: cloneToolResult(lastToolResult) }
          : {}),
      });
      if (!step || typeof step !== 'object' || Array.isArray(step))
        throw new Error('V5 agent execution returned an invalid step.');
      const stepRecord = step as unknown as Record<string, unknown>;
      const kind = ownValue(stepRecord, 'kind');
      if (kind !== 'tool' && kind !== 'checkpoint' && kind !== 'complete')
        throw new Error('V5 agent execution returned an invalid step.');
      if (kind === 'complete') {
        const rawResult = ownValue(stepRecord, 'result');
        const result =
          rawResult !== undefined ? (rawResult as KnowledgeRunStateV1) : state;
        terminal = {
          run: completeKnowledgeRunV1(run, result, timestamp(now)),
          status: 'completed',
        };
      } else if (kind === 'checkpoint') {
        if (!hasOwn(stepRecord, 'state'))
          throw new Error(
            'V5 agent execution returned an invalid checkpoint step.'
          );
        terminal = {
          run: checkpointKnowledgeRunV1(
            run,
            stepRecord.state as KnowledgeRunStateV1,
            timestamp(now)
          ),
          status: 'paused',
        };
      } else {
        const rawCall = ownValue(stepRecord, 'call');
        const callSnapshot = snapshotToolCall(rawCall);
        if (!callSnapshot || !isToolCallV1(callSnapshot))
          throw new Error('V5 agent execution returned an invalid tool call.');
        if (callIds.has(callSnapshot.callId))
          throw new Error(
            `V5 agent execution repeated tool call: ${callSnapshot.callId}.`
          );
        callIds.add(callSnapshot.callId);
        if (agentSnapshot !== undefined)
          assertToolAllowed(agentSnapshot, callSnapshot.tool);
        if (!executeTool)
          throw new Error(
            `V5 agent execution has no host executor for tool: ${callSnapshot.tool}.`
          );
        const rawToolResult = await executeTool(cloneToolCall(callSnapshot));
        const resultSnapshot = snapshotToolResult(rawToolResult);
        if (
          !resultSnapshot ||
          !isToolResultV1(resultSnapshot) ||
          resultSnapshot.callId !== callSnapshot.callId ||
          resultSnapshot.tool !== callSnapshot.tool
        )
          throw new Error(
            'V5 agent execution received an invalid or mismatched tool result.'
          );
        toolCalls.push(callSnapshot);
        toolResults.push(resultSnapshot);
        lastToolResult = resultSnapshot;
      }
    } catch (error) {
      const message = formatErrorMessage(error);
      run = await save(
        persist,
        failKnowledgeRunV1(
          run,
          message || 'V5 agent execution failed.',
          timestamp(now)
        )
      );
      return { run, status: 'failed', steps, toolCalls, toolResults };
    }
    if (terminal) {
      run = await save(persist, terminal.run);
      return { run, status: terminal.status, steps, toolCalls, toolResults };
    }
  }
  run = await save(
    persist,
    failKnowledgeRunV1(
      run,
      `V5 agent execution exceeded maxSteps=${maxSteps}.`,
      timestamp(now)
    )
  );
  return { run, status: 'failed', steps, toolCalls, toolResults };
}

const MAX_TOOL_DATA_DEPTH = 64;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH_GETTER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED_GETTER = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const OBJECT_PROTO = Object.prototype;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const OBJ_HAS_OWN = OBJECT_PROTO.hasOwnProperty;
const OBJ_TO_STRING = OBJECT_PROTO.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const ARRAY_BUFFER_IS_VIEW = ArrayBuffer.isView;
const REFLECT_APPLY = Reflect.apply;
const SYMBOL_TO_STRING_TAG = Symbol.toStringTag;
const ERROR_CTOR = Error;
const ERROR_IS_ERROR_CANDIDATE = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const ERROR_IS_ERROR =
  typeof ERROR_IS_ERROR_CANDIDATE === 'function'
    ? ERROR_IS_ERROR_CANDIDATE
    : undefined;
const DATE_GET_TIME = Date.prototype.getTime;
const MAP_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  Set.prototype,
  'size'
)?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const ARRAY_BUFFER_BYTE_LENGTH_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  typeof SharedArrayBuffer === 'function'
    ? OBJ_GET_OWN_PROPERTY_DESCRIPTOR(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const REGEXP_SOURCE_GETTER = OBJ_GET_OWN_PROPERTY_DESCRIPTOR(
  RegExp.prototype,
  'source'
)?.get;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const STRING_VALUE_OF = String.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const BIGINT_VALUE_OF =
  typeof BigInt === 'function' ? BigInt.prototype.valueOf : undefined;
const WEAK_PROBE: object = {};
const NOOP = (): void => {};
const BUILTIN_PROTOTYPES = new Set<object>([
  Error.prototype,
  Map.prototype,
  Set.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Date.prototype,
  RegExp.prototype,
  ArrayBuffer.prototype,
  Boolean.prototype,
  Number.prototype,
  String.prototype,
  Symbol.prototype,
  ...(typeof SharedArrayBuffer === 'function'
    ? [SharedArrayBuffer.prototype]
    : []),
  ...(typeof BigInt === 'function' ? [BigInt.prototype] : []),
  ...(typeof WeakRef === 'function' ? [WeakRef.prototype] : []),
  ...(typeof FinalizationRegistry === 'function'
    ? [FinalizationRegistry.prototype]
    : []),
]);
const INTERNAL_SLOT_PROBES: ReadonlyArray<
  ((...args: never[]) => unknown) | undefined
> = [
  MAP_SIZE_GETTER,
  SET_SIZE_GETTER,
  ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  SHARED_ARRAY_BUFFER_BYTE_LENGTH_GETTER,
  DATE_GET_TIME,
  REGEXP_SOURCE_GETTER,
  BOOLEAN_VALUE_OF,
  NUMBER_VALUE_OF,
  STRING_VALUE_OF,
  BIGINT_VALUE_OF,
  SYMBOL_VALUE_OF,
  WEAK_REF_DEREF,
];

function hasOwn(value: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(OBJ_HAS_OWN, value, [key]);
}
function ownValue(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}
function hasBuiltinBrand(value: object): boolean {
  for (const probe of INTERNAL_SLOT_PROBES) {
    if (!probe) continue;
    try {
      REFLECT_APPLY(probe, value, []);
      return true;
    } catch {
      // not this built-in slot
    }
  }
  try {
    REFLECT_APPLY(WEAK_MAP_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakMap
  }
  try {
    REFLECT_APPLY(WEAK_SET_HAS, value, [WEAK_PROBE]);
    return true;
  } catch {
    // not a WeakSet
  }
  try {
    REFLECT_APPLY(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [WEAK_PROBE]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  return false;
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value) || ARRAY_BUFFER_IS_VIEW(value)) return false;
    if (BUILTIN_PROTOTYPES.has(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== OBJECT_PROTO && proto !== null) return false;
    if (proto !== null && BUILTIN_PROTOTYPES.has(proto)) return false;
    if (REFLECT_APPLY(OBJ_HAS_OWN, value, [SYMBOL_TO_STRING_TAG])) return false;
    if (
      (ERROR_IS_ERROR !== undefined &&
        REFLECT_APPLY(ERROR_IS_ERROR, ERROR_CTOR, [value])) ||
      value instanceof ERROR_CTOR
    ) {
      return false;
    }
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return !hasBuiltinBrand(value);
  } catch {
    return false;
  }
}
function defineOwn(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}
function isUint8ArrayValue(value: unknown): value is Uint8Array {
  if (!ArrayBuffer.isView(value)) return false;
  if (!TYPED_ARRAY_TAG_GETTER) return value instanceof Uint8Array;
  try {
    return TYPED_ARRAY_TAG_GETTER.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}
function cloneUint8Array(value: Uint8Array, errorMessage: string): Uint8Array {
  try {
    const buffer = TYPED_ARRAY_BUFFER_GETTER
      ? (TYPED_ARRAY_BUFFER_GETTER.call(value) as ArrayBufferLike)
      : value.buffer;
    if (ARRAY_BUFFER_DETACHED_GETTER) {
      let detached = false;
      try {
        detached = ARRAY_BUFFER_DETACHED_GETTER.call(buffer) === true;
      } catch {
        detached = false;
      }
      if (detached) throw new Error(errorMessage);
    } else {
      new DataView(buffer);
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET_GETTER
      ? Number(TYPED_ARRAY_BYTE_OFFSET_GETTER.call(value))
      : value.byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH_GETTER
      ? Number(TYPED_ARRAY_BYTE_LENGTH_GETTER.call(value))
      : value.byteLength;
    const slice = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(slice);
    return copy;
  } catch {
    throw new Error(errorMessage);
  }
}
async function save(
  persist: ((run: KnowledgeRunV1) => void | Promise<void>) | undefined,
  run: KnowledgeRunV1
): Promise<KnowledgeRunV1> {
  if (persist) await persist(cloneKnowledgeRun(run));
  return run;
}
function timestamp(now: () => number): number {
  const value = now();
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    Object.is(value, -0)
  )
    throw new Error(
      'V5 agent execution clock must return a non-negative safe integer.'
    );
  return value;
}
function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    try {
      return typeof error.message === 'string' && error.message.trim()
        ? error.message
        : 'V5 agent execution failed.';
    } catch {
      return 'V5 agent execution failed.';
    }
  }
  if (typeof error === 'symbol') return Symbol.prototype.toString.call(error);
  try {
    const rendered = String(error);
    return rendered.trim() ? rendered : 'V5 agent execution failed.';
  } catch {
    return 'V5 agent execution failed.';
  }
}
function snapshotOwnRecord(value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  const out = Object.create(null) as Record<string, unknown>;
  for (const key of Object.keys(value)) {
    defineOwn(out, key, value[key]);
  }
  return out;
}
function readOwnSingle(
  snapshot: Record<string, unknown>,
  raw: Record<string, unknown>,
  key: string
): { present: boolean; value: unknown } {
  if (hasOwn(snapshot, key)) return { present: true, value: snapshot[key] };
  if (hasOwn(raw, key)) return { present: true, value: raw[key] };
  return { present: false, value: undefined };
}
function snapshotAgent(raw: Record<string, unknown>): AgentDefinitionV1 {
  const out = snapshotOwnRecord(raw);
  if (!out) {
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  }
  if (!hasOwn(out, 'id') && hasOwn(raw, 'id')) {
    defineOwn(out, 'id', raw.id);
  }
  const policyEntry = readOwnSingle(out, raw, 'toolPolicy');
  if (policyEntry.present && policyEntry.value !== undefined) {
    const policy = policyEntry.value;
    if (!isPlainObject(policy)) {
      throw new Error('V5 agent execution agent toolPolicy must be an object.');
    }
    const policySnap = snapshotOwnRecord(policy)!;
    const modeEntry = readOwnSingle(policySnap, policy, 'mode');
    const mode = modeEntry.value;
    if (mode !== 'allow' && mode !== 'deny') {
      throw new Error(
        'V5 agent execution agent toolPolicy.mode must be allow or deny.'
      );
    }
    defineOwn(policySnap, 'mode', mode);
    const toolsEntry = readOwnSingle(policySnap, policy, 'tools');
    const tools = toolsEntry.value;
    if (!Array.isArray(tools)) {
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a string array.'
      );
    }
    const len = tools.length;
    const copied: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (tools.length !== len || !hasOwn(tools, i)) {
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      }
      const entry = tools[i];
      if (tools.length !== len || typeof entry !== 'string' || !entry.trim()) {
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      }
      copied.push(entry);
    }
    defineOwn(policySnap, 'tools', copied);
    defineOwn(out, 'toolPolicy', policySnap);
  } else if (policyEntry.present) {
    defineOwn(out, 'toolPolicy', undefined);
  }
  return out as unknown as AgentDefinitionV1;
}
function snapshotCborValue(
  value: unknown,
  depth: number,
  errorMessage: string
): CborValue {
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (isUint8ArrayValue(value)) {
    return cloneUint8Array(value, errorMessage);
  }
  if (depth > V5_MAX_CBOR_DEPTH) {
    throw new Error(errorMessage);
  }
  if (Array.isArray(value)) {
    const len = value.length;
    const copy: CborValue[] = [];
    for (let i = 0; i < len; i += 1) {
      if (value.length !== len || !hasOwn(value, i)) {
        throw new Error(errorMessage);
      }
      const item = value[i];
      if (value.length !== len) {
        throw new Error(errorMessage);
      }
      copy.push(snapshotCborValue(item, depth + 1, errorMessage));
    }
    return copy;
  }
  if (isPlainObject(value)) {
    const out = Object.create(null) as Record<string, CborValue>;
    for (const key of Object.keys(value)) {
      defineOwn(
        out,
        key,
        snapshotCborValue(value[key], depth + 1, errorMessage)
      );
    }
    return out;
  }
  throw new Error(errorMessage);
}
function snapshotRunInput(rawInput: unknown): KnowledgeRunStateV1 {
  if (!isPlainObject(rawInput)) {
    throw new Error('Malformed V5 run input.');
  }
  return snapshotCborValue(
    rawInput,
    1,
    'Malformed V5 run input.'
  ) as KnowledgeRunStateV1;
}
function snapshotRunCandidate(rawRun: unknown): KnowledgeRunV1 {
  const out = snapshotOwnRecord(rawRun);
  if (!out) {
    throw new Error('Malformed V5 durable run.');
  }
  if (Array.isArray(out.events)) {
    const rawEvents = out.events;
    const len = rawEvents.length;
    const copiedEvents: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (rawEvents.length !== len || !hasOwn(rawEvents, i)) {
        throw new Error('Malformed V5 run journal.');
      }
      const item = rawEvents[i];
      if (rawEvents.length !== len) {
        throw new Error('Malformed V5 run journal.');
      }
      const evSnap = snapshotOwnRecord(item);
      if (!evSnap) {
        copiedEvents.push(item);
      } else {
        if (isPlainObject(evSnap.payload)) {
          defineOwn(
            evSnap,
            'payload',
            snapshotCborValue(evSnap.payload, 1, 'Malformed V5 run journal.')
          );
        }
        copiedEvents.push(evSnap);
      }
    }
    defineOwn(out, 'events', copiedEvents);
  }
  if (hasOwn(out, 'checkpoint') && out.checkpoint !== undefined) {
    const cpSnap = snapshotOwnRecord(out.checkpoint);
    if (cpSnap) {
      if (isPlainObject(cpSnap.state)) {
        defineOwn(
          cpSnap,
          'state',
          snapshotCborValue(cpSnap.state, 1, 'Malformed V5 run checkpoint.')
        );
      }
      defineOwn(out, 'checkpoint', cpSnap);
    }
  }
  return out as unknown as KnowledgeRunV1;
}
function cloneKnowledgeRun(run: KnowledgeRunV1): KnowledgeRunV1 {
  const out = Object.create(null) as Record<string, unknown>;
  defineOwn(out, 'version', run.version);
  defineOwn(out, 'runId', run.runId);
  defineOwn(out, 'agentId', run.agentId);
  defineOwn(out, 'imageStateRoot', run.imageStateRoot);
  defineOwn(out, 'inputRoot', run.inputRoot);
  defineOwn(out, 'createdAt', run.createdAt);
  defineOwn(out, 'updatedAt', run.updatedAt);
  defineOwn(out, 'status', run.status);
  defineOwn(out, 'sequence', run.sequence);
  defineOwn(
    out,
    'events',
    run.events.map((event) => {
      const ev = Object.create(null) as Record<string, unknown>;
      defineOwn(ev, 'version', event.version);
      defineOwn(ev, 'id', event.id);
      defineOwn(ev, 'runId', event.runId);
      defineOwn(ev, 'sequence', event.sequence);
      defineOwn(ev, 'kind', event.kind);
      defineOwn(ev, 'at', event.at);
      defineOwn(
        ev,
        'payload',
        cloneStateValue(event.payload as unknown as CborValue)
      );
      return ev;
    })
  );
  if (run.checkpoint !== undefined) {
    const cp = Object.create(null) as Record<string, unknown>;
    defineOwn(cp, 'sequence', run.checkpoint.sequence);
    defineOwn(cp, 'stateRoot', run.checkpoint.stateRoot);
    defineOwn(
      cp,
      'state',
      cloneStateValue(run.checkpoint.state as unknown as CborValue)
    );
    defineOwn(out, 'checkpoint', cp);
  }
  defineOwn(out, 'runRoot', run.runRoot);
  return out as unknown as KnowledgeRunV1;
}
function cloneToolData(value: unknown, depth = 1): unknown {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'string' ||
    typeof value === 'bigint' ||
    typeof value === 'symbol' ||
    typeof value === 'function'
  ) {
    return value;
  }
  if (isUint8ArrayValue(value)) {
    return cloneUint8Array(
      value,
      'V5 agent execution tool payload contains a detached Uint8Array.'
    );
  }
  if (depth > MAX_TOOL_DATA_DEPTH) {
    throw new Error(
      'V5 agent execution tool payload exceeds maximum nesting depth.'
    );
  }
  if (Array.isArray(value)) {
    const len = value.length;
    const copy: unknown[] = [];
    for (let i = 0; i < len; i += 1) {
      if (value.length !== len || !hasOwn(value, i)) {
        throw new Error(
          'V5 agent execution tool payload must not contain sparse or mutating arrays.'
        );
      }
      const item = value[i];
      if (value.length !== len) {
        throw new Error(
          'V5 agent execution tool payload must not contain sparse or mutating arrays.'
        );
      }
      copy.push(cloneToolData(item, depth + 1));
    }
    return copy;
  }
  if (isPlainObject(value)) {
    const copy = Object.create(null) as Record<string, unknown>;
    for (const key of Object.keys(value)) {
      defineOwn(copy, key, cloneToolData(value[key], depth + 1));
    }
    return copy;
  }
  return value;
}
function snapshotToolCall(raw: unknown): Record<string, unknown> | null {
  const out = snapshotOwnRecord(raw);
  if (!out) return null;
  if (hasOwn(out, 'args') && isPlainObject(out.args)) {
    defineOwn(out, 'args', cloneToolData(out.args, 1));
  }
  return out;
}
function cloneToolCall(call: ToolCallV1): ToolCallV1 {
  const out = Object.create(null) as Record<string, unknown>;
  const record = call as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    defineOwn(out, key, cloneToolData(record[key], 1));
  }
  return out as unknown as ToolCallV1;
}
function snapshotToolResult(raw: unknown): Record<string, unknown> | null {
  if (!isPlainObject(raw)) return null;
  const out = snapshotOwnRecord(raw)!;
  if (hasOwn(out, 'output')) {
    defineOwn(out, 'output', cloneToolData(out.output, 1));
  }
  const errorEntry = readOwnSingle(out, raw, 'error');
  if (errorEntry.present) {
    const rawError = errorEntry.value;
    if (isPlainObject(rawError)) {
      const errorSnap = Object.create(null) as Record<string, unknown>;
      for (const key of Object.keys(rawError)) {
        defineOwn(errorSnap, key, cloneToolData(rawError[key], 1));
      }
      for (const key of ['message', 'code', 'details'] as const) {
        if (!hasOwn(errorSnap, key) && hasOwn(rawError, key)) {
          defineOwn(errorSnap, key, cloneToolData(rawError[key], 1));
        }
      }
      defineOwn(out, 'error', errorSnap);
    } else {
      defineOwn(out, 'error', rawError);
    }
  }
  return out;
}
function cloneToolResult(result: ToolResultV1): ToolResultV1 {
  const out = Object.create(null) as Record<string, unknown>;
  const record = result as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    defineOwn(out, key, cloneToolData(record[key], 1));
  }
  return out as unknown as ToolResultV1;
}
function cloneStateValue(value: CborValue): CborValue {
  if (isUint8ArrayValue(value)) {
    return cloneUint8Array(value, 'Malformed V5 run state.');
  }
  if (Array.isArray(value)) {
    return value.map((item) => cloneStateValue(item));
  }
  if (value && typeof value === 'object') {
    const out = Object.create(null) as Record<string, CborValue>;
    for (const key of Object.keys(value)) {
      defineOwn(
        out,
        key,
        cloneStateValue((value as Record<string, CborValue>)[key])
      );
    }
    return out;
  }
  return value;
}
