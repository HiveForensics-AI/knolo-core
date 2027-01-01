import type { CborValue } from '@knolo/core';

export const KNOLO_RUNLOG_VERSION = 'knolo-runlog-v1' as const;
export const KNOLO_RUNLOG_ENTRY_DOMAIN = 'runlog-entry' as const;
export const KNOLO_RUNLOG_FIELD_DOMAIN_PREFIX = 'runlog-field-' as const;
export const KNOLO_RUNLOG_BYTES_DOMAIN = 'runlog-bytes' as const;
export const KNOLO_RUNLOG_ANSWER_DOMAIN = 'runlog-answer' as const;
export const KNOLO_RUNLOG_SALT_BYTES = 32;

export const KNOLO_RUNLOG_ENTRY_KINDS = Object.freeze([
  'run.started',
  'step.started',
  'step.completed',
  'model.call',
  'tool.call',
  'tool.result',
  'retrieval',
  'approval',
  'run.completed',
  'run.failed',
] as const);

export type Digest = string;
export type RunLogEntryKind = (typeof KNOLO_RUNLOG_ENTRY_KINDS)[number];
export type RunLogClockKind = 'local';
export type RunLogPackDigestType = 'image-bytes' | 'pack-state';

export type RunLogErrorCode =
  | 'RUNLOG_INVALID_INPUT'
  | 'RUNLOG_UNSUPPORTED_VALUE'
  | 'RUNLOG_UNKNOWN_KIND'
  | 'RUNLOG_DUPLICATE_CALL_ID'
  | 'RUNLOG_UNKNOWN_CALL_ID'
  | 'RUNLOG_UNKNOWN_STEP_ID'
  | 'RUNLOG_INVALID_RETRIEVAL_REF'
  | 'RUNLOG_ALREADY_COMPLETED'
  | 'RUNLOG_WRITE_FAILED'
  | 'RUNLOG_VERIFICATION_FAILED';

export class RunLogError extends Error {
  readonly code: RunLogErrorCode;
  readonly cause?: unknown;

  constructor(
    code: RunLogErrorCode,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message);
    this.name = 'RunLogError';
    this.code = code;
    if (options && Object.prototype.hasOwnProperty.call(options, 'cause')) {
      this.cause = options.cause;
    }
  }
}

/**
 * Salted commitment wrapper for sensitive contents. `entryDigest` hashes only
 * `{ commitment }` (excluding `disclosure`) so later redaction removes
 * `disclosure` without changing any `entryDigest` in the hash chain.
 */
export type RunLogSaltedField<T = CborValue> = {
  commitment: Digest;
  disclosure?: {
    salt: string;
    value: T;
  };
};

export type RunLogEncodedBytesValue = {
  encoding: 'utf8' | 'hex';
  data: string;
  byteLength: number;
};

export type RunLogParentReference = {
  runId: string;
  root: Digest;
};

export type RunLogUsage = {
  input: number;
  output: number;
};

export type RunStartedData = {
  agentId: string;
  agentVersion: string | null;
  input: RunLogSaltedField<CborValue>;
  policyDigest: Digest | null;
  parentRun: RunLogParentReference | null;
};

export type StepStartedData = {
  stepIndex: number;
  parentStepId: string | null;
  label: string | null;
};

export type StepCompletedData = {
  stepIndex: number;
  parentStepId: string | null;
  status: 'ok' | 'error';
};

export type ModelCallData = {
  provider: string;
  modelId: string;
  params: Record<string, CborValue>;
  prompt: RunLogSaltedField<RunLogEncodedBytesValue>;
  promptDigest: Digest;
  response: RunLogSaltedField<RunLogEncodedBytesValue>;
  responseDigest: Digest;
  usage: RunLogUsage | null;
  attempt: number;
  finishReason: string | null;
};

export type ToolCallData = {
  tool: string;
  callId: string;
  parentCallId: string | null;
  input: RunLogSaltedField<CborValue>;
};

export type ToolResultData = {
  tool: string;
  callId: string;
  parentCallId: string | null;
  status: 'ok' | 'error';
  output: RunLogSaltedField<CborValue>;
};

