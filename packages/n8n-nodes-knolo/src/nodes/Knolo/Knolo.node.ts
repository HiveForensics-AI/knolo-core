import { createHash } from 'node:crypto';
import {
  closeSync,
  constants as fsConstants,
  existsSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
  statSync,
  type BigIntStats,
} from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { types } from 'node:util';
import type {
  KnoloCaller,
  KnoloOpenClawService as KnoloService,
  KnoloPluginConfig,
} from '@knolo/tools';
import type {
  IDataObject,
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  NodeOperationError as NodeOperationErrorType,
} from 'n8n-workflow';

const MAX_MANIFEST_BYTES = 1024 * 1024;
const MANIFEST_READ_CHUNK_BYTES = 65536;
const KAR_GRAPH_READ_CHUNK_BYTES = 65536;
const MAX_PLAN_DEPTH = 32;
const MAX_PLAN_NODES = 10_000;
const MAX_PLAN_KEYS = 2_000;
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true });
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/iu;

const REFLECT_APPLY = Reflect.apply;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const WEAK_REF_DEREF = WeakRef.prototype.deref;
const FINALIZATION_UNREGISTER = FinalizationRegistry.prototype.unregister;
const URL_HREF_GET = Object.getOwnPropertyDescriptor(
  URL.prototype,
  'href'
)?.get;
const URL_SEARCH_PARAMS_HAS = URLSearchParams.prototype.has;
const PROBE_TOKEN = Object.freeze({});

const nodeRequire = createRequire(__filename);
// n8n instantiates community nodes with require(). n8n-workflow's ESM build
// uses extensionless imports, so this file loads the CommonJS entry.
const { NodeConnectionTypes, NodeOperationError } = nodeRequire(
  'n8n-workflow'
) as typeof import('n8n-workflow');
// @knolo/tools is ESM and does not publish a require entry. Load the file
// named by its import export. require() of that file is on by default in
// Node 22.12+ and 20.19+. Node 22.0 through 22.11 still throw ERR_REQUIRE_ESM.
assertCanRequireKnoloModules();
const {
  DEFAULT_MAX_IMAGE_BYTES,
  KNOLO_SEARCH_DESCRIPTION,
  KnoloOpenClawService,
  KnoloPluginError,
} = nodeRequire(packageEntry('@knolo/tools')) as typeof import('@knolo/tools');
const karApi = nodeRequire(packageEntry('@knolo/core', 'kar')) as KarApi;
const cortexApi = nodeRequire(
  packageEntry('@knolo/core', 'cortex')
) as CortexApi;

const operations = [
  'search',
  'get',
  'verify',
  'status',
  'karEvaluate',
  'karVerify',
  'cortexVerify',
] as const;

const MAX_KAR_PLAN_BYTES = 65536;
const KAR_SATISFIED_STATEMENT =
  'SATISFIED means evidence requirements were met. It does not mean a claim is proven.';
const CORTEX_VERIFY_STATEMENT =
  'Verification checks that the trace matches the image. It does not mean the answer is true.';

type KarEvaluation = {
  status: string;
  code?: string;
  selectedEvidence: Array<{ id: string }>;
  certificate: { roots: Record<string, string> };
};

type KarVerification = {
  ok: boolean;
  code: string;
  reason: string;
  status?: string;
};

type KarApi = {
  createKarSession: (input: { image: unknown; graph: unknown }) => unknown;
  evaluateKar: (
    session: unknown,
    input: { proposition: string; plan: unknown }
  ) => KarEvaluation;
  verifyKar: (input: {
    image: unknown;
    graph: unknown;
    proposition: string;
    plan: unknown;
    result: unknown;
  }) => KarVerification;
  verifyKarDossier: (input: {
    image: unknown;
    graph: unknown;
    plan: unknown;
    proposition: string;
    manifest: unknown;
    certificate: unknown;
    evaluation?: unknown;
    evidenceMarkdown?: string;
  }) => KarVerification;
  KarError: new (...args: never[]) => Error;
};

type CortexVerdict = {
  ok: boolean;
  code?: string;
  message?: string;
  traceRoot?: string;
  answerRoot?: string;
  evidenceRoot?: string;
};

type CortexApi = {
  verifyCortexAnswer: (input: {
    image: Uint8Array | ArrayBuffer;
    graph?: unknown;
    question: string;
    result: unknown;
  }) => Promise<CortexVerdict>;
};

type PinnedKar = {
  graph: unknown;
  graphSha256: string;
  session: unknown;
};

type NodeSettings = {
  plugin: KnoloPluginConfig;
  mountId: string;
  agentId: string;
  pin: string;
  stateRoot: string;
  karGraphPath: string;
  karGraphSha256: string;
};

type KarDossierInput = {
  manifest: unknown;
  certificate: unknown;
  evaluation?: unknown;
  evidenceMarkdown?: string;
};

