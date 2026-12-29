import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { canonicalCbor, digestDomain } from '@knolo/core';
import {
  assignReflexBenchmarkSplitsV1,
  validateReflexBenchmarkDatasetEnvelopeV1,
} from '../packages/reflex/dist/index.js';

const USAGE =
  'Usage: node scripts/create-reflex-dataset-review-template.mjs [input.json] [output.json]';

const __KNOLO_ARRAY_IS_ARRAY = Array.isArray;
const __KNOLO_OBJ_GET_PROTO = Object.getPrototypeOf;
const __KNOLO_OBJ_TO_STRING = Object.prototype.toString;
const __KNOLO_HAS_OWN = Object.prototype.hasOwnProperty;
const __KNOLO_DATE_VALUE_OF = Date.prototype.valueOf;
const __KNOLO_MAP_SIZE_GET = Object.getOwnPropertyDescriptor(
  Map.prototype,
  'size'
)?.get;
const __KNOLO_SET_SIZE_GET = Object.getOwnPropertyDescriptor(
  Set.prototype,
  'size'
)?.get;
const __KNOLO_REGEXP_SOURCE_GET = Object.getOwnPropertyDescriptor(
  RegExp.prototype,
  'source'
)?.get;
const __KNOLO_AB_LEN_GET = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength'
)?.get;
const __KNOLO_DV_LEN_GET = Object.getOwnPropertyDescriptor(
  DataView.prototype,
  'byteLength'
)?.get;
const __KNOLO_TA_TAG_GET = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  Symbol.toStringTag
)?.get;
const __KNOLO_SAB_LEN_GET =
  typeof SharedArrayBuffer === 'function'
    ? Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength')
        ?.get
    : undefined;
const __KNOLO_PROMISE_THEN = Promise.prototype.then;
const __KNOLO_WEAK_MAP_HAS = WeakMap.prototype.has;
const __KNOLO_WEAK_SET_HAS = WeakSet.prototype.has;
const __KNOLO_WEAK_REF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const __KNOLO_FINAL_REG_UNREG =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const __KNOLO_BOOL_VAL = Boolean.prototype.valueOf;
const __KNOLO_NUM_VAL = Number.prototype.valueOf;
const __KNOLO_STR_VAL = String.prototype.valueOf;
const __KNOLO_BIGINT_VAL = BigInt.prototype.valueOf;
const __KNOLO_SYM_VAL = Symbol.prototype.valueOf;
const __KNOLO_ERR_IS_ERR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const __KNOLO_NOOP = () => {};

function __knoloHasExoticBrand(value) {
  if (__KNOLO_ERR_IS_ERR !== undefined) {
    try {
      if (__KNOLO_ERR_IS_ERR(value)) return true;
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
    __KNOLO_DATE_VALUE_OF.call(value);
    return true;
  } catch {}
  if (__KNOLO_REGEXP_SOURCE_GET !== undefined) {
    try {
      __KNOLO_REGEXP_SOURCE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_MAP_SIZE_GET !== undefined) {
    try {
      __KNOLO_MAP_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SET_SIZE_GET !== undefined) {
    try {
      __KNOLO_SET_SIZE_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_AB_LEN_GET !== undefined) {
    try {
      __KNOLO_AB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_SAB_LEN_GET !== undefined) {
    try {
      __KNOLO_SAB_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_DV_LEN_GET !== undefined) {
    try {
      __KNOLO_DV_LEN_GET.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_TA_TAG_GET !== undefined) {
    try {
      if (__KNOLO_TA_TAG_GET.call(value) !== undefined) return true;
    } catch {}
  }
  try {
    __KNOLO_PROMISE_THEN.call(value, __KNOLO_NOOP, __KNOLO_NOOP);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_MAP_HAS.call(value, value);
    return true;
  } catch {}
  try {
    __KNOLO_WEAK_SET_HAS.call(value, value);
    return true;
  } catch {}
  if (__KNOLO_WEAK_REF_DEREF !== undefined) {
    try {
      __KNOLO_WEAK_REF_DEREF.call(value);
      return true;
    } catch {}
  }
  if (__KNOLO_FINAL_REG_UNREG !== undefined) {
    try {
      __KNOLO_FINAL_REG_UNREG.call(value, value);
      return true;
    } catch {}
  }
  try {
    __KNOLO_BOOL_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_NUM_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_STR_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_BIGINT_VAL.call(value);
    return true;
  } catch {}
  try {
    __KNOLO_SYM_VAL.call(value);
    return true;
  } catch {}
  try {
    if (__KNOLO_HAS_OWN.call(value, Symbol.toStringTag)) return true;
    if (__KNOLO_OBJ_TO_STRING.call(value) !== '[object Object]') return true;
  } catch {
    return true;
  }
  return false;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  let proto;
  try {
    if (__KNOLO_ARRAY_IS_ARRAY(value)) return false;
    proto = __KNOLO_OBJ_GET_PROTO(value);
  } catch {
    return false;
  }
  if (proto !== Object.prototype && proto !== null) return false;
  return !__knoloHasExoticBrand(value);
}

export function resolveReviewTemplatePaths(argv = process.argv.slice(2)) {
  if (
    argv.length > 2 ||
    argv.some((arg) => typeof arg !== 'string' || !arg || arg.startsWith('-'))
  ) {
    throw new Error(USAGE);
  }
  return {
    inputPath: argv[0] ?? path.join(os.tmpdir(), 'knolo-clinc-oos-500.json'),
    outputPath:
      argv[1] ?? path.join(os.tmpdir(), 'knolo-reflex-dataset-review.json'),
  };
}

async function main() {
  const { inputPath, outputPath } = resolveReviewTemplatePaths(
    process.argv.slice(2)
  );
  const dataset = JSON.parse(await fs.readFile(inputPath, 'utf8'));
  if (!isPlainObject(dataset)) {
    throw new Error('Dataset file must contain a JSON object.');
  }
  validateReflexBenchmarkDatasetEnvelopeV1(dataset);
  const plan = assignReflexBenchmarkSplitsV1(dataset.tasks);
  const review = {
    schema: 'knolo.reflex.benchmark-review/v1',
    sourceDataset: {
      taskDigest: plan.taskDigest,
      splitDigest: plan.splitDigest,
      taskType: Object.hasOwn(dataset, 'taskType')
        ? (dataset.taskType ?? 'support-response')
        : 'support-response',
      source: Object.hasOwn(dataset, 'source')
        ? (dataset.source ?? null)
        : null,
    },
    reviewer: null,
    tasks: plan.tasks.map((task) => ({
      id: task.id,
      taskDigest: digestDomain(
        'reflex-benchmark-review-task',
        canonicalCbor({ id: task.id, family: task.family, query: task.query })
      ),
      proposedExpectedIntent: task.expectedIntent ?? null,
      approvedExpectedIntent: null,
      policyDecision: null,
      approved: false,
      notes: '',
    })),
  };
  await fs.writeFile(outputPath, `${JSON.stringify(review, null, 2)}\n`);
  console.log(
    `Created ${plan.tasks.length}-task review template at ${outputPath}`
  );
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
