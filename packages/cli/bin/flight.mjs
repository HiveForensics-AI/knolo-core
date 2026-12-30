/**
 * knolo flight ingest
 *
 * Packs a flight-events-1 document into a V5 Knowledge Image.
 * It does not decode the log. log.format is ulog, dataflash, or rosbag2.
 * SATISFIED is not a statement that a flight was safe or compliant.
 */
import { createHash } from 'node:crypto';
import { types } from 'node:util';
import { createReadStream, lstatSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCoreModule } from './load-core.mjs';
import { KAR_CLI_MAX_IMAGE_BYTES, readBounded } from './kar-limits.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const FLIGHT_EVENTS_FORMAT = 'flight-events-1';
export const MAX_FLIGHT_EVENTS = 10_000;
export const MAX_FLIGHT_EVENT_BYTES = 2 * 1024 * 1024;
export const FLIGHT_ACTOR = 'knolo-flight';

const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const PHRASE = /^[a-z0-9][a-z0-9 -]{0,160}$/;
const DIGEST = /^sha256-[0-9a-f]{64}$/;
const TOP_KEYS = ['format', 'parser', 'log', 'events'];
const EVENT_KEYS = [
  'id',
  'kind',
  'timestampUs',
  'byteStart',
  'byteEnd',
  'fields',
  'text',
];
const KIND_FIELDS = {
  arming: ['state'],
  'nav-mode': ['mode'],
  'failsafe-assert': ['name'],
  'failsafe-clear': ['name'],
  'geofence-breach': ['name'],
  'geofence-clear': [],
  'battery-threshold': ['level'],
  'link-loss': [],
  'link-restored': [],
  'scan-summary': ['phrase'],
};

const USAGE = `Usage: knolo flight <ingest|verify-log> [options]

  knolo flight ingest --events <events.json> --log <file> --out <image.knolo> [--json]
  knolo flight verify-log --image <image.knolo> --log <file> [--json]

ingest packs a flight-events-1 document into a V5 Knowledge Image.
It hashes --log and writes nothing when the hash or byte length differs.
verify-log hashes --log again and compares it with the flight-log object.
It writes nothing. A missing flight-log object fails closed.
Neither command decodes the log. Parsing stays in an external producer.
A later KAR status of SATISFIED means evidence requirements were met.
It does not mean a flight was safe, legal, or compliant.`;

export async function runFlightCli(argv) {
  const { positionals, flags } = parseArgs(argv);
  const sub = positionals[0] ?? '';
  const extraFlags = Object.keys(flags).filter((key) => key !== 'help');
  if (!sub) {
    if (extraFlags.length > 0) {
      throw new Error(
        `Unknown option "--${extraFlags[0]}" without a flight command.\n${USAGE}`
      );
    }
    console.log(USAGE);
    return;
  }
  if (sub === 'help') {
    if (positionals.length > 1) {
      throw new Error(
        `Unexpected flight argument "${positionals[1]}".\n${USAGE}`
      );
    }
    if (extraFlags.length > 0) {
      throw new Error(
        `Unknown option "--${extraFlags[0]}" for flight help.\n${USAGE}`
      );
    }
    console.log(USAGE);
    return;
  }
  if (sub !== 'ingest' && sub !== 'verify-log') {
    throw new Error(`Unknown flight command "${sub}".\n${USAGE}`);
  }
  if (positionals.length > 1) {
    throw new Error(
      `Unexpected flight argument "${positionals[1]}".\n${USAGE}`
    );
  }
  const allowed = SUBCOMMAND_FLAGS[sub];
  for (const key of extraFlags) {
    if (!allowed.has(key)) {
      throw new Error(`Unknown option "--${key}" for flight ${sub}.\n${USAGE}`);
    }
  }
  if (flags.help) {
    console.log(USAGE);
    return;
  }
  if (sub === 'verify-log') return verifyFlightLog(flags);
  const eventsPath = required(flags, 'events');
  const logPath = required(flags, 'log');
  const outPath = required(flags, 'out');
  const resolvedOut = path.resolve(process.cwd(), outPath);
  if (lstatSync(resolvedOut, { throwIfNoEntry: false })) {
    throw new Error(
      `Refusing to overwrite ${outPath}. Choose a new --out path.`
    );
  }
  const document = readEvents(eventsPath);
  const log = await inspectLog(logPath);
  if (
    log.byteLength !== document.log.byteLength ||
    log.sha256 !== document.log.sha256
  ) {
    throw new Error(
      'FLIGHT_LOG_MISMATCH: log bytes do not match events.log.sha256 or events.log.byteLength.'
    );
  }
  const image = await flightImageFromDocument(document);
  try {
    writeFileSync(resolvedOut, image.bytes, { flag: 'wx' });
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      throw new Error(
        `Refusing to overwrite ${outPath}. Choose a new --out path.`
      );
    }
    throw error;
  }
  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          stateRoot: image.stateRoot,
          events: document.events.length,
          wrote: outPath,
        },
        null,
        2
      )
    );
    return;
  }
  console.log(
    `FLIGHT IMAGE\nstate root       ${image.stateRoot}\nevents           ${document.events.length}\nwrote            ${outPath}\n\nEvidence requirements are not a safety or compliance determination.`
  );
}