export type RetrievalData = {
  receiptId: string;
  receiptDigest: string;
  receiptType: string;
  packDigest: string;
  packDigestType: RunLogPackDigestType;
  stateRoot: Digest | null;
  journalSeq: number | null;
};

export type ApprovalData = {
  callId: string;
  decision: 'allow' | 'deny';
  approver: string;
  reason: RunLogSaltedField<string> | null;
};

export type RunCompletedData = {
  status: 'ok';
  answer: RunLogSaltedField<string>;
  answerDigest: Digest;
  retrievalSeqs: number[];
  verifiedAnswer: CborValue | null;
};

export type RunFailedData = {
  status: 'error';
  answer: RunLogSaltedField<string>;
  answerDigest: Digest;
  retrievalSeqs: number[];
  verifiedAnswer: CborValue | null;
};

export type RunLogEntryDataByKind = {
  'run.started': RunStartedData;
  'step.started': StepStartedData;
  'step.completed': StepCompletedData;
  'model.call': ModelCallData;
  'tool.call': ToolCallData;
  'tool.result': ToolResultData;
  retrieval: RetrievalData;
  approval: ApprovalData;
  'run.completed': RunCompletedData;
  'run.failed': RunFailedData;
};

export type RunLogEntryV1<K extends RunLogEntryKind = RunLogEntryKind> = {
  version: typeof KNOLO_RUNLOG_VERSION;
  runId: string;
  seq: number;
  stepId: string | null;
  parentStepId: string | null;
  kind: K;
  recordedAt: number;
  clock: RunLogClockKind;
  data: RunLogEntryDataByKind[K];
  prevEntryDigest: Digest | null;
  entryDigest: Digest;
};

export type RunSeal = {
  runId: string;
  filePath: string;
  entryCount: number;
  finalSeq: number;
  status: 'ok' | 'error';
  kind: 'run.completed' | 'run.failed';
  answerDigest: Digest;
  root: Digest;
};

export type RunLogSink = {
  appendLine(line: string): Promise<void>;
  close(): Promise<void>;
};

export type StartRunLogOptions = {
  dir: string;
  agentId: string;
  agentVersion?: string;
  input: unknown;
  policyDigest?: Digest;
  parentRun?: RunLogParentReference;
  runId?: string;
  clock?: () => number;
  randomBytes?: (byteLength: number) => Uint8Array;
  sinkFactory?: (filePath: string) => Promise<RunLogSink>;
};

export interface RunLogWriter {
  readonly runId: string;
  readonly filePath: string;
  step(input?: { parentStepId?: string; label?: string }): Promise<string>;
  completeStep(input: {
    stepId: string;
    status?: 'ok' | 'error';
  }): Promise<Digest>;
  modelCall(event: {
    stepId: string;
    provider: string;
    modelId: string;
    params: Record<string, unknown>;
    prompt: Uint8Array | string;
    response: Uint8Array | string;
    usage?: RunLogUsage;
    attempt?: number;
    finishReason?: string;
  }): Promise<Digest>;
  toolCall(event: {
    stepId: string;
    callId: string;
    tool: string;
    input: unknown;
    parentCallId?: string;
  }): Promise<Digest>;
  toolResult(event: {
    callId: string;
    output: unknown;
    status: 'ok' | 'error';
  }): Promise<Digest>;
  retrieval(event: {
    stepId: string;
    receiptId: string;
    receiptDigest: Digest;
    receiptType?: string;
    packDigest: Digest;
    packDigestType: RunLogPackDigestType;
    stateRoot?: Digest;
    journalSeq?: number;
  }): Promise<Digest>;
  approval(event: {
    callId: string;
    decision: 'allow' | 'deny';
    approver: string;
    reason?: string;
  }): Promise<Digest>;
  complete(event: {
    answer: string;
    status: 'ok' | 'error';
    retrievalSeqs: number[];
    verifiedAnswer?: unknown;
  }): Promise<RunSeal>;
}

export type RunLogVerificationReport = {
  ok: true;
  version: typeof KNOLO_RUNLOG_VERSION;
  runId: string;
  entryCount: number;
  completed: boolean;
  finalStatus: 'ok' | 'error' | null;
  root: Digest;
};
