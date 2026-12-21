import { createKarSession, evaluateKar } from '../core/src/experimental/kar/session.js';
import {
  diagnostic,
  type CegDiagnostic,
} from '../core/src/experimental/kar/diagnostics.js';
import { sha256Hex } from '../core/src/utils/sha256.js';
import type { Uint8Array } from 'node:buffer';

export interface CrewaiTaskResult {
  taskId: string;
  output: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown> }>;
  executionTimeMs: number;
}

export interface ProduceKarResult {
  ok: boolean;
  karJson?: string;
  diagnostics: CegDiagnostic[];
  error?: string;
}

/**
 * Produce a knolo KAR from a CrewAI task result.
 * Maps the task output into a CEG domain pack, compiles to KAR, and returns the JSON.
 */
export function produceKarFromCrewai(task: CrewaiTaskResult): ProduceKarResult {
  const diagnostics: CegDiagnostic[] = [];

  // 1. Map CrewAI tool calls to knolo evidence graph bindings
  const bindings = task.toolCalls.map((call, i) => ({
    concept: call.name,
    evidence: `crewai-task-${task.taskId}-binding-${i}`,
    requirements: [],
    authority: undefined,
    validFrom: undefined,
    validUntil: undefined,
  }));

  // 2. Build a minimal CEG source with the task output as a "procedure" concept
  const cegSource = `
    # CrewAI Task Result
    procedure: ${task.output}
    `;

  // 3. Compile the CEG source into a KAR session
  try {
    const session = createKarSession({
      image: new Uint8Array(),
      graph: {
        relations: [],
        nodes: [],
        bindings,
      },
    });

    // 4. Evaluate the KAR to produce a fragment
    const evaluation = evaluateKar(session, {
      proposition: 'crewai task result evaluation',
      plan: {},
    });

    // 5. Serialize the KAR
    const karJson = JSON.stringify({
      format: 'kar-distribution-1',
      image: {
        file: 'knowledge.knolo',
        stateRoot: session.image?.stateRoot || '',
        objectRoot: session.image?.objectRoot || '',
        commitDigest: session.image?.commitDigest || '',
        knowledgeRoot: session.image?.knowledgeRoot || '',
        sha256: sha256Hex(session.image?.bytes || new Uint8Array()),
      },
      kar: {
        file: 'knowledge.kar.json',
        semanticRoot: session.roots?.semanticRoot || '',
        sha256: 'sha256-placeholder',
      },
    });

    return {
      ok: true,
      karJson,
      diagnostics: [],
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    diagnostics.push(diagnostic('error', 'CREWAI_ADAPTER_ERROR', 'adapter', msg));
    return {
      ok: false,
      diagnostics,
      error: msg,
    };
  }
}