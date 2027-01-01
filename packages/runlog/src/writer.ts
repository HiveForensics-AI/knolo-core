import { randomBytes as nodeRandomBytes } from 'node:crypto';
import {
  appendFile,
  chmod,
  mkdir,
  open,
  readFile,
  unlink,
} from 'node:fs/promises';
import * as path from 'node:path';

import type { Digest } from '@knolo/core';

import {
  assertCanonicalValue,
  assertEntryShape,
  bytesToHex,
  canonicalJson,
  commitRunField,
  digestEntry,
  hexId,
  parseDigest,
  saltHex,
} from './encode.js';
import {
  KNOLO_RUNLOG_VERSION,
  RUNLOG_FILE,
  RUNLOG_LOCK_FILE,
  RUNLOG_REDACTIONS_FILE,
  RUNLOG_SECRETS_FILE,
  type RunLogEntryV1,
  type RunLogKindV1,
  type RunLogSecretV1,
  type RunLogWriterV1,
  type RunSealV1,
  type StartRunLogOptionsV1,
} from './types.js';

const LOCK_STALE_MS = 30_000;
const LOCK_TIMEOUT_MS = 15_000;
const DECIMAL = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

export async function startRunLog(
  options: StartRunLogOptionsV1
): Promise<RunLogWriterV1> {
  const writer = new FileRunLogWriter(options);
  await writer.start();
  return writer;
}

class FileRunLogWriter implements RunLogWriterV1 {
  readonly dir: string;
  runId = '';
  #agentId: string;
  #agentVersion: string;
  #input: unknown;
  #policyDigest: Digest;
  #parentRun?: { runId: string; root?: Digest };
  #clock: () => number;
  #randomBytes: (size: number) => Uint8Array;
  #seq = 0;
  #prev: Digest | null = null;
  #rootStepId = '';
  #closed = false;
  #failed = false;
  #queue: Promise<unknown> = Promise.resolve();
  #openSteps = new Set<string>();
  #stepParents = new Map<string, string | null>();
  #openCalls = new Map<string, string>();
  #seenCalls = new Set<string>();
  #retrievalSeqs = new Set<number>();
  #redactFromStart: Set<string>;

