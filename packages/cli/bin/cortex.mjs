/**
 * knolo cortex
 *
 * Bounded evidence retrieval. The CLI does not call a model and does not
 * take an API key. Verification recomputes roots. It does not mean the
 * answer is true.
 */
import { lstatSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { types } from 'node:util';
import { loadCoreModule } from './load-core.mjs';
import {
  KAR_CLI_MAX_IMAGE_BYTES,
  KAR_CLI_MAX_TEXT_BYTES,
  readBounded,
  readBoundedJson,
  resolveUserPath,
} from './kar-limits.mjs';

const USAGE = `Usage:
  knolo cortex find <image> --question "..." [--top-k 100] [--policy policy.json] --out candidates.json
  knolo cortex ask <image> --question "..." [--graph file] [--plan plan.json] [--mode find_relevant] [--policy policy.json] [--created-at text] --out answer.cortex.json
  knolo cortex explain <answer.cortex.json>
  knolo cortex verify --image <image> --answer answer.cortex.json [--graph file] [--question "..."]

The CLI does not load a model. Hosts inject a model through createCortexSession.
Verification checks the trace against the image. It does not mean the answer is true.
SATISFIED on a KAR reference means evidence requirements were met. It does not mean a claim is proven.`;

const SUBCOMMAND_FLAGS = new Map([
  ['find', new Set(['--question', '--top-k', '--policy', '--out'])],
  ['ask', new Set(['--question', '--graph', '--plan', '--mode', '--policy', '--created-at', '--out'])],
  ['explain', new Set(['--answer'])],
  ['verify', new Set(['--image', '--answer', '--graph', '--question'])],
]);

export async function runCortexCli(args) {
  const sub = args[0];
  const allowed = SUBCOMMAND_FLAGS.get(sub);
  if (!allowed) throw new Error(`Unknown cortex command.\n${USAGE}`);
  const flags = parseFlags(args.slice(1), sub, allowed);
  if (sub === 'find') return writeTrace(await runAsk(flags, 'find_relevant'));
  if (sub === 'ask') return writeTrace(await runAsk(flags, undefined));
  if (sub === 'explain') return explain(flags);
  return verify(flags);
}

async function runAsk(flags, forcedMode) {
  const imagePath = flags._[0];
  if (!imagePath) throw new Error(USAGE);
  if (flags._.length > 1) throw new Error(`Unexpected argument "${flags._[1]}".\n${USAGE}`);
  const question = required(flags, 'question');
  const api = await loadCortex();
  const policy = flags.policy ? { ...assertJsonObject(readBoundedJson(flags.policy), 'Cortex policy file') } : {};
  if (flags['top-k'] !== undefined) {
    const rawTopK = flags['top-k'];
    const topK = /^[1-9]\d*$/.test(rawTopK) ? Number(rawTopK) : Number.NaN;
    if (!Number.isSafeInteger(topK) || topK < 1) {
      throw new Error('--top-k must be a positive integer.');
    }
    policy.maxCandidatesPerRound = topK;
  }
  const session = await api.createCortexSession({
    image: new Uint8Array(readBounded(imagePath, KAR_CLI_MAX_IMAGE_BYTES)),
    ...(flags.graph ? { graph: readBoundedJson(flags.graph) } : {}),
    ...(flags.plan ? { plan: readBoundedJson(flags.plan) } : {}),
    policy,
  });
  const mode = forcedMode ?? flags.mode ?? 'evidence_answer';
  const trace = await api.askCortex(session, {
    question,
    mode,
    ...(flags['created-at'] ? { createdAt: flags['created-at'] } : {}),
  });
  return { flags, trace };
}

async function writeTrace(result) {
  const json = `${JSON.stringify(result.trace, null, 2)}\n`;
  if (result.flags.out) {
    const out = resolveUserPath(result.flags.out);
    // Windows can follow a dangling file symlink even with 'wx'. Inspect the
    // directory entry itself, then keep exclusive creation for competing writers.
    if (lstatSync(out, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Refusing to overwrite ${out}`);
    }
    try {
      writeFileSync(out, json, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error && typeof error === 'object' && error.code === 'EEXIST') {
        throw new Error(`Refusing to overwrite ${out}`);
      }
      throw error;
    }
    console.log(`${result.trace.answer.status} ${result.trace.receipt.traceRoot}`);
    return;
  }
  console.log(json);
}

async function explain(flags) {
  if (flags._.length > 1) throw new Error(`Unexpected argument "${flags._[1]}".\n${USAGE}`);
  if (flags._.length > 0 && flags.answer) {
    throw new Error(`Cannot combine positional answer path with --answer.\n${USAGE}`);
  }
  const file = flags._[0] ?? flags.answer;
  if (!file) throw new Error(USAGE);
  const api = await loadCortex();
  const trace = assertJsonObject(readBoundedJson(file), 'Cortex answer file');
  console.log(`${JSON.stringify(api.explainCortexAnswer(trace), null, 2)}\n`);
}

async function verify(flags) {
  if (flags._.length > 0) throw new Error(`Unexpected argument "${flags._[0]}".\n${USAGE}`);
  const api = await loadCortex();
  const answer = required(flags, 'answer');
  const image = required(flags, 'image');
  const trace = assertJsonObject(readBoundedJson(answer, KAR_CLI_MAX_TEXT_BYTES), 'Cortex answer file');
  let rawTraceQuestion;
  try {
    rawTraceQuestion = REFLECT_APPLY(HAS_OWN, trace, ['question'])
      ? trace.question
      : undefined;
  } catch {
    throw new Error('Cortex answer file question could not be read.');
  }
  if (
    flags.question === undefined &&
    rawTraceQuestion !== undefined &&
    typeof rawTraceQuestion !== 'string'
  ) {
    throw new Error('Cortex answer file question must be a string.');
  }
  const verified = await api.verifyCortexAnswer({
    image: new Uint8Array(readBounded(image, KAR_CLI_MAX_IMAGE_BYTES)),
    question: flags.question ?? rawTraceQuestion,
    result: trace,
    ...(flags.graph ? { graph: readBoundedJson(flags.graph) } : {}),
  });
  if (!verified.ok) throw new Error(`${verified.code}: ${verified.message}`);
  console.log(`ok ${verified.traceRoot}`);
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const OBJ_TO_STRING = Object.prototype.toString;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_REGISTRY_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const PROBE_OBJ = {};

function hasExoticBrand(value) {
  try {
    if (
      types.isNativeError(value) ||
      types.isPromise(value) ||
      types.isDate(value) ||
      types.isRegExp(value) ||
      types.isMap(value) ||
      types.isSet(value) ||
      types.isWeakMap(value) ||
      types.isWeakSet(value) ||
      types.isAnyArrayBuffer(value) ||
      types.isArrayBufferView(value) ||
      types.isBoxedPrimitive(value) ||
      types.isArgumentsObject(value) ||
      types.isModuleNamespaceObject(value) ||
      types.isGeneratorObject(value) ||
      types.isExternal(value)
    ) {
      return true;
    }
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return true;
    }
  } catch {
    return true;
  }
  if (WEAK_REF_DEREF) {
    try {
      REFLECT_APPLY(WEAK_REF_DEREF, value, []);
      return true;
    } catch {
      /* not WeakRef */
    }
  }
  if (FINALIZATION_REGISTRY_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_REGISTRY_UNREGISTER, value, [PROBE_OBJ]);
      return true;
    } catch {
      /* not FinalizationRegistry */
    }
  }
  return false;
}

export function hasOwnProtoKey(root) {
  const stack = [root];
  const seen = new Set();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (REFLECT_APPLY(HAS_OWN, current, ['__proto__'])) return true;
      if (ARRAY_IS_ARRAY(current)) {
        const len = current.length;
        if (
          typeof len !== 'number' ||
          !Number.isSafeInteger(len) ||
          len < 0 ||
          Object.is(len, -0)
        ) {
          return true;
        }
      }
      for (const key of Object.keys(current)) {
        if (key === '__proto__') return true;
        stack.push(current[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

function assertJsonObject(value, label) {
  let validPlain = false;
  try {
    if (value && typeof value === 'object' && !ARRAY_IS_ARRAY(value)) {
      const proto = OBJ_GET_PROTO(value);
      validPlain =
        (proto === Object.prototype || proto === null) &&
        !hasExoticBrand(value);
    }
  } catch {
    throw new Error(`${label} must contain a JSON object.`);
  }
  if (!validPlain) {
    throw new Error(`${label} must contain a JSON object.`);
  }
  if (hasOwnProtoKey(value)) {
    throw new Error(`${label} must not contain an own __proto__ key.`);
  }
  return value;
}

async function loadCortex() {
  try {
    return await loadCoreModule(
      [
        path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../core/dist/cortex/index.js'),
        '@knolo/core/cortex',
      ],
      (loaded) => Boolean(loaded?.createCortexSession && loaded?.askCortex && loaded?.verifyCortexAnswer)
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not load @knolo/core/cortex. Build packages/core first. (${detail})`);
  }
}

function required(flags, name) {
  if (!flags[name]) throw new Error(`Missing --${name}.\n${USAGE}`);
  return flags[name];
}

const VALUE_FLAGS = new Set([
  '--question',
  '--graph',
  '--plan',
  '--mode',
  '--policy',
  '--out',
  '--top-k',
  '--created-at',
  '--image',
  '--answer',
]);

function parseFlags(args, sub, allowedFlags) {
  const flags = Object.assign(Object.create(null), { _: [] });
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (VALUE_FLAGS.has(arg)) {
      if (!allowedFlags.has(arg)) {
        throw new Error(`Unknown flag ${arg} for cortex ${sub}.\n${USAGE}`);
      }
      const value = args[++i];
      if (!value || !value.trim() || value.startsWith('--')) throw new Error(`Missing value for ${arg}.\n${USAGE}`);
      const key = arg.slice(2);
      if (Object.hasOwn(flags, key)) throw new Error(`Duplicate flag ${arg}.\n${USAGE}`);
      flags[key] = value;
    } else if (arg.startsWith('-')) throw new Error(`Unknown flag ${arg}.\n${USAGE}`);
    else flags._.push(arg);
  }
  return flags;
}