async function verifyFlightLog(flags) {
  const imagePath = required(flags, 'image');
  const logPath = required(flags, 'log');
  const stored = await readFlightLogBinding(imagePath);
  const log = await inspectLog(logPath);
  if (log.byteLength !== stored.byteLength || log.sha256 !== stored.sha256) {
    throw new Error(
      'FLIGHT_LOG_MISMATCH: log bytes do not match the flight-log object.'
    );
  }
  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          stateRoot: stored.stateRoot,
          logSha256: stored.sha256,
          byteLength: stored.byteLength,
        },
        null,
        2
      )
    );
    return;
  }
  console.log(
    `FLIGHT LOG VERIFIED\nstate root       ${stored.stateRoot}\nlog              ${stored.sha256}\nbytes            ${stored.byteLength}\n\nEvidence requirements are not a safety or compliance determination.`
  );
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const OBJ_GET_PROTO = Object.getPrototypeOf;
const IS_ARRAY = Array.isArray;
const REFLECT_APPLY = Reflect.apply;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const WELL_KNOWN_SYMBOLS = new Set(
  Object.getOwnPropertyNames(Symbol)
    .map((key) => Symbol[key])
    .filter((sym) => typeof sym === 'symbol')
);
const DOM_EXCEPTION_GETTER = (() => {
  if (typeof DOMException !== 'function' || !DOMException.prototype) {
    return undefined;
  }
  let nullProbe;
  let objProbe;
  try {
    nullProbe = Object.setPrototypeOf(new DOMException(''), null);
    objProbe = Object.setPrototypeOf(new DOMException(''), Object.prototype);
  } catch {
    return undefined;
  }
  const plainEmpty = {};
  const plainSpoof = { name: 'x', message: 'y', code: 1 };
  for (const prop of ['name', 'message', 'code']) {
    const getter = Object.getOwnPropertyDescriptor(
      DOMException.prototype,
      prop
    )?.get;
    if (typeof getter !== 'function') continue;
    let throwsOnEmpty = false;
    let throwsOnSpoof = false;
    try {
      REFLECT_APPLY(getter, plainEmpty, []);
    } catch {
      throwsOnEmpty = true;
    }
    try {
      REFLECT_APPLY(getter, plainSpoof, []);
    } catch {
      throwsOnSpoof = true;
    }
    if (!throwsOnEmpty || !throwsOnSpoof) continue;
    try {
      REFLECT_APPLY(getter, nullProbe, []);
      REFLECT_APPLY(getter, objProbe, []);
      return getter;
    } catch {
      // getter does not succeed on stripped DOMException
    }
  }
  return undefined;
})();
const DOM_EXCEPTION_BRAND_SYMBOLS = (() => {
  if (typeof DOMException !== 'function') return [];
  try {
    return Object.getOwnPropertySymbols(new DOMException('')).filter(
      (sym) => !WELL_KNOWN_SYMBOLS.has(sym)
    );
  } catch {
    return [];
  }
})();

