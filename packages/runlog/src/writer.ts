import { randomBytes as nodeRandomBytes } from 'node:crypto';
import { mkdir, open } from 'node:fs/promises';
import * as path from 'node:path';
import type { CborValue } from '@knolo/core';
import {
  assertEntryKind,
  assertHexOrPrefixedDigest,
  assertNonNegativeSafeInt,
  assertPrefixedDigest,
  assertRunId,
  assertValidString,
  bytesToHex,
  commitRunLogField,
  computeAnswerDigest,
  computeRunLogEntryDigest,
  encodeObservedBytes,
  normalizeRunLogValue,
  serializeRunLogEntryJsonl,
} from './encode.js';
import {
  KNOLO_RUNLOG_SALT_BYTES,
  KNOLO_RUNLOG_VERSION,
  RunLogError,
  type ApprovalData,
  type Digest,
  type ModelCallData,
  type RetrievalData,
  type RunCompletedData,
  type RunFailedData,
  type RunLogEntryDataByKind,
  type RunLogEntryKind,
  type RunLogEntryV1,
  type RunLogSink,
  type RunLogWriter,
  type RunSeal,
  type StartRunLogOptions,
  type StepCompletedData,
  type StepStartedData,
  type ToolCallData,
  type ToolResultData,
} from './types.js';

function assertNoUnknownKeys(
  record: unknown,
  allowedKeys: readonly string[],
  label: string
): Record<string, unknown> {
  if (
    record === null ||
    typeof record !== 'object' ||
    Array.isArray(record) ||
    (Object.getPrototypeOf(record) !== Object.prototype &&
      Object.getPrototypeOf(record) !== null)
  ) {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      `${label} must be a plain object.`
    );
  }
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        `${label} contains unknown property ${key}.`
      );
    }
  }
  return record as Record<string, unknown>;
}

async function createDefaultFileSink(filePath: string): Promise<RunLogSink> {
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const handle = await open(filePath, 'wx', 0o600);
  return {
    async appendLine(line: string): Promise<void> {
      const bytes = new TextEncoder().encode(line);
      let offset = 0;
      while (offset < bytes.byteLength) {
        const { bytesWritten } = await handle.write(
          bytes,
          offset,
          bytes.byteLength - offset
        );
        if (bytesWritten <= 0) {
          throw new Error('Short write with 0 bytes written.');
        }
        offset += bytesWritten;
      }
    },
    async close(): Promise<void> {
      await handle.close();
    },
  };
}

class DeterministicRunLogWriter implements RunLogWriter {
  readonly runId: string;
  readonly filePath: string;

  readonly #sink: RunLogSink;
  readonly #clock: () => number;
  readonly #randomBytes: (byteLength: number) => Uint8Array;

  #queue: Promise<void> = Promise.resolve();
  #seq = 0;
  #nextStepIndex = 1;
  #prevDigest: Digest | null = null;
  #completed = false;
  #writePoisonError: RunLogError | null = null;

  readonly #steps = new Map<
    string,
    { stepIndex: number; parentStepId: string | null; completed: boolean }
  >();
  readonly #toolCalls = new Map<
    string,
    {
      tool: string;
      stepId: string;
      parentCallId: string | null;
      resolved: boolean;
    }
  >();
  readonly #retrievalSeqs = new Set<number>();

  constructor(params: {
    runId: string;
    filePath: string;
    sink: RunLogSink;
    clock: () => number;
    randomBytes: (byteLength: number) => Uint8Array;
  }) {
    this.runId = params.runId;
    this.filePath = params.filePath;
    this.#sink = params.sink;
    this.#clock = params.clock;
    this.#randomBytes = params.randomBytes;
  }

