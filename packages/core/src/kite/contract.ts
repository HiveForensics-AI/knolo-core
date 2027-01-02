import { hasBuiltInSlot } from '../utils/builtin_slots.js';
import { KiteError } from './errors.js';
import {
  KITE_BOUNDS,
  KITE_CONDITION_KINDS,
  KITE_CONTRACT_FORMAT,
  type KiteBounds,
  type KiteConditionKind,
  type KiteContract,
  type KiteObligation,
} from './types.js';

const ID = /^[a-z][a-z0-9-]{0,63}$/;
const TERM = /^[A-Za-z0-9]+(?:[ -][A-Za-z0-9]+)*$/;
const MAX_OBLIGATIONS = 100_000;

const TO_STRING = Object.prototype.toString;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const OBJ_KEYS = Object.keys;
const ARRAY_IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAK_SET_ADD = WeakSet.prototype.add;
const WEAK_SET_HAS = WeakSet.prototype.has;

const IS_GENERATOR_OBJECT: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isGeneratorObject?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn =
      host.process?.getBuiltinModule?.('node:util/types')?.isGeneratorObject;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const IS_PROXY: ((value: unknown) => boolean) | undefined = (() => {
  try {
    const host = globalThis as {
      process?: {
        getBuiltinModule?: (
          id: string
        ) => { isProxy?: (value: unknown) => boolean } | undefined;
      };
    };
    const fn = host.process?.getBuiltinModule?.('node:util/types')?.isProxy;
    return typeof fn === 'function' ? fn : undefined;
  } catch {
    return undefined;
  }
})();

const DOM_EXCEPTION_GETTER: (() => unknown) | undefined = (() => {
  try {
    if (typeof DOMException !== 'function' || !DOMException.prototype) {
      return undefined;
    }
    const nullSample = Object.setPrototypeOf(new DOMException(''), null);
    const objSample = Object.setPrototypeOf(
      new DOMException(''),
      Object.prototype
    );
    for (const prop of ['name', 'message', 'code'] as const) {
      const getter = Object.getOwnPropertyDescriptor(
        DOMException.prototype,
        prop
      )?.get;
      if (typeof getter !== 'function') continue;
      let throwsOnPlain = false;
      try {
        REFLECT_APPLY(getter, {}, []);
      } catch {
        throwsOnPlain = true;
      }
      if (!throwsOnPlain) continue;
      try {
        REFLECT_APPLY(getter, nullSample, []);
        REFLECT_APPLY(getter, objSample, []);
        return getter;
      } catch {
        // getter cannot detect prototype-stripped DOMException
      }
    }
  } catch {
    // DOMException unavailable
  }
  return undefined;
})();

const DOM_EXCEPTION_BRAND_SYMBOLS: readonly symbol[] = (() => {
  try {
    if (typeof DOMException !== 'function') return [];
    const wellKnown = new Set<symbol>();
    for (const key of Object.getOwnPropertyNames(Symbol)) {
      const sym = (Symbol as unknown as Record<string, unknown>)[key];
      if (typeof sym === 'symbol') wellKnown.add(sym);
    }
    const sample = new DOMException('');
    return Object.getOwnPropertySymbols(sample).filter(
      (sym) => !wellKnown.has(sym)
    );
  } catch {
    return [];
  }
})();

const GENERATOR_RETURN = (() => {
  try {
    return (
      (function* () {})() as unknown as {
        return?: (...args: unknown[]) => unknown;
      }
    ).return;
  } catch {
    return undefined;
  }
})();

type WebProbe = [Function | undefined, unknown[]];

const WEB_PROBES: WebProbe[] = [
  [
    typeof URL === 'function'
      ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
      : undefined,
    [],
  ],
  [
    typeof URLSearchParams === 'function'
      ? URLSearchParams.prototype.has
      : undefined,
    [''],
  ],
  [
    typeof AbortSignal === 'function'
      ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')?.get
      : undefined,
    [],
  ],
  [
    typeof AbortController === 'function'
      ? Object.getOwnPropertyDescriptor(AbortController.prototype, 'signal')
          ?.get
      : undefined,
    [],
  ],
  [
    typeof Blob === 'function'
      ? Object.getOwnPropertyDescriptor(Blob.prototype, 'size')?.get
      : undefined,
    [],
  ],
  [
    typeof TextEncoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextEncoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [
    typeof TextDecoder === 'function'
      ? Object.getOwnPropertyDescriptor(TextDecoder.prototype, 'encoding')?.get
      : undefined,
    [],
  ],
  [DOM_EXCEPTION_GETTER, []],
  [GENERATOR_RETURN, []],
];
const CLEARED_WEB_SLOTS = new WeakSet<object>();

function probeWebSlots(value: object): boolean {
  for (let i = 0; i < DOM_EXCEPTION_BRAND_SYMBOLS.length; i += 1) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [DOM_EXCEPTION_BRAND_SYMBOLS[i]])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  for (let i = 0; i < WEB_PROBES.length; i += 1) {
    const [method, args] = WEB_PROBES[i];
    if (!method) continue;
    try {
      REFLECT_APPLY(method, value, args);
      return true;
    } catch {
      // not this web built-in
    }
  }
  return false;
}

