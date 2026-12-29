import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  rename,
  unlink,
} from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  normalizeRegistryUrl,
  registryApiUrl,
  resolveRegistryUrl,
} from './config.mjs';
import {
  downloadBlobToTemp,
  MAX_ARTIFACT_BYTES,
  readArtifact,
  stageCachedArtifact,
} from './artifacts.mjs';
import { normalizeCategories } from './categories.mjs';
import { RegistryError } from './errors.mjs';
import { getJson, postJson, putBytes } from './http.mjs';
import { collectRegistryList } from './pages.mjs';
import {
  cachePath,
  stageLockfileUpdate,
  validateLockfileUpdate,
} from './lockfile.mjs';
import { validatePackManifest } from './manifest.mjs';
import { parsePackName, parsePackSpec } from './specs.mjs';
import {
  loadCredentials,
  promptForToken,
  removeCredentials,
  saveCredentials,
  validateToken,
} from './credentials.mjs';

const PACK_SHA256_PATTERN = /^[0-9a-f]{64}$/;
const LOCAL_ONLY_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'broadcasthost',
  'local',
  'internal',
]);

export async function runHubSearch(
  args,
  { env = process.env, fetchImpl = globalThis.fetch, print = console.log } = {}
) {
  const { query, flags } = parseSearchArgs(args);
  const registry = resolveRegistryUrl({ value: flags.registry, env });
  const collected = await collectRegistryList({
    registry,
    segments: ['packs'],
    itemKey: 'packs',
    fetchImpl,
    searchParams: {
      q: query,
      format: flags.format,
      license: flags.license,
      official: flags.official ? 'true' : undefined,
      agents: flags.agents ? 'true' : undefined,
      research: flags.research ? 'true' : undefined,
    },
  });
  const body = { ...collected.firstBody, packs: collected.items };
  delete body.nextCursor;
  validatePacksResponse(body);

  if (flags.json) print(JSON.stringify(body, null, 2));
  else print(renderSearchTable(body.packs));

  return { registry, url: collected.url, body };
}

export async function runHubInfo(
  args,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    homeDir,
    print = console.log,
  } = {}
) {
  const { positional, flags } = parseInfoArgs(args);
  const pack = parsePackName(positional[0]);
  const registry = resolveRegistryUrl({ value: flags.registry, env });
  const url = registryApiUrl(registry, ['packs', pack.publisher, pack.slug]);
  const headers = await optionalPublishHeaders(registry, { env, homeDir });
  const body = await getHubJson(url, { fetchImpl, headers });
  validatePackInfoResponse(body);

  if (flags.json) print(JSON.stringify(body, null, 2));
  else print(renderPackInfo(body));

  return { registry, url: String(url), body };
}

export async function runHubAdd(
  args,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    core,
    cwd = process.cwd(),
    homeDir,
    print = console.log,
    warn = console.error,
  } = {}
) {
  const { spec, flags } = parseAddArgs(args);
  if (!core)
    throw new Error('Could not load @knolo/core for Hub artifact validation.');
  const registry = resolveRegistryUrl({ value: flags.registry, env });
  const manifestUrl = registryApiUrl(registry, [
    'packs',
    spec.publisher,
    spec.slug,
    spec.version,
  ]);

  let manifest;
  let yanked = false;
  let rawBody;
  const manifestHeaders = await optionalPublishHeaders(registry, {
    env,
    homeDir,
  });
  try {
    rawBody = await getHubJson(manifestUrl, {
      fetchImpl,
      headers: manifestHeaders,
    });
    manifest = packManifestFromBody(rawBody, spec);
  } catch (error) {
    if (
      error instanceof RegistryError &&
      (error.status === 404 || error.code === 'not_found')
    ) {
      throw new Error('pack version not found');
    }
    if (
      error instanceof RegistryError &&
      (error.status === 410 || error.code === 'yanked')
    ) {
      rawBody = error.body;
      manifest = packManifestFromBody(error.body, spec);
      yanked = true;
    } else {
      throw error;
    }
  }

  if (manifest.yanked) yanked = true;
  if (yanked && !flags.force)
    throw new Error('version yanked; use --force to download yanked bytes');
  if (yanked)
    warn(
      `warning: downloading yanked version ${manifest.name}@${manifest.version}`
    );
  if (manifest.visibility === 'private') {
    const credentials = await requirePrivateCredentials(registry, {
      env,
      homeDir,
    });
    const signed = await getHubJson(
      registryApiUrl(registry, [
        'packs',
        spec.publisher,
        spec.slug,
        spec.version,
        'download',
      ]),
      { fetchImpl, headers: authorizationHeaders(credentials.token) }
    );
    manifest.url = assertSignedDownloadUrl(
      signed?.url,
      typeof rawBody?.url === 'string' ? rawBody.url : ''
    );
  }
  if (!manifest.url) throw new Error('artifact bytes are not stored yet');
  if (!PACK_SHA256_PATTERN.test(manifest.sha256))
    throw new Error('manifest sha256 is invalid');

  const artifactHome = homeDir || homedir();
  await validateLockfileUpdate({ cwd, registry, manifest, force: flags.force });
  const finalCachePath = cachePath(artifactHome, manifest.sha256);
  const tempDir = path.dirname(finalCachePath);
  const download = await downloadBlobToTemp(manifest.url, {
    tempDir,
    expectedSize: manifest.sizeBytes,
    fetchImpl,
  });
  const stagedFiles = [];
  try {
    if (download.sha256 !== manifest.sha256) {
      throw new Error(
        `artifact sha256 mismatch: expected ${manifest.sha256}, got ${download.sha256}`
      );
    }
    const bytes = await readArtifact(download.tempPath);
    const validation = await validateKnowledgeImage(core, bytes);
    if (
      manifest.format &&
      String(manifest.format).toUpperCase() !== validation.format
    ) {
      throw new Error(
        `artifact format mismatch: manifest=${manifest.format}, bytes=${validation.format}`
      );
    }
    if (validation.format === 'V5' && !manifest.stateRoot) {
      throw new Error('V5 artifact requires manifest stateRoot.');
    }
    if (
      manifest.stateRoot !== undefined &&
      manifest.stateRoot !== validation.stateRoot
    ) {
      throw new Error(
        `artifact stateRoot mismatch: expected ${manifest.stateRoot}, got ${validation.stateRoot || 'none'}`
      );
    }
    const stagedCachePath = await stageCachedArtifact(
      download.tempPath,
      finalCachePath
    );
    stagedFiles.push({ targetPath: finalCachePath, tempPath: stagedCachePath });
    let outputPath = finalCachePath;
    if (flags.out) {
      const stagedOutput = await stageArtifactCopy(
        download.tempPath,
        flags.out,
        cwd
      );
      stagedFiles.push(stagedOutput);
      outputPath = stagedOutput.targetPath;
    }
    const stagedLock = await stageLockfileUpdate({
      cwd,
      registry,
      manifest,
      force: flags.force,
    });
    stagedFiles.push({
      targetPath: stagedLock.path,
      tempPath: stagedLock.tempPath,
    });
    await commitStagedFiles(stagedFiles);
    const lock = { path: stagedLock.path, entry: stagedLock.entry };
    const result = { ...manifest, path: outputPath, lockfile: lock.path };
    if (result.visibility === 'private') delete result.url;
    if (flags.json) print(JSON.stringify(result, null, 2));
    else if (manifest.visibility === 'private') {
      print(`added ${manifest.name}@${manifest.version}`);
      print(`sha256 ${manifest.sha256}`);
      print('visibility private');
      print(`path   ${outputPath}`);
    } else {
      print(`added ${manifest.name}@${manifest.version}`);
      print(`sha256 ${manifest.sha256}`);
      print(`url    ${manifest.url}`);
      print(`path   ${outputPath}`);
    }
    return result;
  } finally {
    await unlinkIfPresent(download.tempPath);
    await Promise.all(
      stagedFiles.map(({ tempPath }) => unlinkIfPresent(tempPath))
    );
  }
}

