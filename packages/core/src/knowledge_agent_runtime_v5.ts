import { assertToolAllowed, type AgentDefinitionV1 } from './agent.js';
import {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  failKnowledgeRunV1,
  knowledgeRunInputRootV1,
  knowledgeRunToolValueDigestV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
  resumeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
  type KnowledgeRunStateV1,
  type KnowledgeRunV1,
} from './knowledge_run_v5.js';
import type { CborValue } from './knowledge_image_v5.js';
import { toolCallProblem, toolResultProblem } from './utils/tool_problem.js';
import {
  isToolCallV1,
  isToolResultV1,
  type ToolCallV1,
  type ToolResultV1,
} from './tools.js';

const arrayBufferByteLengthGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const arrayBufferDetachedGetter = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;
const arrayBufferSlice = ArrayBuffer.prototype.slice;
const sharedArrayBufferByteLengthGetter =
  typeof SharedArrayBuffer !== 'undefined'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const typedArrayPrototype = Object.getPrototypeOf(Uint8Array.prototype);
const typedArrayTagGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  Symbol.toStringTag
)?.get;
const typedArrayBufferGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'buffer'
)?.get;
const typedArrayByteOffsetGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteOffset'
)?.get;
const typedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(
  typedArrayPrototype,
  'byteLength'
)?.get;

