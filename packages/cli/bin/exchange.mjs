import { isIP } from 'node:net';
import { types } from 'node:util';
import {
  adoptExchangeReceipt,
  exportExchangeDirectory,
  importExchangeDirectory,
  inspectExchangeReceipt,
  loadExchangeConfig,
  loadRelayConfig,
  publishExchangeOffer,
  pullExchangeOffer,
  startExchangeRelay,
  startExchangeServer,
} from '@knolo/exchange';
import { registryApiUrl, resolveRegistryUrl } from './registry/config.mjs';

// The options each command reads, besides the global --config and --now, and
// the positional arguments it takes. Anything else used to be ignored.
const COMMAND_OPTIONS = Object.assign(Object.create(null), {
  serve: { flags: ['home'], positional: 0 },
  relay: { flags: [], positional: 0 },
  offer: { flags: ['to', 'via', 'ttl'], positional: 1 },
  pull: { flags: ['from', 'home', 'ttl'], positional: 1 },
  export: { flags: ['to', 'out', 'ttl'], positional: 1 },
  import: { flags: ['home'], positional: 1 },
  adopt: { flags: ['store', 'home'], positional: 1 },
  discover: { flags: ['registry'], positional: 1 },
  inspect: { flags: ['home'], positional: 1 },
});

function assertCommandArguments(command, flags, positional) {
  // Own entries only: 'constructor' or '__proto__' is an unknown command.
  if (typeof command !== 'string' || !Object.hasOwn(COMMAND_OPTIONS, command))
    return;
  const options = COMMAND_OPTIONS[command];
  for (const name of Object.keys(flags)) {
    if (name === 'config' || name === 'now' || options.flags.includes(name))
      continue;
    throw new Error(`exchange ${command} does not take --${name}.`);
  }
  if (positional.length > options.positional)
    throw new Error(
      `exchange ${command} got an unexpected argument: ${positional[options.positional]}.`
    );
}