function hasWebBuiltInSlot(value: object): boolean {
  if (WEAK_SET_HAS.call(CLEARED_WEB_SLOTS, value)) return false;
  const limit = Object.getOwnPropertyDescriptor(Error, 'stackTraceLimit');
  let matched = false;
  if (
    limit &&
    !REFLECT_APPLY(HAS_OWN, limit, ['get']) &&
    !REFLECT_APPLY(HAS_OWN, limit, ['set']) &&
    limit.writable === true
  ) {
    const target = Error as { stackTraceLimit?: unknown };
    target.stackTraceLimit = 0;
    try {
      matched = probeWebSlots(value);
    } finally {
      target.stackTraceLimit = limit.value;
    }
  } else {
    matched = probeWebSlots(value);
  }
  if (!matched && IS_PROXY !== undefined && !IS_PROXY(value)) {
    WEAK_SET_ADD.call(CLEARED_WEB_SLOTS, value);
  }
  return matched;
}

function hasExoticBrand(value: object): boolean {
  try {
    if (value instanceof Error) return true;
  } catch {
    return true;
  }
  try {
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return true;
    if (REFLECT_APPLY(TO_STRING, value, []) !== '[object Object]') return true;
    if (IS_GENERATOR_OBJECT && IS_GENERATOR_OBJECT(value)) return true;
    if (hasBuiltInSlot(value)) return true;
    if (hasWebBuiltInSlot(value)) return true;
  } catch {
    return true;
  }
  return false;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (ARRAY_IS_ARRAY(value)) return false;
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return !hasExoticBrand(value);
  } catch {
    return false;
  }
}

function hasExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[]
): boolean {
  try {
    const keys = OBJ_KEYS(record);
    if (keys.length !== expected.length) return false;
    for (const key of expected) {
      if (!REFLECT_APPLY(HAS_OWN, record, [key])) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function readOwnField(
  record: Record<string, unknown>,
  key: string,
  code: 'KITE_CONTRACT_INVALID' | 'BOUND_EXCEEDED',
  message: string,
  path: string
): unknown {
  try {
    if (!REFLECT_APPLY(HAS_OWN, record, [key])) {
      throw new KiteError(code, message, path);
    }
    return record[key];
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(code, message, path);
  }
}

export function parseKiteContract(input: unknown): KiteContract {
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract must be an object.',
      'contract'
    );
  }
  if (!hasExactKeys(input, ['format', 'question', 'obligations'])) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract fields must be format, question, and obligations.',
      'contract'
    );
  }
  const format = readOwnField(
    input,
    'format',
    'KITE_CONTRACT_INVALID',
    'Contract format could not be read.',
    'format'
  );
  if (format !== KITE_CONTRACT_FORMAT) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract format is not knolo-kite-contract-1.',
      'format'
    );
  }
  const rawQuestion = readOwnField(
    input,
    'question',
    'KITE_CONTRACT_INVALID',
    'Contract question could not be read.',
    'question'
  );
  const question = normalizeQuestion(rawQuestion);
  const rawObligations = readOwnField(
    input,
    'obligations',
    'KITE_CONTRACT_INVALID',
    'Contract obligations could not be read.',
    'obligations'
  );
  let len: unknown;
  try {
    if (!ARRAY_IS_ARRAY(rawObligations)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract needs at least one obligation.',
        'obligations'
      );
    }
    len = rawObligations.length;
  } catch (err) {
    if (err instanceof KiteError) throw err;
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations must be a readable array.',
      'obligations'
    );
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 1 ||
    Object.is(len, -0)
  ) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract needs at least one obligation.',
      'obligations'
    );
  }
  if (len > MAX_OBLIGATIONS) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations exceed maximum length.',
      'obligations'
    );
  }
  let hasFirst = false;
  let hasLast = false;
  try {
    hasFirst = REFLECT_APPLY(HAS_OWN, rawObligations as object, [0]);
    hasLast = REFLECT_APPLY(HAS_OWN, rawObligations as object, [len - 1]);
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations could not be read.',
      'obligations'
    );
  }
  if (!hasFirst || !hasLast) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation entry must not be a sparse hole.',
      'obligations'
    );
  }
  const seen = new Set<string>();
  const obligations: KiteObligation[] = [];
  const list = rawObligations as unknown[];
  for (let index = 0; index < len; index += 1) {
    let curLen: unknown;
    let hasIdx: boolean;
    let item: unknown;
    try {
      curLen = list.length;
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length could not be read.',
        'obligations'
      );
    }
    if (!Object.is(curLen, len)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length changed during validation.',
        'obligations'
      );
    }
    try {
      hasIdx = REFLECT_APPLY(HAS_OWN, list, [index]);
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Obligation entry could not be read.',
        `obligations.${index}`
      );
    }
    if (!hasIdx) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Obligation entry must not be a sparse hole.',
        `obligations.${index}`
      );
    }
    try {
      item = list[index];
      curLen = list.length;
    } catch {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Obligation entry could not be read.',
        `obligations.${index}`
      );
    }
    if (!Object.is(curLen, len)) {
      throw new KiteError(
        'KITE_CONTRACT_INVALID',
        'Contract obligations length changed during validation.',
        'obligations'
      );
    }
    obligations.push(parseObligation(item, index, seen));
  }
  let endLen: unknown;
  try {
    endLen = list.length;
  } catch {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations length could not be read.',
      'obligations'
    );
  }
  if (!Object.is(endLen, len)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Contract obligations length changed during validation.',
      'obligations'
    );
  }
  return { format: KITE_CONTRACT_FORMAT, question, obligations };
}