function isRealArrayBuffer(value: unknown): value is ArrayBuffer {
  if (!value || typeof value !== 'object' || !arrayBufferByteLengthGetter) {
    return false;
  }
  try {
    arrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isRealSharedArrayBuffer(value: unknown): value is SharedArrayBuffer {
  if (
    !value ||
    typeof value !== 'object' ||
    !sharedArrayBufferByteLengthGetter
  ) {
    return false;
  }
  try {
    sharedArrayBufferByteLengthGetter.call(value);
    return true;
  } catch {
    return false;
  }
}

function isDetachedArrayBuffer(buffer: ArrayBuffer): boolean {
  if (arrayBufferDetachedGetter) {
    return Boolean(arrayBufferDetachedGetter.call(buffer));
  }
  try {
    arrayBufferSlice.call(buffer, 0, 0);
    return false;
  } catch {
    return true;
  }
}

function isRealUint8Array(value: unknown): value is Uint8Array {
  if (!value || typeof value !== 'object' || !ArrayBuffer.isView(value)) {
    return false;
  }
  try {
    return typedArrayTagGetter?.call(value) === 'Uint8Array';
  } catch {
    return false;
  }
}

function copyNonDetachedUint8Array(value: Uint8Array): Uint8Array {
  const buffer = typedArrayBufferGetter
    ? (typedArrayBufferGetter.call(value) as ArrayBufferLike)
    : value.buffer;
  if (isRealArrayBuffer(buffer)) {
    if (isDetachedArrayBuffer(buffer)) {
      throw new Error('V5 agent state contains a detached Uint8Array.');
    }
  } else if (!isRealSharedArrayBuffer(buffer)) {
    throw new Error('V5 agent state contains an invalid Uint8Array.');
  }
  const byteOffset = typedArrayByteOffsetGetter
    ? Number(typedArrayByteOffsetGetter.call(value))
    : value.byteOffset;
  const byteLength = typedArrayByteLengthGetter
    ? Number(typedArrayByteLengthGetter.call(value))
    : value.byteLength;
  const copy = new Uint8Array(byteLength);
  copy.set(new Uint8Array(buffer, byteOffset, byteLength));
  return copy;
}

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
  recordToolCalls?: boolean;
  onToolEvent?: (event: {
    phase: 'call' | 'result';
    callId: string;
    tool: string;
    value: unknown;
  }) => void | Promise<void>;
};

export type KnowledgeAgentExecutionResultV1 = {
  run: KnowledgeRunV1;
  status: 'paused' | 'completed' | 'failed';
  steps: number;
  toolCalls: ToolCallV1[];
  toolResults: ToolResultV1[];
};

const EXOTIC_HAS_OWN = Object.prototype.hasOwnProperty;
const EXOTIC_TO_STRING = Object.prototype.toString;
const EXOTIC_REFLECT_APPLY = Reflect.apply;
const EXOTIC_NOOP = (): void => {};
const EXOTIC_WEAK_PROBE: object = {};
const EXOTIC_ERROR_IS_ERROR = (
  Error as { isError?: (value: unknown) => boolean }
).isError;
const EXOTIC_BRAND_CALLS: Array<[Function, unknown[]]> = [
  [Date.prototype.getTime, []],
  [WeakMap.prototype.has, [EXOTIC_WEAK_PROBE]],
  [WeakSet.prototype.has, [EXOTIC_WEAK_PROBE]],
  [Promise.prototype.then, [EXOTIC_NOOP, EXOTIC_NOOP]],
  [String.prototype.valueOf, []],
  [Number.prototype.valueOf, []],
  [Boolean.prototype.valueOf, []],
  [Symbol.prototype.valueOf, []],
  ...(typeof BigInt === 'function'
    ? ([[BigInt.prototype.valueOf, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof WeakRef === 'function'
    ? ([[WeakRef.prototype.deref, []]] as Array<[Function, unknown[]]>)
    : []),
  ...(typeof FinalizationRegistry === 'function'
    ? ([
        [FinalizationRegistry.prototype.unregister, [EXOTIC_WEAK_PROBE]],
      ] as Array<[Function, unknown[]]>)
    : []),
];
const EXOTIC_BRAND_GETTERS: Array<(() => unknown) | undefined> = [
  Object.getOwnPropertyDescriptor(Map.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(Set.prototype, 'size')?.get,
  Object.getOwnPropertyDescriptor(RegExp.prototype, 'source')?.get,
  Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, 'byteLength')?.get,
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined,
  Object.getOwnPropertyDescriptor(DataView.prototype, 'byteLength')?.get,
];
const EXOTIC_TYPED_ARRAY_TAG = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;

function hasIntrinsicExoticBrand(value: object): boolean {
  if (ArrayBuffer.isView(value)) return true;
  if (EXOTIC_ERROR_IS_ERROR?.(value) || value instanceof Error) return true;
  try {
    if (EXOTIC_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (
      EXOTIC_REFLECT_APPLY(EXOTIC_TO_STRING, value, []) !== '[object Object]'
    ) {
      return true;
    }
  } catch {
    return true;
  }
  for (const [fn, args] of EXOTIC_BRAND_CALLS) {
    try {
      EXOTIC_REFLECT_APPLY(fn, value, args);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  for (const getter of EXOTIC_BRAND_GETTERS) {
    if (!getter) continue;
    try {
      EXOTIC_REFLECT_APPLY(getter, value, []);
      return true;
    } catch {
      /* not this built-in slot */
    }
  }
  if (EXOTIC_TYPED_ARRAY_TAG) {
    try {
      if (
        EXOTIC_REFLECT_APPLY(EXOTIC_TYPED_ARRAY_TAG, value, []) !== undefined
      ) {
        return true;
      }
    } catch {
      /* not a TypedArray */
    }
  }
  return false;
}

function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasIntrinsicExoticBrand(value);
  } catch {
    return false;
  }
}

export async function executeKnowledgeAgentRunV1(
  options: KnowledgeAgentExecutionOptionsV1
): Promise<KnowledgeAgentExecutionResultV1> {
  if (!isPlainObjectRecord(options))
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
  const rawRecordToolCalls = ownValue(optRecord, 'recordToolCalls');
  if (
    rawRecordToolCalls !== undefined &&
    typeof rawRecordToolCalls !== 'boolean'
  )
    throw new Error('V5 agent execution recordToolCalls must be a boolean.');
  const rawOnToolEvent = ownValue(optRecord, 'onToolEvent');
  if (rawOnToolEvent !== undefined && typeof rawOnToolEvent !== 'function')
    throw new Error('V5 agent execution onToolEvent must be a function.');
  const rawAgent = ownValue(optRecord, 'agent');
  if (
    rawAgent !== undefined &&
    (!rawAgent || typeof rawAgent !== 'object' || Array.isArray(rawAgent))
  )
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  if (!hasOwn(optRecord, 'run'))
    throw new Error('V5 agent execution requires an own run.');
  const initialRun = optRecord.run as KnowledgeRunV1;
  if (!hasOwn(optRecord, 'input'))
    throw new Error('V5 agent execution requires an own input.');
  const rawInput = optRecord.input as KnowledgeRunStateV1;
  verifyKnowledgeRunV1(initialRun);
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
  const recordToolCalls = rawRecordToolCalls === true;
  const onToolEvent = rawOnToolEvent as
    | ((event: {
        phase: 'call' | 'result';
        callId: string;
        tool: string;
        value: unknown;
      }) => void | Promise<void>)
    | undefined;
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
        ...(lastToolResult ? { lastToolResult } : {}),
      });
      if (!step || typeof step !== 'object' || Array.isArray(step))
        throw new Error(
          'V5 agent execution returned an invalid step. It must be an object with a kind.'
        );
      const stepRecord = step as unknown as Record<string, unknown>;
      const kind = ownValue(stepRecord, 'kind');
      if (kind !== 'tool' && kind !== 'checkpoint' && kind !== 'complete')
        throw new Error(
          'V5 agent execution returned an invalid step. kind must be "tool", "checkpoint" or "complete".'
        );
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
        const callSnapshot = snapshotOwnRecord(rawCall);
        if (!callSnapshot || !isToolCallV1(callSnapshot))
          throw new Error(
            `V5 agent execution returned an invalid tool call. ${toolCallProblem(callSnapshot)}`
          );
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
        if (recordToolCalls) {
          run = recordKnowledgeRunToolCallV1(
            run,
            {
              callId: callSnapshot.callId,
              tool: callSnapshot.tool,
              inputDigest: knowledgeRunToolValueDigestV1(callSnapshot.args),
            },
            timestamp(now)
          );
          run = await save(persist, run);
          if (onToolEvent)
            await onToolEvent({
              phase: 'call',
              callId: callSnapshot.callId,
              tool: callSnapshot.tool,
              value: callSnapshot.args,
            });
        }
        let rawToolResult: ToolResultV1;
        try {
          rawToolResult = await executeTool(callSnapshot);
        } catch (error) {
          if (recordToolCalls) {
            run = recordKnowledgeRunToolResultV1(
              run,
              {
                callId: callSnapshot.callId,
                outputDigest: knowledgeRunToolValueDigestV1({
                  error: formatErrorMessage(error),
                }),
                status: 'error',
                errorCode: 'tool_threw',
              },
              timestamp(now)
            );
            run = await save(persist, run);
          }
          throw error;
        }
        const resultSnapshot = snapshotOwnRecord(rawToolResult);
        if (
          !resultSnapshot ||
          !isToolResultV1(resultSnapshot) ||
          resultSnapshot.callId !== callSnapshot.callId ||
          resultSnapshot.tool !== callSnapshot.tool
        ) {
          if (recordToolCalls) {
            run = recordKnowledgeRunToolResultV1(
              run,
              {
                callId: callSnapshot.callId,
                outputDigest: knowledgeRunToolValueDigestV1({
                  error: 'invalid_result',
                }),
                status: 'error',
                errorCode: 'invalid_result',
              },
              timestamp(now)
            );
            run = await save(persist, run);
          }
          throw new Error(
            `V5 agent execution received an invalid or mismatched tool result. ${toolResultProblem(resultSnapshot, callSnapshot)}`
          );
        }
        if (recordToolCalls) {
          const failed = resultSnapshot.ok !== true;
          run = recordKnowledgeRunToolResultV1(
            run,
            {
              callId: callSnapshot.callId,
              outputDigest: knowledgeRunToolValueDigestV1(
                failed
                  ? (resultSnapshot.error ?? { error: 'tool_failed' })
                  : (resultSnapshot.output ?? null)
              ),
              status: failed ? 'error' : 'ok',
              ...(failed
                ? {
                    errorCode:
                      typeof resultSnapshot.error?.code === 'string' &&
                      resultSnapshot.error.code.trim()
                        ? resultSnapshot.error.code
                        : 'tool_failed',
                  }
                : {}),
            },
            timestamp(now)
          );
          run = await save(persist, run);
          if (onToolEvent)
            await onToolEvent({
              phase: 'result',
              callId: callSnapshot.callId,
              tool: callSnapshot.tool,
              value: resultSnapshot,
            });
        }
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

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}
function ownValue(value: Record<string, unknown>, key: string): unknown {
  return hasOwn(value, key) ? value[key] : undefined;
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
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
    if (!policy || typeof policy !== 'object' || Array.isArray(policy))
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
    const copied: string[] = [];
    for (let i = 0; i < tools.length; i += 1) {
      if (!hasOwn(tools, i) || typeof tools[i] !== 'string' || !tools[i].trim())
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      copied.push(tools[i]);
    }
    policySnap.tools = copied;
    out.toolPolicy = policySnap;
  }
  return out as unknown as AgentDefinitionV1;
}
function cloneStateValue(
  value: CborValue,
  seen = new Set<object>()
): CborValue {
  if (isRealUint8Array(value)) return copyNonDetachedUint8Array(value);
  if (Array.isArray(value)) {
    if (seen.has(value))
      throw new Error('V5 agent state cannot contain circular references.');
    seen.add(value);
    try {
      const out: CborValue[] = [];
      for (let i = 0; i < value.length; i += 1) {
        out.push(cloneStateValue(value[i], seen));
      }
      return out;
    } finally {
      seen.delete(value);
    }
  }
  if (value && typeof value === 'object') {
    if (seen.has(value))
      throw new Error('V5 agent state cannot contain circular references.');
    seen.add(value);
    try {
      const out: Record<string, CborValue> = {};
      for (const [key, item] of Object.entries(value)) {
        Object.defineProperty(out, key, {
          value: cloneStateValue(item, seen),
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
  return value;
}
