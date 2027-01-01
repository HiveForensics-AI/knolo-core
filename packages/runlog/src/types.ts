import type { CborValue, Digest } from '@knolo/core';

export const KNOLO_RUNLOG_VERSION = 'knolo-runlog-v1';
export const RUNLOG_ENTRY_DOMAIN = 'runlog-entry';
export const RUNLOG_FIELD_DOMAIN = 'runlog-field';
export const RUNLOG_FILE = 'run.jsonl';
export const RUNLOG_SECRETS_FILE = 'run.secrets.jsonl';
export const RUNLOG_REDACTIONS_FILE = 'run.redactions.jsonl';
export const RUNLOG_CHECKPOINTS_FILE = 'run.checkpoints.jsonl';
export const RUNLOG_LOCK_FILE = '.runlog.lock';
export const KNOLO_RUNLOG_CHECKPOINT_VERSION = 'knolo-runlog-checkpoint-v1';
export const RUNLOG_CHECKPOINT_DOMAIN = 'runlog-checkpoint';

export const RUNLOG_KINDS = [
  'run.started',
  'step.started',
  'step.completed',
  'model.call',
  'tool.call',
  'tool.result',
  'retrieval',
  'approval',
  'child.started',
  'child.completed',
  'run.completed',
  'run.failed',
] as const;

export type RunLogKindV1 = (typeof RUNLOG_KINDS)[number];

export type RunLogEntryV1 = {
  version: typeof KNOLO_RUNLOG_VERSION;
  runId: string;
  seq: number;
  stepId: string;
  parentStepId: string | null;
  kind: RunLogKindV1;
  recordedAt: string;
  clock: 'local';
  data: Record<string, CborValue>;
  prevEntryDigest: Digest | null;
  entryDigest: Digest;
};

export type RunLogSecretV1 = {
  seq: number;
  field: string;
  salt: string;
  value: CborValue;
};

export type RunSealV1 = {
  runId: string;
  runRoot: Digest;
  status: 'ok' | 'error';
};

export type StartRunLogOptionsV1 = {
  dir: string;
  agentId: string;
  agentVersion?: string;
  input: unknown;
  policyDigest: Digest;
  parentRun?: { runId: string; root?: Digest };
  clock?: () => number;
  randomBytes?: (size: number) => Uint8Array;
  redactFromStart?: string[];
};

export type RunLogWriterV1 = {
  readonly runId: string;
  readonly dir: string;
  step(input?: { parentStepId?: string }): Promise<string>;
  completeStep(stepId: string): Promise<Digest>;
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
  }): Promise<Digest>;
  toolCall(input: {
    stepId: string;
    callId: string;
    tool: string;
    input: unknown;
    parentCallId?: string;
  }): Promise<Digest>;
  toolResult(input: {
    callId: string;
    output: unknown;
    status: 'ok' | 'error';
  }): Promise<Digest>;
  retrieval(input: {
    stepId: string;
    receiptId: string;
    receiptDigest: Digest;
    packDigest: Digest;
    packDigestType: 'image-bytes' | 'pack-state';
    stateRoot?: Digest;
    journalSeq?: number;
  }): Promise<Digest>;
  approval(input: {
    callId: string;
    decision: 'allow' | 'deny';
    approver: string;
    reason?: string;
  }): Promise<Digest>;
  recordChildRun(input: {
    stepId: string;
    childRunId: string;
    agentId: string;
  }): Promise<Digest>;
  recordChildResult(input: {
    childRunId: string;
    childRunRoot: Digest;
  }): Promise<Digest>;
  complete(input: {
    answer: string;
    status: 'ok' | 'error';
    retrievalSeqs: number[];
  }): Promise<RunSealV1>;
};
