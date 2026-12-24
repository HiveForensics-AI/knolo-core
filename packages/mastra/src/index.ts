import { KarError } from '@knolo/core/kar';
import {
  KNOLO_KITE_EVALUATE_DESCRIPTION,
  KNOLO_KITE_VERIFY_DESCRIPTION,
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
  KnoloPluginError,
} from '@knolo/tools';
import { createTool, type Tool } from '@mastra/core/tools';
import * as z from 'zod/v4';
import {
  knoloPluginConfig,
  loadKnoloMastraConfigFile as readKnoloMastraConfigFile,
  parseKnoloMastraConfig,
  type KnoloMastraConfig,
} from './config.js';
import {
  CORTEX_VERIFY_STATEMENT,
  evaluateEvidence,
  KAR_SATISFIED_STATEMENT,
  verifyCortexEvidence,
  verifyEvidence,
} from './evidence.js';
import { pinConfiguredGraphs, type PinnedKarGraph } from './graphs.js';

export type { KnoloMastraConfig };

function hasOwnProtoKey(root: unknown): boolean {
  const stack: unknown[] = [root];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (typeof current !== 'object' || current === null) {
      continue;
    }
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Array.isArray(current)) {
      for (let index = 0; index < current.length; index += 1) {
        if (Object.prototype.hasOwnProperty.call(current, index)) {
          stack.push(current[index]);
        }
      }
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(current, '__proto__')) {
      return true;
    }
    for (const key of Object.keys(current)) {
      stack.push((current as Record<string, unknown>)[key]);
    }
  }
  return false;
}

// Zod's z.record() and z.object() silently strip own "__proto__" keys when
// building their output object, hiding unexpected fields from KITE and KAR
// validation and mutating tool payloads before verification.
function guardProto<T extends z.ZodType>(schema: T) {
  return z.preprocess((value, context) => {
    if (typeof value !== 'object' || value === null) {
      return value;
    }
    try {
      if (!Array.isArray(value) && hasOwnProtoKey(value)) {
        context.addIssue({
          code: 'custom',
          message: 'JSON objects must not contain an own __proto__ property.',
        });
        return z.NEVER;
      }
      return value;
    } catch {
      context.addIssue({
        code: 'custom',
        message: 'JSON object input could not be inspected.',
      });
      return z.NEVER;
    }
  }, schema);
}

const jsonObject = guardProto(z.record(z.string(), z.unknown()));
const planSchema = jsonObject;
const dossierSchema = guardProto(
  z.object({
    manifest: z.unknown(),
    certificate: z.unknown(),
    evaluation: z.unknown().optional(),
    evidenceMarkdown: z.string().optional(),
  })
);

type MastraTool = Tool<any, any, any, any, any, string, any>;

function toolFailure(error: unknown): Error {
  if (error instanceof KarError) {
    return new Error(`QUERY_INVALID: ${error.message}`);
  }
  if (error instanceof KnoloPluginError) {
    return new Error(`${error.code}: ${error.message}`);
  }
  return new Error('IMAGE_UNAVAILABLE: Knolo request failed.');
}

function callerFrom(config: KnoloMastraConfig) {
  return { agentId: config.agentId };
}

function kiteRequest(value: {
  mountId: string;
  contract: Record<string, unknown>;
  rules: Record<string, unknown>;
  completeness?: Record<string, unknown>;
  changes?: Record<string, unknown>;
  bounds?: Record<string, unknown>;
  graph?: Record<string, unknown>;
  question?: string;
  asOf?: string;
}) {
  return {
    mountId: value.mountId,
    contract: value.contract,
    rules: value.rules,
    ...(value.completeness === undefined
      ? {}
      : { completeness: value.completeness }),
    ...(value.changes === undefined ? {} : { changes: value.changes }),
    ...(value.bounds === undefined ? {} : { bounds: value.bounds }),
    ...(value.graph === undefined ? {} : { graph: value.graph }),
    ...(value.question === undefined ? {} : { question: value.question }),
    ...(value.asOf === undefined ? {} : { asOf: value.asOf }),
  };
}

async function run<T>(work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw toolFailure(error);
  }
}