export async function runHubLogin(
  args,
  {
    env = process.env,
    homeDir,
    input = process.stdin,
    output = process.stderr,
    print = console.log,
  } = {}
) {
  const { flags } = parseLoginArgs(args);
  const registry = resolveRegistryUrl({ value: flags.registry, env });
  print(
    `Create a token at ${registry}/dashboard/tokens (Sign in with GitHub).`
  );
  const token = (
    flags.token ??
    (await promptForToken({ input, output, forceStdin: flags.stdin }))
  ).trim();
  validateToken(token);
  const saved = await saveCredentials({ registry, token, env, homeDir });
  print(`logged in to ${saved.registry}`);
  print(`token ${saved.prefix}`);
  print('Authorization: Bearer kno_…');
  return saved;
}

export async function runHubWhoami(
  args,
  { env = process.env, homeDir, print = console.log } = {}
) {
  if (args.length) throw new Error('Usage: knolo whoami');
  const credentials = await loadCredentials({ env, homeDir });
  print(`registry ${credentials.registry}`);
  print(`token    ${credentials.prefix}`);
  return { registry: credentials.registry, prefix: credentials.prefix };
}

export async function runHubLogout(
  args,
  { env = process.env, homeDir, print = console.log } = {}
) {
  if (args.length) throw new Error('Usage: knolo logout');
  const result = await removeCredentials({ env, homeDir });
  print(result.removed ? 'logged out' : 'not logged in');
  return result;
}

