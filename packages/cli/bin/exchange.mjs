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
    const publisher =
      isPlainRecord(body) && Object.hasOwn(body, 'publisher')
        ? body.publisher
        : undefined;
    const exchange =
      isPlainRecord(publisher) && Object.hasOwn(publisher, 'exchange')
        ? publisher.exchange
        : undefined;
    if (!Array.isArray(exchange) || exchange.length === 0)
      throw new Error('V5 exchange advertisement is missing.');
    const exchangeLen = exchange.length;
    if (!Number.isSafeInteger(exchangeLen) || exchangeLen <= 0)
      throw new Error('V5 exchange advertisement is missing.');
    const validated = [];
    for (let i = 0; i < exchangeLen; i += 1) {
      const endpoint = Object.hasOwn(exchange, i) ? exchange[i] : undefined;
      if (!isPlainRecord(endpoint)) {
        throw new Error('V5 exchange advertisement entry is invalid.');
      }
      const url = Object.hasOwn(endpoint, 'url') ? endpoint.url : undefined;
      const keyId = Object.hasOwn(endpoint, 'keyId')
        ? endpoint.keyId
        : undefined;
      const keyringRoot = Object.hasOwn(endpoint, 'keyringRoot')
        ? endpoint.keyringRoot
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
    if (exchange.length !== exchangeLen) {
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
const ERROR_IS_ERROR =
  typeof Error.isError === 'function' ? Error.isError : undefined;
const PROMISE_THEN = Promise.prototype.then;
const WEAKREF_DEREF =
  typeof WeakRef === 'function' ? WeakRef.prototype.deref : undefined;
const FINALIZATION_UNREGISTER =
  typeof FinalizationRegistry === 'function'
    ? FinalizationRegistry.prototype.unregister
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

function hasExoticBrand(value) {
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
  return false;
}

export function isPlainRecord(value) {
  if (!value || typeof value !== 'object') return false;
  try {
    if (Array.isArray(value)) return false;
    if (ERROR_IS_ERROR && ERROR_IS_ERROR(value)) return false;
    if (value instanceof Error) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      const grandProto = Object.getPrototypeOf(proto);
      if (grandProto !== null) return false;
      if (Reflect.apply(HAS_OWN, proto, [Symbol.toStringTag])) return false;
    }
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

function isValidAdvertisementUrl(value) {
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
  if (!Number.isSafeInteger(value) || value < min) throw new Error(message);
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
        const chunk = Buffer.from(value);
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
  const len = argv.length;
  if (!Number.isSafeInteger(len) || len < 0 || Object.is(len, -0)) {
    throw new Error('Exchange arguments must be an array of strings.');
  }
  const positional = [];
  const flags = Object.create(null);
  for (let i = 0; i < len; i += 1) {
    if (!Object.hasOwn(argv, i)) {
      throw new Error('Exchange arguments must be strings.');
    }
    const arg = argv[i];
    if (typeof arg !== 'string') {
      throw new Error('Exchange arguments must be strings.');
    }
    if (arg.includes('\0')) {
      throw new Error('Exchange arguments must not contain NUL bytes.');
    }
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
      const hasValue = i + 1 < len && Object.hasOwn(argv, i + 1);
      const value = hasValue ? argv[i + 1] : undefined;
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
  if (argv.length !== len) {
    throw new Error('Exchange arguments must not mutate during parsing.');
  }
  return { command: positional[0], positional: positional.slice(1), flags };
}