export class Knolo implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Knolo',
    name: 'knolo',
    group: ['transform'],
    version: 1,
    description:
      'Search, get, verify, status, KAR, and Cortex on a pinned Knolo Knowledge Image. Knolo does not call a model.',
    defaults: { name: 'Knolo' },
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    properties: [
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Search', value: 'search', action: 'Search a pinned image' },
          { name: 'Get', value: 'get', action: 'Get one object' },
          {
            name: 'Verify',
            value: 'verify',
            action: 'Verify the pinned image',
          },
          {
            name: 'Status',
            value: 'status',
            action: 'Report the pin and freshness',
          },
          {
            name: 'KAR Evaluate',
            value: 'karEvaluate',
            action: 'Evaluate a KAR plan',
          },
          {
            name: 'KAR Verify',
            value: 'karVerify',
            action: 'Verify a KAR result',
          },
          {
            name: 'Cortex Verify',
            value: 'cortexVerify',
            action: 'Verify a Cortex trace',
          },
        ],
        default: 'search',
      },
      {
        displayName: 'Agent ID',
        name: 'agentId',
        type: 'string',
        noDataExpression: true,
        default: 'n8n',
        required: true,
        description:
          'Caller identity for this node. An item field named agentId is ignored.',
      },
      {
        displayName: 'Mount ID',
        name: 'mountId',
        type: 'string',
        noDataExpression: true,
        default: 'image',
        required: true,
      },
      {
        displayName: 'Image Path',
        name: 'imagePath',
        type: 'string',
        noDataExpression: true,
        default: '',
        required: true,
        description: 'Absolute path of the pinned Knowledge Image.',
      },
      {
        displayName: 'SHA-256',
        name: 'sha256',
        type: 'string',
        noDataExpression: true,
        default: '',
        required: true,
        description: 'Hex SHA-256 of the image file.',
      },
      {
        displayName: 'State Root',
        name: 'stateRoot',
        type: 'string',
        noDataExpression: true,
        default: '',
        required: true,
      },
      {
        displayName: 'Policy Path',
        name: 'policyPath',
        type: 'string',
        noDataExpression: true,
        default: '',
        required: true,
      },
      {
        displayName: 'Audit Directory',
        name: 'auditDir',
        type: 'string',
        noDataExpression: true,
        default: '',
        required: true,
        description: 'Writable directory for query and evidence receipts.',
      },
      {
        displayName: 'Principal',
        name: 'principal',
        type: 'string',
        noDataExpression: true,
        default: 'n8n:reader',
        required: true,
      },
      {
        displayName: 'Grok Home',
        name: 'grokHome',
        type: 'string',
        noDataExpression: true,
        default: '',
        description:
          'Absolute host home used to compare a recorded source tree. Empty omits freshness.',
      },
      {
        displayName: 'Built At',
        name: 'builtAt',
        type: 'string',
        noDataExpression: true,
        default: '',
        description:
          'Timestamp recorded when the image was built from source roots.',
      },
      {
        displayName: 'Source Digest',
        name: 'sourceDigest',
        type: 'string',
        noDataExpression: true,
        default: '',
        description: 'Hex SHA-256 recorded for the source tree.',
      },
      {
        displayName: 'Source Roots',
        name: 'sourceRoots',
        type: 'string',
        noDataExpression: true,
        default: '',
        description:
          'Absolute source paths, one per line. Mount ID must be files, skills, memory, or transcripts.',
      },
      {
        displayName: 'KAR Graph Path',
        name: 'karGraphPath',
        type: 'string',
        noDataExpression: true,
        default: '',
        description:
          'Absolute path of the pinned KAR graph. Empty leaves KAR disabled.',
      },
      {
        displayName: 'KAR Graph SHA-256',
        name: 'karGraphSha256',
        type: 'string',
        noDataExpression: true,
        default: '',
        description: 'Hex SHA-256 of the KAR graph file.',
      },
      {
        displayName: 'Query',
        name: 'query',
        type: 'string',
        default: '',
        required: true,
        displayOptions: { show: { operation: ['search'] } },
        description: KNOLO_SEARCH_DESCRIPTION,
      },
      {
        displayName: 'Limit',
        name: 'limit',
        type: 'number',
        default: 0,
        typeOptions: { minValue: 0 },
        displayOptions: { show: { operation: ['search'] } },
        description:
          'Maximum hits. Leave empty, or set 0, to use the service default.',
      },
      {
        displayName: 'Object ID',
        name: 'objectId',
        type: 'string',
        default: '',
        required: true,
        displayOptions: { show: { operation: ['get'] } },
      },
      {
        displayName: 'Start Byte',
        name: 'start',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['get'] } },
        description:
          'Optional UTF-8 byte offset (inclusive). Empty starts at byte 0. An expression can use the start offset returned by Search.',
      },
      {
        displayName: 'End Byte',
        name: 'end',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['get'] } },
        description:
          'Optional UTF-8 byte offset (exclusive). Empty requests the rest of the object, subject to the service excerpt limit.',
      },
      {
        displayName: 'Image ID',
        name: 'imageId',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['get', 'verify'] } },
        description: 'Mount id. Empty uses the Mount ID above.',
      },
      {
        displayName: 'Proposition',
        name: 'proposition',
        type: 'string',
        default: '',
        displayOptions: {
          show: { operation: ['karEvaluate', 'karVerify'] },
        },
        description:
          'KAR proposition. Empty reads proposition from the current item.',
      },
      {
        displayName: 'Plan',
        name: 'plan',
        type: 'string',
        default: '',
        typeOptions: { rows: 4 },
        displayOptions: {
          show: { operation: ['karEvaluate', 'karVerify'] },
        },
        description:
          'KAR plan JSON. Empty reads plan from the current item. The plan is checked with the KAR plan schema.',
      },
      {
        displayName: 'Result',
        name: 'result',
        type: 'string',
        default: '',
        typeOptions: { rows: 4 },
        displayOptions: { show: { operation: ['karVerify'] } },
        description:
          'KAR result JSON. Provide a result or a dossier, not both. Empty reads result from the current item.',
      },
      {
        displayName: 'Dossier',
        name: 'dossier',
        type: 'string',
        default: '',
        typeOptions: { rows: 4 },
        displayOptions: { show: { operation: ['karVerify'] } },
        description:
          'KAR dossier JSON with manifest and certificate. Empty reads dossier from the current item.',
      },
      {
        displayName: 'Trace',
        name: 'trace',
        type: 'string',
        default: '',
        typeOptions: { rows: 4 },
        displayOptions: { show: { operation: ['cortexVerify'] } },
        description:
          'Cortex trace JSON. Empty reads trace, or answer, from the current item. The trace is checked with the Cortex trace schema.',
      },
      {
        displayName: 'Question',
        name: 'question',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['cortexVerify'] } },
        description:
          'Question for the trace. Empty uses the trace question, then question on the item.',
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const node = this.getNode();
    const settings = readConfig(this);
    let service: KnoloService;
    let pinned: PinnedKar | undefined;
    try {
      service = await KnoloOpenClawService.create(settings.plugin);
      pinned = await pinKarGraph(service, settings);
    } catch (error) {
      if (this.continueOnFail()) {
        return [loadErrors(items, error)];
      }
      throw asNodeError(error, node, 0);
    }
    const caller: KnoloCaller = { agentId: settings.agentId };
    const output: INodeExecutionData[] = [];
    for (let index = 0; index < items.length; index += 1) {
      try {
        output.push({
          json: await runOperation(
            this,
            service,
            caller,
            settings,
            pinned,
            index
          ),
          pairedItem: { item: index },
        });
      } catch (error) {
        if (this.continueOnFail()) {
          output.push({
            json: { error: errorText(error) },
            pairedItem: { item: index },
          });
          continue;
        }
        throw asNodeError(error, node, index);
      }
    }
    return [output];
  }
}

