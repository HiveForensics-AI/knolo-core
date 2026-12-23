import { types } from 'node:util';
import { KarError } from '@knolo/core/kar';
import {
  KNOLO_KITE_ARGUMENT_BYTES,
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
  KnoloPluginError,
} from '@knolo/tools';
import { tool, type FunctionTool } from '@openai/agents';
import * as z from 'zod/v4';
import {
  knoloPluginConfig,
  loadKnoloOpenAIAgentsConfigFile as readKnoloOpenAIAgentsConfigFile,
  parseKnoloOpenAIAgentsConfig,
  type KnoloOpenAIAgentsConfig,
} from './config.js';
import {
  assertTextSize,
  CORTEX_VERIFY_STATEMENT,
  evaluateEvidence,
  isPlainJsonObject,
  KAR_SATISFIED_STATEMENT,
  MAX_IDENTIFIER_BYTES,
  MAX_KAR_TEXT_BYTES,
  MAX_OBJECT_ID_BYTES,
  readClosedJsonRecord,
  sanitizeJsonObject,
  verifyCortexEvidence,
  verifyEvidence,
} from './evidence.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';

export type { KnoloOpenAIAgentsConfig };

type KnoloTool = FunctionTool<unknown, any, unknown>;

const ERROR_CODE_PATTERN =
  /^(?:ACCESS_DENIED|AUDIT_UNAVAILABLE|IMAGE_INVALID|IMAGE_UNAVAILABLE|NOT_FOUND|QUERY_INVALID|STATE_ROOT_MISMATCH): /;
const MIN_MAX_IMAGE_IDS = 64;

function toolFailure(error: unknown): Error {
  if (error instanceof KarError) {
    return new Error(`QUERY_INVALID: ${error.message}`);
  }
  if (error instanceof KnoloPluginError) {
    return new Error(`${error.code}: ${error.message}`);
  }
  return new Error('IMAGE_UNAVAILABLE: Knolo request failed.');
}

function reportToolError(_context: unknown, error: unknown): string {
  if (error instanceof KarError) {
    return `QUERY_INVALID: ${error.message}`;
  }
  if (error instanceof KnoloPluginError) {
    return `${error.code}: ${error.message}`;
  }
  if (error instanceof Error) {
    if (ERROR_CODE_PATTERN.test(error.message)) return error.message;
    if (error.name === 'InvalidToolInputError') {
      return `QUERY_INVALID: ${error.message || 'Invalid tool input.'}`;
    }
  }
  return 'IMAGE_UNAVAILABLE: Knolo request failed.';
}

function callerFrom(config: KnoloOpenAIAgentsConfig) {
  return Object.freeze({ agentId: config.agentId });
}

function omitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

async function run<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toolFailure(error);
  }
}