export async function runHubPublish(
  args,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    cwd = process.cwd(),
    homeDir,
    print = console.log,
    warn = console.error,
    sleep = wait,
    pollIntervalMs = 1000,
    maxPollAttempts = 120,
  } = {}
) {
  const { packPath, flags } = parsePublishArgs(args);
  const packFile = path.resolve(cwd, packPath);
  const bytes = await readFile(packFile);
  if (bytes.length > MAX_ARTIFACT_BYTES)
    throw new Error('Artifact exceeds Hub’s 250 MB limit.');
  if (looksLikeKnowledgeImageV5(bytes)) {
    // With --json, stdout carries only the result object.
    const report = await preflightKnowledgeImage(
      bytes,
      flags,
      flags.json ? warn : print
    );
    if (!report.ok) {
      throw new Error('Publish preflight failed before any network request.');
    }
  }

  const credentials = await loadCredentials({ env, homeDir });
  const registry = resolveCredentialRegistry(
    flags.registry,
    credentials.registry
  );
  const authHeaders = authorizationHeaders(credentials.token);

  // The V5 preflight above is local. This request is the first network call:
  // it proves the stored dashboard token before any upload or publish mutation.
  const account = await getJson(registryApiUrl(registry, ['account']), {
    fetchImpl,
    headers: authHeaders,
  });
  const accountPublisher = extractPublisherHandle(account);
  if (
    flags.publisher &&
    accountPublisher &&
    flags.publisher !== accountPublisher
  ) {
    throw new Error(
      `Token is scoped to publisher ${accountPublisher}, not ${flags.publisher}.`
    );
  }
  const publisher = flags.publisher || accountPublisher;

  const sha256 = createSha256(bytes);
  const pathname = `sha256/${sha256}.knolo`;

  const grant = await postHubJson(
    hubApiUrl(registry, ['upload', 'token']),
    {
      sha256,
      contentLength: bytes.length,
      ...(flags.private ? { visibility: 'private' } : {}),
    },
    { fetchImpl, headers: authHeaders }
  );
  const upload = resolveUploadGrant(grant, sha256, {
    privatePack: Boolean(flags.private),
  });
  let blobUrl;
  if (upload.reused && !upload.url && flags.private) {
    blobUrl = undefined;
  } else if (upload.reused) {
    blobUrl = (
      flags.private ? assertPrivatePackBlobUrl : assertPublicPackBlobUrl
    )(upload.url, 'reused artifact').toString();
  } else {
    assertGrantPutUrl(upload.putUrl, 'upload grant', {
      allowPrivate: Boolean(flags.private),
    });
    const uploaded = await putBytes(upload.putUrl, bytes, {
      fetchImpl,
      headers: {
        'content-type': 'application/octet-stream',
        ...(upload.putHeaders || {}),
        'content-length': String(bytes.length),
      },
    });
    if (uploaded.pathname !== undefined && uploaded.pathname !== pathname) {
      throw new Error(
        `${flags.private ? 'Private' : 'Public'} Blob upload pathname is not locked to ${pathname}.`
      );
    }
    blobUrl = (
      flags.private ? assertPrivatePackBlobUrl : assertPublicPackBlobUrl
    )(uploaded.url, 'uploaded artifact').toString();
  }

  await postHubJson(
    hubApiUrl(registry, ['upload', 'complete']),
    {
      sha256,
      ...(blobUrl ? { url: blobUrl } : {}),
      sizeBytes: bytes.length,
      pathname,
      ...(flags.private ? { visibility: 'private' } : {}),
    },
    { fetchImpl, headers: authHeaders }
  );

  const verifyResponse = await postHubJson(
    registryApiUrl(registry, ['publish', 'verify']),
    { sha256 },
    {
      fetchImpl,
      headers: authHeaders,
    }
  );
  const jobId = extractId(verifyResponse, ['jobId', 'id', 'job']);
  if (!jobId)
    throw new Error('Hub verify response did not include a publish job id.');
  const job = await waitForPublishJob(registry, jobId, {
    fetchImpl,
    headers: authHeaders,
    sleep,
    pollIntervalMs,
    maxPollAttempts,
  });

  const draftPayload = {
    sha256,
    slug: flags.slug,
    version: flags.version,
    license: flags.license,
    attested: true,
    ...(flags.private ? { visibility: 'private' } : {}),
    ...(flags.readme !== undefined ? { readme: flags.readme } : {}),
    ...(flags.sources !== undefined ? { sources: flags.sources } : {}),
    ...(flags.intendedUse !== undefined
      ? { intendedUse: flags.intendedUse }
      : {}),
    ...(flags.categories ? { categories: flags.categories } : {}),
  };
  const draftResponse = await postHubJson(
    registryApiUrl(registry, ['publish', 'drafts']),
    draftPayload,
    {
      fetchImpl,
      headers: authHeaders,
    }
  );
  const draftId = extractId(draftResponse, ['draftId', 'id', 'draft']);
  if (!draftId)
    throw new Error('Hub draft response did not include a draft id.');

  const releaseResponse = await postHubJson(
    registryApiUrl(registry, ['publish', 'drafts', draftId, 'release']),
    undefined,
    {
      fetchImpl,
      headers: authHeaders,
    }
  );
  const name = `${publisher ? `${publisher}/` : ''}${flags.slug}`;
  const result = {
    registry,
    ...(publisher ? { publisher } : {}),
    name,
    slug: flags.slug,
    version: flags.version,
    sha256,
    sizeBytes: bytes.length,
    pathname,
    ...(flags.private ? { visibility: 'private' } : { url: blobUrl }),
    jobId: String(jobId),
    draftId: String(draftId),
    verification: job,
    release: releaseResponse,
  };

  if (flags.json) print(JSON.stringify(result, null, 2));
  else if (flags.private) {
    print(`published ${name}@${flags.version}`);
    print(`sha256     ${sha256}`);
    print('visibility private');
    print(`job        ${jobId}`);
  } else {
    print(`published ${name}@${flags.version}`);
    print(`sha256    ${sha256}`);
    print(`url       ${blobUrl}`);
    print(`job       ${jobId}`);
  }
  return result;
}

export async function runHubYank(
  args,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    homeDir,
    print = console.log,
  } = {}
) {
  const { spec, flags } = parseYankArgs(args);
  const credentials = await loadCredentials({ env, homeDir });
  const registry = resolveCredentialRegistry(
    flags.registry,
    credentials.registry
  );
  const response = await postJson(
    registryApiUrl(registry, [
      'packs',
      spec.publisher,
      spec.slug,
      spec.version,
      'yank',
    ]),
    undefined,
    {
      fetchImpl,
      headers: authorizationHeaders(credentials.token),
    }
  );
  const result = {
    registry,
    name: spec.name,
    version: spec.version,
    response,
  };
  if (flags.json) print(JSON.stringify(result, null, 2));
  else print(`yanked ${spec.name}@${spec.version}`);
  return result;
}

