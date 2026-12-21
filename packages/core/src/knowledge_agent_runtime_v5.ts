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

const MAX_CLONE_DEPTH = 64;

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
const ARRAY_BUFFER_DETACHED = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'detached'
)?.get;

export async function executeKnowledgeAgentRunV1(
  options: KnowledgeAgentExecutionOptionsV1
): Promise<KnowledgeAgentExecutionResultV1> {
  if (!isObjectRecord(options)) {
    throw new Error('V5 agent execution requires an executeStep function.');
  }
  const optRecord = options;
  const executeStep = readOwnValueOrThrow(
    optRecord,
    'executeStep',
    'V5 agent execution requires an executeStep function.'
  );
  if (typeof executeStep !== 'function') {
    throw new Error('V5 agent execution requires an executeStep function.');
  }
  const rawNow = readOwnValueOrThrow(
    optRecord,
    'now',
    'V5 agent execution clock must be a function.'
  );
  if (rawNow !== undefined && typeof rawNow !== 'function') {
    throw new Error('V5 agent execution clock must be a function.');
  }
  const rawExecuteTool = readOwnValueOrThrow(
    optRecord,
    'executeTool',
    'V5 agent execution executeTool must be a function.'
  );
  if (rawExecuteTool !== undefined && typeof rawExecuteTool !== 'function') {
    throw new Error('V5 agent execution executeTool must be a function.');
  }
  const rawPersist = readOwnValueOrThrow(
    optRecord,
    'persist',
    'V5 agent execution persist must be a function.'
  );
  if (rawPersist !== undefined && typeof rawPersist !== 'function') {
    throw new Error('V5 agent execution persist must be a function.');
  }
  const rawAgent = readOwnValueOrThrow(
    optRecord,
    'agent',
    'V5 agent execution agent must be an AgentDefinitionV1 object.'
  );
  if (rawAgent !== undefined && !isObjectRecord(rawAgent)) {
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  }
  const runField = safeReadOwnField(optRecord, 'run');
  if (!runField.ok || !runField.present) {
    throw new Error('V5 agent execution requires an own run.');
  }
  const initialRun = runField.value as KnowledgeRunV1;
  const inputField = safeReadOwnField(optRecord, 'input');
  if (!inputField.ok || !inputField.present) {
    throw new Error('V5 agent execution requires an own input.');
  }
  const rawInput = inputField.value;
  const baseInput = cloneStateValue(rawInput) as KnowledgeRunStateV1;
  verifyKnowledgeRunV1(initialRun);
  if (knowledgeRunInputRootV1(baseInput) !== initialRun.inputRoot) {
    throw new Error(
      'V5 agent input does not match the durable run input root.'
    );
  }
  const rawMaxSteps = readOwnValueOrThrow(
    optRecord,
    'maxSteps',
    'V5 agent execution maxSteps must be between 1 and 1000.'
  );
  const maxSteps = rawMaxSteps !== undefined ? rawMaxSteps : 64;
  if (
    typeof maxSteps !== 'number' ||
    !Number.isSafeInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > 1000
  ) {
    throw new Error('V5 agent execution maxSteps must be between 1 and 1000.');
  }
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
  let run = initialRun;
  if (run.status === 'pending') {
    run = await save(persist, startKnowledgeRunV1(run, timestamp(now)));
  } else if (run.status === 'paused') {
    run = await save(persist, resumeKnowledgeRunV1(run, timestamp(now)));
  } else if (run.status !== 'running') {
    throw new Error(`V5 agent execution cannot resume a ${run.status} run.`);
  }

  const state: KnowledgeRunStateV1 = run.checkpoint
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
        input: cloneStateValue(baseInput) as KnowledgeRunStateV1,
        state: cloneStateValue(state) as KnowledgeRunStateV1,
        ...(lastToolResult
          ? { lastToolResult: cloneToolValue(lastToolResult) as ToolResultV1 }
          : {}),
      });
      if (!isObjectRecord(step)) {
        throw new Error('V5 agent execution returned an invalid step.');
      }
      const stepRecord = snapshotNullRecord(step);
      if (!stepRecord) {
        throw new Error('V5 agent execution returned an invalid step.');
      }
      const kind = stepRecord['kind'];
      if (kind !== 'tool' && kind !== 'checkpoint' && kind !== 'complete') {
        throw new Error('V5 agent execution returned an invalid step.');
      }
      if (kind === 'complete') {
        const rawResult = stepRecord['result'];
        const result =
          rawResult !== undefined
            ? (rawResult as KnowledgeRunStateV1)
            : (cloneStateValue(state) as KnowledgeRunStateV1);
        terminal = {
          run: completeKnowledgeRunV1(run, result, timestamp(now)),
          status: 'completed',
        };
      } else if (kind === 'checkpoint') {
        if (!hasOwn(stepRecord, 'state')) {
          throw new Error(
            'V5 agent execution returned an invalid checkpoint step.'
          );
        }
        terminal = {
          run: checkpointKnowledgeRunV1(
            run,
            stepRecord['state'] as KnowledgeRunStateV1,
            timestamp(now)
          ),
          status: 'paused',
        };
      } else {
        const rawCall = stepRecord['call'];
        const callSnapshot = snapshotToolRecord(rawCall);
        if (!callSnapshot || !isToolCallV1(callSnapshot)) {
          throw new Error('V5 agent execution returned an invalid tool call.');
        }
        if (callIds.has(callSnapshot.callId)) {
          throw new Error(
            `V5 agent execution repeated tool call: ${callSnapshot.callId}.`
          );
        }
        callIds.add(callSnapshot.callId);
        if (agentSnapshot !== undefined) {
          assertToolAllowed(agentSnapshot, callSnapshot.tool);
        }
        if (!executeTool) {
          throw new Error(
            `V5 agent execution has no host executor for tool: ${callSnapshot.tool}.`
          );
        }
        const rawToolResult = await executeTool(
          cloneToolValue(callSnapshot) as ToolCallV1
        );
        const resultSnapshot = snapshotToolRecord(rawToolResult);
        if (
          !resultSnapshot ||
          !isToolResultV1(resultSnapshot) ||
          resultSnapshot.callId !== callSnapshot.callId ||
          resultSnapshot.tool !== callSnapshot.tool
        ) {
          throw new Error(
            'V5 agent execution received an invalid or mismatched tool result.'
          );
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

// Upper bound on array lengths accepted from untrusted inputs (uint32 max).
const MAX_ARRAY_LENGTH = 0xffffffff;

function isValidArrayLength(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_ARRAY_LENGTH
  );
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function safeIsArray(value: unknown): value is unknown[] {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (safeIsArray(value)) return false;
  try {
    Object.getPrototypeOf(value);
    return true;
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  if (safeIsArray(value)) return false;
  try {
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function safeReadOwnField(
  record: Record<string, unknown>,
  key: string
): { ok: true; present: boolean; value: unknown } | { ok: false } {
  try {
    if (!hasOwn(record, key)) {
      return { ok: true, present: false, value: undefined };
    }
    return { ok: true, present: true, value: record[key] };
  } catch {
    return { ok: false };
  }
}

function readOwnValueOrThrow(
  record: Record<string, unknown>,
  key: string,
  message: string
): unknown {
  const field = safeReadOwnField(record, key);
  if (!field.ok) throw new Error(message);
  return field.present ? field.value : undefined;
}

function copyNonDetachedUint8Array(value: unknown): Uint8Array | null {
  if (!value || typeof value !== 'object' || !TYPED_ARRAY_TAG) return null;
  let tag: unknown;
  try {
    tag = TYPED_ARRAY_TAG.call(value);
  } catch {
    return null;
  }
  if (tag !== 'Uint8Array') return null;
  try {
    const buffer = TYPED_ARRAY_BUFFER
      ? (TYPED_ARRAY_BUFFER.call(value) as ArrayBufferLike)
      : (value as Uint8Array).buffer;
    if (ARRAY_BUFFER_DETACHED) {
      try {
        if (ARRAY_BUFFER_DETACHED.call(buffer) === true) return null;
      } catch {
        // SharedArrayBuffer does not have ArrayBuffer.prototype.detached.
      }
    }
    const byteOffset = TYPED_ARRAY_BYTE_OFFSET
      ? (TYPED_ARRAY_BYTE_OFFSET.call(value) as number)
      : (value as Uint8Array).byteOffset;
    const byteLength = TYPED_ARRAY_BYTE_LENGTH
      ? (TYPED_ARRAY_BYTE_LENGTH.call(value) as number)
      : (value as Uint8Array).byteLength;
    const view = new Uint8Array(buffer, byteOffset, byteLength);
    const copy = new Uint8Array(byteLength);
    copy.set(view);
    return copy;
  } catch {
    return null;
  }
}

function isUint8ArrayCandidate(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (TYPED_ARRAY_TAG) {
    try {
      if (TYPED_ARRAY_TAG.call(value) === 'Uint8Array') return true;
    } catch {
      // Not a real TypedArray.
    }
  }
  try {
    return value instanceof Uint8Array;
  } catch {
    return false;
  }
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
  ) {
    throw new Error(
      'V5 agent execution clock must return a non-negative safe integer.'
    );
  }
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

function snapshotNullRecord(value: unknown): Record<string, unknown> | null {
  if (!isObjectRecord(value)) return null;
  const out = Object.create(null) as Record<string, unknown>;
  try {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      Object.defineProperty(out, key, {
        value: value[key],
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } catch {
    return null;
  }
}

function snapshotAgent(raw: Record<string, unknown>): AgentDefinitionV1 {
  const out = snapshotNullRecord(raw);
  if (!out) {
    throw new Error(
      'V5 agent execution agent must be an AgentDefinitionV1 object.'
    );
  }
  const policy = out['toolPolicy'];
  if (policy !== undefined) {
    if (!isPlainObject(policy)) {
      throw new Error('V5 agent execution agent toolPolicy must be an object.');
    }
    const policySnap = snapshotNullRecord(policy);
    if (!policySnap) {
      throw new Error('V5 agent execution agent toolPolicy must be an object.');
    }
    const mode = policySnap['mode'];
    if (mode !== 'allow' && mode !== 'deny') {
      throw new Error(
        'V5 agent execution agent toolPolicy.mode must be allow or deny.'
      );
    }
    const tools = policySnap['tools'];
    if (!safeIsArray(tools)) {
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a string array.'
      );
    }
    let len: number;
    let lenOk = false;
    try {
      const rawLen: unknown = tools.length;
      lenOk = isValidArrayLength(rawLen);
      len = lenOk ? (rawLen as number) : 0;
    } catch {
      lenOk = false;
      len = 0;
    }
    if (!lenOk) {
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
      );
    }
    const copied: string[] = [];
    for (let i = 0; i < len; i += 1) {
      let entry: unknown;
      try {
        if (tools.length !== len || !hasOwn(tools, i)) {
          throw new Error(
            'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
          );
        }
        entry = tools[i];
        if (tools.length !== len) {
          throw new Error(
            'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
          );
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes('toolPolicy.tools')
        ) {
          throw error;
        }
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      }
      if (typeof entry !== 'string' || !entry.trim()) {
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      }
      copied.push(entry);
    }
    try {
      if (tools.length !== len) {
        throw new Error(
          'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
        );
      }
    } catch {
      throw new Error(
        'V5 agent execution agent toolPolicy.tools must be a dense non-empty string array.'
      );
    }
    policySnap['tools'] = copied;
    out['toolPolicy'] = policySnap;
  }
  return out as unknown as AgentDefinitionV1;
}

function cloneValue(
  value: unknown,
  allowUndefined: boolean,
  label: string,
  depth = 0,
  seen = new Set<object>()
): unknown {
  if (depth > MAX_CLONE_DEPTH) {
    throw new Error(`${label} exceeds maximum nesting depth.`);
  }
  if (value === undefined) {
    if (allowUndefined) return undefined;
    throw new Error(`${label} contains an unsupported value.`);
  }
  if (
    value === null ||
    typeof value === 'boolean' ||
    typeof value === 'string'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`${label} must contain finite numbers.`);
    }
    return value;
  }
  if (typeof value === 'bigint' || typeof value === 'symbol') {
    throw new Error(`${label} must not contain bigint or symbol values.`);
  }
  if (typeof value !== 'object') {
    throw new Error(`${label} contains an unsupported value.`);
  }
  if (isUint8ArrayCandidate(value)) {
    const bytes = copyNonDetachedUint8Array(value);
    if (!bytes) {
      throw new Error(`${label} contains an invalid or detached Uint8Array.`);
    }
    return bytes;
  }
  if (seen.has(value)) {
    throw new Error(`${label} must not contain cycles.`);
  }
  seen.add(value);
  try {
    if (safeIsArray(value)) {
      let len: number;
      let lenOk = false;
      try {
        const rawLen: unknown = value.length;
        lenOk = isValidArrayLength(rawLen);
        len = lenOk ? (rawLen as number) : 0;
      } catch {
        lenOk = false;
        len = 0;
      }
      if (!lenOk) {
        throw new Error(`${label} array length is invalid.`);
      }
      const out: unknown[] = [];
      for (let i = 0; i < len; i += 1) {
        let item: unknown;
        try {
          if (value.length !== len || !hasOwn(value, i)) {
            throw new Error(`${label} array must be dense and stable.`);
          }
          item = value[i];
          if (value.length !== len) {
            throw new Error(`${label} array must be dense and stable.`);
          }
        } catch (error) {
          if (error instanceof Error && error.message.startsWith(label)) {
            throw error;
          }
          throw new Error(`${label} array could not be read.`);
        }
        out.push(cloneValue(item, allowUndefined, label, depth + 1, seen));
      }
      try {
        if (value.length !== len) {
          throw new Error(`${label} array must be dense and stable.`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith(label)) {
          throw error;
        }
        throw new Error(`${label} array could not be read.`);
      }
      return out;
    }
    if (!isPlainObject(value)) {
      throw new Error(`${label} objects must be plain records.`);
    }
    const out: Record<string, unknown> = {};
    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw new Error(`${label} object could not be read.`);
    }
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      let item: unknown;
      try {
        item = value[key];
      } catch {
        throw new Error(`${label} object could not be read.`);
      }
      Object.defineProperty(out, key, {
        value: cloneValue(item, allowUndefined, label, depth + 1, seen),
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

function cloneStateValue(value: unknown): CborValue {
  return cloneValue(value, false, 'V5 agent execution state') as CborValue;
}

function cloneToolValue(value: unknown): unknown {
  return cloneValue(value, true, 'V5 agent execution tool payload');
}

function snapshotToolRecord(value: unknown): Record<string, unknown> | null {
  if (!isPlainObject(value)) return null;
  try {
    return cloneToolValue(value) as Record<string, unknown>;
  } catch {
    return null;
  }
}
