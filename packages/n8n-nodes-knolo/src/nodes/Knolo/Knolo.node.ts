import { createHash } from 'node:crypto';
import { constants as fsConstants, existsSync, readFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { types as utilTypes } from 'node:util';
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

const nodeRequire = createRequire(__filename);
const OBJ_TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const ARRAY_IS_ARRAY = Array.isArray;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const DATE_VALUE_OF = Date.prototype.valueOf;
const MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const ARRAY_BUFFER_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const DATA_VIEW_BYTE_LENGTH_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const TYPED_ARRAY_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAK_MAP_HAS = WeakMap.prototype.has;
const WEAK_SET_HAS = WeakSet.prototype.has;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const BOXED_BOOLEAN_VALUE_OF = Boolean.prototype.valueOf;
const BOXED_NUMBER_VALUE_OF = Number.prototype.valueOf;
const BOXED_STRING_VALUE_OF = String.prototype.valueOf;
const BOXED_BIGINT_VALUE_OF = BigInt.prototype.valueOf;
const BOXED_SYMBOL_VALUE_OF = Symbol.prototype.valueOf;
const ERROR_IS_ERROR =
  typeof (Error as unknown as { isError?: unknown }).isError === 'function'
    ? (Error as unknown as { isError: (value: unknown) => boolean }).isError
    : undefined;
const NOOP = (): void => {};
// n8n instantiates community nodes with require(). n8n-workflow's ESM build
// uses extensionless imports, so this file loads the CommonJS entry.
const { NodeConnectionTypes, NodeOperationError } = nodeRequire(
  'n8n-workflow'
) as typeof import('n8n-workflow');
// @knolo/tools is ESM and does not publish a require entry. Load the file
// named by its import export. require() of that file is on by default in
// Node 22.12+ and 20.19+. Node 22.0 through 22.11 still throw ERR_REQUIRE_ESM.
assertCanRequireKnoloModules();
const { KNOLO_SEARCH_DESCRIPTION, KnoloOpenClawService, KnoloPluginError } =
  nodeRequire(packageEntry('@knolo/tools')) as typeof import('@knolo/tools');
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
const MAX_KAR_GRAPH_BYTES = 16 * 1024 * 1024;
const MAX_KAR_ARTIFACT_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_INPUT_BYTES = 16384;
const MAX_SOURCE_ROOTS_BYTES = 65536;
const MAX_IMAGE_ID_BYTES = 256;
const MAX_OPERATION_ECHO_CHARS = 64;
const MAX_LIMIT_STRING_CHARS = 64;
const MAX_JSON_DEPTH = 64;
const KAR_GRAPH_CHUNK_BYTES = 65536;
const SHA256_PATTERN = /^[a-f0-9]{64}$/u;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/u;
const NON_NEWLINE_CONTROL_CHAR_PATTERN =
  /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/u;
const BOX_SOURCE_SCOPES = new Set(['files', 'skills', 'memory', 'transcripts']);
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
  freshnessEnabled: boolean;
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
    let settings: NodeSettings;
    let service: KnoloService;
    let pinned: PinnedKar | undefined;
    try {
      settings = readConfig(this);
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
  const agentId = requiredConfig(tools, 'agentId');
  const mountId = requiredConfig(tools, 'mountId', MAX_IMAGE_ID_BYTES);
  const sourceRoots = sourceRootList(
    optionalConfig(tools, 'sourceRoots', MAX_SOURCE_ROOTS_BYTES, {
      allowNewlines: true,
    })
  );
  const builtAt = optionalConfig(tools, 'builtAt');
  const sourceDigest = optionalConfig(tools, 'sourceDigest');
  const grokHome = optionalConfig(tools, 'grokHome');
  const pin = requiredConfig(tools, 'sha256');
  const stateRoot = requiredConfig(tools, 'stateRoot');
  const auditDir = assertAbsoluteConfigPath(
    'auditDir',
    requiredConfig(tools, 'auditDir')
  );
  const imagePath = assertAbsoluteConfigPath(
    'imagePath',
    requiredConfig(tools, 'imagePath')
  );
  const policyPath = assertAbsoluteConfigPath(
    'policyPath',
    requiredConfig(tools, 'policyPath')
  );
  const principal = requiredConfig(tools, 'principal');
  for (const root of sourceRoots) {
    assertAbsoluteConfigPath('sourceRoots', root);
  }
  const freshnessEnabled = grokHome !== '';
  if (freshnessEnabled) {
    assertAbsoluteConfigPath('grokHome', grokHome);
    if (!BOX_SOURCE_SCOPES.has(mountId)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Freshness requires mountId to be files, skills, memory, or transcripts.'
      );
    }
    if (builtAt === '') {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Freshness requires builtAt when grokHome is set.'
      );
    }
    if (!SHA256_PATTERN.test(sourceDigest)) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Freshness requires a valid SHA-256 sourceDigest when grokHome is set.'
      );
    }
    if (sourceRoots.length === 0) {
      throw new KnoloPluginError(
        'IMAGE_INVALID',
        'Freshness requires at least one source root when grokHome is set.'
      );
    }
  }
  const karGraphPath = optionalConfig(tools, 'karGraphPath');
  if (karGraphPath !== '') {
    assertAbsoluteConfigPath('karGraphPath', karGraphPath);
  }
  const karGraphSha256 = optionalConfig(tools, 'karGraphSha256');
  return {
    agentId,
    mountId,
    pin,
    stateRoot,
    karGraphPath,
    karGraphSha256,
    freshnessEnabled,
    plugin: {
      auditDir,
      ...(grokHome ? { grokHome } : {}),
      mounts: [
        {
          id: mountId,
          path: imagePath,
          sha256: pin,
          stateRoot,
          policyPath,
          agents: [agentId],
          principal,
          ...(builtAt ? { builtAt } : {}),
          ...(sourceDigest ? { sourceDigest } : {}),
          ...(sourceRoots.length > 0 ? { sourceRoots } : {}),
        },
      ],
    },
  };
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
  if (!SHA256_PATTERN.test(karGraphSha256)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} has an invalid SHA-256 pin.`
    );
  }
  const authorized = service.readAuthorizedMount(mountId, { agentId });
  const bytes = await readBoundedKarGraph(
    karGraphPath,
    MAX_KAR_GRAPH_BYTES,
    mountId
  );
  const graphSha256 = createHash('sha256').update(bytes).digest('hex');
  if (graphSha256 !== karGraphSha256) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} does not match its SHA-256 pin.`
    );
  }
  let decoded: string;
  try {
    decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `KAR graph for ${mountId} is not valid UTF-8.`
    );
  }
  let graph: unknown;
  try {
    graph = JSON.parse(decoded) as unknown;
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

async function readBoundedKarGraph(
  filePath: string,
  maxBytes: number,
  mountId: string
): Promise<Uint8Array> {
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    // O_NONBLOCK prevents open(2) from hanging indefinitely on POSIX FIFOs
    // before fstat().isFile() can reject non-regular files.
    const openFlags = fsConstants.O_RDONLY | (fsConstants.O_NONBLOCK ?? 0);
    handle = await open(filePath, openFlags);
    const metadata = await handle.stat({ bigint: true });
    if (!metadata.isFile()) {
      throw new Error('KAR graph must be a regular file');
    }
    if (metadata.size > BigInt(maxBytes)) {
      throw new Error(`KAR graph exceeds ${maxBytes} bytes`);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const scratch = Buffer.alloc(KAR_GRAPH_CHUNK_BYTES);
    while (true) {
      const { bytesRead } = await handle.read(scratch, 0, scratch.length, null);
      if (bytesRead === 0) break;
      total += bytesRead;
      if (total > maxBytes) {
        throw new Error(`KAR graph exceeds ${maxBytes} bytes`);
      }
      chunks.push(Uint8Array.from(scratch.subarray(0, bytesRead)));
    }
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.length;
    }
    return result;
  } catch (error) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `Could not read KAR graph for ${mountId}: ${
        error instanceof Error ? error.message : 'unknown error'
      }`
    );
  } finally {
    if (handle) await handle.close().catch(() => {});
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
  const rawOperation = tools.getNodeParameter('operation', index);
  if (
    typeof rawOperation !== 'string' ||
    !operations.includes(rawOperation as (typeof operations)[number])
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `Unknown operation ${sanitizeOperationLabel(rawOperation)}.`
    );
  }
  const operation = rawOperation;
  if (operation === 'search') {
    const limit = parseSearchLimit(tools.getNodeParameter('limit', index));
    const request = {
      query: required(tools, 'query', index),
      ...(limit !== undefined ? { limit } : {}),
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
  const imageId = optionalImageId(tools, index, settings.mountId);
  if (operation === 'get') {
    return (await service.get(
      {
        imageId,
        objectId: required(tools, 'objectId', index),
        stateRoot: settings.stateRoot,
      },
      caller
    )) as unknown as IDataObject;
  }
  const results = await service.verify(imageId, caller);
  if (
    settings.freshnessEnabled &&
    results.some((entry) => typeof entry.stale !== 'boolean')
  ) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Source freshness could not be evaluated for mount ${settings.mountId}.`
    );
  }
  return { results } as unknown as IDataObject;
}

async function runStatus(
  service: KnoloService,
  caller: KnoloCaller,
  settings: NodeSettings
): Promise<IDataObject> {
  const mounts = await service.statusWithFreshness(caller);
  if (
    settings.freshnessEnabled &&
    mounts.some((mount) => typeof mount.stale !== 'boolean')
  ) {
    throw new KnoloPluginError(
      'IMAGE_UNAVAILABLE',
      `Source freshness could not be evaluated for mount ${settings.mountId}.`
    );
  }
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
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  const graph = requirePinned(pinned, settings.mountId);
  const proposition = requiredText(
    tools,
    index,
    'proposition',
    MAX_TEXT_INPUT_BYTES
  );
  const plan = requirePlan(jsonInput(tools, index, 'plan', MAX_KAR_PLAN_BYTES));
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
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  const graph = requirePinned(pinned, settings.mountId);
  const proposition = requiredText(
    tools,
    index,
    'proposition',
    MAX_TEXT_INPUT_BYTES
  );
  const plan = requirePlan(jsonInput(tools, index, 'plan', MAX_KAR_PLAN_BYTES));
  const rawResultParam = tools.getNodeParameter('result', index);
  const rawDossierParam = tools.getNodeParameter('dossier', index);
  const hasResultParam = isProvided(
    rawResultParam,
    'result',
    MAX_KAR_ARTIFACT_BYTES
  );
  const hasDossierParam = isProvided(
    rawDossierParam,
    'dossier',
    MAX_KAR_ARTIFACT_BYTES
  );
  if (hasResultParam && hasDossierParam) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  const resultRaw = hasResultParam
    ? parseJson(rawResultParam, 'result', MAX_KAR_ARTIFACT_BYTES)
    : hasDossierParam
      ? undefined
      : itemJsonInput(tools, index, 'result', MAX_KAR_ARTIFACT_BYTES);
  const dossierRaw = hasDossierParam
    ? parseJson(rawDossierParam, 'dossier', MAX_KAR_ARTIFACT_BYTES)
    : hasResultParam
      ? undefined
      : itemJsonInput(tools, index, 'dossier', MAX_KAR_ARTIFACT_BYTES);
  if ((resultRaw === undefined) === (dossierRaw === undefined)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'Provide exactly one of result or dossier.'
    );
  }
  const dossier = dossierInput(dossierRaw);
  const result =
    resultRaw === undefined
      ? undefined
      : materializeJsonObject(resultRaw, 'KAR result', MAX_KAR_ARTIFACT_BYTES);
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
  const mount = service.readAuthorizedMount(settings.mountId, caller);
  const trace = materializeJsonObject(
    traceInput(tools, index, MAX_KAR_ARTIFACT_BYTES),
    'Cortex trace',
    MAX_KAR_ARTIFACT_BYTES
  );
  const question = questionOf(
    trace,
    textInput(tools, index, 'question', MAX_TEXT_INPUT_BYTES)
  );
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
  if (!isPlainObject(answer)) return false;
  const evaluations = Object.hasOwn(answer, 'karEvaluations')
    ? answer.karEvaluations
    : undefined;
  if (Array.isArray(evaluations) && evaluations.length > 0) return true;
  const image = Object.hasOwn(answer, 'image') ? answer.image : undefined;
  return (
    isPlainObject(image) &&
    Object.hasOwn(image, 'knowledgeRoot') &&
    typeof image.knowledgeRoot === 'string' &&
    image.knowledgeRoot.length > 0
  );
}

function questionOf(answer: unknown, supplied: string): string {
  if (supplied !== '') return supplied;
  if (
    isPlainObject(answer) &&
    Object.hasOwn(answer, 'question') &&
    typeof answer.question === 'string'
  ) {
    return answer.question;
  }
  return '';
}

function requirePlan(plan: unknown): Record<string, unknown> {
  return materializeJsonObject(plan, 'KAR plan', MAX_KAR_PLAN_BYTES);
}

function materializeJsonObject(
  value: unknown,
  label: string,
  maxBytes: number
): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  const state = { bytes: 0 };
  const active = new Set<object>();
  return cloneJsonObject(value, label, maxBytes, 0, active, state);
}

function addJsonBytes(
  state: { bytes: number },
  delta: number,
  label: string,
  maxBytes: number
): void {
  state.bytes += delta;
  if (state.bytes > maxBytes) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
}

function cloneJsonObject(
  value: Record<string, unknown>,
  label: string,
  maxBytes: number,
  depth: number,
  active: Set<object>,
  state: { bytes: number }
): Record<string, unknown> {
  if (depth > MAX_JSON_DEPTH) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} exceeds maximum nesting depth of ${MAX_JSON_DEPTH}.`
    );
  }
  if (active.has(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  active.add(value);
  try {
    addJsonBytes(state, 2, label, maxBytes);
    const copy: Record<string, unknown> = {};
    const keys = Reflect.ownKeys(value);
    if (keys.length > Math.floor(maxBytes / 4)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} exceeds ${maxBytes} UTF-8 bytes.`
      );
    }
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      if (typeof key !== 'string') {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must be a JSON object.`
        );
      }
      if (key === '__proto__') {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} contains a forbidden property name.`
        );
      }
      const desc = Object.getOwnPropertyDescriptor(value, key);
      if (
        !desc ||
        !desc.enumerable ||
        desc.get !== undefined ||
        desc.set !== undefined ||
        desc.value === undefined
      ) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} must be a JSON object.`
        );
      }
      if (index > 0) addJsonBytes(state, 1, label, maxBytes);
      if (state.bytes + key.length + 3 > maxBytes) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} exceeds ${maxBytes} UTF-8 bytes.`
        );
      }
      if (!isWellFormedUtf16(key)) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} contains invalid UTF-16 surrogate code units.`
        );
      }
      const rawKeyBytes = Buffer.byteLength(key, 'utf8');
      if (state.bytes + rawKeyBytes + 3 > maxBytes) {
        throw new KnoloPluginError(
          'QUERY_INVALID',
          `${label} exceeds ${maxBytes} UTF-8 bytes.`
        );
      }
      addJsonBytes(
        state,
        Buffer.byteLength(JSON.stringify(key), 'utf8') + 1,
        label,
        maxBytes
      );
      const cloned = cloneJsonValue(
        desc.value,
        label,
        maxBytes,
        depth + 1,
        active,
        state
      );
      Object.defineProperty(copy, key, {
        value: cloned,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  } finally {
    active.delete(value);
  }
}