export function parsePublishArgs(args) {
  const positional = [];
  const flags = {};
  const valueFlags = new Map([
    ['--slug', 'slug'],
    ['--version', 'version'],
    ['--license', 'license'],
    ['--publisher', 'publisher'],
    ['--readme', 'readme'],
    ['--sources', 'sources'],
    ['--intended-use', 'intendedUse'],
    ['--registry', 'registry'],
  ]);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--private') {
      flags.private = true;
      continue;
    }
    if (arg === '--allow-private') {
      flags.allowPrivate = true;
      continue;
    }
    if (arg === '--allow-findings') {
      flags.allowFindings = true;
      continue;
    }
    if (arg === '--category') {
      const value = args[++i];
      if (value === undefined || value.startsWith('--')) {
        throw new Error('Missing value for --category');
      }
      flags.categories = [...(flags.categories ?? []), value];
      continue;
    }
    if (valueFlags.has(arg)) {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error(`Missing value for ${arg}`);
      flags[valueFlags.get(arg)] = value;
      continue;
    }
    if (arg.startsWith('--'))
      throw new Error(`Unknown flag for publish: ${arg}`);
    positional.push(arg);
  }

  if (
    positional.length !== 1 ||
    !flags.slug ||
    !flags.version ||
    !flags.license
  ) {
    throw new Error(
      'Usage: knolo publish <pack.knolo> --slug <slug> --version <version> --license <SPDX> [--publisher <handle>] [--readme <text>] [--sources <text>] [--intended-use <text>] [--category <id>] [--private] [--allow-private] [--allow-findings] [--json] [--registry <url>]'
    );
  }
  if (!/^[a-z0-9-]+$/.test(flags.slug))
    throw new Error(
      'Publish slug must contain lowercase letters, numbers, and hyphens.'
    );
  if (!flags.version.trim() || flags.version.includes('@'))
    throw new Error('Publish version must be a non-empty version without @.');
  if (!flags.license.trim()) throw new Error('Publish license is required.');
  if (flags.publisher && !/^[a-z0-9-]+$/.test(flags.publisher))
    throw new Error(
      'Publish publisher must contain lowercase letters, numbers, and hyphens.'
    );
  if (flags.categories) {
    flags.categories = normalizeCategories(flags.categories, {
      min: 1,
      max: 3,
    });
  }
  return { packPath: positional[0], flags };
}

export function parseYankArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--registry') {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error('Missing value for --registry');
      flags.registry = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown flag for yank: ${arg}`);
    positional.push(arg);
  }
  if (positional.length !== 1)
    throw new Error(
      'Usage: knolo yank <publisher>/<slug>@<version> [--json] [--registry <url>]'
    );
  const spec = parsePackSpec(positional[0]);
  if (spec.version === 'latest')
    throw new Error(
      'Yank requires an exact version: <publisher>/<slug>@<version>.'
    );
  return { spec, flags };
}

function authorizationHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

function planLimitError(error) {
  if (
    !(error instanceof RegistryError) ||
    error.status !== 402 ||
    error.code !== 'plan_limit'
  ) {
    return error;
  }
  const message =
    typeof error.body?.error === 'string' && error.body.error.trim()
      ? error.body.error.trim()
      : error.message;
  const upgrade =
    typeof error.body?.upgradeUrl === 'string'
      ? error.body.upgradeUrl.trim()
      : '';
  return new Error(upgrade ? `${message}\n${upgrade}` : message);
}

async function postHubJson(url, body, options) {
  try {
    return await postJson(url, body, options);
  } catch (error) {
    throw planLimitError(error);
  }
}

async function getHubJson(url, options) {
  try {
    return await getJson(url, options);
  } catch (error) {
    throw planLimitError(error);
  }
}

async function optionalPublishHeaders(registry, { env, homeDir } = {}) {
  const credentials = await readMatchingCredentials(registry, { env, homeDir });
  return credentials ? authorizationHeaders(credentials.token) : {};
}

export async function optionalHubHeaders(registry, options) {
  return optionalPublishHeaders(registry, options);
}

async function readMatchingCredentials(registry, { env, homeDir } = {}) {
  try {
    const credentials = await loadCredentials({ env, homeDir });
    if (
      normalizeRegistryUrl(credentials.registry) !==
      normalizeRegistryUrl(registry)
    ) {
      return undefined;
    }
    return credentials;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Not logged in')) {
      return undefined;
    }
    throw error;
  }
}

async function requirePrivateCredentials(registry, { env, homeDir } = {}) {
  let credentials;
  try {
    credentials = await loadCredentials({ env, homeDir });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Not logged in')) {
      throw new Error('Private packs require a Hub token. Run knolo login.');
    }
    throw error;
  }
  resolveCredentialRegistry(registry, credentials.registry);
  return credentials;
}

function packManifestFromBody(body, spec) {
  const manifest = validatePackManifest(body, {
    expectedName: spec.name,
    requestedVersion: spec.version,
  });
  if (body?.visibility === 'private') manifest.visibility = 'private';
  return manifest;
}

function resolveCredentialRegistry(requestedRegistry, storedRegistry) {
  const stored = normalizeRegistryUrl(storedRegistry);
  if (!requestedRegistry) return stored;
  const requested = normalizeRegistryUrl(requestedRegistry);
  if (requested !== stored) {
    throw new Error(
      `Stored credentials belong to ${stored}; refusing to send them to ${requested}. Log in to the requested registry first.`
    );
  }
  return requested;
}

function hubApiUrl(registry, segments) {
  const url = new URL(registry);
  url.pathname = `/api/${segments.map((segment) => encodeURIComponent(String(segment))).join('/')}`;
  return url;
}

function looksLikeKnowledgeImageV5(bytes) {
  return (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).toString('latin1') === 'KNLOV5\0\0'
  );
}

async function loadPublishCore() {
  const dist = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../core/dist/index.js'
  );
  let last = 'missing';
  for (const candidate of [dist, '@knolo/core']) {
    try {
      const loaded = await import(
        candidate.startsWith('@') ? candidate : pathToFileURL(candidate).href
      );
      if (loaded.isKnowledgeImageV5 && loaded.checkKnowledgePublishV5)
        return loaded;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
  }
  throw new Error(
    `Could not load @knolo/core. Build packages/core first. (${last})`
  );
}

async function preflightKnowledgeImage(bytes, flags, print) {
  const core = await loadPublishCore();
  if (!core.isKnowledgeImageV5(bytes)) {
    return { ok: true };
  }
  const report = core.checkKnowledgePublishV5(bytes, {
    license: flags.license,
    allowPrivate: Boolean(flags.allowPrivate),
    allowFindings: Boolean(flags.allowFindings),
  });
  print(
    `preflight ${report.ok ? 'ok' : 'failed'} chunks ${report.chunks} bytes ${report.bytes} sha256 ${report.sha256} stateRoot ${report.stateRoot}`
  );
  if (report.overrides.length > 0) {
    print(`preflight override ${report.overrides.join(' ')}`);
  }
  for (const line of report.confirmations) print(line);
  for (const finding of report.findings) {
    print(`preflight finding ${finding.code} ${finding.detail}`);
  }
  return report;
}

function createSha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function resolveUploadGrant(body, sha256, { privatePack = false } = {}) {
  const pathname = body?.pathname || body?.upload?.pathname;
  const expectedPathname = `sha256/${sha256}.knolo`;
  if (typeof pathname !== 'string' || pathname !== expectedPathname) {
    throw new Error(
      `Hub upload pathname is not locked to ${expectedPathname}.`
    );
  }

  const reusedUrl =
    (body?.reused && (body?.artifact?.url || body?.url)) || body?.artifact?.url;
  if (typeof reusedUrl === 'string' && reusedUrl) {
    return { reused: true, pathname, url: reusedUrl };
  }
  if (body?.reused === true && privatePack) {
    return { reused: true, pathname };
  }

  const upload =
    body?.upload && typeof body.upload === 'object' ? body.upload : body;
  if (!upload || typeof upload.url !== 'string' || !upload.url) {
    if (body?.clientToken || upload?.clientToken) {
      throw new Error(
        'Hub returned a Blob client token without upload.url. This CLI PUTs to upload.url; it does not use PACKS_READ_WRITE_TOKEN.'
      );
    }
    throw new Error('Hub upload token response is missing upload.url.');
  }
  return {
    reused: false,
    pathname,
    putUrl: upload.url,
    putHeaders:
      upload.headers && typeof upload.headers === 'object'
        ? upload.headers
        : {},
  };
}

function assertGrantPutUrl(value, label, { allowPrivate = false } = {}) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Hub ${label} URL is invalid.`);
  }
  if (url.protocol !== 'https:')
    throw new Error(`Hub ${label} URL must use HTTPS.`);
  const hostname = url.hostname.toLowerCase();
  if (
    (!allowPrivate &&
      (hostname.includes('.private.') || hostname.startsWith('private.'))) ||
    isPrivateOrLocalIp(hostname) ||
    isLocalOnlyHostname(hostname)
  ) {
    throw new Error(
      `Refusing private Blob URL for ${label}; Hub verification requires a public Blob URL.`
    );
  }
  return url;
}

