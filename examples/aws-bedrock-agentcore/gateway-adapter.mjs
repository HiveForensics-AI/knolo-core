// Pure-JS validation and tool-result envelope adapter for AWS Bedrock AgentCore
// hosting @knolo/mcp@0.2.7 over stdio. Zero AWS SDK/network dependencies.
import path from 'node:path';
import { types } from 'node:util';

export const PINNED_MCP_PACKAGE = '@knolo/mcp@0.2.7';
export const RECEIPT_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';
export const DEFAULT_ALLOWED_TOOLS = Object.freeze([
  'knolo_get',
  'knolo_search',
  'knolo_status',
  'knolo_verify',
]);

const HAS_OWN = Function.prototype.call.bind(Object.prototype.hasOwnProperty);
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const FINALIZATION_SENTINEL = {};
const MAX_ARRAY_ITEMS = 64;
const RECEIPT_ID_RE = /^qr_[a-f0-9]{24}$/;
const STATE_ROOT_RE = /^sha256-[a-f0-9]{64}$/;

function hasExoticBrand(value) {
  if (types.isNativeError(value) || types.isPromise(value)) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // Not a WeakRef.
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [FINALIZATION_SENTINEL]);
      return true;
    } catch {
      // Not a FinalizationRegistry.
    }
  }
  return false;
}

function isPlainRecord(value) {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    if (value instanceof Error) return false;
    if (hasExoticBrand(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (HAS_OWN(value, Symbol.toStringTag)) return false;
    return OBJ_TO_STRING.call(value) === '[object Object]';
  } catch {
    return false;
  }
}

function rejectOwnProto(value, seen = new Set()) {
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) {
    throw new TypeError('Input contains a circular reference.');
  }
  seen.add(value);
  let hasProto = false;
  let keys;
  try {
    hasProto = HAS_OWN(value, '__proto__');
    if (!hasProto) keys = Object.keys(value);
  } catch {
    seen.delete(value);
    throw new TypeError('Input cannot be safely inspected.');
  }
  if (hasProto) {
    seen.delete(value);
    throw new TypeError('Input must not contain own __proto__ keys.');
  }
  for (const key of keys) {
    let child;
    try {
      child = value[key];
    } catch {
      seen.delete(value);
      throw new TypeError('Input property getter threw during inspection.');
    }
    rejectOwnProto(child, seen);
  }
  seen.delete(value);
}

function readOwn(obj, key) {
  try {
    return HAS_OWN(obj, key) ? obj[key] : undefined;
  } catch {
    throw new TypeError(`Cannot safely read property ${key}.`);
  }
}

function readDenseStringArray(value, label) {
  let isArr = false;
  let len;
  try {
    isArr = ARRAY_IS_ARRAY(value);
    if (isArr) len = value.length;
  } catch {
    throw new TypeError(`${label} must be a readable array.`);
  }
  if (
    !isArr ||
    typeof len !== 'number' ||
    Object.is(len, -0) ||
    !Number.isSafeInteger(len) ||
    len < 1 ||
    len > MAX_ARRAY_ITEMS
  ) {
    throw new TypeError(`${label} must be a non-empty bounded dense array.`);
  }
  const out = [];
  for (let i = 0; i < len; i += 1) {
    let present = false;
    let item;
    try {
      present = HAS_OWN(value, i);
      if (present) item = value[i];
    } catch {
      throw new TypeError(`${label}[${i}] cannot be safely read.`);
    }
    if (!present || typeof item !== 'string' || !item || item.includes('\0')) {
      throw new TypeError(
        `${label}[${i}] must be a non-empty string without NUL bytes.`
      );
    }
    out.push(item);
  }
  return out;
}

function isAbsoluteConfigPath(candidate) {
  return path.posix.isAbsolute(candidate) || path.win32.isAbsolute(candidate);
}