function cloneJsonValue(
  value: unknown,
  label: string,
  maxBytes: number,
  depth: number,
  active: Set<object>,
  state: { bytes: number }
): unknown {
  if (value === null) {
    addJsonBytes(state, 4, label, maxBytes);
    return null;
  }
  if (typeof value === 'boolean') {
    addJsonBytes(state, value ? 4 : 5, label, maxBytes);
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    const normalized = Object.is(value, -0) ? 0 : value;
    addJsonBytes(
      state,
      Buffer.byteLength(JSON.stringify(normalized), 'utf8'),
      label,
      maxBytes
    );
    return normalized;
  }
  if (typeof value === 'string') {
    if (state.bytes + value.length + 2 > maxBytes) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} exceeds ${maxBytes} UTF-8 bytes.`
      );
    }
    if (!isWellFormedUtf16(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} contains invalid UTF-16 surrogate code units.`
      );
    }
    const rawBytes = Buffer.byteLength(value, 'utf8');
    if (state.bytes + rawBytes + 2 > maxBytes) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} exceeds ${maxBytes} UTF-8 bytes.`
      );
    }
    addJsonBytes(
      state,
      Buffer.byteLength(JSON.stringify(value), 'utf8'),
      label,
      maxBytes
    );
    return value;
  }
  if (utilTypes.isProxy(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      `${label} must be a JSON object.`
    );
  }
  if (Array.isArray(value)) {
    if (depth > MAX_JSON_DEPTH) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} exceeds maximum nesting depth of ${MAX_JSON_DEPTH}.`
      );
    }
    if (active.has(value)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    if (value.length > Math.floor(maxBytes / 2)) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} exceeds ${maxBytes} UTF-8 bytes.`
      );
    }
    if (
      Object.getPrototypeOf(value) !== Array.prototype ||
      Reflect.ownKeys(value).length !== value.length + 1
    ) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        `${label} must be a JSON object.`
      );
    }
    active.add(value);
    try {
      addJsonBytes(state, 2, label, maxBytes);
      const out: unknown[] = new Array(value.length);
      for (let i = 0; i < value.length; i += 1) {
        const desc = Object.getOwnPropertyDescriptor(value, i);
        if (
          !desc ||
          !desc.enumerable ||
          desc.get !== undefined ||
          desc.set !== undefined ||
          desc.value === undefined
        ) {
          throw new KnoloPluginError(
            'QUERY_INVALID',
            `${label} must be a JSON object.`
          );
        }
        if (i > 0) addJsonBytes(state, 1, label, maxBytes);
        out[i] = cloneJsonValue(
          desc.value,
          label,
          maxBytes,
          depth + 1,
          active,
          state
        );
      }
      return out;
    } finally {
      active.delete(value);
    }
  }
  if (isPlainObject(value)) {
    return cloneJsonObject(value, label, maxBytes, depth, active, state);
  }
  throw new KnoloPluginError(
    'QUERY_INVALID',
    `${label} must be a JSON object.`
  );
}

function dossierInput(value: unknown): KarDossierInput | undefined {
  if (value === undefined) return undefined;
  const sanitized = materializeJsonObject(
    value,
    'KAR dossier',
    MAX_KAR_ARTIFACT_BYTES
  );
  if (
    !Object.hasOwn(sanitized, 'manifest') ||
    !Object.hasOwn(sanitized, 'certificate') ||
    !isPlainObject(sanitized.manifest) ||
    !isPlainObject(sanitized.certificate)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR dossier must be a JSON object with manifest and certificate.'
    );
  }
  const evaluation = Object.hasOwn(sanitized, 'evaluation')
    ? sanitized.evaluation
    : undefined;
  if (
    evaluation !== undefined &&
    evaluation !== null &&
    !isPlainObject(evaluation)
  ) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'KAR dossier evaluation must be a JSON object.'
    );
  }
  const evidence = Object.hasOwn(sanitized, 'evidenceMarkdown')
    ? sanitized.evidenceMarkdown
    : undefined;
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
    manifest: sanitized.manifest,
    certificate: sanitized.certificate,
    ...(evaluation === undefined || evaluation === null ? {} : { evaluation }),
    ...(typeof evidence === 'string' ? { evidenceMarkdown: evidence } : {}),
  };
}

function traceInput(
  tools: IExecuteFunctions,
  index: number,
  maxBytes: number
): unknown {
  const trace = jsonInput(tools, index, 'trace', maxBytes);
  if (trace !== undefined) return trace;
  return itemJsonInput(tools, index, 'answer', maxBytes);
}

function asKarQuery(error: unknown): unknown {
  if (error instanceof karApi.KarError) {
    return new KnoloPluginError('QUERY_INVALID', error.message);
  }
  return error;
}

function requiredText(
  tools: IExecuteFunctions,
  index: number,
  name: string,
  maxBytes: number
): string {
  const value = textInput(tools, index, name, maxBytes);
  if (value === '') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is required.`);
  }
  return value;
}

