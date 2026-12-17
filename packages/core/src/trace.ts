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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertValidTraceEvent(e: unknown): asserts e is TraceEventV1 {
  if (!isPlainObject(e)) {
    throw new TypeError('Trace event must be a plain object.');
  }
  const hasOwn = (key: string) => Object.prototype.hasOwnProperty.call(e, key);
  if (
    !hasOwn('type') ||
    typeof e.type !== 'string' ||
    !VALID_TRACE_EVENT_TYPES.has(e.type as TraceEventV1['type'])
  ) {
    throw new Error(`Unknown or missing trace event type: ${String(e.type)}.`);
  }
  if (!hasOwn('ts') || typeof e.ts !== 'string' || !e.ts.trim()) {
    throw new Error('Trace event ts must be a non-empty ISO timestamp string.');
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