export async function runExchangeCli(argv) {
  const { command, flags, positional } = parse(argv);
  const now =
    flags.now === undefined
      ? Date.now()
      : parseStrictInteger(
          flags.now,
          0,
          'V5 exchange --now must be a non-negative integer.'
        );
  const ttlMs =
    flags.ttl === undefined
      ? undefined
      : parseStrictInteger(
          flags.ttl,
          1,
          'V5 exchange --ttl must be a positive integer.'
        );
  if (ttlMs !== undefined && !Number.isSafeInteger(now + ttlMs))
    throw new Error('V5 exchange --now plus --ttl exceeds safe integer range.');
  assertCommandArguments(command, flags, positional);
  if (command === 'relay') {
    if (!flags.config)
      throw new Error('Usage: knolo exchange relay --config <relay.json>');
    const relayConfig = loadRelayConfig(flags.config);
    const server = await startExchangeRelay(relayConfig);
    console.log(server.url);
    await waitForShutdownSignal();
    await server.close();
    return;
  }
  if (!flags.config && command !== 'inspect' && command !== 'discover')
    throw new Error(
      'Usage: knolo exchange <serve|offer|pull|export|import|adopt|discover|inspect|relay> --config <exchange.json>'
    );
  const config = flags.config ? loadExchangeConfig(flags.config) : undefined;
  if (command === 'serve') {
    const truncateAfter = readTruncateHook();
    const server = await startExchangeServer(config, {
      ...(flags.home ? { homeDir: flags.home } : {}),
      ...(flags.now === undefined ? {} : { now: () => now }),
      ...(truncateAfter === undefined ? {} : { truncateAfter }),
    });
    console.log(server.url);
    await waitForShutdownSignal();
    await server.close();
    return;
  }
  if (command === 'offer') {
    const imagePath = positional[0];
    if (!isNonEmptyText(imagePath) || !flags.to)
      throw new Error(
        'Usage: knolo exchange offer <image.knolo> --to <peer> [--via <https-url>] --config <exchange.json>'
      );
    const published = await publishExchangeOffer(config, {
      imagePath,
      to: flags.to,
      now,
      ...(ttlMs === undefined ? {} : { ttlMs }),
      ...(flags.via === undefined ? {} : { via: flags.via }),
    });
    console.log(published.offerId);
    return;
  }
  if (command === 'pull') {
    const offerId = positional[0];
    if (!isNonEmptyText(offerId) || !flags.from)
      throw new Error(
        'Usage: knolo exchange pull <offer-id> --from <peer-or-https-url> --config <exchange.json>'
      );
    const pulled = await pullExchangeOffer(config, {
      offerId,
      from: flags.from,
      now,
      ...(flags.home ? { homeDir: flags.home } : {}),
      ...(ttlMs === undefined ? {} : { ttlMs }),
    });
    console.log(`cache: ${pulled.cachePath}`);
    console.log(`sha256: ${pulled.sha256}`);
    console.log(`stateRoot: ${pulled.stateRoot}`);
    console.log(`receipt: ${pulled.receiptId}`);
    return;
  }
  if (command === 'export') {
    const imagePath = positional[0];
    if (!isNonEmptyText(imagePath) || !flags.to || !flags.out)
      throw new Error(
        'Usage: knolo exchange export <image.knolo> --to <peer> --out <dir> --config <exchange.json>'
      );
    const exported = await exportExchangeDirectory(config, {
      imagePath,
      to: flags.to,
      outDir: flags.out,
      now,
      ...(ttlMs === undefined ? {} : { ttlMs }),
    });
    console.log(`directory: ${exported.directory}`);
    console.log(`offer: ${exported.offerId}`);
    console.log(`sha256: ${exported.sha256}`);
    console.log(`stateRoot: ${exported.stateRoot}`);
    return;
  }
  if (command === 'import') {
    const directory = positional[0];
    if (!isNonEmptyText(directory))
      throw new Error(
        'Usage: knolo exchange import <dir> --config <exchange.json>'
      );
    const imported = await importExchangeDirectory(config, {
      directory,
      now,
      ...(flags.home ? { homeDir: flags.home } : {}),
    });
    console.log(`cache: ${imported.cachePath}`);
    console.log(`sha256: ${imported.sha256}`);
    console.log(`stateRoot: ${imported.stateRoot}`);
    console.log(`receipt: ${imported.receiptId}`);
    return;
  }
  if (command === 'adopt') {
    const receiptId = positional[0];
    if (!isNonEmptyText(receiptId) || !flags.store || !flags.home)
      throw new Error(
        'Usage: knolo exchange adopt <receipt-id> --store <file> --home <dir> --config <exchange.json>'
      );
    const adopted = await adoptExchangeReceipt(config, {
      receiptId,
      storePath: flags.store,
      homeDir: flags.home,
      now,
    });
    console.log(`store: ${adopted.storePath}`);
    console.log(`relation: ${adopted.relation}`);
    console.log(`stateRoot: ${adopted.stateRoot}`);
    return;
  }
  if (command === 'discover') {
    const handle = positional[0];
    if (!handle || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(handle))
      throw new Error(
        'Usage: knolo exchange discover <handle> [--registry <url>]'
      );
    const registry = resolveRegistryUrl({ value: flags.registry });
    const response = await fetch(
      registryApiUrl(registry, ['publishers', handle]),
      {
        redirect: 'error',
        signal: AbortSignal.timeout(DISCOVER_TIMEOUT_MS),
      }
    );
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error(
        `V5 exchange discover failed with status ${response.status}.`
      );
    }
    const body = await readDiscoverJson(response);
    const publisherEntry = isPlainRecord(body)
      ? readOwnSafe(body, 'publisher')
      : { ok: false, has: false, value: undefined };
    const publisher =
      publisherEntry.ok && publisherEntry.has
        ? publisherEntry.value
        : undefined;
    const exchangeEntry = isPlainRecord(publisher)
      ? readOwnSafe(publisher, 'exchange')
      : { ok: false, has: false, value: undefined };
    const exchange =
      exchangeEntry.ok && exchangeEntry.has ? exchangeEntry.value : undefined;
    if (!isArraySafe(exchange)) {
      throw new Error('V5 exchange advertisement is missing.');
    }
    let exchangeLen;
    try {
      exchangeLen = exchange.length;
    } catch {
      throw new Error('V5 exchange advertisement is missing.');
    }
    if (
      typeof exchangeLen !== 'number' ||
      !Number.isSafeInteger(exchangeLen) ||
      exchangeLen <= 0 ||
      Object.is(exchangeLen, -0)
    ) {
      throw new Error('V5 exchange advertisement is missing.');
    }
    let hasEnds;
    try {
      hasEnds =
        Object.hasOwn(exchange, 0) && Object.hasOwn(exchange, exchangeLen - 1);
    } catch {
      throw new Error('V5 exchange advertisement entry is invalid.');
    }
    if (!hasEnds) {
      throw new Error('V5 exchange advertisement entry is invalid.');
    }
    const validated = [];
    for (let i = 0; i < exchangeLen; i += 1) {
      let hasEndpoint;
      let endpoint;
      try {
        hasEndpoint = Object.hasOwn(exchange, i);
        endpoint = hasEndpoint ? exchange[i] : undefined;
      } catch {
        throw new Error('V5 exchange advertisement entry is invalid.');
      }
      if (!hasEndpoint || !isPlainRecord(endpoint)) {
        throw new Error('V5 exchange advertisement entry is invalid.');
      }
      const urlEntry = readOwnSafe(endpoint, 'url');
      const keyIdEntry = readOwnSafe(endpoint, 'keyId');
      const keyringRootEntry = readOwnSafe(endpoint, 'keyringRoot');
      if (!urlEntry.ok || !keyIdEntry.ok || !keyringRootEntry.ok) {
        throw new Error('V5 exchange advertisement entry is invalid.');
      }
      const url = urlEntry.has ? urlEntry.value : undefined;
      const keyId = keyIdEntry.has ? keyIdEntry.value : undefined;
      const keyringRoot = keyringRootEntry.has
        ? keyringRootEntry.value
        : undefined;
      if (
        !isValidAdvertisementUrl(url) ||
        typeof keyId !== 'string' ||
        !/^[\x21-\x7e]{1,256}$/.test(keyId) ||
        typeof keyringRoot !== 'string' ||
        !/^sha256-[0-9a-f]{64}$/.test(keyringRoot)
      ) {
        throw new Error('V5 exchange advertisement entry is invalid.');
      }
      validated.push({ url, keyId, keyringRoot });
    }
    let endExchangeLen;
    try {
      endExchangeLen = exchange.length;
    } catch {
      throw new Error('V5 exchange advertisement entry is invalid.');
    }
    if (!Object.is(endExchangeLen, exchangeLen)) {
      throw new Error('V5 exchange advertisement entry is invalid.');
    }
    for (const endpoint of validated) {
      console.log(`url: ${endpoint.url}`);
      console.log(`keyId: ${endpoint.keyId}`);
      console.log(`keyringRoot: ${endpoint.keyringRoot}`);
    }
    return;
  }
  if (command === 'inspect') {
    const receiptId = positional[0];
    if (!isNonEmptyText(receiptId) || !flags.home)
      throw new Error(
        'Usage: knolo exchange inspect <receipt-id> --home <dir> [--config <exchange.json>]'
      );
    const receipt = await inspectExchangeReceipt(
      flags.home,
      receiptId,
      config,
      now
    );
    console.log(`role: ${receipt.role}`);
    console.log(`offer: ${receipt.offerId}`);
    console.log(`sha256: ${receipt.sha256}`);
    console.log(`stateRoot: ${receipt.stateRoot}`);
    console.log(`verification: ${receipt.verification}`);
    console.log(`policy: ${receipt.policy}`);
    return;
  }
  throw new Error(
    'Usage: knolo exchange <serve|offer|pull|export|import|adopt|discover|inspect|relay>'
  );
}

