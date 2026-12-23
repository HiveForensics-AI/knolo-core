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
import type { CborValue } from './knowledge_image_v5.js';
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
  if (!isNonExoticObject(options))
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
  if (rawAgent !== undefined && !isPlainRecord(rawAgent))
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  if (!hasOwn(optRecord, 'run'))
    throw new Error('V5 agent execution requires an own run.');
  const initialRun = optRecord.run as KnowledgeRunV1;
  if (!hasOwn(optRecord, 'input'))
    throw new Error('V5 agent execution requires an own input.');
  const rawInput = optRecord.input;
  verifyKnowledgeRunV1(initialRun);
  if (!isPlainRecord(rawInput))
    throw new Error('V5 agent input must be a plain record.');
  const baseInput = cloneStateValue(
    rawInput as unknown as CborValue
  ) as KnowledgeRunStateV1;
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
    rawAgent !== undefined
      ? snapshotAgent(rawAgent as unknown as Record<string, unknown>)
      : undefined;
  const runStep = executeStep as (
    context: KnowledgeAgentStepContextV1
  ) => KnowledgeAgentStepV1 | Promise<KnowledgeAgentStepV1>;
  let run = initialRun;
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
        run,
        input: cloneStateValue(
          baseInput as unknown as CborValue
        ) as KnowledgeRunStateV1,
        state,
        ...(lastToolResult
          ? { lastToolResult: cloneToolData(lastToolResult) as ToolResultV1 }
          : {}),
      });
      if (!isNonExoticObject(step))
        throw new Error('V5 agent execution returned an invalid step.');
      const stepRecord = step as unknown as Record<string, unknown>;
      const kind = ownValue(stepRecord, 'kind');
      if (kind !== 'tool' && kind !== 'checkpoint' && kind !== 'complete')
        throw new Error('V5 agent execution returned an invalid step.');
      if (kind === 'complete') {
        const rawResult = ownValue(stepRecord, 'result');
        const result =
          rawResult !== undefined
            ? (cloneStateValue(
                rawResult as unknown as CborValue
              ) as KnowledgeRunStateV1)
            : state;
        terminal = {
          run: completeKnowledgeRunV1(run, result, timestamp(now)),
          status: 'completed',
        };
      } else if (kind === 'checkpoint') {
        if (!hasOwn(stepRecord, 'state'))
          throw new Error(
            'V5 agent execution returned an invalid checkpoint step.'
          );
        const checkpointState = cloneStateValue(
          stepRecord.state as unknown as CborValue
        ) as KnowledgeRunStateV1;
        terminal = {
          run: checkpointKnowledgeRunV1(run, checkpointState, timestamp(now)),
          status: 'paused',
        };
      } else {
        const rawCall = ownValue(stepRecord, 'call');
        const callSnapshot = snapshotOwnRecord(rawCall);
        if (!callSnapshot || !isToolCallV1(callSnapshot))
          throw new Error('V5 agent execution returned an invalid tool call.');
        const isolatedCall = cloneToolData(callSnapshot) as ToolCallV1;
        if (callIds.has(isolatedCall.callId))
          throw new Error(
            `V5 agent execution repeated tool call: ${isolatedCall.callId}.`
          );
        callIds.add(isolatedCall.callId);
        if (agentSnapshot !== undefined)
          assertToolAllowed(agentSnapshot, isolatedCall.tool);
        if (!executeTool)
          throw new Error(
            `V5 agent execution has no host executor for tool: ${isolatedCall.tool}.`
          );
        const rawToolResult = await executeTool(
          cloneToolData(isolatedCall) as ToolCallV1
        );
        const resultSnapshot = snapshotOwnRecord(rawToolResult);
        if (
          !resultSnapshot ||
          !isToolResultV1(resultSnapshot) ||
          resultSnapshot.callId !== isolatedCall.callId ||
          resultSnapshot.tool !== isolatedCall.tool
        )
          throw new Error(
            'V5 agent execution received an invalid or mismatched tool result.'
          );
        const isolatedResult = cloneToolData(resultSnapshot) as ToolResultV1;
        toolCalls.push(isolatedCall);
        toolResults.push(isolatedResult);
        lastToolResult = isolatedResult;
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

const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ERROR_IS_ERROR = (
  Error as ErrorConstructor & { isError?: (v: unknown) => boolean }
).isError;
const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype);
const TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  Symbol.toStringTag
)?.get;
const TYPED_ARRAY_BUFFER = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'buffer'
)?.get;
const TYPED_ARRAY_BYTE_OFFSET = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteOffset'
)?.get;
const TYPED_ARRAY_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  TYPED_ARRAY_PROTO,
  'byteLength'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const DATA_VIEW_BYTE_LENGTH = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const DATE_VALUE_OF = Date.prototype.valueOf;