  constructor(options: StartRunLogOptionsV1) {
    if (typeof options.dir !== 'string' || !options.dir.trim()) {
      throw new Error('Run log directory is required.');
    }
    if (typeof options.agentId !== 'string' || !options.agentId.trim()) {
      throw new Error('Run log agent id is required.');
    }
    this.dir = path.resolve(options.dir);
    this.#agentId = options.agentId;
    this.#agentVersion =
      typeof options.agentVersion === 'string' && options.agentVersion.trim()
        ? options.agentVersion
        : '0';
    this.#input = options.input;
    this.#policyDigest = parseDigest(
      options.policyDigest,
      'Run log policy digest'
    );
    if (options.parentRun) {
      this.#parentRun = {
        runId: options.parentRun.runId,
        ...(options.parentRun.root
          ? {
              root: parseDigest(options.parentRun.root, 'Run log parent root'),
            }
          : {}),
      };
    }
    this.#clock = options.clock ?? Date.now;
    this.#randomBytes =
      options.randomBytes ?? ((size) => new Uint8Array(nodeRandomBytes(size)));
    this.#redactFromStart = new Set(
      Array.isArray(options.redactFromStart) ? options.redactFromStart : []
    );
    for (const field of this.#redactFromStart) {
      if (typeof field !== 'string' || !field.trim()) {
        throw new Error('Run log redact-from-start field is invalid.');
      }
    }
  }

  async start(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    this.runId = hexId('run', this.#randomBytes(12));
    this.#rootStepId = hexId('step', this.#randomBytes(12));
    this.#openSteps.add(this.#rootStepId);
    this.#stepParents.set(this.#rootStepId, null);
    const input = this.#commit('input', this.#input);
    const data: Record<string, unknown> = {
      agentId: this.#agentId,
      agentVersion: this.#agentVersion,
      inputCommitment: input.commitment,
      policyDigest: this.#policyDigest,
    };
    if (this.#parentRun) {
      data.parentRunId = this.#parentRun.runId;
      if (this.#parentRun.root) data.parentRunRoot = this.#parentRun.root;
    }
    await this.#append('run.started', this.#rootStepId, null, data, [
      input.secret,
    ]);
  }

  step(input: { parentStepId?: string } = {}): Promise<string> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      const parentStepId = input.parentStepId ?? this.#rootStepId;
      if (
        !this.#openSteps.has(parentStepId) &&
        parentStepId !== this.#rootStepId
      ) {
        throw new Error('Run log parent step is not open.');
      }
      const stepId = hexId('step', this.#randomBytes(12));
      this.#openSteps.add(stepId);
      this.#stepParents.set(stepId, parentStepId);
      await this.#append(
        'step.started',
        stepId,
        parentStepId,
        { index: this.#seq },
        []
      );
      return stepId;
    });
  }

  completeStep(stepId: string): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      if (!this.#openSteps.has(stepId) || stepId === this.#rootStepId) {
        throw new Error('Run log step is not open.');
      }
      const parentStepId = this.#stepParents.get(stepId) ?? null;
      const digest = await this.#append(
        'step.completed',
        stepId,
        parentStepId,
        { index: this.#seq },
        []
      );
      this.#openSteps.delete(stepId);
      return digest;
    });
  }

  modelCall(input: {
    stepId: string;
    provider: string;
    modelId: string;
    params: Record<string, unknown>;
    prompt: Uint8Array;
    response: Uint8Array;
    usage?: { input: number; output: number };
    attempt?: number;
    finishReason?: string;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      this.#assertStep(input.stepId);
      const params = normalizeParams(input.params);
      const prompt = this.#commit('prompt', bytesToHex(asBytes(input.prompt)));
      const response = this.#commit(
        'response',
        bytesToHex(asBytes(input.response))
      );
      const data: Record<string, unknown> = {
        provider: requiredString(input.provider, 'provider'),
        modelId: requiredString(input.modelId, 'model id'),
        params,
        promptDigest: prompt.commitment,
        responseDigest: response.commitment,
        attempt: input.attempt ?? 1,
      };
      if (input.usage) {
        data.usage = {
          input: safeCount(input.usage.input, 'usage.input'),
          output: safeCount(input.usage.output, 'usage.output'),
        };
      }
      if (input.finishReason !== undefined) {
        data.finishReason = requiredString(input.finishReason, 'finish reason');
      }
      return this.#append(
        'model.call',
        input.stepId,
        this.#parentOf(input.stepId),
        data,
        [prompt.secret, response.secret]
      );
    });
  }

  toolCall(input: {
    stepId: string;
    callId: string;
    tool: string;
    input: unknown;
    parentCallId?: string;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      this.#assertStep(input.stepId);
      const callId = requiredString(input.callId, 'call id');
      if (this.#seenCalls.has(callId)) {
        throw new Error('Run log tool call id is duplicated.');
      }
      if (input.parentCallId && !this.#seenCalls.has(input.parentCallId)) {
        throw new Error('Run log parent tool call is unknown.');
      }
      const committed = this.#commit('input', input.input);
      const data: Record<string, unknown> = {
        callId,
        tool: requiredString(input.tool, 'tool'),
        inputDigest: committed.commitment,
      };
      if (input.parentCallId) data.parentCallId = input.parentCallId;
      const digest = await this.#append(
        'tool.call',
        input.stepId,
        this.#parentOf(input.stepId),
        data,
        [committed.secret]
      );
      this.#seenCalls.add(callId);
      this.#openCalls.set(callId, input.stepId);
      return digest;
    });
  }

  toolResult(input: {
    callId: string;
    output: unknown;
    status: 'ok' | 'error';
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      const callId = requiredString(input.callId, 'call id');
      const stepId = this.#openCalls.get(callId);
      if (!stepId) {
        throw new Error('Run log tool result has no matching call.');
      }
      if (input.status !== 'ok' && input.status !== 'error') {
        throw new Error('Run log tool result status is invalid.');
      }
      const committed = this.#commit('output', input.output);
      const digest = await this.#append(
        'tool.result',
        stepId,
        this.#parentOf(stepId),
        {
          callId,
          outputDigest: committed.commitment,
          status: input.status,
        },
        [committed.secret]
      );
      this.#openCalls.delete(callId);
      return digest;
    });
  }

  retrieval(input: {
    stepId: string;
    receiptId: string;
    receiptDigest: Digest;
    packDigest: Digest;
    packDigestType: 'image-bytes' | 'pack-state';
    stateRoot?: Digest;
    journalSeq?: number;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      this.#assertStep(input.stepId);
      if (
        input.packDigestType !== 'image-bytes' &&
        input.packDigestType !== 'pack-state'
      ) {
        throw new Error('Run log pack digest type is invalid.');
      }
      const data: Record<string, unknown> = {
        receiptId: requiredString(input.receiptId, 'receipt id'),
        receiptDigest: parseDigest(
          input.receiptDigest,
          'Run log receipt digest'
        ),
        receiptType: input.receiptId.startsWith('er_')
          ? 'knolo-mcp-evidence-receipt-v1'
          : 'openclaw-knolo-query-v1',
        packDigest: parseDigest(input.packDigest, 'Run log pack digest'),
        packDigestType: input.packDigestType,
      };
      if (input.stateRoot !== undefined) {
        data.stateRoot = parseDigest(input.stateRoot, 'Run log state root');
      }
      if (input.journalSeq !== undefined) {
        data.journalSeq = safeCount(input.journalSeq, 'journalSeq');
      }
      const digest = await this.#append(
        'retrieval',
        input.stepId,
        this.#parentOf(input.stepId),
        data,
        []
      );
      this.#retrievalSeqs.add(this.#seq - 1);
      return digest;
    });
  }

  approval(input: {
    callId: string;
    decision: 'allow' | 'deny';
    approver: string;
    reason?: string;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      const callId = requiredString(input.callId, 'call id');
      if (!this.#seenCalls.has(callId)) {
        throw new Error('Run log approval call id is unknown.');
      }
      if (input.decision !== 'allow' && input.decision !== 'deny') {
        throw new Error('Run log approval decision is invalid.');
      }
      const data: Record<string, unknown> = {
        callId,
        decision: input.decision,
        approver: requiredString(input.approver, 'approver'),
      };
      const secrets: RunLogSecretV1[] = [];
      if (input.reason !== undefined) {
        const committed = this.#commit('reason', input.reason);
        data.reasonDigest = committed.commitment;
        secrets.push(committed.secret);
      }
      const stepId = this.#openCalls.get(callId) ?? this.#rootStepId;
      return this.#append(
        'approval',
        stepId,
        this.#parentOf(stepId),
        data,
        secrets
      );
    });
  }

  recordChildRun(input: {
    stepId: string;
    childRunId: string;
    agentId: string;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      this.#assertStep(input.stepId);
      return this.#append(
        'child.started',
        input.stepId,
        this.#parentOf(input.stepId),
        {
          childRunId: requiredString(input.childRunId, 'child run id'),
          agentId: requiredString(input.agentId, 'child agent id'),
        },
        []
      );
    });
  }

  recordChildResult(input: {
    childRunId: string;
    childRunRoot: Digest;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      return this.#append(
        'child.completed',
        this.#rootStepId,
        null,
        {
          childRunId: requiredString(input.childRunId, 'child run id'),
          childRunRoot: parseDigest(
            input.childRunRoot,
            'Run log child run root'
          ),
        },
        []
      );
    });
  }

  complete(input: {
    answer: string;
    status: 'ok' | 'error';
    retrievalSeqs: number[];
  }): Promise<RunSealV1> {
    return this.#enqueue(async () => {
      this.#assertOpen();
      if (input.status !== 'ok' && input.status !== 'error') {
        throw new Error('Run log completion status is invalid.');
      }
      if (!Array.isArray(input.retrievalSeqs)) {
        throw new Error('Run log retrieval list is invalid.');
      }
      for (const seq of input.retrievalSeqs) {
        if (!this.#retrievalSeqs.has(seq)) {
          throw new Error('Run log completion names an unknown retrieval.');
        }
      }
      if (this.#openCalls.size > 0) {
        throw new Error('Run log still has an unfinished tool call.');
      }
      const committed = this.#commit('answer', input.answer);
      const kind = input.status === 'ok' ? 'run.completed' : 'run.failed';
      const digest = await this.#append(
        kind,
        this.#rootStepId,
        null,
        {
          status: input.status,
          answerDigest: committed.commitment,
          retrievalSeqs: [...input.retrievalSeqs],
        },
        [committed.secret]
      );
      this.#closed = true;
      return { runId: this.runId, runRoot: digest, status: input.status };
    });
  }

  #commit(
    field: string,
    value: unknown
  ): {
    commitment: Digest;
    secret: RunLogSecretV1;
  } {
    assertCanonicalValue(value, `run log ${field}`);
    const salt = saltHex(this.#randomBytes(32));
    return {
      commitment: commitRunField(
        { runId: this.runId, seq: this.#seq, field },
        value,
        salt
      ),
      secret: { seq: this.#seq, field, salt, value: value as never },
    };
  }

  async #append(
    kind: RunLogKindV1,
    stepId: string,
    parentStepId: string | null,
    data: Record<string, unknown>,
    secrets: RunLogSecretV1[]
  ): Promise<Digest> {
    assertCanonicalValue(data, 'run log data');
    const recordedAt = new Date(this.#clock()).toISOString();
    const body: Omit<RunLogEntryV1, 'entryDigest'> = {
      version: KNOLO_RUNLOG_VERSION,
      runId: this.runId,
      seq: this.#seq,
      stepId,
      parentStepId,
      kind,
      recordedAt,
      clock: 'local',
      data: data as RunLogEntryV1['data'],
      prevEntryDigest: this.#prev,
    };
    const entryDigest = digestEntry(body);
    const entry: RunLogEntryV1 = { ...body, entryDigest };
    assertEntryShape(entry as unknown as Record<string, unknown>);
    try {
      await withRunLogLock(this.dir, async () => {
        await appendLine(
          path.join(this.dir, RUNLOG_FILE),
          canonicalJson(entry)
        );
        for (const secret of secrets) {
          if (this.#redactFromStart.has(secret.field)) {
            await appendLine(
              path.join(this.dir, RUNLOG_REDACTIONS_FILE),
              canonicalJson({ seq: secret.seq, field: secret.field })
            );
            continue;
          }
          await appendLine(
            path.join(this.dir, RUNLOG_SECRETS_FILE),
            canonicalJson(secret)
          );
        }
      });
    } catch (error) {
      this.#failed = true;
      throw error;
    }
    this.#seq += 1;
    this.#prev = entryDigest;
    return entryDigest;
  }

  #enqueue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(work, work);
    this.#queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  #assertOpen(): void {
    if (this.#failed) {
      throw new Error(
        'Run log writer refused further appends after a failed write.'
      );
    }
    if (this.#closed) {
      throw new Error('Run log is already complete.');
    }
  }

  #assertStep(stepId: string): void {
    if (!this.#openSteps.has(stepId)) {
      throw new Error('Run log step is not open.');
    }
  }

  #parentOf(stepId: string): string | null {
    return this.#stepParents.get(stepId) ?? null;
  }
}