function knoloToolSet(
  config: KnoloMastraConfig,
  service: KnoloOpenClawService,
  graphs: ReadonlyMap<string, PinnedKarGraph>
): Record<string, MastraTool> {
  // Caller identity is the config agentId captured here. Tool arguments and
  // the Mastra execute context cannot change it.
  const caller = callerFrom(config);
  const tools: Record<string, MastraTool> = {
    knolo_search: createTool({
      id: 'knolo_search',
      description: KNOLO_SEARCH_DESCRIPTION,
      inputSchema: z.object({
        query: z.string().min(1),
        imageIds: z.array(z.string().min(1)).optional(),
        limit: z.number().int().min(1).optional(),
      }),
      execute: async ({ query, imageIds, limit }) =>
        run(() =>
          service.search(
            {
              query,
              ...(imageIds === undefined ? {} : { imageIds }),
              ...(limit === undefined
                ? {}
                : { limit: Math.min(limit, config.maxHits) }),
            },
            caller
          )
        ),
    }),
    knolo_get: createTool({
      id: 'knolo_get',
      description:
        'Read an authorized Knolo evidence object at the state root returned by search.',
      inputSchema: z.object({
        imageId: z.string().min(1),
        objectId: z.string().min(1),
        stateRoot: z.string().min(1),
        start: z.number().int().min(0).optional(),
        end: z.number().int().min(0).optional(),
      }),
      execute: async ({ imageId, objectId, stateRoot, start, end }) =>
        run(() =>
          service.get(
            {
              imageId,
              objectId,
              stateRoot,
              ...(start === undefined ? {} : { start }),
              ...(end === undefined ? {} : { end }),
            },
            caller
          )
        ),
    }),
    knolo_verify: createTool({
      id: 'knolo_verify',
      description:
        'Verify the local bytes and V5 roots for approved Knolo Knowledge Images. A matching pin stays valid when sources are stale. builtAt and stale are set only when the mount records source roots.',
      inputSchema: z.object({
        imageId: z.string().min(1).optional(),
      }),
      execute: async ({ imageId }) =>
        run(async () => ({
          results: await service.verify(imageId, caller),
        })),
    }),
    knolo_status: createTool({
      id: 'knolo_status',
      description:
        'Show the caller-visible, verified Knolo Knowledge Image mounts. When a mount records source roots, the result includes builtAt and whether those sources are stale.',
      inputSchema: z.object({}),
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
    const kiteSchema = {
      mountId: z.string().min(1),
      contract: jsonObject,
      rules: jsonObject,
      completeness: jsonObject.optional(),
      changes: jsonObject.optional(),
      bounds: jsonObject.optional(),
      graph: jsonObject.optional(),
      question: z.string().min(1).optional(),
      asOf: z.string().min(1).optional(),
    };
    tools.knolo_kite_evaluate = createTool({
      id: 'knolo_kite_evaluate',
      description: KNOLO_KITE_EVALUATE_DESCRIPTION,
      inputSchema: z.object(kiteSchema),
      execute: async (input) =>
        run(() => service.evaluateKite(kiteRequest(input), caller)),
    });
    tools.knolo_kite_verify = createTool({
      id: 'knolo_kite_verify',
      description: KNOLO_KITE_VERIFY_DESCRIPTION,
      inputSchema: z.object({ ...kiteSchema, certificate: jsonObject }),
      execute: async (input) =>
        run(() =>
          service.verifyKite(
            { ...kiteRequest(input), certificate: input.certificate },
            caller
          )
        ),
    });
  }

  if (graphs.size === 0) return tools;

  tools.knolo_kar_evaluate = createTool({
    id: 'knolo_kar_evaluate',
    description: `Evaluate a proposition against a pinned KAR graph. ${KAR_SATISFIED_STATEMENT}`,
    inputSchema: z.object({
      mountId: z.string().min(1),
      proposition: z.string().min(1),
      plan: planSchema,
    }),
    execute: async ({ mountId, proposition, plan }) =>
      run(() =>
        evaluateEvidence({
          service,
          graphs,
          caller,
          mountId,
          proposition,
          plan,
        })
      ),
  });

  tools.knolo_kar_verify = createTool({
    id: 'knolo_kar_verify',
    description:
      'Verify a KAR result or dossier against the pinned image and graph.',
    inputSchema: z
      .object({
        mountId: z.string().min(1),
        proposition: z.string().min(1),
        plan: planSchema,
        result: jsonObject.optional(),
        dossier: dossierSchema.optional(),
      })
      .superRefine((value, context) => {
        const selected =
          Number(value.result !== undefined) +
          Number(value.dossier !== undefined);
        if (selected !== 1) {
          context.addIssue({
            code: 'custom',
            message: 'Provide exactly one of result or dossier.',
          });
        }
      }),
    execute: async ({ mountId, proposition, plan, result, dossier }) =>
      run(() =>
        verifyEvidence({
          service,
          graphs,
          caller,
          mountId,
          proposition,
          plan,
          ...(result === undefined ? {} : { result }),
          ...(dossier === undefined ? {} : { dossier }),
        })
      ),
  });

  tools.knolo_cortex_verify = createTool({
    id: 'knolo_cortex_verify',
    description: `Verify a Cortex trace against a pinned Knowledge Image. ${CORTEX_VERIFY_STATEMENT}`,
    inputSchema: z.object({
      mountId: z.string().min(1),
      question: z.string().min(1).optional(),
      answer: jsonObject,
    }),
    execute: async ({ mountId, question, answer }) =>
      run(() =>
        verifyCortexEvidence({
          service,
          graphs,
          caller,
          mountId,
          ...(question === undefined ? {} : { question }),
          answer,
        })
      ),
  });

  return tools;
}

export async function loadKnoloMastraConfigFile(
  filePath: string
): Promise<KnoloMastraConfig> {
  try {
    return await readKnoloMastraConfigFile(filePath);
  } catch (error) {
    throw toolFailure(error);
  }
}

export async function knoloMastraTools(
  input: unknown
): Promise<Record<string, MastraTool>> {
  try {
    const config = parseKnoloMastraConfig(input);
    const service = await KnoloOpenClawService.create(
      knoloPluginConfig(config)
    );
    const graphs = await pinConfiguredGraphs(config, service);
    return knoloToolSet(config, service, graphs);
  } catch (error) {
    throw toolFailure(error);
  }
}