function readConfig(tools: IExecuteFunctions): NodeSettings {
  const agentId = required(tools, 'agentId', 0);
  const mountId = required(tools, 'mountId', 0);
  const sourceRoots = sourceRootList(optional(tools, 'sourceRoots', 0));
  const builtAt = optional(tools, 'builtAt', 0);
  const sourceDigest = optional(tools, 'sourceDigest', 0);
  const grokHome = optional(tools, 'grokHome', 0);
  const pin = required(tools, 'sha256', 0);
  const stateRoot = required(tools, 'stateRoot', 0);
  return {
    agentId,
    mountId,
    pin,
    stateRoot,
    karGraphPath: optional(tools, 'karGraphPath', 0),
    karGraphSha256: optional(tools, 'karGraphSha256', 0),
    plugin: {
      auditDir: required(tools, 'auditDir', 0),
      ...(grokHome ? { grokHome } : {}),
      mounts: [
        {
          id: mountId,
          path: required(tools, 'imagePath', 0),
          sha256: pin,
          stateRoot,
          policyPath: required(tools, 'policyPath', 0),
          agents: [agentId],
          principal: required(tools, 'principal', 0),
          ...(builtAt ? { builtAt } : {}),
          ...(sourceDigest ? { sourceDigest } : {}),
          ...(sourceRoots.length > 0 ? { sourceRoots } : {}),
        },
      ],
    },
  };
}

function isPluginErrorValue(
  error: unknown
): error is InstanceType<typeof KnoloPluginError> {
  try {
    return error instanceof KnoloPluginError;
  } catch {
    return false;
  }
}

function errnoCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  } catch {
    return undefined;
  }
}

function safeErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error && typeof error.message === 'string') {
      return error.message;
    }
  } catch {
    return 'unknown error';
  }
  return 'unknown error';
}

async function readKarGraphBounded(
  karGraphPath: string,
  mountId: string,
  maxBytes: number
): Promise<Uint8Array> {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const preStat = await lstat(karGraphPath, { bigint: true });
    if (preStat.isSymbolicLink()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must not be a symbolic link.`
      );
    }
    if (!preStat.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must be a regular file.`
      );
    }
    if (preStat.size > BigInt(maxBytes)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds ${maxBytes} bytes.`
      );
    }
    const openFlags =
      fsConstants.O_RDONLY |
      (fsConstants.O_NOFOLLOW ?? 0) |
      (fsConstants.O_NONBLOCK ?? 0);
    try {
      handle = await open(karGraphPath, openFlags);
    } catch (error) {
      if (errnoCode(error) === 'ELOOP') {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph for ${mountId} must not be a symbolic link.`
        );
      }
      throw error;
    }
    const fdStat = await handle.stat({ bigint: true });
    if (!fdStat.isFile()) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} must be a regular file.`
      );
    }
    if (fdStat.dev !== preStat.dev || fdStat.ino !== preStat.ino) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} changed during open.`
      );
    }
    if (fdStat.size > BigInt(maxBytes)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        `KAR graph for ${mountId} exceeds ${maxBytes} bytes.`
      );
    }
    if (!fsConstants.O_NOFOLLOW) {
      const postStat = await lstat(karGraphPath, { bigint: true });
      if (
        postStat.isSymbolicLink() ||
        !postStat.isFile() ||
        postStat.dev !== fdStat.dev ||
        postStat.ino !== fdStat.ino
      ) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph for ${mountId} must not be a symbolic link or change during open.`
        );
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const remaining = maxBytes - total + 1;
      const want = Math.min(KAR_GRAPH_READ_CHUNK_BYTES, remaining);
      const chunk = Buffer.alloc(want);
      const { bytesRead } = await handle.read(chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new KnoloPluginError(
          'IMAGE_INVALID',
          `KAR graph for ${mountId} exceeds ${maxBytes} bytes.`
        );
      }
      chunks.push(
        bytesRead === chunk.length
          ? chunk
          : Buffer.from(chunk.subarray(0, bytesRead))
      );
    }
    const combined = Buffer.concat(chunks, total);
    return new Uint8Array(
      combined.buffer,
      combined.byteOffset,
      combined.byteLength
    );
  } catch (error) {
    if (isPluginErrorValue(error)) throw error;
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Could not read KAR graph for ${mountId}: ${safeErrorMessage(error)}`
    );
  } finally {
    await handle?.close();
  }
}