async function appendLine(filePath: string, line: string): Promise<void> {
  const handle = await open(filePath, 'a', 0o600);
  try {
    await handle.writeFile(`${line}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await chmod(filePath, 0o600);
}

async function withRunLogLock<T>(
  dir: string,
  work: () => Promise<T>
): Promise<T> {
  const lockPath = path.join(dir, RUNLOG_LOCK_FILE);
  const started = Date.now();
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  while (!handle) {
    try {
      handle = await open(lockPath, 'wx', 0o600);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') throw error;
      if (Date.now() - started > LOCK_TIMEOUT_MS) {
        throw new Error('Run log lock timed out.');
      }
      try {
        const current = await open(lockPath, 'r');
        const stat = await current.stat();
        await current.close();
        if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) {
          await unlink(lockPath).catch(() => undefined);
        }
      } catch {
        // Retry if the lock disappeared between attempts.
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  try {
    return await work();
  } finally {
    await handle.close();
    await unlink(lockPath).catch(() => undefined);
  }
}

function normalizeParams(
  params: Record<string, unknown>
): Record<string, unknown> {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new Error('Run log model parameters are invalid.');
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(params).sort()) {
    const value = params[key];
    if (typeof value === 'number' && !Number.isSafeInteger(value)) {
      throw new Error(
        'Run log fractional model parameters must be decimal strings.'
      );
    }
    if (
      typeof value === 'string' &&
      key === 'temperature' &&
      !DECIMAL.test(value)
    ) {
      throw new Error('Run log temperature must be a decimal string.');
    }
    out[key] = value;
  }
  assertCanonicalValue(out, 'run log model parameters');
  return out;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Run log ${label} is invalid.`);
  }
  return value;
}

function safeCount(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(`Run log ${label} is invalid.`);
  }
  return value as number;
}

function asBytes(value: Uint8Array): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new Error('Run log model bytes are invalid.');
  }
  return value;
}

export async function readRunLog(dir: string): Promise<RunLogEntryV1[]> {
  const text = await readFile(path.join(dir, RUNLOG_FILE), 'utf8');
  if (!text.endsWith('\n') && text.length > 0) {
    throw new Error('Run log is truncated.');
  }
  return text
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as RunLogEntryV1);
}