function textInput(
  tools: IExecuteFunctions,
  index: number,
  name: string,
  maxBytes: number
): string {
  const raw = tools.getNodeParameter(name, index);
  if (raw !== undefined && raw !== null) {
    if (typeof raw !== 'string') {
      throw new KnoloPluginError('QUERY_INVALID', `${name} must be a string.`);
    }
    assertTextSize(raw, name, maxBytes);
    const trimmed = raw.trim();
    if (trimmed !== '') return trimmed;
  }
  const value = itemValue(tools, index, name);
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} must be a string.`);
  }
  assertTextSize(value, name, maxBytes);
  return value.trim();
}

function isWellFormedUtf16(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (index + 1 >= value.length) return false;
      const next = value.charCodeAt(index + 1);
      if (next < 0xdc00 || next > 0xdfff) return false;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return false;
    }
  }
  return true;
}

function assertTextSize(
  value: string,
  name: string,
  maxBytes: number,
  code: 'QUERY_INVALID' | 'IMAGE_INVALID' = 'QUERY_INVALID'
): void {
  if (value.length > maxBytes || Buffer.byteLength(value, 'utf8') > maxBytes) {
    throw new KnoloPluginError(
      code,
      `${name} exceeds ${maxBytes} UTF-8 bytes.`
    );
  }
  if (!isWellFormedUtf16(value)) {
    throw new KnoloPluginError(
      code,
      `${name} contains invalid UTF-16 surrogate code units.`
    );
  }
}

function jsonInput(
  tools: IExecuteFunctions,
  index: number,
  name: string,
  maxBytes: number
): unknown {
  const raw = tools.getNodeParameter(name, index);
  if (isProvided(raw, name, maxBytes)) return parseJson(raw, name, maxBytes);
  return itemJsonInput(tools, index, name, maxBytes);
}

function itemJsonInput(
  tools: IExecuteFunctions,
  index: number,
  name: string,
  maxBytes: number
): unknown {
  const value = itemValue(tools, index, name);
  if (value === undefined || !isProvided(value, name, maxBytes)) {
    return undefined;
  }
  return parseJson(value, name, maxBytes);
}

function itemValue(
  tools: IExecuteFunctions,
  index: number,
  name: string
): unknown {
  const json = tools.getInputData()[index]?.json;
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return undefined;
  }
  if (!Object.hasOwn(json, name)) return undefined;
  return json[name];
}

function isProvided(value: unknown, name: string, maxBytes: number): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') {
    assertTextSize(value, name, maxBytes);
    return value.trim() !== '';
  }
  return true;
}

function parseJson(value: unknown, name: string, maxBytes: number): unknown {
  if (typeof value !== 'string') return value;
  assertTextSize(value, name, maxBytes);
  try {
    return JSON.parse(value) as unknown;
  } catch {
    throw new KnoloPluginError('QUERY_INVALID', `${name} must be JSON.`);
  }
}

function hasExoticBrand(value: object): boolean {
  if (ERROR_IS_ERROR !== undefined) {
    try {
      if (ERROR_IS_ERROR(value)) return true;
    } catch {
      return true;
    }
  }
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (REGEXP_SOURCE_GET !== undefined) {
    try {
      REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (MAP_SIZE_GET !== undefined) {
    try {
      MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (SET_SIZE_GET !== undefined) {
    try {
      SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET !== undefined) {
    try {
      SHARED_ARRAY_BUFFER_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (DATA_VIEW_BYTE_LENGTH_GET !== undefined) {
    try {
      DATA_VIEW_BYTE_LENGTH_GET.call(value);
      return true;
    } catch {}
  }
  if (TYPED_ARRAY_TAG_GET !== undefined) {
    try {
      if (TYPED_ARRAY_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    PROMISE_THEN.call(value, NOOP, NOOP);
    return true;
  } catch {}
  try {
    WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (WEAK_REF_DEREF !== undefined) {
    try {
      WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (FINALIZATION_REGISTRY_UNREGISTER !== undefined) {
    try {
      FINALIZATION_REGISTRY_UNREGISTER.call(value, value);
      return true;
    } catch {}
  }
  try {
    BOXED_BOOLEAN_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_NUMBER_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_STRING_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_BIGINT_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    BOXED_SYMBOL_VALUE_OF.call(value);
    return true;
  } catch {}
  try {
    if (HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }
  let proto: unknown;
  try {
    if (utilTypes.isProxy(value) || ARRAY_IS_ARRAY(value)) {
      return false;
    }
    proto = OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) {
    return false;
  }
  return !hasExoticBrand(value);
}

function sanitizeOperationLabel(value: unknown): string {
  if (typeof value !== 'string') return typeof value;
  let head =
    value.length > MAX_OPERATION_ECHO_CHARS
      ? value.slice(0, MAX_OPERATION_ECHO_CHARS)
      : value;
  if (head.length > 0) {
    const last = head.charCodeAt(head.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) {
      head = head.slice(0, -1);
    }
  }
  const clean = head.replace(/[\u0000-\u001f\u007f]/gu, ' ');
  return value.length > MAX_OPERATION_ECHO_CHARS ? `${clean}...` : clean;
}

function parseSearchLimit(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') {
    if (value.length > MAX_LIMIT_STRING_CHARS) {
      throw new KnoloPluginError(
        'QUERY_INVALID',
        'limit must be a non-negative integer.'
      );
    }
    if (value.trim() === '') return undefined;
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'limit must be a non-negative integer.'
    );
  }
  return value === 0 ? undefined : value;
}

function assertAbsoluteConfigPath(name: string, value: string): string {
  if (
    CONTROL_CHAR_PATTERN.test(value) ||
    !path.isAbsolute(value) ||
    (process.platform === 'win32' && !/^[A-Za-z]:[\\/]/u.test(value))
  ) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${name} must be an absolute path.`
    );
  }
  return value;
}