function assertSignedDownloadUrl(value, storedUrl) {
  if (typeof value !== 'string' || !value) {
    throw new Error('Hub did not return a signed download URL.');
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Hub signed download URL is invalid.');
  }
  if (url.protocol !== 'https:')
    throw new Error('Hub signed download URL must use HTTPS.');
  const hostname = url.hostname.toLowerCase();
  if (isPrivateOrLocalIp(hostname) || isLocalOnlyHostname(hostname)) {
    throw new Error('Hub signed download URL must not be local.');
  }
  if (storedUrl && value === storedUrl) {
    throw new Error('Refusing the stored private Blob URL.');
  }
  if (
    (hostname.includes('.private.') || hostname.startsWith('private.')) &&
    !url.search
  ) {
    throw new Error('Refusing the stored private Blob URL.');
  }
  return url.toString();
}

function extractPublisherHandle(account) {
  const candidates = [
    account?.publisherHandle,
    account?.publisher?.handle,
    account?.publisher?.slug,
    account?.handle,
    account?.account?.handle,
    account?.account?.publisherHandle,
    account?.account?.publisher?.handle,
    account?.user?.handle,
    account?.user?.publisherHandle,
    account?.publishers?.[0]?.handle,
    account?.publishers?.[0]?.slug,
    typeof account?.publisher === 'string' ? account.publisher : undefined,
  ];
  return candidates
    .find((value) => typeof value === 'string' && value.trim())
    ?.trim();
}