const REGEXP_SOURCE = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const MAP_SIZE = Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get;
const SET_SIZE = Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const STRING_VALUE_OF = String.prototype.valueOf;
const NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const SYMBOL_VALUE_OF = Symbol.prototype.valueOf;

const MAX_CLONE_DEPTH = 64;

function hasIntrinsicSlot(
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return HAS_OWN.call(value, key);
}
function ownValue(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
}

function hasBuiltinBrand(value: object): boolean {
  return (
    ArrayBuffer.isView(value) ||
    hasIntrinsicSlot(TYPED_ARRAY_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATA_VIEW_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(SHARED_ARRAY_BUFFER_BYTE_LENGTH, value) ||
    hasIntrinsicSlot(DATE_VALUE_OF, value) ||
    hasIntrinsicSlot(REGEXP_SOURCE, value) ||
    hasIntrinsicSlot(MAP_SIZE, value) ||
    hasIntrinsicSlot(SET_SIZE, value) ||
    hasIntrinsicSlot(WEAK_MAP_HAS, value, {}) ||
    hasIntrinsicSlot(WEAK_SET_HAS, value, {}) ||
    hasIntrinsicSlot(PROMISE_THEN, value) ||
    hasIntrinsicSlot(WEAK_REF_DEREF, value) ||
    hasIntrinsicSlot(FINALIZATION_UNREGISTER, value, {}) ||
    hasIntrinsicSlot(STRING_VALUE_OF, value) ||
    hasIntrinsicSlot(NUMBER_VALUE_OF, value) ||
    hasIntrinsicSlot(BOOLEAN_VALUE_OF, value) ||
    hasIntrinsicSlot(BIGINT_VALUE_OF, value) ||
    hasIntrinsicSlot(SYMBOL_VALUE_OF, value)
  );
}

function isNonExoticObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  if (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(value))
    return false;
  if (value instanceof Error) return false;
  try {
    if (hasOwn(value, Symbol.toStringTag)) return false;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return false;
  } catch {
    return false;
  }
  if (hasBuiltinBrand(value)) return false;
  return true;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!isNonExoticObject(value)) return false;
  let proto: object | null;
  try {
    proto = Object.getPrototypeOf(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return true;
}

function isIntrinsicUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return false;
  try {
    return Reflect.apply(TYPED_ARRAY_TAG, value, []) === 'Uint8Array';
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBufferLike): boolean {
  if (ARRAY_BUFFER_DETACHED) {
    try {
      if (Reflect.apply(ARRAY_BUFFER_DETACHED, buffer, []) === true)
        return true;
    } catch {
      // SharedArrayBuffer
    }
  }
  try {
    new Uint8Array(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function copyIntrinsicUint8Array(value: Uint8Array): Uint8Array {
  const buffer = TYPED_ARRAY_BUFFER
    ? (Reflect.apply(TYPED_ARRAY_BUFFER, value, []) as ArrayBufferLike)
    : value.buffer;
  if (isDetachedArrayBuffer(buffer)) {
    throw new Error(
      'V5 agent state bytes must not be backed by a detached ArrayBuffer.'
    );
  }
  const byteOffset = TYPED_ARRAY_BYTE_OFFSET
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_OFFSET, value, []))
    : value.byteOffset;
  const byteLength = TYPED_ARRAY_BYTE_LENGTH
    ? Number(Reflect.apply(TYPED_ARRAY_BYTE_LENGTH, value, []))
    : value.byteLength;
  let view: Uint8Array;
  try {
    view = new Uint8Array(buffer, byteOffset, byteLength);
  } catch {
    throw new Error(
      'V5 agent state bytes must not be backed by a detached ArrayBuffer.'
    );
  }
  const copy = new Uint8Array(byteLength);
  copy.set(view);
  return copy;
}

async function save(
  persist: ((run: KnowledgeRunV1) => void | Promise<void>) | undefined,
  run: KnowledgeRunV1
): Promise<KnowledgeRunV1> {
  if (persist) await persist(run);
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
  if (
    error instanceof Error ||
    (typeof ERROR_IS_ERROR === 'function' && ERROR_IS_ERROR(error))
  ) {
    try {
      const msg = (error as { message?: unknown }).message;
      return typeof msg === 'string' && msg.trim()
        ? msg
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
  if (!isPlainRecord(value)) return null;
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    Object.defineProperty(out, key, {
      value: source[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
function snapshotAgent(raw: Record<string, unknown>): AgentDefinitionV1 {
  const out = snapshotOwnRecord(raw) ?? {};
  const policy = ownValue(out, 'toolPolicy');
  if (policy !== undefined) {
    if (!isPlainRecord(policy))
      throw new Error('V5 agent execution agent toolPolicy must be an object.');
    const policySnap = snapshotOwnRecord(policy) ?? {};
    const mode = ownValue(policySnap, 'mode');
    if (mode !== 'allow' && mode !== 'deny')
      throw new Error(
        'V5 agent execution agent toolPolicy.mode must be allow or deny.'
      );
    const tools = ownValue(policySnap, 'tools');
    if (!Array.isArray(tools))
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a string array.'
      );
    const len = tools.length;
    const copied: string[] = [];
    for (let i = 0; i < len; i += 1) {
      if (
        tools.length !== len ||
        !hasOwn(tools, i) ||
        typeof tools[i] !== 'string' ||
        !tools[i].trim()
      )
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      copied.push(tools[i]);
    }
    if (tools.length !== len)
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
      );
    policySnap.tools = copied;
    out.toolPolicy = policySnap;
  }
  return out as unknown as AgentDefinitionV1;
}
function cloneStateValue(
  value: CborValue,
  depth = 0,
  seen = new WeakSet<object>()
): CborValue {
  if (depth > MAX_CLONE_DEPTH)
    throw new Error('V5 agent state exceeds maximum nesting depth.');
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint'
  ) {
    return value;
  }
  if (isIntrinsicUint8Array(value)) {
    return copyIntrinsicUint8Array(value);
  }
  if (typeof value !== 'object') {
    throw new Error('V5 agent state contains an unsupported value.');
  }
  if (seen.has(value)) {
    throw new Error('V5 agent state must not contain circular references.');
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: CborValue[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i)) {
          throw new Error('V5 agent state arrays must be dense.');
        }
        out.push(cloneStateValue(value[i], depth + 1, seen));
      }
      if (value.length !== len) {
        throw new Error(
          'V5 agent state arrays must not mutate during cloning.'
        );
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      throw new Error('V5 agent state must contain plain records.');
    }
    const out: Record<string, CborValue> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: cloneStateValue(value[key] as CborValue, depth + 1, seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function cloneToolData(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>()
): unknown {
  if (depth > MAX_CLONE_DEPTH)
    throw new Error('V5 agent tool payload exceeds maximum nesting depth.');
  if (value === null || value === undefined || typeof value !== 'object')
    return value;
  if (isIntrinsicUint8Array(value)) return copyIntrinsicUint8Array(value);
  if (seen.has(value))
    throw new Error(
      'V5 agent tool payload must not contain circular references.'
    );
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const len = value.length;
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        if (value.length !== len || !hasOwn(value, i))
          throw new Error('V5 agent tool payload arrays must be dense.');
        out.push(cloneToolData(value[i], depth + 1, seen));
      }
      if (value.length !== len)
        throw new Error('V5 agent tool payload arrays must not mutate.');
      return out;
    }
    if (!isPlainRecord(value)) return value;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      Object.defineProperty(out, key, {
        value: cloneToolData(value[key], depth + 1, seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    seen.delete(value);
  }
}