function isNonEmptyText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
    : undefined;
const URL_HREF_GET =
  typeof URL === 'function'
    ? Object.getOwnPropertyDescriptor(URL.prototype, 'href')?.get
    : undefined;
const URL_SEARCH_PARAMS_HAS =
  typeof URLSearchParams === 'function'
    ? URLSearchParams.prototype.has
    : undefined;
const SENTINEL_OBJ = {};
const NOOP = () => {};

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function readOwnSafe(record, key) {
  if (!record || typeof record !== 'object') {
    return { ok: false, has: false, value: undefined };
  }
  try {
    const has = Object.hasOwn(record, key);
    const value = has ? record[key] : undefined;
    return { ok: true, has, value };
  } catch {
    return { ok: false, has: false, value: undefined };
  }
}

function hasExoticBrand(value) {
  if (
    types.isNativeError(value) ||
    types.isDate(value) ||
    types.isRegExp(value) ||
    types.isMap(value) ||
    types.isSet(value) ||
    types.isWeakMap(value) ||
    types.isWeakSet(value) ||
    types.isPromise(value) ||
    types.isBoxedPrimitive(value) ||
    types.isAnyArrayBuffer(value) ||
    types.isArrayBufferView(value) ||
    types.isArgumentsObject(value) ||
    types.isGeneratorObject(value) ||
    types.isMapIterator(value) ||
    types.isSetIterator(value) ||
    types.isModuleNamespaceObject(value) ||
    types.isExternal(value)
  ) {
    return true;
  }
  try {
    Reflect.apply(PROMISE_THEN, value, [NOOP, NOOP]);
    return true;
  } catch {
    // not a Promise
  }
  if (WEAKREF_DEREF) {
    try {
      Reflect.apply(WEAKREF_DEREF, value, []);
      return true;
    } catch {
      // not a WeakRef
    }
  }
  if (FINALIZATION_UNREGISTER) {
    try {
      Reflect.apply(FINALIZATION_UNREGISTER, value, [SENTINEL_OBJ]);
      return true;
    } catch {
      // not a FinalizationRegistry
    }
  }
  if (URL_HREF_GET) {
    try {
      Reflect.apply(URL_HREF_GET, value, []);
      return true;
    } catch {
      // not a URL
    }
  }
  if (URL_SEARCH_PARAMS_HAS) {
    try {
      Reflect.apply(URL_SEARCH_PARAMS_HAS, value, ['a']);
      return true;
    } catch {
      // not a URLSearchParams
    }
  }
  return false;
}

