import type { ToolCallV1, ToolResultV1 } from './tools.js';
import type { RouteDecisionV1 } from './router.js';

export type TraceEventV1 =
  | {
      type: 'route.requested';
      ts: string;
      text: string;
      agentCount: number;
    }
  | {
      type: 'route.decided';
      ts: string;
      decision: RouteDecisionV1;
      selectedAgentId: string;
    }
  | { type: 'agent.selected'; ts: string; agentId: string; namespace?: string }
  | {
      type: 'prompt.resolved';
      ts: string;
      agentId: string;
      promptHash?: string;
      patchKeys?: string[];
    }
  | { type: 'tool.requested'; ts: string; agentId: string; call: ToolCallV1 }
  | {
      type: 'tool.executed';
      ts: string;
      agentId: string;
      result: ToolResultV1;
      durationMs?: number;
    }
  | {
      type: 'run.completed';
      ts: string;
      agentId: string;
      status: 'ok' | 'error';
    };

export function nowIso(): string {
  return new Date().toISOString();
}

const VALID_TRACE_EVENT_TYPES = new Set<TraceEventV1['type']>([
  'route.requested',
  'route.decided',
  'agent.selected',
  'prompt.resolved',
  'tool.requested',
  'tool.executed',
  'run.completed',
]);

const ISO_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function ownField(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function formatValue(value: unknown): string {
  try {
    return String(value);
  } catch {
    return '[unprintable]';
  }
}

function isValidIsoTimestamp(ts: string): boolean {
  const match = ISO_TIMESTAMP_RE.exec(ts);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[7] !== undefined) {
    const offHour = Number(match[8]);
    const offMinute = Number(match[9]);
    if (offHour > 23 || offMinute > 59) return false;
  }
  // Date.UTC maps years 0000-0099 to 1900-1999; set the full date on an
  // existing epoch date so early ISO years keep their real calendar date.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  return Number.isFinite(Date.parse(ts));
}

function assertNonEmptyString(
  obj: Record<string, unknown>,
  key: string
): void {
  const value = ownField(obj, key);
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Trace event ${key} must be a non-empty string.`);
  }
}

function assertOptionalString(
  obj: Record<string, unknown>,
  key: string
): void {
  const value = ownField(obj, key);
  if (value !== undefined && typeof value !== 'string') {
    throw new Error(`Trace event ${key} must be a string.`);
  }
}

function assertValidTraceEvent(e: unknown): asserts e is TraceEventV1 {
  if (!isPlainObject(e)) {
    throw new TypeError('Trace event must be a plain object.');
  }
  const type = ownField(e, 'type');
  if (
    typeof type !== 'string' ||
    !VALID_TRACE_EVENT_TYPES.has(type as TraceEventV1['type'])
  ) {
    throw new Error(
      `Unknown or missing trace event type: ${formatValue(type)}.`
    );
  }
  const ts = ownField(e, 'ts');
  if (typeof ts !== 'string' || !isValidIsoTimestamp(ts)) {
    throw new Error('Trace event ts must be a non-empty ISO timestamp string.');
  }

  switch (type as TraceEventV1['type']) {
    case 'route.requested': {
      const text = ownField(e, 'text');
      if (typeof text !== 'string') {
        throw new Error('Trace event text must be a string.');
      }
      const agentCount = ownField(e, 'agentCount');
      if (
        typeof agentCount !== 'number' ||
        !Number.isSafeInteger(agentCount) ||
        agentCount < 0 ||
        Object.is(agentCount, -0)
      ) {
        throw new Error(
          'Trace event agentCount must be a non-negative safe integer.'
        );
      }
      break;
    }
    case 'route.decided': {
      assertNonEmptyString(e, 'selectedAgentId');
      if (!isPlainObject(ownField(e, 'decision'))) {
        throw new Error('Trace event decision must be a plain object.');
      }
      break;
    }
    case 'agent.selected': {
      assertNonEmptyString(e, 'agentId');
      assertOptionalString(e, 'namespace');
      break;
    }
    case 'prompt.resolved': {
      assertNonEmptyString(e, 'agentId');
      assertOptionalString(e, 'promptHash');
      const patchKeys = ownField(e, 'patchKeys');
      if (patchKeys !== undefined) {
        if (!Array.isArray(patchKeys)) {
          throw new Error('Trace event patchKeys must be an array of strings.');
        }
        for (let i = 0; i < patchKeys.length; i += 1) {
          if (
            !Object.prototype.hasOwnProperty.call(patchKeys, i) ||
            typeof patchKeys[i] !== 'string'
          ) {
            throw new Error(
              'Trace event patchKeys must be an array of strings.'
            );
          }
        }
      }
      break;
    }
    case 'tool.requested': {
      assertNonEmptyString(e, 'agentId');
      if (!isPlainObject(ownField(e, 'call'))) {
        throw new Error('Trace event call must be a plain object.');
      }
      break;
    }
    case 'tool.executed': {
      assertNonEmptyString(e, 'agentId');
      if (!isPlainObject(ownField(e, 'result'))) {
        throw new Error('Trace event result must be a plain object.');
      }
      const durationMs = ownField(e, 'durationMs');
      if (
        durationMs !== undefined &&
        (typeof durationMs !== 'number' ||
          !Number.isFinite(durationMs) ||
          durationMs < 0 ||
          Object.is(durationMs, -0))
      ) {
        throw new Error(
          'Trace event durationMs must be a non-negative finite number.'
        );
      }
      break;
    }
    case 'run.completed': {
      assertNonEmptyString(e, 'agentId');
      const status = ownField(e, 'status');
      if (status !== 'ok' && status !== 'error') {
        throw new Error('Trace event status must be "ok" or "error".');
      }
      break;
    }
  }
}

export function createTrace(): {
  events: TraceEventV1[];
  push(e: TraceEventV1): void;
} {
  const events: TraceEventV1[] = [];
  return {
    events,
    push(e: TraceEventV1): void {
      assertValidTraceEvent(e);
      events.push(e);
    },
  };
}