function sourceRootList(value: string): string[] {
  return value
    .split(/\r\n|\r|\n/u)
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function required(
  tools: IExecuteFunctions,
  name: string,
  index: number,
  maxBytes = MAX_TEXT_INPUT_BYTES
): string {
  const value = tools.getNodeParameter(name, index);
  if (typeof value !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is required.`);
  }
  assertTextSize(value, name, maxBytes);
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new KnoloPluginError('QUERY_INVALID', `${name} is required.`);
  }
  return trimmed;
}

function optionalImageId(
  tools: IExecuteFunctions,
  index: number,
  fallback: string
): string {
  const value = tools.getNodeParameter('imageId', index);
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string') {
    throw new KnoloPluginError('QUERY_INVALID', 'imageId must be a string.');
  }
  assertTextSize(value, 'imageId', MAX_IMAGE_ID_BYTES);
  if (CONTROL_CHAR_PATTERN.test(value)) {
    throw new KnoloPluginError(
      'QUERY_INVALID',
      'imageId must not contain control characters.'
    );
  }
  const trimmed = value.trim();
  return trimmed === '' ? fallback : trimmed;
}

function requiredConfig(
  tools: IExecuteFunctions,
  name: string,
  maxBytes = MAX_TEXT_INPUT_BYTES
): string {
  const value = tools.getNodeParameter(name, 0);
  if (typeof value !== 'string') {
    throw new KnoloPluginError('IMAGE_INVALID', `${name} is required.`);
  }
  assertTextSize(value, name, maxBytes, 'IMAGE_INVALID');
  if (CONTROL_CHAR_PATTERN.test(value)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${name} must not contain control characters.`
    );
  }
  const trimmed = value.trim();
  if (trimmed === '') {
    throw new KnoloPluginError('IMAGE_INVALID', `${name} is required.`);
  }
  return trimmed;
}