function assertPublicBlobUrl(value, label) {
  if (typeof value !== 'string' || value.includes('.private.')) {
    throw new Error(
      `Refusing private Blob URL for ${label}; Hub verification requires a public Blob URL.`
    );
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Hub ${label} URL is invalid.`);
  }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== 'https:')
    throw new Error(`Hub ${label} URL must use HTTPS.`);
  if (
    hostname.includes('.private.') ||
    hostname.startsWith('private.') ||
    isPrivateOrLocalIp(hostname)
  ) {
    throw new Error(
      `Refusing private Blob URL for ${label}; Hub verification requires a public Blob URL.`
    );
  }
  if (isLocalOnlyHostname(hostname)) {
    throw new Error(
      `Refusing local-only Blob URL for ${label}; Hub verification requires a public Blob URL.`
    );
  }
  return url;
}

function assertPublicPackBlobUrl(value, label) {
  const url = assertPublicBlobUrl(value, label);
  const hostname = url.hostname.toLowerCase();
  const blobHost =
    hostname === 'blob.vercel-storage.com' ||
    hostname.endsWith('.blob.vercel-storage.com');
  if (!blobHost || hostname.includes('.private.')) {
    throw new Error(
      `Hub ${label} URL must be a public Vercel Blob pack URL (not a signed grant URL).`
    );
  }
  return url;
}

function assertPrivatePackBlobUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Hub ${label} URL is invalid.`);
  }
  if (url.protocol !== 'https:')
    throw new Error(`Hub ${label} URL must use HTTPS.`);
  const hostname = url.hostname.toLowerCase();
  if (isPrivateOrLocalIp(hostname) || isLocalOnlyHostname(hostname)) {
    throw new Error(
      `Refusing local-only Blob URL for ${label}; a private pack uses a private Blob host.`
    );
  }
  const blobHost =
    hostname === 'blob.vercel-storage.com' ||
    hostname.endsWith('.blob.vercel-storage.com');
  const privateHost =
    hostname.includes('.private.') || hostname.startsWith('private.');
  if (!blobHost || !privateHost) {
    throw new Error(`Hub ${label} URL must be a private Vercel Blob pack URL.`);
  }
  return url;
}

function isLocalOnlyHostname(hostname) {
  const normalized = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return (
    LOCAL_ONLY_HOSTNAMES.has(normalized) ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.home.arpa')
  );
}

const MAX_POLL_INTERVAL_MS = 2_147_483_647;

export function isPrivateOrLocalIp(hostname) {
  if (typeof hostname !== 'string') return false;
  const unbracketed = hostname.replace(/^\[|\]$/g, '');
  const zoneIndex = unbracketed.indexOf('%');
  const normalized =
    zoneIndex >= 0 ? unbracketed.slice(0, zoneIndex) : unbracketed;
  const version = isIP(normalized);
  if (version === 4) return zoneIndex < 0 && isPrivateIpv4(normalized);
  if (version !== 6) return false;
  if (zoneIndex >= 0) return true;

  const words = parseIpv6Words(normalized);
  if (!words) return true;
  const first = words[0];
  const allZero = words.every((word) => word === 0);
  const loopback =
    words.slice(0, 7).every((word) => word === 0) && words[7] === 1;
  const uniqueLocal = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const siteLocal = (first & 0xffc0) === 0xfec0;
  const multicast = (first & 0xff00) === 0xff00;
  const discard =
    first === 0x0100 && words[1] === 0 && words[2] === 0 && words[3] === 0;
  const documentation = first === 0x2001 && words[1] === 0x0db8;
  const teredo = first === 0x2001 && words[1] === 0x0000;
  const nat64WellKnown =
    first === 0x0064 &&
    words[1] === 0xff9b &&
    words[2] === 0 &&
    words[3] === 0 &&
    words[4] === 0 &&
    words[5] === 0;
  const nat64Local =
    first === 0x0064 && words[1] === 0xff9b && words[2] === 0x0001;
  const ipv4Compatible = words.slice(0, 6).every((word) => word === 0);
  const ipv4Translated =
    words.slice(0, 4).every((word) => word === 0) &&
    words[4] === 0xffff &&
    words[5] === 0;
  const sixToFour = first === 0x2002;
  const mappedIpv4 =
    words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff;
  const mappedAddress = mappedIpv4
    ? `${words[6] >> 8}.${words[6] & 0xff}.${words[7] >> 8}.${words[7] & 0xff}`
    : undefined;
  return (
    allZero ||
    loopback ||
    uniqueLocal ||
    linkLocal ||
    siteLocal ||
    multicast ||
    discard ||
    documentation ||
    teredo ||
    nat64WellKnown ||
    nat64Local ||
    ipv4Compatible ||
    ipv4Translated ||
    sixToFour ||
    (mappedAddress ? isPrivateIpv4(mappedAddress) : false)
  );
}

function isPrivateIpv4(value) {
  const octets = value.split('.').map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  )
    return false;
  const [first, second] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && (second === 0 || second === 168)) ||
    (first === 198 && (second === 18 || second === 19)) ||
    first >= 224
  );
}

function parseIpv6Words(value) {
  const sections = value.toLowerCase().split('::');
  if (sections.length > 2) return undefined;
  const left = parseIpv6Section(sections[0]);
  const right = sections.length === 2 ? parseIpv6Section(sections[1]) : [];
  if (!left || !right) return undefined;
  const zeroCount = sections.length === 2 ? 8 - left.length - right.length : 0;
  if (
    zeroCount < (sections.length === 2 ? 1 : 0) ||
    left.length + right.length + zeroCount !== 8
  )
    return undefined;
  return [...left, ...new Array(zeroCount).fill(0), ...right];
}

function parseIpv6Section(section) {
  if (!section) return [];
  const words = [];
  for (const part of section.split(':')) {
    if (part.includes('.')) {
      const octets = part.split('.').map(Number);
      if (
        octets.length !== 4 ||
        octets.some(
          (octet) => !Number.isInteger(octet) || octet < 0 || octet > 255
        )
      )
        return undefined;
      words.push((octets[0] << 8) | octets[1], (octets[2] << 8) | octets[3]);
    } else {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return undefined;
      words.push(Number.parseInt(part, 16));
    }
  }
  return words;
}