async function pinKarGraph(
  service: KnoloService,
  settings: NodeSettings
): Promise<PinnedKar | undefined> {
  const { karGraphPath, karGraphSha256, mountId, agentId } = settings;
  if (karGraphPath === '' && karGraphSha256 === '') return undefined;
  if (karGraphPath === '' || karGraphSha256 === '') {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} needs both a path and a SHA-256 pin.`
    );
  }
  if (karGraphPath.includes('\0')) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph path for ${mountId} must not contain NUL bytes.`
    );
  }
  if (!path.isAbsolute(karGraphPath)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph path for ${mountId} must be absolute.`
    );
  }
  const authorized = service.readAuthorizedMount(mountId, { agentId });
  const maxBytes = settings.plugin.maxImageBytes ?? DEFAULT_MAX_IMAGE_BYTES;
  const bytes = await readKarGraphBounded(karGraphPath, mountId, maxBytes);
  const graphSha256 = createHash('sha256').update(bytes).digest('hex');
  if (graphSha256 !== karGraphSha256) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} does not match its SHA-256 pin.`
    );
  }
  let graph: unknown;
  try {
    graph = JSON.parse(UTF8_FATAL.decode(bytes)) as unknown;
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} is not valid JSON.`
    );
  }
  try {
    const session = karApi.createKarSession({
      image: authorized.image,
      graph,
    });
    return { graph, graphSha256, session };
  } catch (error) {
    const detail =
      error instanceof karApi.KarError || error instanceof Error
        ? error.message
        : 'KAR graph is not bound.';
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} is not bound to the pinned image: ${detail}`
    );
  }
}

async function runOperation(
  tools: IExecuteFunctions,
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings,
  pinned: PinnedKar | undefined,
  index: number
): Promise<IDataObject> {
  const operation = String(tools.getNodeParameter('operation', index));
  if (!operations.includes(operation as (typeof operations)[number])) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `Unknown operation ${operation}.`
    );
  }
  if (operation === 'search') {
    const limit = tools.getNodeParameter('limit', index);
    const request = {
      query: required(tools, 'query', index),
      ...(typeof limit === 'number' && Number.isFinite(limit) && limit > 0
        ? { limit }
        : {}),
    };
    return (await service.search(request, caller)) as unknown as IDataObject;
  }
  if (operation === 'status') return runStatus(service, caller, settings);
  if (operation === 'karEvaluate') {
    return evaluateKarOperation(
      tools,
      service,
      caller,
      settings,
      pinned,
      index
    );
  }
  if (operation === 'karVerify') {
    return verifyKarOperation(tools, service, caller, settings, pinned, index);
  }
  if (operation === 'cortexVerify') {
    return verifyCortexOperation(
      tools,
      service,
      caller,
      settings,
      pinned,
      index
    );
  }
  const imageId = optional(tools, 'imageId', index) || settings.mountId;
  if (operation === 'get') {
    const start = optionalByteOffset(tools, 'start', index);
    const end = optionalByteOffset(tools, 'end', index);
    return (await service.get(
      {
        imageId,
        objectId: required(tools, 'objectId', index),
        stateRoot: required(tools, 'stateRoot', 0),
        ...(start === undefined ? {} : { start }),
        ...(end === undefined ? {} : { end }),
      },
      caller
    )) as unknown as IDataObject;
  }
  return {
    results: await service.verify(imageId, caller),
  } as unknown as IDataObject;
}

async function runStatus(
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings
): Promise<IDataObject> {
  const mounts = await service.statusWithFreshness(caller);
  const stale = mounts.some((mount) => mount.stale === true);
  return {
    ok: !stale,
    status: stale ? 'stale' : 'ready',
    pin: settings.pin,
    imageId: settings.mountId,
    stateRoot: settings.stateRoot,
    mounts,
    receipt: null,
    statement:
      'ok is false when a recorded source tree is stale. The image pin still matched. Status does not write a receipt.',
  };
}

async function evaluateKarOperation(
  tools: IExecuteFunctions,
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings,
  pinned: PinnedKar | undefined,
  index: number
): Promise<IDataObject> {
  const proposition = requiredText(tools, index, 'proposition');
  const plan = requirePlan(jsonInput(tools, index, 'plan'));
  const graph = requirePinned(pinned, settings.mountId);
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  let evaluation: KarEvaluation;
  try {
    evaluation = karApi.evaluateKar(graph.session, { proposition, plan });
  } catch (error) {
    throw asKarQuery(error);
  }
  const receipt = await service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller,
    tool: 'knolo_kar_evaluate',
    graphSha256: graph.graphSha256,
    outcome: {
      status: evaluation.status,
      ...(evaluation.code ? { code: evaluation.code } : {}),
      roots: evaluation.certificate.roots,
    },
  });
  return {
    ok: evaluation.status === 'SATISFIED',
    status: evaluation.status,
    ...(evaluation.code ? { code: evaluation.code } : {}),
    evidenceIds: evaluation.selectedEvidence.map((item) => item.id),
    roots: evaluation.certificate.roots,
    statement: KAR_SATISFIED_STATEMENT,
    receiptId: receipt.receiptId,
    receipt,
  };
}