export function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    if (Reflect.apply(HAS_OWN, value, [Symbol.toStringTag])) return false;
    if (Reflect.apply(OBJ_TO_STRING, value, []) !== '[object Object]') {
      return false;
    }
    if (hasExoticBrand(value)) return false;
    return true;
  } catch {
    return false;
  }
}

function isBlockedIpv4Octets(a, b, c) {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 88 && c === 99) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  return false;
}

function parseIpv6Groups(host) {
  let raw = host;
  let embedded = null;
  const lastColon = raw.lastIndexOf(':');
  if (lastColon !== -1 && raw.slice(lastColon + 1).includes('.')) {
    const v4 = raw.slice(lastColon + 1);
    if (isIP(v4) !== 4) return null;
    const octets = v4.split('.').map(Number);
    embedded = [(octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]];
    raw = raw.slice(0, lastColon);
  }
  const halves = raw.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const parsePart = (part) => {
    if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
    return Number.parseInt(part, 16);
  };
  const leftNums = [];
  for (const part of left) {
    const n = parsePart(part);
    if (n === null) return null;
    leftNums.push(n);
  }
  const rightNums = [];
  for (const part of right) {
    const n = parsePart(part);
    if (n === null) return null;
    rightNums.push(n);
  }
  if (embedded) rightNums.push(...embedded);
  if (halves.length === 1) {
    return leftNums.length === 8 ? leftNums : null;
  }
  const missing = 8 - (leftNums.length + rightNums.length);
  if (missing < 1) return null;
  return [...leftNums, ...new Array(missing).fill(0), ...rightNums];
}