function ownValue(record: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function readRecord(input: unknown, label: string): Record<string, unknown> {
  if (!isPlainJsonObject(input)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  return input;
}

function readSafeRecord(
  input: unknown,
  label: string,
  maxBytes: number
): Record<string, unknown> {
  return sanitizeJsonObject(label, input, maxBytes);
}

function readClosedRecord(
  input: unknown,
  label: string,
  allowedKeys: ReadonlySet<string>
): Record<string, unknown> {
  if (types.isProxy(input)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  return readClosedJsonRecord(input, label, allowedKeys, 'argument');
}

function requireText(
  value: unknown,
  label: string,
  maxBytes = MAX_KAR_TEXT_BYTES
): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a non-empty string.`
    );
  }
  assertTextSize(label, value, maxBytes);
  return value;
}

function requireIdentifier(value: unknown, label: string): string {
  return requireText(value, label, MAX_IDENTIFIER_BYTES);
}

const searchParameters = z
  .object({
    query: z.string().min(1),
    imageIds: z.array(z.string().min(1)).nullable().optional(),
    limit: z.number().int().min(1).nullable().optional(),
  })
  .strict();

const getParameters = z
  .object({
    imageId: z.string().min(1),
    objectId: z.string().min(1),
    stateRoot: z.string().min(1),
    start: z.number().int().min(0).nullable().optional(),
    end: z.number().int().min(0).nullable().optional(),
  })
  .strict();

const verifyParameters = z
  .object({
    imageId: z.string().min(1).nullable().optional(),
  })
  .strict();

const statusParameters = z.object({}).strict();

// A KAR plan is an open object. The Agents SDK strict schema rejects that
// shape, so these tools keep the object and turn strict mode off. The
// published parameter type for strict:false also requires additionalProperties
// true at the root. The cast keeps the runtime schema closed.
type OpenToolSchema = {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required: string[];
  additionalProperties: true;
};

function openParameters(schema: {
  type: 'object';
  additionalProperties: false;
  properties: Record<string, object>;
  required: readonly string[];
}): OpenToolSchema {
  return schema as unknown as OpenToolSchema;
}

const karEvaluateParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mountId: { type: 'string' },
    proposition: { type: 'string' },
    plan: { type: 'object', additionalProperties: true },
  },
  required: ['mountId', 'proposition', 'plan'],
} as const;

const karVerifyParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mountId: { type: 'string' },
    proposition: { type: 'string' },
    plan: { type: 'object', additionalProperties: true },
    result: { type: ['object', 'null'], additionalProperties: true },
    dossier: { type: ['object', 'null'], additionalProperties: true },
  },
  required: ['mountId', 'proposition', 'plan'],
} as const;

const kiteEvaluateParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mountId: { type: 'string' },
    contract: { type: 'object', additionalProperties: true },
    rules: { type: 'object', additionalProperties: true },
    completeness: { type: ['object', 'null'], additionalProperties: true },
    changes: { type: ['object', 'null'], additionalProperties: true },
    bounds: { type: ['object', 'null'], additionalProperties: true },
    graph: { type: ['object', 'null'], additionalProperties: true },
    question: { type: ['string', 'null'] },
    asOf: { type: ['string', 'null'] },
  },
  required: ['mountId', 'contract', 'rules'],
} as const;

const kiteVerifyParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ...kiteEvaluateParameters.properties,
    certificate: { type: 'object', additionalProperties: true },
  },
  required: ['mountId', 'contract', 'rules', 'certificate'],
} as const;

const cortexVerifyParameters = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mountId: { type: 'string' },
    question: { type: ['string', 'null'] },
    answer: { type: 'object', additionalProperties: true },
  },
  required: ['mountId', 'answer'],
} as const;

const KAR_EVALUATE_KEYS = new Set(
  Object.keys(karEvaluateParameters.properties)
);
const KAR_VERIFY_KEYS = new Set(Object.keys(karVerifyParameters.properties));
const KITE_EVALUATE_KEYS = new Set(
  Object.keys(kiteEvaluateParameters.properties)
);
const KITE_VERIFY_KEYS = new Set(Object.keys(kiteVerifyParameters.properties));
const CORTEX_VERIFY_KEYS = new Set(
  Object.keys(cortexVerifyParameters.properties)
);

function kiteFrom(value: Record<string, unknown>) {
  const completeness = ownValue(value, 'completeness');
  const changes = ownValue(value, 'changes');
  const bounds = ownValue(value, 'bounds');
  const graph = ownValue(value, 'graph');
  const rawQuestion = ownValue(value, 'question');
  const rawAsOf = ownValue(value, 'asOf');
  const question = omitted(rawQuestion) ? undefined : rawQuestion;
  const asOf = omitted(rawAsOf) ? undefined : rawAsOf;
  return {
    mountId: requireIdentifier(ownValue(value, 'mountId'), 'mountId'),
    contract: readSafeRecord(
      ownValue(value, 'contract'),
      'contract',
      KNOLO_KITE_ARGUMENT_BYTES
    ),
    rules: readSafeRecord(
      ownValue(value, 'rules'),
      'rules',
      KNOLO_KITE_ARGUMENT_BYTES
    ),
    ...(omitted(completeness)
      ? {}
      : {
          completeness: readSafeRecord(
            completeness,
            'completeness',
            KNOLO_KITE_ARGUMENT_BYTES
          ),
        }),
    ...(omitted(changes)
      ? {}
      : {
          changes: readSafeRecord(
            changes,
            'changes',
            KNOLO_KITE_ARGUMENT_BYTES
          ),
        }),
    ...(omitted(bounds)
      ? {}
      : {
          bounds: readSafeRecord(bounds, 'bounds', KNOLO_KITE_ARGUMENT_BYTES),
        }),
    ...(omitted(graph)
      ? {}
      : { graph: readSafeRecord(graph, 'graph', KNOLO_KITE_ARGUMENT_BYTES) }),
    ...(question === undefined
      ? {}
      : { question: requireText(question, 'question') }),
    ...(asOf === undefined ? {} : { asOf: requireText(asOf, 'asOf') }),
  };
}

function knoloToolSet(
  config: KnoloOpenAIAgentsConfig,
  service: KnoloOpenClawService,
  graphs: ReadonlyMap<string, PinnedKarGraph>
): Record<string, KnoloTool> {
  const caller = callerFrom(config);
  const maxImageIds = Math.max(config.mounts.length, MIN_MAX_IMAGE_IDS);
  const tools: Record<string, KnoloTool> = {
    knolo_search: tool({
      name: 'knolo_search',
      description: KNOLO_SEARCH_DESCRIPTION,
      parameters: searchParameters,
      errorFunction: reportToolError,
      execute: async ({ query, imageIds, limit }) =>
        run(() => {
          assertTextSize('query', query, config.maxQueryBytes);
          if (!omitted(imageIds)) {
            if (imageIds.length > maxImageIds) {
              throw new KnoloPluginError(
                'QUERY_INVALID',
                `imageIds exceeds maximum count (${maxImageIds}).`
              );
            }
            for (const imageId of imageIds) {
              assertTextSize('imageId', imageId, MAX_IDENTIFIER_BYTES);
            }
          }
          return service.search(
            {
              query,
              ...(omitted(imageIds) ? {} : { imageIds }),
              ...(omitted(limit)
                ? {}
                : { limit: Math.min(limit, config.maxHits) }),
            },
            caller
          );
        }),
    }),
    knolo_get: tool({
      name: 'knolo_get',
      description:
        'Read an authorized Knolo evidence object at the state root returned by search.',
      parameters: getParameters,
      errorFunction: reportToolError,
      execute: async ({ imageId, objectId, stateRoot, start, end }) =>
        run(() => {
          assertTextSize('imageId', imageId, MAX_IDENTIFIER_BYTES);
          assertTextSize('objectId', objectId, MAX_OBJECT_ID_BYTES);
          assertTextSize('stateRoot', stateRoot, MAX_IDENTIFIER_BYTES);
          const normalizedStart = omitted(start)
            ? undefined
            : start === 0
              ? 0
              : start;
          const normalizedEnd = omitted(end) ? undefined : end === 0 ? 0 : end;
          return service.get(
            {
              imageId,
              objectId,
              stateRoot,
              ...(normalizedStart === undefined
                ? {}
                : { start: normalizedStart }),
              ...(normalizedEnd === undefined ? {} : { end: normalizedEnd }),
            },
            caller
          );
        }),
    }),
    knolo_verify: tool({
      name: 'knolo_verify',
      description:
        'Verify the local bytes and V5 roots for approved Knolo Knowledge Images. A matching pin stays valid when sources are stale. builtAt and stale are set only when the mount records source roots.',
      parameters: verifyParameters,
      errorFunction: reportToolError,
      execute: async ({ imageId }) =>
        run(async () => {
          if (!omitted(imageId)) {
            assertTextSize('imageId', imageId, MAX_IDENTIFIER_BYTES);
          }
          return {
            results: await service.verify(
              omitted(imageId) ? undefined : imageId,
              caller
            ),
          };
        }),
    }),
    knolo_status: tool({
      name: 'knolo_status',
      description:
        'Show the caller-visible, verified Knolo Knowledge Image mounts. When a mount records source roots, the result includes builtAt and whether those sources are stale.',
      parameters: statusParameters,
      errorFunction: reportToolError,
      execute: async () =>
        run(async () => ({
          mounts: await service.statusWithFreshness(caller),
        })),
    }),
  };

  if (
    config.mounts.some(
      (mount) =>
        mount.kite !== undefined && mount.agents.includes(config.agentId)
    )
  ) {
    tools.knolo_kite_evaluate = tool({
      name: 'knolo_kite_evaluate',
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      strict: false,
      parameters: openParameters(kiteEvaluateParameters),
      errorFunction: reportToolError,
      execute: async (input) =>
        run(() =>
          service.evaluateKite(
            kiteFrom(
              readClosedRecord(input, 'knolo_kite_evaluate', KITE_EVALUATE_KEYS)
            ),
            caller
          )
        ),
    });
    tools.knolo_kite_verify = tool({
      name: 'knolo_kite_verify',
      description: KNOLO_KITE_VERIFY_DESCRIPTION,
      strict: false,
      parameters: openParameters(kiteVerifyParameters),
      errorFunction: reportToolError,
      execute: async (input) =>
        run(() => {
          const value = readClosedRecord(
            input,
            'knolo_kite_verify',
            KITE_VERIFY_KEYS
          );
          return service.verifyKite(
            {
              ...kiteFrom(value),
              certificate: readSafeRecord(
                ownValue(value, 'certificate'),
                'certificate',
                KNOLO_KITE_ARGUMENT_BYTES
              ),
            },
            caller
          );
        }),
    });
  }

  if (graphs.size === 0) return tools;

  tools.knolo_kar_evaluate = tool({
    name: 'knolo_kar_evaluate',
    description: `Evaluate a proposition against a pinned KAR graph. ${KAR_SATISFIED_STATEMENT}`,
    strict: false,
    parameters: openParameters(karEvaluateParameters),
    errorFunction: reportToolError,
    execute: async (input) =>
      run(() => {
        const value = readClosedRecord(
          input,
          'knolo_kar_evaluate',
          KAR_EVALUATE_KEYS
        );
        return evaluateEvidence({
          service,
          graphs,
          caller,
          mountId: requireIdentifier(ownValue(value, 'mountId'), 'mountId'),
          proposition: requireText(
            ownValue(value, 'proposition'),
            'proposition'
          ),
          plan: readRecord(ownValue(value, 'plan'), 'KAR plan'),
        });
      }),
  });

  tools.knolo_kar_verify = tool({
    name: 'knolo_kar_verify',
    description:
      'Verify a KAR result or dossier against the pinned image and graph.',
    strict: false,
    parameters: openParameters(karVerifyParameters),
    errorFunction: reportToolError,
    execute: async (input) =>
      run(() => {
        const value = readClosedRecord(
          input,
          'knolo_kar_verify',
          KAR_VERIFY_KEYS
        );
        const rawResult = ownValue(value, 'result');
        const rawDossier = ownValue(value, 'dossier');
        const result = omitted(rawResult) ? undefined : rawResult;
        const dossier = omitted(rawDossier) ? undefined : rawDossier;
        return verifyEvidence({
          service,
          graphs,
          caller,
          mountId: requireIdentifier(ownValue(value, 'mountId'), 'mountId'),
          proposition: requireText(
            ownValue(value, 'proposition'),
            'proposition'
          ),
          plan: readRecord(ownValue(value, 'plan'), 'KAR plan'),
          ...(result === undefined
            ? {}
            : { result: readRecord(result, 'result') }),
          ...(dossier === undefined
            ? {}
            : {
                dossier: readRecord(dossier, 'dossier') as {
                  manifest: unknown;
                  certificate: unknown;
                  evaluation?: unknown;
                  evidenceMarkdown?: string;
                },
              }),
        });
      }),
  });

  tools.knolo_cortex_verify = tool({
    name: 'knolo_cortex_verify',
    description: `Verify a Cortex trace against a pinned Knowledge Image. ${CORTEX_VERIFY_STATEMENT}`,
    strict: false,
    parameters: openParameters(cortexVerifyParameters),
    errorFunction: reportToolError,
    execute: async (input) =>
      run(() => {
        const value = readClosedRecord(
          input,
          'knolo_cortex_verify',
          CORTEX_VERIFY_KEYS
        );
        const rawQuestion = ownValue(value, 'question');
        const question = omitted(rawQuestion) ? undefined : rawQuestion;
        return verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId: requireIdentifier(ownValue(value, 'mountId'), 'mountId'),
          ...(question === undefined
            ? {}
            : { question: requireText(question, 'question') }),
          answer: readRecord(ownValue(value, 'answer'), 'Cortex answer'),
        });
      }),
  });

  return tools;
}

export async function loadKnoloOpenAIAgentsConfigFile(
  filePath: string
): Promise<KnoloOpenAIAgentsConfig> {
  try {
    if (typeof filePath !== 'string') {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'Knolo config path must be absolute.'
      );
    }
    return await readKnoloOpenAIAgentsConfigFile(filePath);
  } catch (error) {
    throw toolFailure(error);
  }
}

export async function knoloTools(
  input: unknown
): Promise<Record<string, KnoloTool>> {
  try {
    const config = parseKnoloOpenAIAgentsConfig(input);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(config)
    );
    const graphs = await pinConfiguredGraphs(config, service);
    return knoloToolSet(config, service, graphs);
  } catch (error) {
    throw toolFailure(error);
  }
}