async function verifyKarOperation(
  tools: IExecuteFunctions,
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings,
  pinned: PinnedKar | undefined,
  index: number
): Promise<IDataObject> {
  const proposition = requiredText(tools, index, 'proposition');
  const plan = requirePlan(jsonInput(tools, index, 'plan'));
  const result = jsonInput(tools, index, 'result');
  const dossier = dossierInput(jsonInput(tools, index, 'dossier'));
  if ((result === undefined) === (dossier === undefined)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  if (result !== undefined && !isRecord(result)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR result must be a JSON object.'
    );
  }
  const graph = requirePinned(pinned, settings.mountId);
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  let verdict: KarVerification;
  try {
    verdict = dossier
      ? karApi.verifyKarDossier({
          image: mount.image,
          graph: graph.graph,
          plan,
          proposition,
          manifest: dossier.manifest,
          certificate: dossier.certificate,
          ...(dossier.evaluation === undefined
            ? {}
            : { evaluation: dossier.evaluation }),
          ...(dossier.evidenceMarkdown === undefined
            ? {}
            : { evidenceMarkdown: dossier.evidenceMarkdown }),
        })
      : karApi.verifyKar({
          image: mount.image,
          graph: graph.graph,
          proposition,
          plan,
          result,
        });
  } catch (error) {
    throw asKarQuery(error);
  }
  const receipt = await service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller,
    tool: 'knolo_kar_verify',
    graphSha256: graph.graphSha256,
    outcome: {
      ok: verdict.ok,
      code: verdict.code,
      ...(verdict.status ? { status: verdict.status } : {}),
    },
  });
  return {
    ok: verdict.ok,
    status: verdict.ok ? (verdict.status ?? verdict.code) : verdict.code,
    code: verdict.code,
    reason: verdict.reason,
    receiptId: receipt.receiptId,
    receipt,
  };
}

async function verifyCortexOperation(
  tools: IExecuteFunctions,
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings,
  pinned: PinnedKar | undefined,
  index: number
): Promise<IDataObject> {
  const trace = traceInput(tools, index);
  if (!isRecord(trace)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Cortex trace must be a JSON object.'
    );
  }
  const question = questionOf(trace, textInput(tools, index, 'question'));
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  const usedGraph = bindsGraph(trace) ? pinned : undefined;
  const verdict = await cortexApi.verifyCortexAnswer({
    image: mount.image.bytes,
    question,
    result: trace,
    ...(usedGraph ? { graph: usedGraph.graph } : {}),
  });
  const receipt = await service.writeEvidenceReceipt({
    imageId: mount.id,
    byteSha256: mount.byteSha256,
    stateRoot: mount.stateRoot,
    caller,
    tool: 'knolo_cortex_verify',
    graphSha256: usedGraph ? usedGraph.graphSha256 : null,
    outcome: verdict.ok
      ? {
          ok: true,
          roots: {
            traceRoot: verdict.traceRoot ?? '',
            answerRoot: verdict.answerRoot ?? '',
            evidenceRoot: verdict.evidenceRoot ?? '',
          },
        }
      : { ok: false, code: verdict.code },
  });
  return {
    ok: verdict.ok,
    status: verdict.ok ? 'verified' : (verdict.code ?? 'CORTEX_TRACE_INVALID'),
    ...(verdict.ok
      ? {
          traceRoot: verdict.traceRoot,
          answerRoot: verdict.answerRoot,
          evidenceRoot: verdict.evidenceRoot,
        }
      : { code: verdict.code, message: verdict.message }),
    statement: CORTEX_VERIFY_STATEMENT,
    receiptId: receipt.receiptId,
    receipt,
  };
}