function extractId(body, keys) {
  for (const key of keys) {
    const value = body?.[key];
    if (typeof value === 'string' && value) return value;
    if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
    if (value && typeof value === 'object') {
      if (typeof value.id === 'string' && value.id) return value.id;
      if (typeof value.id === 'number' && Number.isSafeInteger(value.id))
        return value.id;
      if (typeof value.jobId === 'string' && value.jobId) return value.jobId;
      if (typeof value.draftId === 'string' && value.draftId)
        return value.draftId;
    }
  }
  return undefined;
}

async function waitForPublishJob(
  registry,
  jobId,
  {
    fetchImpl,
    headers,
    sleep: sleepImpl = wait,
    pollIntervalMs = 1000,
    maxPollAttempts = 120,
  } = {}
) {
  if (
    typeof maxPollAttempts !== 'number' ||
    Object.is(maxPollAttempts, -0) ||
    !Number.isSafeInteger(maxPollAttempts) ||
    maxPollAttempts < 1
  )
    throw new Error('maxPollAttempts must be a positive integer.');
  if (
    typeof pollIntervalMs !== 'number' ||
    !Number.isFinite(pollIntervalMs) ||
    Object.is(pollIntervalMs, -0) ||
    pollIntervalMs < 0 ||
    pollIntervalMs > MAX_POLL_INTERVAL_MS
  )
    throw new Error(
      `pollIntervalMs must be a non-negative number up to ${MAX_POLL_INTERVAL_MS}.`
    );

  for (let attempt = 0; attempt < maxPollAttempts; attempt++) {
    if (attempt > 0 && pollIntervalMs > 0) await sleepImpl(pollIntervalMs);
    const body = await getHubJson(
      registryApiUrl(registry, ['publish', 'jobs', jobId]),
      { fetchImpl, headers }
    );
    const job = body?.job && typeof body.job === 'object' ? body.job : body;
    const status = String(job?.status || job?.state || '').toLowerCase();
    if (
      [
        'passed',
        'pass',
        'complete',
        'completed',
        'succeeded',
        'success',
      ].includes(status)
    )
      return job;
    if (['failed', 'failure', 'error', 'rejected'].includes(status)) {
      const detail = job?.error || job?.message || body?.error;
      throw new Error(
        `Hub publish verification failed${detail ? `: ${detail}` : '.'}`
      );
    }
  }

  throw new Error(
    `Timed out waiting for Hub publish verification job ${jobId}.`
  );
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function parseAddArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--force' || arg === '--json') {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (['--out', '--registry'].includes(arg)) {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error(`Missing value for ${arg}`);
      flags[arg.slice(2)] = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown flag for add: ${arg}`);
    positional.push(arg);
  }
  if (positional.length !== 1)
    throw new Error(
      'Usage: knolo add <publisher>/<slug>[@<version>] [--out <path>] [--force] [--json] [--registry <url>]'
    );
  return { spec: parsePackSpec(positional[0]), flags };
}

export function parseLoginArgs(args) {
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--stdin') {
      flags.stdin = true;
      continue;
    }
    if (arg === '--token' || arg === '--registry') {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error(`Missing value for ${arg}`);
      flags[arg.slice(2)] = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown flag for login: ${arg}`);
    throw new Error(
      'Usage: knolo login [--token kno_…] [--stdin] [--registry <url>]'
    );
  }
  return { flags };
}

export function isHubAddInvocation(args) {
  if (!args.length) return false;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (['--out', '--registry'].includes(arg)) {
      if (args[i + 1] !== undefined && !args[i + 1].startsWith('--')) i += 1;
      continue;
    }
    if (arg === '--force' || arg === '--json') continue;
    if (arg.startsWith('--')) return false;
    positional.push(arg);
  }
  if (positional.length !== 1) return false;
  try {
    parsePackSpec(positional[0]);
    return true;
  } catch {
    return false;
  }
}

export function parseSearchArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (
      arg === '--json' ||
      arg === '--official' ||
      arg === '--agents' ||
      arg === '--research'
    ) {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (['--format', '--license', '--registry'].includes(arg)) {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error(`Missing value for ${arg}`);
      flags[arg.slice(2)] = value;
      continue;
    }
    if (arg.startsWith('--'))
      throw new Error(`Unknown flag for search: ${arg}`);
    positional.push(arg);
  }

  const query = positional.join(' ').trim();
  if (!query)
    throw new Error(
      'Usage: knolo search <query> [--format V4|V5] [--license <id>] [--official] [--agents] [--research] [--json] [--registry <url>]'
    );
  if (
    flags.format &&
    !['V4', 'V5'].includes(String(flags.format).toUpperCase())
  ) {
    throw new Error('--format must be V4 or V5.');
  }
  if (flags.format) flags.format = String(flags.format).toUpperCase();
  return { query, flags };
}

export function parseInfoArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') {
      flags.json = true;
      continue;
    }
    if (arg === '--registry') {
      const value = args[++i];
      if (value === undefined || value.startsWith('--'))
        throw new Error('Missing value for --registry');
      flags.registry = value;
      continue;
    }
    if (arg.startsWith('--')) throw new Error(`Unknown flag for info: ${arg}`);
    positional.push(arg);
  }
  if (positional.length !== 1)
    throw new Error(
      'Usage: knolo info <publisher>/<slug> [--json] [--registry <url>]'
    );
  return { positional, flags };
}

function validatePacksResponse(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.packs)) {
    throw new Error('Registry returned an invalid packs response.');
  }
}

function validatePackInfoResponse(body) {
  if (
    !body ||
    typeof body !== 'object' ||
    typeof body.name !== 'string' ||
    !body.pack ||
    typeof body.pack !== 'object'
  ) {
    throw new Error('Registry returned an invalid pack response.');
  }
}

