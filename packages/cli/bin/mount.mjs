import { createHash, randomUUID } from 'node:crypto';
import {
  access,
  lstat,
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { types } from 'node:util';
import { cachePath } from './registry/lockfile.mjs';

const MAX_IMAGE_BYTES = 512 * 1024 * 1024;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const ROOT_PATTERN = /^sha256-[a-f0-9]{64}$/;
const ID_PATTERN = /^[a-zA-Z0-9_.-]+$/;
const DIGEST_PATTERN = /^sha256:([a-f0-9]{64})$/;
const PACK_PATTERN = /^([a-z0-9-]+)\/([a-z0-9-]+)@([^@\s]+)$/;

const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_TO_STRING = Object.prototype.toString;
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
const OPTION_KEYS = ['cwd', 'homeDir', 'core', 'addPack', 'print', 'env'];

function isArraySafe(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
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

function isPlainRecord(value) {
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

function snapshotOptions(options) {
  const safe = Object.create(null);
  if (options === undefined) return safe;
  if (!isPlainRecord(options)) {
    throw new Error('Mount options must be a plain object.');
  }
  for (const key of OPTION_KEYS) {
    let hasKey;
    let value;
    try {
      hasKey = Object.hasOwn(options, key);
      value = hasKey ? options[key] : undefined;
    } catch {
      throw new Error('Mount options must be a plain object.');
    }
    if (hasKey && value !== undefined) {
      safe[key] = value;
    }
  }
  return safe;
}

export async function runMountCli(args, options = {}) {
  if (!isArraySafe(args)) {
    throw new Error('Mount arguments must be an array of strings.');
  }
  let len;
  try {
    len = args.length;
  } catch {
    throw new Error('Mount arguments must be an array of strings.');
  }
  if (
    typeof len !== 'number' ||
    !Number.isSafeInteger(len) ||
    len < 0 ||
    Object.is(len, -0)
  ) {
    throw new Error('Mount arguments must be an array of strings.');
  }
  if (len > 0) {
    let hasEnds;
    try {
      hasEnds = Object.hasOwn(args, 0) && Object.hasOwn(args, len - 1);
    } catch {
      throw new Error('Mount arguments must be strings.');
    }
    if (!hasEnds) {
      throw new Error('Mount arguments must be strings.');
    }
  }
  const snapshot = [];
  for (let i = 0; i < len; i += 1) {
    let hasArg;
    let arg;
    try {
      hasArg = Object.hasOwn(args, i);
      arg = hasArg ? args[i] : undefined;
    } catch {
      throw new Error('Mount arguments must be strings.');
    }
    if (!hasArg || typeof arg !== 'string') {
      throw new Error('Mount arguments must be strings.');
    }
    if (arg.includes('\0')) {
      throw new Error('Mount arguments must not contain NUL bytes.');
    }
    snapshot.push(arg);
  }
  let endLen;
  try {
    endLen = args.length;
  } catch {
    throw new Error('Mount arguments must not mutate during parsing.');
  }
  if (!Object.is(endLen, len)) {
    throw new Error('Mount arguments must not mutate during parsing.');
  }
  const safeOptions = snapshotOptions(options);
  const action = snapshot[0];
  if (!action) throw new Error(usage());
  if (action === 'list') return listMounts(snapshot.slice(1), safeOptions);
  if (action === 'remove') return removeMount(snapshot.slice(1), safeOptions);
  if (action === 'add') return addMount(snapshot.slice(1), safeOptions);
  throw new Error(`Unknown mount command ${action}.\n${usage()}`);
}

function usage() {
  return `Usage: knolo mount add <publisher/slug@version | sha256:hex> --config <knolo-mcp.json> --policy <policy.json> [--path <image>] [--id <id>] [--agent <id>] [--audit-dir <dir>]
       knolo mount list --config <knolo-mcp.json>
       knolo mount remove <id> --config <knolo-mcp.json>`;
}

async function addMount(args, options) {
  const { positional, flags } = parseFlags(args);
  const ref = positional[0];
  if (!ref || positional.length !== 1) throw new Error(usage());
  if (!flags.config) throw new Error('--config requires a path.');
  if (!flags.policy) throw new Error('--policy requires a path.');
  const core = requiredCore(options.core);
  const cwd = options.cwd ?? process.cwd();
  const homeDir = options.homeDir ?? homedir();
  const configPath = path.resolve(cwd, flags.config);
  const policyPath = path.resolve(cwd, flags.policy);
  const loaded = await readConfig(configPath);
  const resolved = await resolveImage({
    ref,
    flags,
    cwd,
    homeDir,
    lock: await readLock(cwd),
    addPack: options.addPack ?? ((spec) => defaultAddPack(spec, options)),
  });
  const bytes = await readImage(resolved.filePath);
  const sha256 = digest(bytes);
  if (sha256 !== resolved.sha256) {
    throw new Error(
      `Image bytes do not match the pin (expected ${resolved.sha256}, got ${sha256}). Check --path or re-pin the image before retrying. Nothing was written.`
    );
  }
  let image;
  try {
    core.verifyKnowledgeImageV5(bytes);
    image = core.mountKnowledgeImageV5(bytes);
  } catch (error) {
    throw new Error(
      `Image failed V5 verification: ${messageOf(error)} Nothing was written.`
    );
  }
  if (!ROOT_PATTERN.test(image.stateRoot)) {
    throw new Error('Image has no stateRoot pin. Nothing was written.');
  }
  if (resolved.stateRoot && resolved.stateRoot !== image.stateRoot) {
    throw new Error(
      `Image stateRoot does not match the pin (expected ${resolved.stateRoot}, got ${image.stateRoot}). Check knolo.lock.json and the image file before retrying. Nothing was written.`
    );
  }
  const policy = await readPolicy(policyPath);
  let policyRoot;
  try {
    policyRoot = core.knowledgePolicyRootV5(policy);
  } catch (error) {
    throw new Error(
      `Policy is invalid: ${messageOf(error)} Nothing was written.`
    );
  }
  if (policyRoot !== image.commit.policyRoot) {
    throw new Error(
      `Policy root does not match the image (policy ${policyRoot}, image ${image.commit.policyRoot}). Check that --policy points to the exact policy JSON used when building this image. Nothing was written.`
    );
  }
  const principal = readerPrincipal(policy);
  const identity = mountIdentity(loaded.value, flags.agent);
  const id = flags.id ?? resolved.id;
  assertId(id, 'mount id');
  // Every sha256: reference defaults to the id "pack". Without this check a
  // second digest mount would silently take the place of the first one.
  if (loaded.existed && !flags.id && DIGEST_PATTERN.test(ref)) {
    const current = mountsOf(loaded.value).find((item) => item.id === id);
    if (current && current.sha256 !== sha256) {
      throw new Error(
        `Mount ${id} already serves sha256:${current.sha256}. Pass --id <new-id> to mount this image beside it, or --id ${id} to replace it. Nothing was written.`
      );
    }
  }
  const mount = {
    id,
    path: resolved.filePath,
    sha256,
    stateRoot: image.stateRoot,
    policyPath,
    agents: identity.agents,
    principal,
  };
  const next = loaded.existed
    ? replaceMount(loaded.value, mount)
    : newConfig(identity.agentId, flags.auditDir, cwd, mount);
  await writeConfig(configPath, next);
  const report = {
    ok: true,
    action: 'add',
    id,
    path: mount.path,
    sha256,
    stateRoot: image.stateRoot,
    principal,
    config: configPath,
  };
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function listMounts(args, options) {
  const { positional, flags } = parseFlags(args);
  if (positional.length !== 0) throw new Error(usage());
  if (!flags.config) throw new Error('--config requires a path.');
  const cwd = options.cwd ?? process.cwd();
  const configPath = path.resolve(cwd, flags.config);
  const loaded = await readConfig(configPath);
  if (!loaded.existed) throw new Error(`Config not found: ${configPath}`);
  const mounts = mountsOf(loaded.value).map((mount) => ({
    id: mount.id,
    path: mount.path,
    sha256: mount.sha256,
    stateRoot: mount.stateRoot,
    principal: mount.principal,
  }));
  const report = { ok: true, action: 'list', config: configPath, mounts };
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function removeMount(args, options) {
  const { positional, flags } = parseFlags(args);
  const id = positional[0];
  if (!id || positional.length !== 1) throw new Error(usage());
  if (!flags.config) throw new Error('--config requires a path.');
  const cwd = options.cwd ?? process.cwd();
  const configPath = path.resolve(cwd, flags.config);
  const loaded = await readConfig(configPath);
  if (!loaded.existed) throw new Error(`Config not found: ${configPath}`);
  const mounts = mountsOf(loaded.value);
  if (!mounts.some((mount) => mount.id === id)) {
    throw new Error(`Mount ${id} is not in the config. Nothing was written.`);
  }
  const remaining = mounts.filter((mount) => mount.id !== id);
  if (remaining.length === 0) {
    throw new Error('Refusing to remove the last mount. Nothing was written.');
  }
  await writeConfig(configPath, { ...loaded.value, mounts: remaining });
  const report = { ok: true, action: 'remove', id, config: configPath };
  (options.print ?? console.log)(JSON.stringify(report, null, 2));
  return report;
}

async function resolveImage({ ref, flags, cwd, homeDir, lock, addPack }) {
  const digestMatch = DIGEST_PATTERN.exec(ref);
  if (digestMatch) {
    const sha256 = digestMatch[1];
    const filePath = flags.path
      ? path.resolve(cwd, flags.path)
      : cachePath(homeDir, sha256);
    await assertPresent(
      filePath,
      'Digest is not in the local cache. Pass --path to the image file. Nothing was written.'
    );
    return {
      filePath,
      sha256,
      stateRoot: lockStateRoot(lock, sha256),
      id: 'pack',
    };
  }
  const packMatch = PACK_PATTERN.exec(ref);
  if (!packMatch) {
    throw new Error(
      'Reference must be publisher/slug@version or sha256:<64 hex>. Nothing was written.'
    );
  }
  const name = `${packMatch[1]}/${packMatch[2]}`;
  const version = packMatch[3];
  const entry = Object.hasOwn(lock.packs, name) ? lock.packs[name] : undefined;
  if (entry && String(entry.version) !== version) {
    throw new Error(
      `Lockfile pins ${name} at ${entry.version}. Nothing was written.`
    );
  }
  if (flags.path) {
    if (!entry?.sha256) {
      throw new Error(
        `Pack ${ref} is not in knolo.lock.json. Nothing was written.`
      );
    }
    return {
      filePath: path.resolve(cwd, flags.path),
      sha256: entry.sha256,
      stateRoot: typeof entry.stateRoot === 'string' ? entry.stateRoot : null,
      id: packMatch[2],
    };
  }
  if (entry?.sha256) {
    const cached = cachePath(homeDir, entry.sha256);
    try {
      await access(cached);
      return {
        filePath: cached,
        sha256: entry.sha256,
        stateRoot: typeof entry.stateRoot === 'string' ? entry.stateRoot : null,
        id: packMatch[2],
      };
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  const added = await addPack(ref);
  if (!added?.path || !SHA256_PATTERN.test(added.sha256 ?? '')) {
    throw new Error(
      'knolo add did not return a pinned image. Nothing was written.'
    );
  }
  return {
    filePath: path.resolve(added.path),
    sha256: added.sha256,
    stateRoot: typeof added.stateRoot === 'string' ? added.stateRoot : null,
    id: packMatch[2],
  };
}

function lockStateRoot(lock, sha256) {
  let found = null;
  for (const entry of Object.values(lock.packs)) {
    if (entry?.sha256 !== sha256 || typeof entry.stateRoot !== 'string')
      continue;
    if (found && found !== entry.stateRoot) {
      throw new Error(
        'knolo.lock.json has two state roots for this digest. Nothing was written.'
      );
    }
    found = entry.stateRoot;
  }
  return found;
}

async function defaultAddPack(ref, options) {
  const { runHubAdd } = await import('./registry/commands.mjs');
  return runHubAdd([ref], {
    core: options.core,
    cwd: options.cwd ?? process.cwd(),
    homeDir: options.homeDir ?? homedir(),
    env: options.env ?? process.env,
    // Keep stdout a single mount report, just as on a cache hit.
    print: () => {},
  });
}

function requiredCore(core) {
  if (
    !core?.verifyKnowledgeImageV5 ||
    !core?.mountKnowledgeImageV5 ||
    !core?.knowledgePolicyRootV5
  ) {
    throw new Error('Could not load @knolo/core for the mount check.');
  }
  return core;
}

function readerPrincipal(policy) {
  const named = new Set();
  for (const rule of policy.rules ?? []) {
    if (typeof rule?.principal === 'string' && rule.principal)
      named.add(rule.principal);
  }
  const matches = [...named]
    .filter(
      (principal) =>
        allows(policy, principal, 'query') && allows(policy, principal, 'read')
    )
    .sort();
  if (matches.length > 0) return matches[0];
  if (
    allows(policy, 'mcp:reader', 'query') &&
    allows(policy, 'mcp:reader', 'read')
  ) {
    return 'mcp:reader';
  }
  throw new Error(
    'Policy allows no principal for query and read. Check --policy and add allow rules for both action "query" and action "read" on kind "chunk" for the same principal (for example "box:reader"). Nothing was written.'
  );
}

function allows(policy, principal, action) {
  const matches = (policy.rules ?? []).filter(
    (rule) =>
      rule?.action === action &&
      (rule.principal === undefined || rule.principal === principal) &&
      (rule.kind === undefined || String(rule.kind).toLowerCase() === 'chunk')
  );
  if (matches.some((rule) => rule.effect === 'deny')) return false;
  if (matches.some((rule) => rule.effect === 'allow')) return true;
  return policy.default === 'allow';
}

function mountIdentity(existing, requested) {
  const agents = [...requested];
  for (const agent of agents) assertId(agent, 'agent');
  if (!existing) {
    const selected = agents.length > 0 ? agents : ['mcp'];
    return { agentId: selected[0], agents: unique(selected) };
  }
  if (typeof existing.agentId !== 'string') {
    throw new Error('Config agentId is missing. Nothing was written.');
  }
  assertId(existing.agentId, 'agentId');
  return {
    agentId: existing.agentId,
    agents: unique([existing.agentId, ...agents]),
  };
}

function newConfig(agentId, auditDir, cwd, mount) {
  if (!auditDir)
    throw new Error(
      '--audit-dir is required for a new config. Nothing was written.'
    );
  const resolved = path.resolve(cwd, auditDir);
  if (!path.isAbsolute(resolved)) {
    throw new Error(
      '--audit-dir must be an absolute path. Nothing was written.'
    );
  }
  return { agentId, auditDir: resolved, mounts: [mount] };
}

function replaceMount(config, mount) {
  const mounts = mountsOf(config);
  const next = mounts.filter((item) => item.id !== mount.id);
  next.push(mount);
  return { ...config, mounts: next };
}

function mountsOf(config) {
  if (!isArraySafe(config.mounts)) {
    throw new Error('Config mounts must be an array. Nothing was written.');
  }
  return config.mounts;
}

const FATAL_UTF8_DECODER = new TextDecoder('utf-8', { fatal: true });
const MAX_JSON_BYTES = 32 * 1024 * 1024;

function decodeUtf8OrThrow(bytes, label) {
  try {
    return FATAL_UTF8_DECODER.decode(bytes);
  } catch {
    throw new Error(`${label} is not valid UTF-8. Nothing was written.`);
  }
}

function hasOwnProtoKey(root) {
  const stack = [root];
  const seen = new Set();
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== 'object') continue;
    if (seen.has(current)) continue;
    seen.add(current);
    try {
      if (Array.isArray(current)) {
        for (let i = 0; i < current.length; i += 1) {
          if (Object.hasOwn(current, i)) stack.push(current[i]);
        }
        continue;
      }
      if (Object.hasOwn(current, '__proto__')) return true;
      for (const key of Object.keys(current)) {
        stack.push(current[key]);
      }
    } catch {
      return true;
    }
  }
  return false;
}

async function readPolicy(policyPath) {
  let bytes;
  try {
    const metadata = await stat(policyPath);
    if (!metadata.isFile() || metadata.size > MAX_JSON_BYTES) {
      throw new Error('policy must be a regular file no larger than 32 MB.');
    }
    bytes = await readFile(policyPath);
  } catch (error) {
    throw new Error(
      `Could not read policy: ${messageOf(error)} Nothing was written.`
    );
  }
  const text = decodeUtf8OrThrow(bytes, 'Policy');
  try {
    const policy = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
      throw new Error('policy must be a JSON object');
    }
    if (hasOwnProtoKey(policy)) {
      throw new Error('policy must not contain an own __proto__ key');
    }
    return policy;
  } catch (error) {
    throw new Error(
      `Policy is invalid: ${messageOf(error)} Nothing was written.`
    );
  }
}

async function readImage(filePath) {
  let metadata;
  try {
    metadata = await stat(filePath);
  } catch (error) {
    throw new Error(
      `Could not read image: ${messageOf(error)} Nothing was written.`
    );
  }
  if (!metadata.isFile() || metadata.size > MAX_IMAGE_BYTES) {
    throw new Error(
      'Image must be a file no larger than 512 MB. Nothing was written.'
    );
  }
  return new Uint8Array(await readFile(filePath));
}

async function assertPresent(filePath, missingMessage) {
  try {
    await access(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(missingMessage);
    throw error;
  }
}

async function readConfig(configPath) {
  let bytes;
  try {
    const metadata = await stat(configPath);
    if (!metadata.isFile() || metadata.size > MAX_JSON_BYTES) {
      throw new Error(
        'knolo-mcp.json must be a regular file no larger than 32 MB. Nothing was written.'
      );
    }
    bytes = await readFile(configPath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { existed: false, value: null };
    throw error;
  }
  const text = decodeUtf8OrThrow(bytes, 'knolo-mcp.json');
  try {
    // Windows editors and PowerShell save UTF-8 with a byte order mark, which
    // readFile keeps and JSON.parse rejects. @knolo/mcp serves such a config,
    // so the mount commands read it too.
    const value = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      hasOwnProtoKey(value)
    ) {
      throw new Error('not an object');
    }
    return { existed: true, value };
  } catch {
    throw new Error('knolo-mcp.json is invalid JSON. Nothing was written.');
  }
}

async function readLock(cwd) {
  const filePath = path.resolve(cwd, 'knolo.lock.json');
  let bytes;
  try {
    const metadata = await stat(filePath);
    if (!metadata.isFile() || metadata.size > MAX_JSON_BYTES) {
      throw new Error(
        'knolo.lock.json must be a regular file no larger than 32 MB. Nothing was written.'
      );
    }
    bytes = await readFile(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return { packs: {} };
    throw error;
  }
  const text = decodeUtf8OrThrow(bytes, 'knolo.lock.json');
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('knolo.lock.json is invalid JSON. Nothing was written.');
  }
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    hasOwnProtoKey(value)
  ) {
    throw new Error(
      'knolo.lock.json must be a JSON object. Nothing was written.'
    );
  }
  const packs =
    Object.hasOwn(value, 'packs') &&
    value.packs &&
    typeof value.packs === 'object' &&
    !Array.isArray(value.packs)
      ? value.packs
      : {};
  return { packs };
}

async function writeConfig(configPath, value) {
  try {
    const existing = await lstat(configPath);
    if (existing.isSymbolicLink()) {
      throw new Error(
        `Refusing to overwrite symlink at ${configPath}. Nothing was written.`
      );
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const directory = path.dirname(configPath);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const tempPath = path.join(
    directory,
    `.${path.basename(configPath)}.${process.pid}.${randomUUID()}.next`
  );
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600,
      flag: 'wx',
    });
    await rename(tempPath, configPath);
  } catch (error) {
    if (error?.code !== 'EEXIST') await unlink(tempPath).catch(() => {});
    throw error;
  }
}

function parseFlags(args) {
  const positional = [];
  const flags = Object.assign(Object.create(null), { agent: [] });
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (
      arg === '--config' ||
      arg === '--policy' ||
      arg === '--path' ||
      arg === '--id' ||
      arg === '--audit-dir' ||
      arg === '--agent'
    ) {
      const value = args[index + 1];
      if (!value || !value.trim() || value.startsWith('--'))
        throw new Error(`${arg} requires a value.`);
      index += 1;
      if (arg === '--agent') flags.agent.push(value);
      else if (arg === '--audit-dir') {
        if (Object.hasOwn(flags, 'auditDir')) {
          throw new Error(`Duplicate option ${arg}.`);
        }
        flags.auditDir = value;
      } else {
        const key = arg.slice(2);
        if (Object.hasOwn(flags, key)) {
          throw new Error(`Duplicate option ${arg}.`);
        }
        flags[key] = value;
      }
      continue;
    }
    if (arg.startsWith('--') || (arg.startsWith('-') && arg.length > 1)) {
      throw new Error(`Unknown option ${arg}.`);
    }
    positional.push(arg);
  }
  return { positional, flags };
}

function assertId(value, label) {
  if (!ID_PATTERN.test(value)) {
    throw new Error(`${label} must match ${ID_PATTERN}. Nothing was written.`);
  }
}

function unique(values) {
  return [...new Set(values)];
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}