export function validateAgentCoreTargetConfig(config) {
  if (!isPlainRecord(config)) {
    throw new TypeError('AgentCore target config must be a plain object.');
  }
  rejectOwnProto(config);

  const targetName = readOwn(config, 'targetName');
  if (
    typeof targetName !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(targetName)
  ) {
    throw new TypeError('targetName must be a lowercase slug.');
  }
  if (readOwn(config, 'transport') !== 'stdio') {
    throw new TypeError('transport must be "stdio".');
  }

  const mcpServer = readOwn(config, 'mcpServer');
  if (!isPlainRecord(mcpServer)) {
    throw new TypeError('mcpServer must be a plain object.');
  }
  const command = readOwn(mcpServer, 'command');
  if (command !== 'npx') {
    throw new TypeError('mcpServer.command must be "npx".');
  }
  const args = readDenseStringArray(
    readOwn(mcpServer, 'args'),
    'mcpServer.args'
  );
  if (args.length !== 4 || args[0] !== '-y' || args[1] !== PINNED_MCP_PACKAGE) {
    throw new TypeError(
      `mcpServer.args must pin ${PINNED_MCP_PACKAGE} with --config <absolute-path>.`
    );
  }
  if (args[2] !== '--config' || !isAbsoluteConfigPath(args[3])) {
    throw new TypeError(
      'mcpServer.args --config value must be an absolute path.'
    );
  }

  const allowedTools = readDenseStringArray(
    readOwn(config, 'allowedTools'),
    'allowedTools'
  );
  const sortedTools = [...allowedTools].sort();
  if (
    sortedTools.length !== DEFAULT_ALLOWED_TOOLS.length ||
    sortedTools.some((name, idx) => name !== DEFAULT_ALLOWED_TOOLS[idx])
  ) {
    throw new TypeError(
      'allowedTools must match the four default Knolo MCP tools.'
    );
  }

  const env = readOwn(mcpServer, 'env');
  if (env !== undefined) {
    throw new TypeError('mcpServer must not embed credentials or env secrets.');
  }

  return {
    targetName,
    transport: 'stdio',
    command,
    args,
    configPath: args[3],
    allowedTools: sortedTools,
  };
}

export function buildAgentCoreToolResult(toolUseId, toolName, payload) {
  if (
    typeof toolUseId !== 'string' ||
    !toolUseId.trim() ||
    toolUseId.includes('\0')
  ) {
    throw new TypeError('toolUseId must be a non-empty string.');
  }
  if (!DEFAULT_ALLOWED_TOOLS.includes(toolName)) {
    throw new TypeError(
      'toolName must be one of the four default Knolo tools.'
    );
  }
  if (!isPlainRecord(payload)) {
    throw new TypeError('payload must be a plain object.');
  }
  rejectOwnProto(payload);

  const provenance = {
    disclaimer: RECEIPT_DISCLAIMER,
  };

  if (toolName === 'knolo_search') {
    const receipts = readOwn(payload, 'receipts');
    let firstReceipt;
    try {
      if (
        ARRAY_IS_ARRAY(receipts) &&
        receipts.length > 0 &&
        HAS_OWN(receipts, 0)
      ) {
        firstReceipt = receipts[0];
      }
    } catch {
      throw new TypeError('knolo_search payload.receipts cannot be read.');
    }
    if (!isPlainRecord(firstReceipt)) {
      throw new TypeError(
        'knolo_search payload must include a receipt object.'
      );
    }
    const receiptId = readOwn(firstReceipt, 'receiptId');
    const stateRoot = readOwn(firstReceipt, 'stateRoot');
    if (typeof receiptId !== 'string' || !RECEIPT_ID_RE.test(receiptId)) {
      throw new TypeError('knolo_search receiptId must match qr_<24-hex>.');
    }
    if (typeof stateRoot !== 'string' || !STATE_ROOT_RE.test(stateRoot)) {
      throw new TypeError('knolo_search stateRoot must be a sha256 digest.');
    }
    provenance.receiptId = receiptId;
    provenance.stateRoot = stateRoot;
  }

  return {
    toolResult: {
      toolUseId,
      status: 'success',
      content: [
        {
          json: {
            toolName,
            provenance,
            data: payload,
          },
        },
      ],
    },
  };
}