function requirePinned(
  pinned: PinnedKar | undefined,
  mountId: string
): PinnedKar {
  if (!pinned) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Mount ${mountId} has no pinned KAR graph.`
    );
  }
  return pinned;
}

// A trace from a session with a bound graph has knowledgeRoot in its image
// identity, even when no KAR evaluation ran. It verifies only with the graph.
function bindsGraph(answer: unknown): boolean {
  if (!isRecord(answer)) return false;
  const evaluations = answer.karEvaluations;
  if (Array.isArray(evaluations) && evaluations.length > 0) return true;
  return (
    isRecord(answer.image) && typeof answer.image.knowledgeRoot === 'string'
  );
}

function questionOf(answer: unknown, supplied: string): string {
  if (supplied !== '') return supplied;
  if (isRecord(answer) && typeof answer.question === 'string') {
    return answer.question;
  }
  return '';
}

function hasBuiltinBrand(value: object): boolean {
  try {
    if (ARRAY_IS_ARRAY(value)) return true;
    if (ArrayBuffer.isView(value)) return true;
    if (
      types.isNativeError(value) ||
      types.isDate(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isRegExp(value) ||
      types.isPromise(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isBoxedPrimitive(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isArgumentsObject(value) ||
      types.isGeneratorObject(value) ||
      types.isMapIterator(value) ||
      types.isSetIterator(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isCryptoKey(value) ||
      types.isKeyObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (value instanceof Error) return true;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  try {
    REFLECT_APPLY(WEAK_REF_DEREF, value, []);
    return true;
  } catch {
    // Not a WeakRef.
  }
  try {
    REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [PROBE_TOKEN]);
    return true;
  } catch {
    // Not a FinalizationRegistry.
  }
  if (URL_HREF_GET) {
    try {
      REFLECT_APPLY(URL_HREF_GET, value, []);
      return true;
    } catch {
      // Not a URL.
    }
  }
  try {
    REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['']);
    return true;
  } catch {
    // Not a URLSearchParams.
  }
  return false;
}

function invalidPlanError(): InstanceType<typeof KnoloPluginError> {
  return new KnoloPluginError(
    'QUERY_INVALID',
    'KAR plan must be a JSON object.'
  );
}

function planSizeError(): InstanceType<typeof KnoloPluginError> {
  return new KnoloPluginError(
    'QUERY_INVALID',
    `KAR plan exceeds ${MAX_KAR_PLAN_BYTES} UTF-8 bytes.`
  );
}

function chargePlanBytes(
  budget: { bytes: number; nodes: number },
  delta: number
): void {
  budget.bytes += delta;
  if (budget.bytes > MAX_KAR_PLAN_BYTES) {
    throw planSizeError();
  }
}

function sanitizePlanValue(
  value: unknown,
  ancestors: Set<object>,
  depth: number,
  budget: { bytes: number; nodes: number }
): unknown {
  if (value === null) {
    chargePlanBytes(budget, 4);
    return null;
  }
  if (typeof value === 'boolean') {
    chargePlanBytes(budget, value ? 4 : 5);
    return value;
  }
  if (typeof value === 'string') {
    chargePlanBytes(budget, Buffer.byteLength(value, 'utf8') + 2);
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      throw invalidPlanError();
    }
    chargePlanBytes(budget, String(value).length);
    return value;
  }
  if (typeof value !== 'object') {
    throw invalidPlanError();
  }
  if (depth > MAX_PLAN_DEPTH) {
    throw invalidPlanError();
  }
  budget.nodes += 1;
  if (budget.nodes > MAX_PLAN_NODES) {
    throw planSizeError();
  }
  if (ancestors.has(value)) {
    throw invalidPlanError();
  }

  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(value);
  } catch {
    throw invalidPlanError();
  }

  ancestors.add(value);
  try {
    if (isArr) {
      let proto: unknown;
      let hasProtoOwn = false;
      let hasToJsonOwn = false;
      let hasTagOwn = false;
      let len: unknown;
      try {
        proto = Object.getPrototypeOf(value);
        hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
        hasToJsonOwn = REFLECT_APPLY(HAS_OWN, value, ['toJSON']);
        hasTagOwn = REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag]);
        len = (value as unknown[]).length;
      } catch {
        throw invalidPlanError();
      }
      if (
        proto !== Array.prototype ||
        hasProtoOwn ||
        hasToJsonOwn ||
        hasTagOwn
      ) {
        throw invalidPlanError();
      }
      if (
        typeof len !== 'number' ||
        !Number.isSafeInteger(len) ||
        len < 0 ||
        Object.is(len, -0)
      ) {
        throw invalidPlanError();
      }
      if (len * 2 + 2 > MAX_KAR_PLAN_BYTES) {
        throw planSizeError();
      }
      chargePlanBytes(budget, 2);
      const out: unknown[] = [];
      for (let index = 0; index < len; index += 1) {
        if (index > 0) chargePlanBytes(budget, 1);
        let present: boolean;
        let item: unknown;
        try {
          present = REFLECT_APPLY(HAS_OWN, value, [index]);
          item = present ? (value as unknown[])[index] : undefined;
        } catch {
          throw invalidPlanError();
        }
        if (!present) {
          throw invalidPlanError();
        }
        out.push(sanitizePlanValue(item, ancestors, depth + 1, budget));
      }
      let endLen: unknown;
      try {
        endLen = (value as unknown[]).length;
      } catch {
        throw invalidPlanError();
      }
      if (!Object.is(endLen, len)) {
        throw invalidPlanError();
      }
      return out;
    }

    let proto: unknown;
    let hasProtoOwn = false;
    let hasToJsonOwn = false;
    try {
      proto = Object.getPrototypeOf(value);
      hasProtoOwn = REFLECT_APPLY(HAS_OWN, value, ['__proto__']);
      hasToJsonOwn = REFLECT_APPLY(HAS_OWN, value, ['toJSON']);
    } catch {
      throw invalidPlanError();
    }
    if (proto !== Object.prototype && proto !== null) {
      throw invalidPlanError();
    }
    if (hasProtoOwn || hasToJsonOwn || hasBuiltinBrand(value)) {
      throw invalidPlanError();
    }

    let keys: string[];
    try {
      keys = Object.keys(value);
    } catch {
      throw invalidPlanError();
    }
    if (keys.length > MAX_PLAN_KEYS) {
      throw planSizeError();
    }
    chargePlanBytes(budget, 2);
    const out: Record<string, unknown> = {};
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (key === '__proto__' || key === 'toJSON') {
        throw invalidPlanError();
      }
      if (index > 0) chargePlanBytes(budget, 1);
      chargePlanBytes(budget, Buffer.byteLength(key, 'utf8') + 3);
      let prop: unknown;
      try {
        prop = (value as Record<string, unknown>)[key];
      } catch {
        throw invalidPlanError();
      }
      const cloned = sanitizePlanValue(prop, ancestors, depth + 1, budget);
      Object.defineProperty(out, key, {
        value: cloned,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

function requirePlan(plan: unknown): Record<string, unknown> {
  return assertPlanSize(plan);
}

function assertPlanSize(plan: unknown): Record<string, unknown> {
  if (plan === null || typeof plan !== 'object') {
    throw invalidPlanError();
  }
  let isArr: boolean;
  try {
    isArr = ARRAY_IS_ARRAY(plan);
  } catch {
    throw invalidPlanError();
  }
  if (isArr) {
    throw invalidPlanError();
  }
  const sanitized = sanitizePlanValue(plan, new Set<object>(), 0, {
    bytes: 0,
    nodes: 0,
  }) as Record<string, unknown>;
  let encoded: string;
  try {
    const serialized = JSON.stringify(sanitized);
    if (typeof serialized !== 'string') {
      throw invalidPlanError();
    }
    encoded = serialized;
  } catch (error) {
    if (isPluginErrorValue(error)) throw error;
    throw invalidPlanError();
  }
  if (Buffer.byteLength(encoded, 'utf8') > MAX_KAR_PLAN_BYTES) {
    throw planSizeError();
  }
  return sanitized;
}

function dossierInput(value: unknown): KarDossierInput | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !('manifest' in value) || !('certificate' in value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR dossier must be a JSON object with manifest and certificate.'
    );
  }
  const evidence = value.evidenceMarkdown;
  if (
    evidence !== undefined &&
    evidence !== null &&
    typeof evidence !== 'string'
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR dossier evidenceMarkdown must be a string.'
    );
  }
  return {
    manifest: value.manifest,
    certificate: value.certificate,
    ...(value.evaluation === undefined || value.evaluation === null
      ? {}
      : { evaluation: value.evaluation }),
    ...(typeof evidence === 'string' ? { evidenceMarkdown: evidence } : {}),
  };
}

function traceInput(tools: IExecuteFunctions, index: number): unknown {
  const trace = jsonInput(tools, index, 'trace');
  if (trace !== undefined) return trace;
  const answer = itemValue(tools, index, 'answer');
  if (answer !== undefined) return parseJson(answer, 'answer');
  return undefined;
}

function asKarQuery(error: unknown): unknown {
  try {
    if (error instanceof karApi.KarError) {
      return new KnoloPluginError('QUERY_INVALID', error.message);
    }
  } catch {
    return new KnoloPluginError('QUERY_INVALID', 'KAR query failed.');
  }
  return error;
}

function requiredText(
  tools: IExecuteFunctions,
  index: number,
  name: string
): string {
  const value = textInput(tools, index, name);
  if (value === '') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is required.`);
  }
  return value;
}