  #nextSalt(): Uint8Array {
    const bytes = this.#randomBytes(KNOLO_RUNLOG_SALT_BYTES);
    if (
      !(bytes instanceof Uint8Array) ||
      bytes.byteLength !== KNOLO_RUNLOG_SALT_BYTES
    ) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        `randomBytes(${KNOLO_RUNLOG_SALT_BYTES}) must return a ${KNOLO_RUNLOG_SALT_BYTES}-byte Uint8Array.`
      );
    }
    return Uint8Array.from(bytes);
  }

  #enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(operation, operation);
    this.#queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  #assertWritable(): void {
    if (this.#writePoisonError) {
      throw this.#writePoisonError;
    }
    if (this.#completed) {
      throw new RunLogError(
        'RUNLOG_ALREADY_COMPLETED',
        `Run ${this.runId} is already completed and refuses further appends.`
      );
    }
  }

  async #appendUnlocked<K extends RunLogEntryKind>(params: {
    kind: K;
    stepId: string | null;
    parentStepId: string | null;
    data: RunLogEntryDataByKind[K];
    closeAfter?: boolean;
  }): Promise<RunLogEntryV1<K>> {
    this.#assertWritable();
    assertEntryKind(params.kind);
    const recordedAt = assertNonNegativeSafeInt(this.#clock(), 'clock()');
    const seq = this.#seq;
    const withoutDigest: Omit<RunLogEntryV1<K>, 'entryDigest'> = {
      version: KNOLO_RUNLOG_VERSION,
      runId: this.runId,
      seq,
      stepId: params.stepId,
      parentStepId: params.parentStepId,
      kind: params.kind,
      recordedAt,
      clock: 'local',
      data: params.data,
      prevEntryDigest: this.#prevDigest,
    };
    const entryDigest = computeRunLogEntryDigest(
      withoutDigest as Omit<RunLogEntryV1, 'entryDigest'>
    );
    const entry: RunLogEntryV1<K> = {
      ...withoutDigest,
      entryDigest,
    };
    const line = serializeRunLogEntryJsonl(entry as RunLogEntryV1);

    try {
      await this.#sink.appendLine(line);
      if (params.closeAfter) {
        await this.#sink.close();
      }
    } catch (error) {
      this.#writePoisonError = new RunLogError(
        'RUNLOG_WRITE_FAILED',
        `Failed to persist runlog entry seq ${seq} (${params.kind}): ${
          error instanceof Error ? error.message : String(error)
        }`,
        { cause: error }
      );
      await this.#sink.close().catch(() => {});
      throw this.#writePoisonError;
    }

    this.#seq += 1;
    this.#prevDigest = entryDigest;
    if (params.closeAfter) {
      this.#completed = true;
    }
    return entry;
  }

  async recordRunStarted(data: {
    agentId: string;
    agentVersion: string | null;
    input: CborValue;
    policyDigest: Digest | null;
    parentRun: { runId: string; root: Digest } | null;
  }): Promise<Digest> {
    return this.#enqueue(async () => {
      const committedInput = commitRunLogField(
        'run.input',
        data.input,
        this.#nextSalt()
      );
      const entry = await this.#appendUnlocked({
        kind: 'run.started',
        stepId: null,
        parentStepId: null,
        data: {
          agentId: data.agentId,
          agentVersion: data.agentVersion,
          input: committedInput,
          policyDigest: data.policyDigest,
          parentRun: data.parentRun,
        },
      });
      return entry.entryDigest;
    });
  }

  async step(
    input: { parentStepId?: string; label?: string } = {}
  ): Promise<string> {
    const rec = assertNoUnknownKeys(
      input,
      ['parentStepId', 'label'],
      'step options'
    );
    const parentStepId =
      rec.parentStepId === undefined
        ? null
        : assertValidString(rec.parentStepId, 'step.parentStepId');
    const label =
      rec.label === undefined
        ? null
        : assertValidString(rec.label, 'step.label');

    return this.#enqueue(async () => {
      this.#assertWritable();
      if (parentStepId !== null && !this.#steps.has(parentStepId)) {
        throw new RunLogError(
          'RUNLOG_UNKNOWN_STEP_ID',
          `Unknown parentStepId: ${parentStepId}.`
        );
      }
      const stepIndex = this.#nextStepIndex;
      const stepId = `step_${stepIndex}`;
      const data: StepStartedData = {
        stepIndex,
        parentStepId,
        label,
      };
      await this.#appendUnlocked({
        kind: 'step.started',
        stepId,
        parentStepId,
        data,
      });
      this.#nextStepIndex += 1;
      this.#steps.set(stepId, {
        stepIndex,
        parentStepId,
        completed: false,
      });
      return stepId;
    });
  }

  async completeStep(input: {
    stepId: string;
    status?: 'ok' | 'error';
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      input,
      ['stepId', 'status'],
      'completeStep options'
    );
    const stepId = assertValidString(rec.stepId, 'completeStep.stepId');
    const status = rec.status === undefined ? 'ok' : rec.status;
    if (status !== 'ok' && status !== 'error') {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'completeStep.status must be "ok" or "error".'
      );
    }

    return this.#enqueue(async () => {
      this.#assertWritable();
      const stepMeta = this.#steps.get(stepId);
      if (!stepMeta) {
        throw new RunLogError(
          'RUNLOG_UNKNOWN_STEP_ID',
          `Unknown stepId: ${stepId}.`
        );
      }
      if (stepMeta.completed) {
        throw new RunLogError(
          'RUNLOG_INVALID_INPUT',
          `Step ${stepId} is already completed.`
        );
      }
      const data: StepCompletedData = {
        stepIndex: stepMeta.stepIndex,
        parentStepId: stepMeta.parentStepId,
        status,
      };
      const entry = await this.#appendUnlocked({
        kind: 'step.completed',
        stepId,
        parentStepId: stepMeta.parentStepId,
        data,
      });
      stepMeta.completed = true;
      return entry.entryDigest;
    });
  }

  #resolveStepParent(stepId: string): string | null {
    const stepMeta = this.#steps.get(stepId);
    if (!stepMeta) {
      throw new RunLogError(
        'RUNLOG_UNKNOWN_STEP_ID',
        `Unknown stepId: ${stepId}. Start the step with run.step() first.`
      );
    }
    if (stepMeta.completed) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        `Step ${stepId} is already completed.`
      );
    }
    return stepMeta.parentStepId;
  }

  async modelCall(event: {
    stepId: string;
    provider: string;
    modelId: string;
    params: Record<string, unknown>;
    prompt: Uint8Array | string;
    response: Uint8Array | string;
    usage?: { input: number; output: number };
    attempt?: number;
    finishReason?: string;
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      event,
      [
        'stepId',
        'provider',
        'modelId',
        'params',
        'prompt',
        'response',
        'usage',
        'attempt',
        'finishReason',
      ],
      'modelCall'
    );
    const stepId = assertValidString(rec.stepId, 'modelCall.stepId');
    const provider = assertValidString(rec.provider, 'modelCall.provider');
    const modelId = assertValidString(rec.modelId, 'modelCall.modelId');
    if (
      rec.params === null ||
      typeof rec.params !== 'object' ||
      Array.isArray(rec.params)
    ) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'modelCall.params must be a plain object.'
      );
    }
    const normalizedParams = normalizeRunLogValue(
      rec.params,
      'modelCall.params'
    ) as Record<string, CborValue>;
    const promptEncoded = encodeObservedBytes(event.prompt, 'modelCall.prompt');
    const responseEncoded = encodeObservedBytes(
      event.response,
      'modelCall.response'
    );
    let usage: { input: number; output: number } | null = null;
    if (rec.usage !== undefined) {
      const usageRec = assertNoUnknownKeys(
        rec.usage,
        ['input', 'output'],
        'modelCall.usage'
      );
      usage = {
        input: assertNonNegativeSafeInt(
          usageRec.input,
          'modelCall.usage.input'
        ),
        output: assertNonNegativeSafeInt(
          usageRec.output,
          'modelCall.usage.output'
        ),
      };
    }
    const attempt =
      rec.attempt === undefined
        ? 1
        : assertNonNegativeSafeInt(rec.attempt, 'modelCall.attempt');
    if (attempt < 1) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'modelCall.attempt must be >= 1.'
      );
    }
    const finishReason =
      rec.finishReason === undefined
        ? null
        : assertValidString(rec.finishReason, 'modelCall.finishReason');

    return this.#enqueue(async () => {
      this.#assertWritable();
      const parentStepId = this.#resolveStepParent(stepId);
      const data: ModelCallData = {
        provider,
        modelId,
        params: normalizedParams,
        prompt: commitRunLogField(
          'model.prompt',
          promptEncoded.encoded,
          this.#nextSalt()
        ),
        promptDigest: promptEncoded.digest,
        response: commitRunLogField(
          'model.response',
          responseEncoded.encoded,
          this.#nextSalt()
        ),
        responseDigest: responseEncoded.digest,
        usage,
        attempt,
        finishReason,
      };
      const entry = await this.#appendUnlocked({
        kind: 'model.call',
        stepId,
        parentStepId,
        data,
      });
      return entry.entryDigest;
    });
  }

  async toolCall(event: {
    stepId: string;
    callId: string;
    tool: string;
    input: unknown;
    parentCallId?: string;
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      event,
      ['stepId', 'callId', 'tool', 'input', 'parentCallId'],
      'toolCall'
    );
    const stepId = assertValidString(rec.stepId, 'toolCall.stepId');
    const callId = assertValidString(rec.callId, 'toolCall.callId');
    const tool = assertValidString(rec.tool, 'toolCall.tool');
    const parentCallId =
      rec.parentCallId === undefined
        ? null
        : assertValidString(rec.parentCallId, 'toolCall.parentCallId');
    const normalizedInput = normalizeRunLogValue(event.input, 'toolCall.input');

    return this.#enqueue(async () => {
      this.#assertWritable();
      const parentStepId = this.#resolveStepParent(stepId);
      if (this.#toolCalls.has(callId)) {
        throw new RunLogError(
          'RUNLOG_DUPLICATE_CALL_ID',
          `Duplicate tool callId: ${callId}.`
        );
      }
      if (parentCallId !== null && !this.#toolCalls.has(parentCallId)) {
        throw new RunLogError(
          'RUNLOG_UNKNOWN_CALL_ID',
          `Unknown parentCallId: ${parentCallId}.`
        );
      }
      const data: ToolCallData = {
        tool,
        callId,
        parentCallId,
        input: commitRunLogField(
          'tool.input',
          normalizedInput,
          this.#nextSalt()
        ),
      };
      const entry = await this.#appendUnlocked({
        kind: 'tool.call',
        stepId,
        parentStepId,
        data,
      });
      this.#toolCalls.set(callId, {
        tool,
        stepId,
        parentCallId,
        resolved: false,
      });
      return entry.entryDigest;
    });
  }

  async toolResult(event: {
    callId: string;
    output: unknown;
    status: 'ok' | 'error';
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      event,
      ['callId', 'output', 'status'],
      'toolResult'
    );
    const callId = assertValidString(rec.callId, 'toolResult.callId');
    if (rec.status !== 'ok' && rec.status !== 'error') {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'toolResult.status must be "ok" or "error".'
      );
    }
    const status = rec.status;
    const normalizedOutput = normalizeRunLogValue(
      event.output,
      'toolResult.output'
    );

    return this.#enqueue(async () => {
      this.#assertWritable();
      const callMeta = this.#toolCalls.get(callId);
      if (!callMeta) {
        throw new RunLogError(
          'RUNLOG_UNKNOWN_CALL_ID',
          `Unknown tool callId: ${callId}. Record toolCall before toolResult.`
        );
      }
      if (callMeta.resolved) {
        throw new RunLogError(
          'RUNLOG_DUPLICATE_CALL_ID',
          `Tool callId ${callId} already has a recorded tool.result.`
        );
      }
      const stepMeta = this.#steps.get(callMeta.stepId);
      const data: ToolResultData = {
        tool: callMeta.tool,
        callId,
        parentCallId: callMeta.parentCallId,
        status,
        output: commitRunLogField(
          'tool.output',
          normalizedOutput,
          this.#nextSalt()
        ),
      };
      const entry = await this.#appendUnlocked({
        kind: 'tool.result',
        stepId: callMeta.stepId,
        parentStepId: stepMeta?.parentStepId ?? null,
        data,
      });
      callMeta.resolved = true;
      return entry.entryDigest;
    });
  }

  async retrieval(event: {
    stepId: string;
    receiptId: string;
    receiptDigest: Digest;
    receiptType?: string;
    packDigest: Digest;
    packDigestType: 'image-bytes' | 'pack-state';
    stateRoot?: Digest;
    journalSeq?: number;
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      event,
      [
        'stepId',
        'receiptId',
        'receiptDigest',
        'receiptType',
        'packDigest',
        'packDigestType',
        'stateRoot',
        'journalSeq',
      ],
      'retrieval'
    );
    const stepId = assertValidString(rec.stepId, 'retrieval.stepId');
    const receiptId = assertValidString(rec.receiptId, 'retrieval.receiptId');
    const receiptDigest = assertHexOrPrefixedDigest(
      rec.receiptDigest,
      'retrieval.receiptDigest'
    );
    const receiptType =
      rec.receiptType === undefined
        ? receiptId.startsWith('er_')
          ? 'knolo-mcp-evidence-receipt-v1'
          : 'openclaw-knolo-query-v1'
        : assertValidString(rec.receiptType, 'retrieval.receiptType');
    if (
      rec.packDigestType !== 'image-bytes' &&
      rec.packDigestType !== 'pack-state'
    ) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'retrieval.packDigestType must be "image-bytes" or "pack-state".'
      );
    }
    const packDigest = assertHexOrPrefixedDigest(
      rec.packDigest,
      'retrieval.packDigest'
    );
    const stateRoot =
      rec.stateRoot === undefined
        ? null
        : assertPrefixedDigest(rec.stateRoot, 'retrieval.stateRoot');
    const journalSeq =
      rec.journalSeq === undefined
        ? null
        : assertNonNegativeSafeInt(rec.journalSeq, 'retrieval.journalSeq');

    return this.#enqueue(async () => {
      this.#assertWritable();
      const parentStepId = this.#resolveStepParent(stepId);
      const data: RetrievalData = {
        receiptId,
        receiptDigest,
        receiptType,
        packDigest,
        packDigestType: rec.packDigestType as 'image-bytes' | 'pack-state',
        stateRoot,
        journalSeq,
      };
      const entry = await this.#appendUnlocked({
        kind: 'retrieval',
        stepId,
        parentStepId,
        data,
      });
      this.#retrievalSeqs.add(entry.seq);
      return entry.entryDigest;
    });
  }

  async approval(event: {
    callId: string;
    decision: 'allow' | 'deny';
    approver: string;
    reason?: string;
  }): Promise<Digest> {
    const rec = assertNoUnknownKeys(
      event,
      ['callId', 'decision', 'approver', 'reason'],
      'approval'
    );
    const callId = assertValidString(rec.callId, 'approval.callId');
    if (rec.decision !== 'allow' && rec.decision !== 'deny') {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'approval.decision must be "allow" or "deny".'
      );
    }
    const approver = assertValidString(rec.approver, 'approval.approver');
    const reasonText =
      rec.reason === undefined
        ? null
        : assertValidString(rec.reason, 'approval.reason');

    return this.#enqueue(async () => {
      this.#assertWritable();
      const callMeta = this.#toolCalls.get(callId);
      if (!callMeta) {
        throw new RunLogError(
          'RUNLOG_UNKNOWN_CALL_ID',
          `Unknown tool callId for approval: ${callId}.`
        );
      }
      const stepMeta = this.#steps.get(callMeta.stepId);
      const data: ApprovalData = {
        callId,
        decision: rec.decision as 'allow' | 'deny',
        approver,
        reason:
          reasonText === null
            ? null
            : commitRunLogField(
                'approval.reason',
                reasonText,
                this.#nextSalt()
              ),
      };
      const entry = await this.#appendUnlocked({
        kind: 'approval',
        stepId: callMeta.stepId,
        parentStepId: stepMeta?.parentStepId ?? null,
        data,
      });
      return entry.entryDigest;
    });
  }

  async complete(event: {
    answer: string;
    status: 'ok' | 'error';
    retrievalSeqs: number[];
    verifiedAnswer?: unknown;
  }): Promise<RunSeal> {
    const rec = assertNoUnknownKeys(
      event,
      ['answer', 'status', 'retrievalSeqs', 'verifiedAnswer'],
      'complete'
    );
    const answerText = assertValidString(rec.answer, 'complete.answer', {
      allowEmpty: true,
    });
    if (rec.status !== 'ok' && rec.status !== 'error') {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'complete.status must be "ok" or "error".'
      );
    }
    const status = rec.status;
    if (!Array.isArray(rec.retrievalSeqs)) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'complete.retrievalSeqs must be an array of retrieval sequence numbers.'
      );
    }
    const normalizedSeqs = normalizeRunLogValue(
      rec.retrievalSeqs,
      'complete.retrievalSeqs'
    ) as number[];
    for (const seq of normalizedSeqs) {
      assertNonNegativeSafeInt(seq, 'complete.retrievalSeqs[]');
    }
    const dedupedSortedSeqs = [...new Set(normalizedSeqs)].sort(
      (a, b) => a - b
    );
    const verifiedAnswer =
      rec.verifiedAnswer === undefined
        ? null
        : normalizeRunLogValue(rec.verifiedAnswer, 'complete.verifiedAnswer');

    return this.#enqueue(async () => {
      this.#assertWritable();
      for (const seq of dedupedSortedSeqs) {
        if (!this.#retrievalSeqs.has(seq)) {
          throw new RunLogError(
            'RUNLOG_INVALID_RETRIEVAL_REF',
            `retrievalSeqs entry ${seq} does not reference a recorded retrieval entry.`
          );
        }
      }
      const answerDigest = computeAnswerDigest(answerText);
      const committedAnswer = commitRunLogField(
        'run.answer',
        answerText,
        this.#nextSalt()
      );
      if (status === 'ok') {
        const data: RunCompletedData = {
          status: 'ok',
          answer: committedAnswer,
          answerDigest,
          retrievalSeqs: dedupedSortedSeqs,
          verifiedAnswer,
        };
        const entry = await this.#appendUnlocked({
          kind: 'run.completed',
          stepId: null,
          parentStepId: null,
          data,
          closeAfter: true,
        });
        return {
          runId: this.runId,
          filePath: this.filePath,
          entryCount: this.#seq,
          finalSeq: entry.seq,
          status: 'ok',
          kind: 'run.completed',
          answerDigest,
          root: entry.entryDigest,
        };
      }
      const data: RunFailedData = {
        status: 'error',
        answer: committedAnswer,
        answerDigest,
        retrievalSeqs: dedupedSortedSeqs,
        verifiedAnswer,
      };
      const entry = await this.#appendUnlocked({
        kind: 'run.failed',
        stepId: null,
        parentStepId: null,
        data,
        closeAfter: true,
      });
      return {
        runId: this.runId,
        filePath: this.filePath,
        entryCount: this.#seq,
        finalSeq: entry.seq,
        status: 'error',
        kind: 'run.failed',
        answerDigest,
        root: entry.entryDigest,
      };
    });
  }
}