function hasDomExceptionBrand(value) {
  if (DOM_EXCEPTION_GETTER) {
    try {
      REFLECT_APPLY(DOM_EXCEPTION_GETTER, value, []);
      return true;
    } catch {
      // not a DOMException via prototype brand getter
    }
  }
  for (const sym of DOM_EXCEPTION_BRAND_SYMBOLS) {
    try {
      if (REFLECT_APPLY(HAS_OWN, value, [sym])) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

function isArraySafe(value) {
  try {
    return IS_ARRAY(value);
  } catch {
    return false;
  }
}

function hasExoticBrand(value) {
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
    types.isArrayBuffer(value) ||
    types.isSharedArrayBuffer(value) ||
    types.isDataView(value) ||
    types.isTypedArray(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value)
  ) {
    return true;
  }
  if (WEAKREF_DEREF) {
    try {
      REFLECT_APPLY(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      REFLECT_APPLY(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF) {
    try {
      REFLECT_APPLY(URL_HREF, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      REFLECT_APPLY(URL_SEARCH_PARAMS_HAS, value, ['k']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  if (hasDomExceptionBrand(value)) {
    return true;
  }
  return false;
}

function isPlainMetaRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    if (hasExoticBrand(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function parseFlightLogBindingMeta(meta) {
  if (!isPlainMetaRecord(meta)) {
    throw new Error(
      'FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length.'
    );
  }
  let sha256;
  let rawLength;
  try {
    sha256 = REFLECT_APPLY(HAS_OWN, meta, ['logSha256'])
      ? meta.logSha256
      : undefined;
    rawLength = REFLECT_APPLY(HAS_OWN, meta, ['byteLength'])
      ? meta.byteLength
      : undefined;
  } catch {
    throw new Error(
      'FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length.'
    );
  }
  const validRawLength =
    (typeof rawLength === 'number' &&
      Number.isSafeInteger(rawLength) &&
      rawLength >= 0 &&
      !Object.is(rawLength, -0)) ||
    (typeof rawLength === 'string' && /^(?:0|[1-9]\d*)$/.test(rawLength));
  const byteLength = validRawLength ? Number(rawLength) : Number.NaN;
  if (
    typeof sha256 !== 'string' ||
    !DIGEST.test(sha256) ||
    !Number.isSafeInteger(byteLength) ||
    byteLength < 0 ||
    Object.is(byteLength, -0)
  ) {
    throw new Error(
      'FLIGHT_EVENTS_INVALID: flight-log metadata is not a sha256 and byte length.'
    );
  }
  return { sha256, byteLength };
}

async function readFlightLogBinding(imagePath) {
  const bytes = readBounded(imagePath, KAR_CLI_MAX_IMAGE_BYTES);
  const api = await loadImageApi();
  if (!api.mountKnowledgeImageV5)
    throw new Error('Could not load @knolo/core. Build packages/core first.');
  let image;
  try {
    image = api.mountKnowledgeImageV5(bytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`FLIGHT_EVENTS_INVALID: ${message}`);
  }
  const logs = image.objects.filter((object) => {
    try {
      return (
        object.kind === 'metadata' &&
        isPlainMetaRecord(object.meta) &&
        REFLECT_APPLY(HAS_OWN, object.meta, ['role']) &&
        object.meta.role === 'flight-log'
      );
    } catch {
      return false;
    }
  });
  if (logs.length !== 1) {
    throw new Error(
      'FLIGHT_EVENTS_INVALID: image must contain one flight-log object.'
    );
  }
  const { sha256, byteLength } = parseFlightLogBindingMeta(logs[0].meta);
  return { sha256, byteLength, stateRoot: image.stateRoot };
}

const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

export function readEvents(file) {
  const resolved = path.resolve(process.cwd(), file);
  const stat = statSync(resolved);
  if (!stat.isFile())
    throw new Error(`FLIGHT_EVENTS_INVALID: ${file} is not a file.`);
  if (stat.size > MAX_FLIGHT_EVENT_BYTES) {
    throw new Error(
      `FLIGHT_EVENTS_TOO_LARGE: ${file} is ${stat.size} bytes; limit is ${MAX_FLIGHT_EVENT_BYTES}.`
    );
  }
  let parsed;
  try {
    const text = FATAL_UTF8_DECODER.decode(
      readBounded(file, MAX_FLIGHT_EVENT_BYTES)
    );
    parsed = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`FLIGHT_EVENTS_INVALID: ${message}`);
  }
  const document = parseFlightEvents(parsed);
  if (!document.ok) throw new Error(`${document.code}: ${document.message}`);
  return document.document;
}

export function parseFlightEvents(value) {
  if (!isPlain(value) || !sameKeys(value, TOP_KEYS)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'Document must be flight-events-1 with parser, log, and events.'
    );
  }
  if (value.format !== FLIGHT_EVENTS_FORMAT) {
    return fail('FLIGHT_EVENTS_INVALID', 'format must be flight-events-1.');
  }
  const parser = parseParser(value.parser);
  if (!parser.ok) return parser;
  const log = parseLog(value.log);
  if (!log.ok) return log;
  if (!isArraySafe(value.events))
    return fail('FLIGHT_EVENTS_INVALID', 'events must be an array.');
  if (value.events.length > MAX_FLIGHT_EVENTS) {
    return fail(
      'FLIGHT_TOO_MANY_EVENTS',
      `event count ${value.events.length} exceeds ${MAX_FLIGHT_EVENTS}.`
    );
  }
  const events = [];
  const ids = new Set();
  for (let index = 0; index < value.events.length; index += 1) {
    if (!Object.hasOwn(value.events, String(index))) {
      return fail(
        'FLIGHT_EVENTS_INVALID',
        'events must not contain sparse holes.'
      );
    }
    const raw = value.events[index];
    const parsed = parseEvent(raw, index, log.log.byteLength);
    if (!parsed.ok) return parsed;
    if (ids.has(parsed.event.id))
      return fail(
        'FLIGHT_EVENTS_INVALID',
        `Duplicate event id ${parsed.event.id}.`
      );
    ids.add(parsed.event.id);
    events.push(parsed.event);
  }
  for (let index = 1; index < events.length; index += 1) {
    if (compareEvents(events[index - 1], events[index]) > 0) {
      return fail(
        'FLIGHT_EVENTS_INVALID',
        'events must be sorted by timestampUs, kind, byteStart, and id.'
      );
    }
  }
  return {
    ok: true,
    document: {
      format: FLIGHT_EVENTS_FORMAT,
      parser: parser.parser,
      log: log.log,
      events,
    },
  };
}

export function renderEventText(event) {
  const time = event.timestampUs;
  const fields = event.fields;
  switch (event.kind) {
    case 'arming':
      return `ARMING_STATE ${fields.state} at ${time} us.`;
    case 'nav-mode':
      return `NAV_STATE ${fields.mode} at ${time} us.`;
    case 'failsafe-assert':
      return `FAILSAFE ${fields.name} asserted at ${time} us.`;
    case 'failsafe-clear':
      return `FAILSAFE ${fields.name} cleared at ${time} us.`;
    case 'geofence-breach':
      return `GEOFENCE_BREACH ${fields.name} at ${time} us.`;
    case 'geofence-clear':
      return `GEOFENCE clear at ${time} us.`;
    case 'battery-threshold':
      return `battery threshold crossed at ${time} us. level ${fields.level}.`;
    case 'link-loss':
      return `link loss recorded at ${time} us.`;
    case 'link-restored':
      return `LINK_RESTORED at ${time} us.`;
    case 'scan-summary':
      return `${fields.phrase} at ${time} us.`;
    default:
      return '';
  }
}

export async function flightImageFromDocument(document) {
  const api = await loadImageApi();
  const encoder = new TextEncoder();
  const objects = [
    {
      kind: 'metadata',
      bytes: encoder.encode(metadataText(document)),
      meta: {
        source: 'flight-log.txt',
        role: 'flight-log',
        logSha256: document.log.sha256,
        byteLength: String(document.log.byteLength),
        parserId: document.parser.id,
        parserVersion: document.parser.version,
        eventCount: String(document.events.length),
        logFormat: document.log.format,
      },
    },
    ...document.events.map((event) => ({
      kind: 'chunk',
      bytes: encoder.encode(event.text),
      meta: {
        source: `${event.id}.txt`,
        eventKind: event.kind,
        timestampUs: String(event.timestampUs),
        byteStart: String(event.byteStart),
        byteEnd: String(event.byteEnd),
        logSha256: document.log.sha256,
      },
    })),
  ];
  return api.createKnowledgeImageV5({
    actor: FLIGHT_ACTOR,
    sequence: 1,
    objects,
  });
}

export function hashFile(file) {
  const resolved = path.resolve(process.cwd(), file);
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(resolved);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(`sha256-${hash.digest('hex')}`));
  });
}

function metadataText(document) {
  return [
    'format flight-events-1',
    `log ${document.log.sha256}`,
    `bytes ${document.log.byteLength}`,
    `parser ${document.parser.id} ${document.parser.version}`,
    `events ${document.events.length}`,
    '',
  ].join('\n');
}

function parseParser(value) {
  if (!isPlain(value) || !sameKeys(value, ['id', 'version'])) {
    return fail('FLIGHT_EVENTS_INVALID', 'parser must contain id and version.');
  }
  if (typeof value.id !== 'string' || !TOKEN.test(value.id)) {
    return fail('FLIGHT_EVENTS_INVALID', 'parser.id must be a short token.');
  }
  if (typeof value.version !== 'string' || !TOKEN.test(value.version)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'parser.version must be a short token.'
    );
  }
  return { ok: true, parser: { id: value.id, version: value.version } };
}

function parseLog(value) {
  if (!isPlain(value) || !sameKeys(value, ['sha256', 'byteLength', 'format'])) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'log must contain sha256, byteLength, and format.'
    );
  }
  if (typeof value.sha256 !== 'string' || !DIGEST.test(value.sha256)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'log.sha256 must be sha256- and 64 lowercase hex digits.'
    );
  }
  if (!nonNegativeInteger(value.byteLength)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'log.byteLength must be a non-negative integer.'
    );
  }
  if (
    value.format !== 'ulog' &&
    value.format !== 'dataflash' &&
    value.format !== 'rosbag2'
  ) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      'log.format must be ulog, dataflash, or rosbag2.'
    );
  }
  return {
    ok: true,
    log: {
      sha256: value.sha256,
      byteLength: value.byteLength,
      format: value.format,
    },
  };
}