function textInput(
  tools: IExecuteFunctions,
  index: number,
  name: string
): string {
  const raw = tools.getNodeParameter(name, index);
  if (typeof raw === 'string' && raw.trim() !== '') return raw.trim();
  const value = itemValue(tools, index, name);
  return typeof value === 'string' ? value.trim() : '';
}

function jsonInput(
  tools: IExecuteFunctions,
  index: number,
  name: string
): unknown {
  const raw = tools.getNodeParameter(name, index);
  if (isProvided(raw)) return parseJson(raw, name);
  const value = itemValue(tools, index, name);
  if (value === undefined || !isProvided(value)) return undefined;
  return parseJson(value, name);
}

function itemValue(
  tools: IExecuteFunctions,
  index: number,
  name: string
): unknown {
  const json = tools.getInputData()[index]?.json;
  if (!json || typeof json !== 'object') return undefined;
  try {
    if (!REFLECT_APPLY(HAS_OWN, json, [name])) return undefined;
    return json[name];
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is not accessible.`);
  }
}

function isProvided(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string' && value.trim() === '') return false;
  return true;
}

function parseJson(value: unknown, name: string): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', `${name} must be JSON.`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    return !ARRAY_IS_ARRAY(value);
  } catch {
    return false;
  }
}

// Older saved workflows do not have these optional parameters. Leave an
// empty field omitted, but never silently turn a malformed offset into a
// full (or different) excerpt. Search exposes offsets as numbers, while an
// n8n string field may evaluate an expression to a number or its decimal text.
function optionalByteOffset(
  tools: IExecuteFunctions,
  name: 'start' | 'end',
  index: number
): number | undefined {
  const raw = tools.getNodeParameter(name, index, '');
  if (
    raw === undefined ||
    raw === null ||
    (typeof raw === 'string' && raw.trim() === '')
  ) {
    return undefined;
  }
  const value =
    typeof raw === 'string' && /^[0-9]+$/u.test(raw.trim())
      ? Number(raw.trim())
      : raw;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${name} must be a non-negative integer byte offset.`
    );
  }
  return value;
}