function isBlockedIpv6(host) {
  const groups = parseIpv6Groups(host);
  if (!groups) return true;
  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;
  const prefix6Zero =
    g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0;
  // Unspecified ::, loopback ::1, and IPv4-compatible ::/96
  if (prefix6Zero) return true;
  // IPv4-mapped ::ffff:0:0/96
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff)
    return true;
  // IPv4-translated ::ffff:0:0:0/96
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0xffff && g5 === 0)
    return true;
  // NAT64 well-known 64:ff9b::/96 and local-use 64:ff9b:1::/48
  if (g0 === 0x0064 && g1 === 0xff9b) {
    if (g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return true;
    if (g2 === 0x0001) return true;
  }
  // Discard-only 0100::/64
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // Teredo 2001:0000::/32, benchmarking 2001:2::/48, ORCHID 2001:10::/28 & 2001:20::/28, doc 2001:db8::/32
  if (g0 === 0x2001) {
    if (g1 === 0x0000 || g1 === 0x0db8) return true;
    if (g1 === 0x0002 && g2 === 0) return true;
    if ((g1 & 0xfff0) === 0x0010 || (g1 & 0xfff0) === 0x0020) return true;
  }
  // 6to4 2002::/16 embedding a blocked IPv4 address
  if (g0 === 0x2002) {
    const a = (g1 >> 8) & 0xff;
    const b = g1 & 0xff;
    const c = (g2 >> 8) & 0xff;
    if (isBlockedIpv4Octets(a, b, c)) return true;
  }
  // ULA fc00::/7, link-local fe80::/10, site-local fec0::/10, multicast ff00::/8
  if ((g0 & 0xfe00) === 0xfc00) return true;
  if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return true;
  if ((g0 & 0xff00) === 0xff00) return true;
  // Suppress unused variable warnings for g6/g7 check consistency
  void g6;
  void g7;
  return false;
}

function isDisallowedAdvertisementHostname(hostname) {
  if (typeof hostname !== 'string' || hostname.length === 0) return true;
  const lower = hostname.toLowerCase();
  if (lower.includes('%')) return true;
  const isBracketed = lower.startsWith('[') && lower.endsWith(']');
  const unbracketed = isBracketed ? lower.slice(1, -1) : lower;
  if (isBracketed || unbracketed.includes(':')) {
    return isBlockedIpv6(unbracketed);
  }
  const trimmed = unbracketed.replace(/\.+$/, '');
  if (!trimmed || trimmed.includes('..') || trimmed.startsWith('.')) {
    return true;
  }
  const ipVersion = isIP(trimmed);
  if (ipVersion === 4) {
    const [a, b, c] = trimmed.split('.').map(Number);
    return isBlockedIpv4Octets(a, b, c);
  }
  if (ipVersion === 6) {
    return isBlockedIpv6(trimmed);
  }
  if (
    trimmed === 'localhost' ||
    trimmed.endsWith('.localhost') ||
    trimmed.endsWith('.local') ||
    trimmed.endsWith('.internal') ||
    trimmed.endsWith('.localdomain') ||
    trimmed.endsWith('.home.arpa') ||
    !trimmed.includes('.')
  ) {
    return true;
  }
  return false;
}

export function isValidAdvertisementUrl(value) {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 2048 ||
    /[\u0000-\u0020\u007f\\]/.test(value)
  ) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.length > 0 &&
      !isDisallowedAdvertisementHostname(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

function waitForShutdownSignal() {
  return new Promise((resolve) => {
    const done = () => {
      process.off('SIGINT', done);
      process.off('SIGTERM', done);
      resolve();
    };
    process.on('SIGINT', done);
    process.on('SIGTERM', done);
  });
}

function parseStrictInteger(raw, min, message) {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) throw new Error(message);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || Object.is(value, -0)) {
    throw new Error(message);
  }
  return value;
}

function readTruncateHook() {
  const raw = process.env.KNOLO_EXCHANGE_TRUNCATE_AFTER;
  if (raw === undefined || raw === '') return undefined;
  return parseStrictInteger(raw, 1, 'V5 exchange truncate hook is invalid.');
}

const DISCOVER_MAX_BYTES = 1024 * 1024;
const DISCOVER_TIMEOUT_MS = 15_000;
const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });

function copyChunk(value) {
  if (value instanceof Uint8Array) {
    return Uint8Array.prototype.slice.call(value);
  }
  if (ArrayBuffer.isView(value)) {
    return Uint8Array.prototype.slice.call(
      new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    );
  }
  if (value instanceof ArrayBuffer) {
    return new Uint8Array(value).slice();
  }
  return Buffer.from(value);
}

async function readDiscoverJson(response) {
  const declaredLength = response.headers?.get?.('content-length');
  if (declaredLength && /^\d+$/.test(declaredLength.trim())) {
    if (Number(declaredLength.trim()) > DISCOVER_MAX_BYTES) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('V5 exchange discover response exceeds size limit.');
    }
  }
  let bytes;
  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = copyChunk(value);
        total += chunk.byteLength;
        if (total > DISCOVER_MAX_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error('V5 exchange discover response exceeds size limit.');
        }
        chunks.push(chunk);
      }
    } finally {
      reader.releaseLock?.();
    }
    bytes = Buffer.concat(chunks, total);
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > DISCOVER_MAX_BYTES) {
      throw new Error('V5 exchange discover response exceeds size limit.');
    }
  }
  let text;
  try {
    text = FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error('V5 exchange discover returned invalid JSON.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('V5 exchange discover returned invalid JSON.');
  }
}

function parse(argv) {
  if (!isArraySafe(argv)) {
    throw new Error('Exchange arguments must be an array of strings.');
  }
  let len;
  try {
    len = argv.length;
  } catch {
    throw new Error('Exchange arguments must be an array of strings.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Exchange arguments must be an array of strings.');
  }
  if (len > 0) {
    let hasEnds;
    try {
      hasEnds = Object.hasOwn(argv, 0) && Object.hasOwn(argv, len - 1);
    } catch {
      throw new Error('Exchange arguments must be strings.');
    }
    if (!hasEnds) {
      throw new Error('Exchange arguments must be strings.');
    }
  }
  const snapshot = [];
  for (let i = 0; i < len; i += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Object.hasOwn(argv, i);
      arg = hasArg ? argv[i] : undefined;
    } catch {
      throw new Error('Exchange arguments must be strings.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('Exchange arguments must be strings.');
    }
    if (arg.includes('\0')) {
      throw new Error('Exchange arguments must not contain NUL bytes.');
    }
    snapshot.push(arg);
  }
  let endLen;
  try {
    endLen = argv.length;
  } catch {
    throw new Error('Exchange arguments must not mutate during parsing.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Exchange arguments must not mutate during parsing.');
  }
  const positional = [];
  const flags = Object.create(null);
  for (let i = 0; i < snapshot.length; i += 1) {
    const arg = snapshot[i];
    if (
      arg === '--config' ||
      arg === '--to' ||
      arg === '--from' ||
      arg === '--home' ||
      arg === '--ttl' ||
      arg === '--now' ||
      arg === '--out' ||
      arg === '--store' ||
      arg === '--registry' ||
      arg === '--via'
    ) {
      // A missing value must not drop the flag or swallow the next one.
      const key = arg.slice(2);
      if (Object.hasOwn(flags, key))
        throw new Error(`Duplicate flag for exchange: ${arg}`);
      const hasValue = i + 1 < snapshot.length;
      const value = hasValue ? snapshot[i + 1] : undefined;
      const numericFlag = arg === '--now' || arg === '--ttl';
      if (
        !hasValue ||
        typeof value !== 'string' ||
        !value ||
        value.includes('\0') ||
        (!numericFlag &&
          (!value.trim() || (value.startsWith('-') && value.length > 1))) ||
        value.startsWith('--')
      )
        throw new Error(`Missing value for ${arg}`);
      flags[key] = value;
      i += 1;
    } else if (
      arg.startsWith('--') ||
      (arg.startsWith('-') && arg.length > 1)
    ) {
      throw new Error(`Unknown flag for exchange: ${arg}`);
    } else positional.push(arg);
  }
  return { command: positional[0], positional: positional.slice(1), flags };
}