function parseEvent(value, index, byteLength) {
  const pathName = `events[${index}]`;
  if (!isPlain(value) || !sameKeys(value, EVENT_KEYS)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName} has missing or unknown fields.`
    );
  }
  if (typeof value.id !== 'string' || !TOKEN.test(value.id)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName}.id must be a short token.`
    );
  }
  const fields =
    typeof value.kind === 'string' && Object.hasOwn(KIND_FIELDS, value.kind)
      ? KIND_FIELDS[value.kind]
      : undefined;
  if (!fields)
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName}.kind is not a phase 1 event kind.`
    );
  if (
    !nonNegativeInteger(value.timestampUs) ||
    !nonNegativeInteger(value.byteStart) ||
    !nonNegativeInteger(value.byteEnd)
  ) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName} timestamps and byte offsets must be non-negative integers.`
    );
  }
  if (value.byteEnd < value.byteStart || value.byteEnd > byteLength) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName} byte range is outside the log.`
    );
  }
  const parsedFields = parseFields(value.fields, fields, pathName);
  if (!parsedFields.ok) return parsedFields;
  const event = {
    id: value.id,
    kind: value.kind,
    timestampUs: value.timestampUs,
    byteStart: value.byteStart,
    byteEnd: value.byteEnd,
    fields: parsedFields.fields,
    text: '',
  };
  event.text = renderEventText(event);
  if (value.text !== event.text) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName}.text must be the canonical sentence for its kind and fields.`
    );
  }
  return { ok: true, event };
}