async function validateKnowledgeImage(core, bytes) {
  if (core.isKnowledgeImageV5?.(bytes)) {
    try {
      const verification = core.verifyKnowledgeImageV5(bytes);
      return { format: 'V5', stateRoot: verification.stateRoot };
    } catch (error) {
      throw new Error(
        `invalid V5 Knowledge Image: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  if (core.isPackV4?.(buffer)) {
    try {
      await core.mountPack({ src: bytes });
      return { format: 'V4' };
    } catch (error) {
      throw new Error(
        `invalid V4 Knowledge Image: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  throw new Error('not a Knowledge Image');
}

async function stageArtifactCopy(sourcePath, outputPath, cwd) {
  const targetPath = path.resolve(cwd, outputPath);
  await mkdir(path.dirname(targetPath), { recursive: true });
  const tempPath = `${targetPath}.tmp-${process.pid}-${randomUUID()}`;
  try {
    await copyFile(sourcePath, tempPath);
    await chmod(tempPath, 0o644);
    return { targetPath, tempPath };
  } catch (error) {
    await unlinkIfPresent(tempPath);
    throw error;
  }
}

async function commitStagedFiles(entries) {
  const targets = new Set();
  const records = entries.map((entry) => {
    if (targets.has(entry.targetPath))
      throw new Error(`Install paths must be unique: ${entry.targetPath}`);
    targets.add(entry.targetPath);
    return {
      ...entry,
      backupPath: `${entry.targetPath}.backup-${process.pid}-${randomUUID()}`,
      hadOriginal: false,
      committed: false,
    };
  });

  try {
    for (const record of records) {
      const existing = await statIfPresent(record.targetPath);
      if (existing?.isDirectory())
        throw new Error(`Cannot replace directory at ${record.targetPath}.`);
    }

    for (const record of records) {
      if (await pathExists(record.targetPath)) {
        record.hadOriginal = true;
        await rename(record.targetPath, record.backupPath);
      }
      await rename(record.tempPath, record.targetPath);
      record.committed = true;
    }
  } catch (error) {
    for (const record of [...records].reverse()) {
      if (record.committed) await unlinkIfPresent(record.targetPath);
      if (record.hadOriginal && (await pathExists(record.backupPath))) {
        await unlinkIfPresent(record.targetPath);
        await rename(record.backupPath, record.targetPath);
      }
    }
    throw error;
  }

  for (const record of records) {
    if (record.hadOriginal)
      await unlinkIfPresent(record.backupPath).catch(() => {});
  }
}

async function statIfPresent(filePath) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function pathExists(filePath) {
  return Boolean(await statIfPresent(filePath));
}

async function unlinkIfPresent(filePath) {
  try {
    await unlink(filePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

export function renderSearchTable(packs) {
  if (!packs.length) return 'No packs found.';

  const rows = packs.map((pack) =>
    [
      pack.id || pack.name || `${pack.publisher || ''}/${pack.slug || ''}`,
      pack.version ?? '',
      pack.format ?? '',
      pack.license ?? '',
      pack.pulls ?? 0,
      pack.description ?? '',
    ].map((value) => String(value))
  );
  const widths = [24, 9, 6, 11, 8];
  const header = [
    'NAME',
    'VERSION',
    'FORMAT',
    'LICENSE',
    'PULLS',
    'DESCRIPTION',
  ];
  const formatRow = (row) =>
    [
      pad(truncate(row[0], widths[0]), widths[0]),
      pad(truncate(row[1], widths[1]), widths[1]),
      pad(truncate(row[2], widths[2]), widths[2]),
      pad(truncate(row[3], widths[3]), widths[3]),
      pad(truncate(row[4], widths[4]), widths[4]),
      truncate(row[5], 72),
    ]
      .join('  ')
      .trimEnd();

  return [formatRow(header), ...rows.map(formatRow)].join('\n');
}

export function renderPackInfo(body) {
  const pack = body.pack || {};
  const latest = body.latest || {};
  const lines = [
    `name        ${body.name}`,
    `description ${body.description || pack.description || ''}`,
    `publisher   ${body.publisher || pack.publisher || ''}`,
    `slug        ${body.slug || pack.slug || ''}`,
    `format      ${pack.format || ''}`,
    `version     ${pack.version || latest.version || ''}`,
    `license     ${pack.license || latest.license || ''}`,
    `sizeBytes   ${pack.sizeBytes ?? latest.sizeBytes ?? 0}`,
    `docs        ${pack.docs ?? 0}`,
    `blocks      ${pack.blocks ?? 0}`,
    `namespaces  ${Array.isArray(pack.namespaces) ? pack.namespaces.join(', ') : ''}`,
    `pulls       ${pack.pulls ?? 0}`,
    `stars       ${pack.stars ?? 0}`,
    `topics      ${Array.isArray(pack.topics) ? pack.topics.join(', ') : ''}`,
    `latest      ${latest.version || ''}`,
    `sha256      ${latest.sha256 || pack.sha256 || ''}`,
  ];
  const privatePack =
    body.visibility === 'private' ||
    pack.visibility === 'private' ||
    latest.visibility === 'private';
  lines.push(
    privatePack
      ? 'visibility  private'
      : `url         ${latest.url || pack.blobUrl || ''}`
  );
  return lines.join('\n');
}

function truncate(value, width) {
  if (value.length <= width) return value;
  if (width <= 1) return '…'.slice(0, width);
  return `${value.slice(0, width - 1)}…`;
}

function pad(value, width) {
  return value.padEnd(width, ' ');
}