export function resolveKiteBounds(input: unknown): KiteBounds {
  const bounds: KiteBounds = { ...KITE_BOUNDS };
  if (input === undefined) return bounds;
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Bounds must be an object.',
      'bounds'
    );
  }
  let keys: string[];
  try {
    keys = OBJ_KEYS(input);
  } catch {
    throw new KiteError(
      'BOUND_EXCEEDED',
      'Bounds could not be read.',
      'bounds'
    );
  }
  for (const key of keys) {
    if (
      key !== 'maxGraphNodes' &&
      key !== 'maxVariants' &&
      key !== 'maxCounterfactualChanges' &&
      key !== 'maxRetrievals'
    ) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        `Unknown bound ${key}.`,
        `bounds.${key}`
      );
    }
    const value = readOwnField(
      input,
      key,
      'BOUND_EXCEEDED',
      `${key} could not be read.`,
      `bounds.${key}`
    );
    const cap = KITE_BOUNDS[key as keyof typeof KITE_BOUNDS];
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      Object.is(value, -0) ||
      value < 1 ||
      value > cap
    ) {
      throw new KiteError(
        'BOUND_EXCEEDED',
        `${key} must be an integer from 1 to ${cap}.`,
        `bounds.${key}`
      );
    }
    bounds[key as keyof KiteBounds] = value;
  }
  return bounds;
}

function parseObligation(
  input: unknown,
  index: number,
  seen: Set<string>
): KiteObligation {
  const path = `obligations.${index}`;
  if (!isObjectRecord(input)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation must be an object.',
      path
    );
  }
  if (!hasExactKeys(input, ['id', 'kind', 'term'])) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation fields must be id, kind, and term.',
      path
    );
  }
  const id = readOwnField(
    input,
    'id',
    'KITE_CONTRACT_INVALID',
    'Obligation id could not be read.',
    `${path}.id`
  );
  if (typeof id !== 'string' || !ID.test(id)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation id must be a short lowercase token.',
      `${path}.id`
    );
  }
  if (seen.has(id)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      `Obligation id ${id} is repeated.`,
      `${path}.id`
    );
  }
  seen.add(id);
  const kind = readOwnField(
    input,
    'kind',
    'KITE_CONTRACT_INVALID',
    'Obligation kind could not be read.',
    `${path}.kind`
  );
  if (!isKind(kind)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation kind is not a KITE condition.',
      `${path}.kind`
    );
  }
  const term = readOwnField(
    input,
    'term',
    'KITE_CONTRACT_INVALID',
    'Obligation term could not be read.',
    `${path}.term`
  );
  if (typeof term !== 'string' || !TERM.test(term)) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Obligation term must be words of letters and digits.',
      `${path}.term`
    );
  }
  const words = term.split(/[ -]/u);
  if (words.some((word) => word.length < 3) || term.length > 200) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Each obligation term word must be 3 to 200 characters.',
      `${path}.term`
    );
  }
  return { id, kind, term };
}

function normalizeQuestion(input: unknown): string {
  if (typeof input !== 'string') {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  const question = collapseKiteQuestion(input);
  if (!question || question.length > 4000) {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must be 1 to 4000 characters.',
      'question'
    );
  }
  return question;
}

/** The whitespace form a contract stores its question in. */
export function collapseKiteQuestion(input: string): string {
  if (typeof input !== 'string') {
    throw new KiteError(
      'KITE_CONTRACT_INVALID',
      'Question must be a string.',
      'question'
    );
  }
  return input.trim().replace(/\s+/gu, ' ');
}

function isKind(value: unknown): value is KiteConditionKind {
  return (
    typeof value === 'string' &&
    (KITE_CONDITION_KINDS as readonly string[]).includes(value)
  );
}