function optionalConfig(
  tools: IExecuteFunctions,
  name: string,
  maxBytes = MAX_TEXT_INPUT_BYTES,
  options?: { allowNewlines?: boolean }
): string {
  const value = tools.getNodeParameter(name, 0);
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw new KnoloPluginError('IMAGE_INVALID', `${name} must be a string.`);
  }
  assertTextSize(value, name, maxBytes, 'IMAGE_INVALID');
  const controlPattern = options?.allowNewlines
    ? NON_NEWLINE_CONTROL_CHAR_PATTERN
    : CONTROL_CHAR_PATTERN;
  if (controlPattern.test(value)) {
    throw new KnoloPluginError(
      'IMAGE_INVALID',
      `${name} must not contain control characters.`
    );
  }
  return value.trim();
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
  if (error instanceof KnoloPluginError)
    return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  try {
    return String(error);
  } catch {
    return 'Unknown error';
  }
}

/** True when this Node can require() an ES module without a flag. */
export function canRequireKnoloModules(
  version: string = process.versions.node
): boolean {
  if (typeof version !== 'string') return false;
  const match = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/u.exec(version);
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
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

function packageEntry(packageName: string, subpath = '.'): string {
  const manifestPath = findManifest(packageName);
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const key = subpath === '.' ? '.' : `./${subpath.replace(/^\.\//u, '')}`;
  const exportsMap =
    isPlainObject(manifest) &&
    Object.hasOwn(manifest, 'exports') &&
    isPlainObject(manifest.exports)
      ? manifest.exports
      : undefined;
  const exported =
    exportsMap && Object.hasOwn(exportsMap, key) ? exportsMap[key] : undefined;
  const relative =
    typeof exported === 'string'
      ? exported
      : isPlainObject(exported) &&
          Object.hasOwn(exported, 'import') &&
          typeof exported.import === 'string'
        ? exported.import
        : '';
  if (relative.length === 0) {
    throw new Error(`${packageName} has no import entry for ${key}.`);
  }
  const root = path.dirname(manifestPath);
  const entry = path.resolve(root, relative);
  const rel = path.relative(root, entry);
  if (
    rel === '' ||
    rel === '..' ||
    rel.startsWith(`..${path.sep}`) ||
    path.isAbsolute(rel)
  ) {
    throw new Error(`${packageName} import entry escapes the package.`);
  }
  return entry;
}

function findManifest(packageName: string): string {
  const segments = packageName.split('/');
  let dir = __dirname;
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