function sourceRootList(value: string): string[] {
  return value
    .split(/\r?\n/u)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function required(
  tools: IExecuteFunctions,
  name: string,
  index: number
): string {
  const value = tools.getNodeParameter(name, index);
  if (typeof value !== 'string' || value.trim() === '') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is required.`);
  }
  return value.trim();
}

function optional(
  tools: IExecuteFunctions,
  name: string,
  index: number
): string {
  const value = tools.getNodeParameter(name, index);
  return typeof value === 'string' ? value.trim() : '';
}

function loadErrors(
  items: INodeExecutionData[],
  error: unknown
): INodeExecutionData[] {
  const text = errorText(error);
  const count = items.length > 0 ? items.length : 1;
  return Array.from({ length: count }, (_, index) => ({
    json: { error: text },
    pairedItem: { item: index },
  }));
}

function errorText(error: unknown): string {
  if (isPluginErrorValue(error)) {
    return `${error.code}: ${error.message}`;
  }
  try {
    if (error instanceof Error && typeof error.message === 'string') {
      return error.message;
    }
    return String(error);
  } catch {
    return 'unknown error';
  }
}

/** True when this Node can require() an ES module without a flag. */
export function canRequireKnoloModules(
  version: string = process.versions.node
): boolean {
  const [majorText, minorText] = version.split('.');
  const major = Number(majorText);
  const minor = Number(minorText);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return false;
  return (
    (major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22
  );
}

function assertCanRequireKnoloModules(): void {
  if (canRequireKnoloModules()) return;
  throw new Error(
    `n8n-nodes-knolo cannot load @knolo/tools on Node.js ${process.versions.node}. Use Node.js 22.12 or newer.`
  );
}

function asNodeError(
  error: unknown,
  node: ReturnType<IExecuteFunctions['getNode']>,
  index: number
): NodeOperationErrorType {
  const text = errorText(error);
  // n8n replaces a message that mentions a Node error code such as ENOTDIR.
  // Put the Knolo code back after that replacement.
  const wrapped = new NodeOperationError(node, text, { itemIndex: index });
  wrapped.message = text;
  return wrapped;
}

function isStrictlyInside(parentDir: string, childPath: string): boolean {
  const rel = path.relative(parentDir, childPath);
  return (
    rel !== '' &&
    rel !== '..' &&
    !rel.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(rel)
  );
}

function isPlainManifestObject(
  value: unknown
): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  } catch {
    return false;
  }
}

function readRegularFileSyncBounded(
  filePath: string,
  expected: BigIntStats,
  maxBytes: number,
  label: string
): Buffer {
  const openFlags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NOFOLLOW ?? 0) |
    (fsConstants.O_NONBLOCK ?? 0);
  let fd: number | undefined;
  try {
    fd = openSync(filePath, openFlags);
    const fdStat = fstatSync(fd, { bigint: true });
    if (!fdStat.isFile()) {
      throw new Error(`${label} must be a regular file.`);
    }
    if (fdStat.dev !== expected.dev || fdStat.ino !== expected.ino) {
      throw new Error(`${label} changed during open.`);
    }
    if (fdStat.size > BigInt(maxBytes)) {
      throw new Error(`${label} exceeds ${maxBytes} bytes.`);
    }
    if (!fsConstants.O_NOFOLLOW) {
      const postStat = lstatSync(filePath, { bigint: true });
      if (
        postStat.isSymbolicLink() ||
        !postStat.isFile() ||
        postStat.dev !== fdStat.dev ||
        postStat.ino !== fdStat.ino
      ) {
        throw new Error(`${label} must be a regular file.`);
      }
    }
    const chunks: Buffer[] = [];
    let total = 0;
    while (true) {
      const remaining = maxBytes - total + 1;
      const want = Math.min(MANIFEST_READ_CHUNK_BYTES, remaining);
      const chunk = Buffer.alloc(want);
      const bytesRead = readSync(fd, chunk, 0, want, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(`${label} exceeds ${maxBytes} bytes.`);
      }
      chunks.push(
        bytesRead === chunk.length
          ? chunk
          : Buffer.from(chunk.subarray(0, bytesRead))
      );
    }
    return Buffer.concat(chunks, total);
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function resolvePackageEntry(
  packageName: string,
  subpath = '.',
  searchFrom = __dirname
): string {
  if (
    typeof packageName !== 'string' ||
    packageName.includes('\0') ||
    !PACKAGE_NAME_PATTERN.test(packageName)
  ) {
    throw new Error('Invalid package name.');
  }
  const segments = packageName.split('/');
  if (segments.some((seg) => seg === '.' || seg === '..' || seg === '')) {
    throw new Error(`Invalid package name: ${packageName}.`);
  }
  if (typeof subpath !== 'string' || subpath.includes('\0')) {
    throw new Error(`Invalid package subpath for ${packageName}.`);
  }
  if (typeof searchFrom !== 'string' || searchFrom.includes('\0')) {
    throw new Error(`Invalid search root for ${packageName}.`);
  }
  const manifestPath = findManifest(packageName, searchFrom);
  const root = path.dirname(manifestPath);
  const realRoot = realpathSync(root);
  const manifestLstat = lstatSync(manifestPath, { bigint: true });
  if (manifestLstat.isSymbolicLink() || !manifestLstat.isFile()) {
    throw new Error(`${packageName} package manifest must be a regular file.`);
  }
  const realManifest = realpathSync(manifestPath);
  if (!isStrictlyInside(realRoot, realManifest)) {
    throw new Error(`${packageName} package manifest escapes the package.`);
  }
  const manifestBytes = readRegularFileSyncBounded(
    manifestPath,
    manifestLstat,
    MAX_MANIFEST_BYTES,
    `${packageName} package manifest`
  );
  const manifest = JSON.parse(UTF8_FATAL.decode(manifestBytes)) as unknown;
  if (!isPlainManifestObject(manifest)) {
    throw new Error(`${packageName} package manifest is invalid.`);
  }
  const exportsField = REFLECT_APPLY(HAS_OWN, manifest, ['exports'])
    ? manifest.exports
    : undefined;
  const key = subpath === '.' ? '.' : `./${subpath.replace(/^\.\//u, '')}`;
  const exported =
    isPlainManifestObject(exportsField) &&
    REFLECT_APPLY(HAS_OWN, exportsField, [key])
      ? exportsField[key]
      : undefined;
  const relative =
    typeof exported === 'string'
      ? exported
      : isPlainManifestObject(exported) &&
          REFLECT_APPLY(HAS_OWN, exported, ['import']) &&
          typeof exported.import === 'string'
        ? exported.import
        : '';
  if (relative.length === 0) {
    throw new Error(`${packageName} has no import entry for ${key}.`);
  }
  if (relative.includes('\0')) {
    throw new Error(`${packageName} import entry must not contain NUL bytes.`);
  }
  if (path.isAbsolute(relative)) {
    throw new Error(`${packageName} import entry escapes the package.`);
  }
  const lexicalEntry = path.resolve(realRoot, relative);
  if (!isStrictlyInside(realRoot, lexicalEntry)) {
    throw new Error(`${packageName} import entry escapes the package.`);
  }
  let realEntry: string;
  try {
    realEntry = realpathSync(lexicalEntry);
  } catch {
    throw new Error(`${packageName} import entry cannot be resolved.`);
  }
  if (!isStrictlyInside(realRoot, realEntry)) {
    throw new Error(`${packageName} import entry escapes the package.`);
  }
  if (!statSync(realEntry).isFile()) {
    throw new Error(`${packageName} import entry must be a regular file.`);
  }
  return realEntry;
}

function packageEntry(packageName: string, subpath = '.'): string {
  return resolvePackageEntry(packageName, subpath, __dirname);
}

function findManifest(packageName: string, searchFrom = __dirname): string {
  const segments = packageName.split('/');
  let dir = searchFrom;
  while (true) {
    const candidate = path.join(
      dir,
      'node_modules',
      ...segments,
      'package.json'
    );
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`Cannot resolve ${packageName}.`);
}