function parseFields(value, names, pathName) {
  if (!isPlain(value) || !sameKeys(value, names)) {
    return fail(
      'FLIGHT_EVENTS_INVALID',
      `${pathName}.fields must contain exactly ${names.join(', ') || 'no keys'}.`
    );
  }
  const fields = {};
  for (const name of names) {
    const text = value[name];
    const pattern = name === 'phrase' ? PHRASE : TOKEN;
    if (typeof text !== 'string' || !pattern.test(text)) {
      return fail(
        'FLIGHT_EVENTS_INVALID',
        `${pathName}.fields.${name} is not a canonical token.`
      );
    }
    fields[name] = text;
  }
  return { ok: true, fields };
}

function compareEvents(left, right) {
  if (left.timestampUs !== right.timestampUs)
    return left.timestampUs - right.timestampUs;
  if (left.kind !== right.kind) return left.kind < right.kind ? -1 : 1;
  if (left.byteStart !== right.byteStart)
    return left.byteStart - right.byteStart;
  if (left.id !== right.id) return left.id < right.id ? -1 : 1;
  return 0;
}

function fail(code, message) {
  return { ok: false, code, message };
}

function nonNegativeInteger(value) {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    !Object.is(value, -0)
  );
}

function isPlain(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (IS_ARRAY(value)) return false;
    if (hasExoticBrand(value)) return false;
    const proto = OBJ_GET_PROTO(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (REFLECT_APPLY(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (REFLECT_APPLY(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sameKeys(value, expected) {
  try {
    const keys = Object.keys(value);
    if (keys.length !== expected.length) return false;
    for (const key of expected) {
      if (!REFLECT_APPLY(HAS_OWN, value, [key])) return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function inspectLog(file) {
  const resolved = path.resolve(process.cwd(), file);
  const stat = statSync(resolved);
  if (!stat.isFile())
    throw new Error(`FLIGHT_LOG_MISMATCH: ${file} is not a file.`);
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let byteLength = 0;
    const stream = createReadStream(resolved);
    stream.on('data', (chunk) => {
      byteLength += chunk.length;
      hash.update(chunk);
    });
    stream.on('error', reject);
    stream.on('end', () =>
      resolve({ byteLength, sha256: `sha256-${hash.digest('hex')}` })
    );
  });
}

async function loadImageApi() {
  try {
    return await loadCoreModule(
      [path.resolve(__dirname, '../../core/dist/index.js'), '@knolo/core'],
      (loaded) => Boolean(loaded?.createKnowledgeImageV5)
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not load @knolo/core. Build packages/core first. (${detail})`
    );
  }
}

const VALUE_FLAGS = new Set(['--events', '--log', '--out', '--image']);
const SUBCOMMAND_FLAGS = {
  ingest: new Set(['events', 'log', 'out', 'json']),
  'verify-log': new Set(['image', 'log', 'json']),
};

function parseArgs(argv) {
  const flags = Object.create(null);
  const positionals = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      if (flags.json !== undefined)
        throw new Error(`Duplicate flight option "--json".\n${USAGE}`);
      flags.json = true;
    } else if (arg === '--help' || arg === '-h') flags.help = true;
    else if (VALUE_FLAGS.has(arg)) {
      const key = arg.slice(2);
      const value = argv[index + 1];
      if (!value || !value.trim() || value.startsWith('--'))
        throw new Error(`Missing value for --${key}`);
      if (flags[key] !== undefined)
        throw new Error(`Duplicate flight option "--${key}".\n${USAGE}`);
      flags[key] = value;
      index += 1;
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown flight option "${arg}".\n${USAGE}`);
    } else positionals.push(arg);
  }
  return { positionals, flags };
}

function required(flags, name) {
  if (!flags[name]) throw new Error(`Missing --${name}`);
  return flags[name];
}