export async function startRunLog(
  opts: StartRunLogOptions
): Promise<RunLogWriter> {
  const rec = assertNoUnknownKeys(
    opts,
    [
      'dir',
      'agentId',
      'agentVersion',
      'input',
      'policyDigest',
      'parentRun',
      'runId',
      'clock',
      'randomBytes',
      'sinkFactory',
    ],
    'startRunLog options'
  );
  const dir = assertValidString(rec.dir, 'startRunLog.dir');
  const agentId = assertValidString(rec.agentId, 'startRunLog.agentId');
  const agentVersion =
    rec.agentVersion === undefined
      ? null
      : assertValidString(rec.agentVersion, 'startRunLog.agentVersion');
  const normalizedInput = normalizeRunLogValue(opts.input, 'startRunLog.input');
  const policyDigest =
    rec.policyDigest === undefined
      ? null
      : assertPrefixedDigest(rec.policyDigest, 'startRunLog.policyDigest');

  let parentRun: { runId: string; root: Digest } | null = null;
  if (rec.parentRun !== undefined) {
    const parentRec = assertNoUnknownKeys(
      rec.parentRun,
      ['runId', 'root'],
      'startRunLog.parentRun'
    );
    parentRun = {
      runId: assertRunId(parentRec.runId, 'startRunLog.parentRun.runId'),
      root: assertPrefixedDigest(parentRec.root, 'startRunLog.parentRun.root'),
    };
  }

  const clock =
    opts.clock ??
    (() => {
      return Date.now();
    });
  if (typeof clock !== 'function') {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      'startRunLog.clock must be a function.'
    );
  }
  const randomBytesFn =
    opts.randomBytes ??
    ((byteLength: number) => new Uint8Array(nodeRandomBytes(byteLength)));
  if (typeof randomBytesFn !== 'function') {
    throw new RunLogError(
      'RUNLOG_INVALID_INPUT',
      'startRunLog.randomBytes must be a function.'
    );
  }

  let runId: string;
  if (rec.runId !== undefined) {
    runId = assertRunId(rec.runId, 'startRunLog.runId');
  } else {
    const idBytes = randomBytesFn(16);
    if (!(idBytes instanceof Uint8Array) || idBytes.byteLength !== 16) {
      throw new RunLogError(
        'RUNLOG_INVALID_INPUT',
        'randomBytes(16) must return a 16-byte Uint8Array.'
      );
    }
    runId = `run_${bytesToHex(Uint8Array.from(idBytes))}`;
  }

  const filePath = path.resolve(dir, `${runId}.jsonl`);
  const sinkFactory = opts.sinkFactory ?? createDefaultFileSink;
  const sink = await sinkFactory(filePath);

  const writer = new DeterministicRunLogWriter({
    runId,
    filePath,
    sink,
    clock,
    randomBytes: randomBytesFn,
  });
  await writer.recordRunStarted({
    agentId,
    agentVersion,
    input: normalizedInput,
    policyDigest,
    parentRun,
  });
  return writer;
}
