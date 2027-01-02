/**
 * knolo compose / knolo attest
 *
 * Offline composition and attestation. This file does not fetch Hub.
 * `used` means a query or a KAR evaluation ran. It is not a truth verdict.
 * Hub `attested: true` is a listing flag and is not an attestation root.
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCoreModule } from './load-core.mjs';
import {
  KAR_CLI_MAX_IMAGE_BYTES,
  KAR_CLI_MAX_TEXT_BYTES,
  readBounded,
  readBoundedJson,
} from './kar-limits.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const COMPOSE_USAGE = `Usage:
  knolo compose create --members members.json --out composition/ [--host knowledge.knolo] [--host-knowledge-root <digest>] [--availability material|digest] [--policy policy.json]
  knolo compose verify <composition/> [--require-material] [--member alias=path]... [--host knowledge.knolo]
  knolo compose excerpt --image knowledge.knolo --object <id> [--object <id>] --out excerpt.json
  knolo compose query --composition composition/ --eql "..." [--question "..."] [--json]

Members use composition-members-1. Paths stay in that file and in bundle.json. They are not part of compositionRoot.
availability material requires bytes. digest commits to digests only.
A composition does not change the host image. statement used is not SATISFIED and is not a claim verdict.
Hub attested: true is unrelated.`;

const ATTEST_USAGE = `Usage:
  knolo attest create --composition composition/composition.json --subject composition --statement mount|used|cited --out attestation.json [--alias <alias>] [--kar-root <digest> --knowledge-root <digest> --state-root <digest>] [--sign-key key.json --principal <id> --key-id <id> --issued-at <ms> --expires-at <ms> --keyring keyring.json]
  knolo attest verify <attestation.json> [--composition composition.json] [--public-key key.json] [--keyring keyring.json] [--now <ms>] [--content-only]
  knolo verify-attestation <attestation.json> [same verify flags]

statement used means a query or KAR evaluation ran. It does not mean the claim is true or false.
Hub attested: true is a listing flag, not this attestation root.
Signing requires caller-supplied issued-at and expires-at. The CLI does not read the clock.`;

const SUBCOMMAND_SPECS = new Map([
  [
    'compose create',
    {
      maxPositionals: 0,
      flags: new Set([
        '--members',
        '--out',
        '--host',
        '--host-knowledge-root',
        '--host-state-root',
        '--host-object-root',
        '--host-commit-digest',
        '--availability',
        '--policy',
        '--json',
      ]),
    },
  ],
  [
    'compose verify',
    {
      maxPositionals: 1,
      flags: new Set(['--member', '--host', '--require-material']),
    },
  ],
  [
    'compose excerpt',
    {
      maxPositionals: 0,
      flags: new Set(['--image', '--object', '--out']),
    },
  ],
  [
    'compose query',
    {
      maxPositionals: 0,
      flags: new Set([
        '--composition',
        '--eql',
        '--question',
        '--policy',
        '--principal',
        '--json',
        '--require-queryable',
        '--require-policy',
      ]),
    },
  ],
  [
    'attest create',
    {
      maxPositionals: 0,
      flags: new Set([
        '--composition',
        '--subject',
        '--statement',
        '--out',
        '--alias',
        '--kar-root',
        '--knowledge-root',
        '--state-root',
        '--sign-key',
        '--principal',
        '--key-id',
        '--issued-at',
        '--expires-at',
        '--keyring',
      ]),
    },
  ],
  [
    'attest verify',
    {
      maxPositionals: 1,
      flags: new Set([
        '--composition',
        '--public-key',
        '--keyring',
        '--now',
        '--content-only',
      ]),
    },
  ],
]);

export async function runComposeCli(command, args) {
  if (command === 'verify-attestation') {
    return attestVerify(parseFlags(args, 'attest verify', ATTEST_USAGE));
  }
  if (command === 'attest') {
    const sub = args[0];
    if (sub === 'create')
      return attestCreate(
        parseFlags(args.slice(1), 'attest create', ATTEST_USAGE)
      );
    if (sub === 'verify')
      return attestVerify(
        parseFlags(args.slice(1), 'attest verify', ATTEST_USAGE)
      );
    throw new Error(`Unknown attest command.\n${ATTEST_USAGE}`);
  }
  if (command !== 'compose') throw new Error(`Unknown command ${command}`);
  const sub = args[0];
  if (sub === 'create')
    return composeCreate(
      parseFlags(args.slice(1), 'compose create', COMPOSE_USAGE)
    );
  if (sub === 'verify')
    return composeVerify(
      parseFlags(args.slice(1), 'compose verify', COMPOSE_USAGE)
    );
  if (sub === 'excerpt')
    return composeExcerpt(
      parseFlags(args.slice(1), 'compose excerpt', COMPOSE_USAGE)
    );
  if (sub === 'query')
    return composeQuery(
      parseFlags(args.slice(1), 'compose query', COMPOSE_USAGE)
    );
  throw new Error(`Unknown compose command.\n${COMPOSE_USAGE}`);
}

async function composeCreate(flags) {
  const api = await loadComposition();
  const out = resolve(required(flags, 'out'));
  if (isSymlink(out)) throw new Error(`Unsafe path ${out}`);
  if (pathOccupied(path.join(out, 'composition.json')))
    throw new Error(
      `Refusing to overwrite ${path.join(out, 'composition.json')}`
    );
  if (pathOccupied(path.join(out, 'bundle.json')))
    throw new Error(`Refusing to overwrite ${path.join(out, 'bundle.json')}`);
  const availability = flags.availability ?? 'material';
  if (availability !== 'material' && availability !== 'digest')
    throw new Error('--availability must be material or digest.');
  const membersFile = readBoundedJson(required(flags, 'members'));
  if (
    !membersFile ||
    membersFile.format !== 'composition-members-1' ||
    membersFile.version !== 1 ||
    !Array.isArray(membersFile.members)
  ) {
    throw new Error('members file must be composition-members-1.');
  }
  const host = readHost(flags, availability);
  const prepared = membersFile.members.map((entry) =>
    readMember(entry, availability)
  );
  try {
    bindSidecars(api, host, prepared);
  } catch (error) {
    return failClosed(error);
  }
  const domainPackRoot = prepared.some(
    (item) => item.kind === 'domain-pack' && item.files
  )
    ? await domainResolver()
    : undefined;
  let created;
  try {
    created = api.createCompositionRecord({
      ...(host.input ? { host: host.input } : {}),
      members: prepared.map((item) => item.input),
      availability,
      ...(flags.policy ? { policy: readBoundedJson(flags.policy) } : {}),
      ...(domainPackRoot ? { domainPackRoot } : {}),
      karBinder: api.karCompositionBinder,
    });
  } catch (error) {
    return failClosed(error);
  }
  const verdict = api.verifyCompositionRecord(created.record, {
    ...(host.bytes ? { hostBytes: host.bytes } : {}),
    members: materialMap(prepared),
    ...(domainPackRoot ? { domainPackRoot } : {}),
    karBinder: api.karCompositionBinder,
  });
  if (!verdict.ok) {
    console.log(verdict.code);
    process.exitCode = 1;
    return;
  }
  const files = [];
  const bundleMembers = [];
  if (host.bytes) {
    files.push({ path: 'host.knolo', bytes: host.bytes });
  }
  for (const item of prepared)
    collectMemberFiles(item, files, bundleMembers, created.record);
  const recordText = `${JSON.stringify(created.record, null, 2)}\n`;
  files.push({ path: 'composition.json', bytes: Buffer.from(recordText) });
  const bundle = {
    format: 'composition-bundle-1',
    version: 1,
    compositionRoot: created.compositionRoot,
    ...(host.bytes
      ? { host: { path: 'host.knolo', sha256: digest(host.bytes) } }
      : {}),
    members: bundleMembers,
    files: files
      .map((file) => ({ path: file.path, sha256: digest(file.bytes) }))
      .sort((left, right) =>
        left.path < right.path ? -1 : left.path > right.path ? 1 : 0
      ),
  };
  mkdirSync(out, { recursive: true });
  for (const file of files) {
    if (file.path === 'composition.json') continue;
    const target = safeJoin(out, file.path, { checkSymlinks: true });
    mkdirSync(path.dirname(target), { recursive: true });
    writeExclusiveFile(target, file.bytes, target);
  }
  const bundlePath = safeJoin(out, 'bundle.json', { checkSymlinks: true });
  writeExclusiveFile(
    bundlePath,
    `${JSON.stringify(bundle, null, 2)}\n`,
    bundlePath
  );
  const compositionJsonPath = safeJoin(out, 'composition.json', {
    checkSymlinks: true,
  });
  writeExclusiveFile(compositionJsonPath, recordText, compositionJsonPath);
  if (flags.json)
    console.log(
      JSON.stringify(
        { compositionRoot: created.compositionRoot, availability },
        null,
        2
      )
    );
  else console.log(`${created.compositionRoot}\n${out}`);
}

async function composeVerify(flags) {
  const directory = flags._[0];
  if (!directory)
    throw new Error(`Missing composition directory.\n${COMPOSE_USAGE}`);
  try {
    return await verifyDirectory(flags, directory);
  } catch (error) {
    return failClosed(error);
  }
}

async function verifyDirectory(flags, directory) {
  const api = await loadComposition();
  const dir = resolve(directory);
  const record = readBoundedJson(path.join(dir, 'composition.json'));
  const bundle = existsSync(path.join(dir, 'bundle.json'))
    ? readBoundedJson(path.join(dir, 'bundle.json'))
    : null;
  const overrides = new Map();
  for (const pair of flags.member ?? []) {
    const split = pair.indexOf('=');
    if (split <= 0) throw new Error('--member must be alias=path.');
    overrides.set(pair.slice(0, split), pair.slice(split + 1));
  }
  const hostBytes = flags.host
    ? readBounded(flags.host, KAR_CLI_MAX_IMAGE_BYTES)
    : bundle?.host
      ? readBundleFile(dir, bundle, bundle.host.path)
      : undefined;
  const members = {};
  const parsed = api.parseCompositionRecord(record);
  for (const member of parsed.members) {
    const loaded = loadMemberBytes(dir, bundle, member, overrides);
    if (loaded) members[member.alias] = loaded;
  }
  const needsDomain = Object.values(members).some(
    (item) => item && 'files' in item
  );
  const domainPackRoot = needsDomain ? await domainResolver() : undefined;
  const verdict = api.verifyCompositionRecord(record, {
    ...(hostBytes ? { hostBytes } : {}),
    members,
    requireMaterial: flags['require-material'] === true,
    ...(domainPackRoot ? { domainPackRoot } : {}),
    karBinder: api.karCompositionBinder,
  });
  if (!verdict.ok) {
    console.log(verdict.code);
    process.exitCode = 1;
    return;
  }
  console.log(
    verdict.availability === 'digest' ? 'VERIFIED digest-bound' : 'VERIFIED'
  );
}

async function composeExcerpt(flags) {
  const api = await loadComposition();
  const out = resolve(required(flags, 'out'));
  if (pathOccupied(out)) throw new Error(`Refusing to overwrite ${out}`);
  const image = readBounded(required(flags, 'image'), KAR_CLI_MAX_IMAGE_BYTES);
  const objectIds = flags.object ?? [];
  if (objectIds.length === 0)
    throw new Error('excerpt requires at least one --object.');
  let created;
  try {
    created = api.createBoundedExcerpt({ image, objectIds });
  } catch (error) {
    return failClosed(error);
  }
  mkdirSync(path.dirname(out), { recursive: true });
  writeExclusiveFile(out, `${JSON.stringify(created.excerpt, null, 2)}\n`, out);
  console.log(created.excerptRoot);
}

async function composeQuery(flags) {
  const api = await loadComposition();
  const directory = required(flags, 'composition');
  const dir = resolve(directory);
  const record = readBoundedJson(path.join(dir, 'composition.json'));
  const bundle = existsSync(path.join(dir, 'bundle.json'))
    ? readBoundedJson(path.join(dir, 'bundle.json'))
    : null;
  const parsed = api.parseCompositionRecord(record);
  const hostBytes = bundle?.host
    ? readBundleFile(dir, bundle, bundle.host.path)
    : undefined;
  const members = {};
  for (const member of parsed.members) {
    const loaded = loadMemberBytes(dir, bundle, member, new Map());
    if (loaded) members[member.alias] = loaded;
  }
  let session;
  try {
    session = api.openComposedSession(record, {
      ...(hostBytes ? { hostBytes } : {}),
      members,
      ...(Object.values(members).some((item) => item && 'files' in item)
        ? { domainPackRoot: await domainResolver() }
        : {}),
      karBinder: api.karCompositionBinder,
    });
  } catch (error) {
    return failClosed(error);
  }
  let result;
  try {
    result = api.queryComposedSession(session, {
      ...(flags.eql ? { eql: flags.eql } : {}),
      ...(flags.question ? { question: flags.question } : {}),
      ...(flags['require-queryable'] ? { requireQueryable: true } : {}),
      ...(flags['require-policy']
        ? {
            requirePolicy: true,
            policy: readBoundedJson(required(flags, 'policy')),
            principal: required(flags, 'principal'),
          }
        : {}),
    });
  } catch (error) {
    return failClosed(error);
  }
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  for (const row of result.results) {
    console.log(`${row.alias} ${row.kind} ${row.status}`);
    if (row.planRoot) console.log(`planRoot ${row.planRoot}`);
    if (row.resultRoot) console.log(`resultRoot ${row.resultRoot}`);
    if (row.hits) console.log(`hits ${row.hits.length}`);
  }
}

async function attestCreate(flags) {
  const api = await loadComposition();
  const out = resolve(required(flags, 'out'));
  if (pathOccupied(out)) throw new Error(`Refusing to overwrite ${out}`);
  const parsed = api.assertCompositionRoot(
    readBoundedJson(compositionPath(required(flags, 'composition')))
  );
  const statement = required(flags, 'statement');
  const subject = subjectFrom(parsed, flags);
  let attestation;
  try {
    attestation = api.createCompositionAttestation({
      record: parsed,
      subject,
      statement,
    }).attestation;
    if (flags['sign-key'])
      attestation = await signAttestation(api, attestation, flags);
  } catch (error) {
    return failClosed(error);
  }
  mkdirSync(path.dirname(out), { recursive: true });
  writeExclusiveFile(out, `${JSON.stringify(attestation, null, 2)}\n`, out);
  console.log(attestation.attestationRoot);
}

async function attestVerify(flags) {
  const api = await loadComposition();
  const file = flags._[0];
  if (!file) throw new Error(`Missing attestation file.\n${ATTEST_USAGE}`);
  const attestation = readBoundedJson(file);
  if (flags.composition) {
    let record;
    try {
      record = api.assertCompositionRoot(
        readBoundedJson(compositionPath(flags.composition))
      );
    } catch (error) {
      return failClosed(error);
    }
    if (attestation.compositionRoot !== record.compositionRoot) {
      console.log('ATTESTATION_MISMATCH');
      process.exitCode = 1;
      return;
    }
  }
  const verdict = await api.verifyCompositionAttestation(attestation, {
    ...(flags.now !== undefined
      ? {
          now: parseUnixMs(
            flags.now,
            '--now must be a non-negative integer unix millisecond timestamp.'
          ),
        }
      : {}),
    checkSignature: flags['content-only'] ? false : true,
    ...(flags['public-key']
      ? { publicKey: loadPublicKey(flags['public-key']) }
      : {}),
    ...(flags.keyring ? { keyring: loadKeyring(flags.keyring) } : {}),
  });
  if (!verdict.ok) {
    console.log(verdict.code);
    process.exitCode = 1;
    return;
  }
  // A key asks for a signature check. The signature is not part of
  // attestationRoot, so an attestation with no envelope would otherwise
  // pass that check with nothing checked.
  if (
    verdict.signature === 'absent' &&
    !flags['content-only'] &&
    (flags['public-key'] || flags.keyring)
  ) {
    console.log('ATTESTATION_UNSIGNED');
    process.exitCode = 1;
    return;
  }
  if (verdict.signature === 'content-only')
    console.log('VERIFIED content-only');
  else console.log('VERIFIED');
}

function bindSidecars(api, host, prepared) {
  for (const member of prepared) {
    if (member.kind !== 'kar-sidecar' || !member.bytes) continue;
    const imageBytes =
      member.input.bindsTo === 'host'
        ? host.bytes
        : prepared.find((item) => item.alias === member.input.bindsTo)?.bytes;
    if (!imageBytes) {
      const error = new Error(
        `${member.alias} binds to an image without bytes.`
      );
      error.code = 'COMPOSITION_KAR_UNBOUND';
      throw error;
    }
    const bound = api.karCompositionBinder(imageBytes, member.bytes);
    member.input.knowledgeRoot = bound.knowledgeRoot;
    member.input.semanticRoot = bound.semanticRoot;
    if (member.input.bindsTo === 'host') {
      host.input.knowledgeRoot = bound.knowledgeRoot;
    } else {
      const image = prepared.find(
        (item) => item.alias === member.input.bindsTo
      );
      if (image && image.input.knowledgeRoot === undefined)
        image.input.knowledgeRoot = bound.knowledgeRoot;
    }
  }
}

function readHost(flags, availability) {
  if (!flags.host) return { input: { kind: 'none' } };
  if (availability === 'digest' && flags['host-state-root']) {
    return {
      input: {
        kind: 'v5-image',
        stateRoot: flags['host-state-root'],
        objectRoot: required(flags, 'host-object-root'),
        commitDigest: required(flags, 'host-commit-digest'),
        ...(flags['host-knowledge-root']
          ? { knowledgeRoot: flags['host-knowledge-root'] }
          : {}),
      },
    };
  }
  const bytes = readBounded(flags.host, KAR_CLI_MAX_IMAGE_BYTES);
  return {
    bytes,
    input: {
      kind: 'v5-image',
      bytes,
      ...(flags['host-knowledge-root']
        ? { knowledgeRoot: flags['host-knowledge-root'] }
        : {}),
    },
  };
}

function readMember(entry, availability) {
  if (
    !entry ||
    typeof entry.alias !== 'string' ||
    typeof entry.kind !== 'string'
  )
    throw new Error('Each member needs alias and kind.');
  const input = { alias: entry.alias, kind: entry.kind };
  if (availability === 'digest' && !entry.path)
    return {
      alias: entry.alias,
      kind: entry.kind,
      input: { ...input, ...digestFields(entry) },
    };
  if (!entry.path) throw new Error(`Member ${entry.alias} needs path.`);
  if (entry.kind === 'domain-pack') {
    const files = readDomainFiles(entry.path);
    return {
      alias: entry.alias,
      kind: entry.kind,
      files,
      input: { ...input, files },
    };
  }
  if (entry.kind === 'excerpt') {
    const excerpt = readBoundedJson(entry.path);
    const parentBytes = entry.parent
      ? readBounded(entry.parent, KAR_CLI_MAX_IMAGE_BYTES)
      : undefined;
    return {
      alias: entry.alias,
      kind: entry.kind,
      excerpt,
      parentBytes,
      input: {
        ...input,
        excerptRoot: excerpt.excerptRoot,
        parentStateRoot: excerpt.parent?.stateRoot,
        parentObjectRoot: excerpt.parent?.objectRoot,
        parentCommitDigest: excerpt.parent?.commitDigest,
        inclusion: excerpt.inclusion,
      },
    };
  }
  if (entry.kind === 'composition') {
    const directory = resolve(entry.path);
    const directoryRecord = existsSync(
      path.join(directory, 'composition.json')
    );
    const nestedPath = directoryRecord
      ? path.join(directory, 'composition.json')
      : directory;
    const nested = readBoundedJson(nestedPath);
    const hostFile = directoryRecord
      ? path.join(directory, 'host.knolo')
      : undefined;
    const hostBytes =
      hostFile && existsSync(hostFile)
        ? readBounded(hostFile, KAR_CLI_MAX_IMAGE_BYTES)
        : undefined;
    return {
      alias: entry.alias,
      kind: entry.kind,
      record: nested,
      hostBytes,
      input: { ...input, record: nested },
    };
  }
  const bytes = readBounded(entry.path, KAR_CLI_MAX_IMAGE_BYTES);
  const extra = {};
  if (entry.kind === 'kar-sidecar') extra.bindsTo = entry.bindsTo;
  if (entry.knowledgeRoot) extra.knowledgeRoot = entry.knowledgeRoot;
  return {
    alias: entry.alias,
    kind: entry.kind,
    bytes,
    input: { ...input, bytes, ...extra },
  };
}

function digestFields(entry) {
  const copy = { ...entry };
  delete copy.path;
  delete copy.parent;
  return copy;
}

function materialMap(prepared) {
  const members = {};
  for (const item of prepared) {
    if (item.bytes) members[item.alias] = { bytes: item.bytes };
    else if (item.files) members[item.alias] = { files: item.files };
    else if (item.record)
      members[item.alias] = {
        record: item.record,
        ...(item.hostBytes ? { hostBytes: item.hostBytes } : {}),
      };
    else if (item.kind === 'excerpt')
      members[item.alias] = {
        excerpt: item.excerpt,
        ...(item.parentBytes ? { parentBytes: item.parentBytes } : {}),
      };
  }
  return members;
}

function collectMemberFiles(item, files, bundleMembers, record) {
  const declared = record.members.find((member) => member.alias === item.alias);
  if (item.bytes) {
    const relative =
      item.kind === 'kar-sidecar'
        ? `members/${item.alias}.kar.json`
        : `members/${item.alias}.knolo`;
    files.push({ path: relative, bytes: item.bytes });
    bundleMembers.push({
      alias: item.alias,
      kind: item.kind,
      path: relative,
      sha256: digest(item.bytes),
    });
    return;
  }
  if (item.files) {
    for (const file of item.files) {
      files.push({
        path: `members/${item.alias}/${file.path}`,
        bytes: file.bytes,
      });
    }
    bundleMembers.push({
      alias: item.alias,
      kind: item.kind,
      path: `members/${item.alias}`,
      ...(declared?.filesRoot ? { sha256: declared.filesRoot } : {}),
    });
    return;
  }
  if (item.excerpt) {
    const relative = `excerpts/${item.alias}.json`;
    const bytes = Buffer.from(`${JSON.stringify(item.excerpt, null, 2)}\n`);
    files.push({ path: relative, bytes });
    bundleMembers.push({
      alias: item.alias,
      kind: item.kind,
      path: relative,
      sha256: digest(bytes),
    });
    if (item.parentBytes) {
      const parent = `excerpts/${item.alias}.parent.knolo`;
      files.push({ path: parent, bytes: item.parentBytes });
    }
    return;
  }
  if (item.record) {
    const relative = `members/${item.alias}/composition.json`;
    const bytes = Buffer.from(`${JSON.stringify(item.record, null, 2)}\n`);
    files.push({ path: relative, bytes });
    bundleMembers.push({
      alias: item.alias,
      kind: item.kind,
      path: relative,
      sha256: digest(bytes),
    });
    if (item.hostBytes)
      files.push({
        path: `members/${item.alias}/host.knolo`,
        bytes: item.hostBytes,
      });
  }
}

function loadMemberBytes(dir, bundle, member, overrides) {
  const override = overrides.get(member.alias);
  if (override) return loadOverrideMember(member, override);
  const listed = Array.isArray(bundle?.members)
    ? bundle.members.find(
        (item) =>
          item &&
          typeof item === 'object' &&
          Object.hasOwn(item, 'alias') &&
          item.alias === member.alias
      )
    : undefined;
  if (!listed) {
    if (
      member.kind === 'v5-image' ||
      member.kind === 'v4-pack' ||
      member.kind === 'kar-sidecar'
    ) {
      const cached = cacheFile(member.sha256);
      if (cached) return { bytes: cached };
    }
    return undefined;
  }
  if (member.kind === 'domain-pack') {
    const prefix = `${listed.path.replace(/\/$/, '')}/`;
    const bundleFiles = requireBundleFiles(bundle);
    const files = bundleFiles
      .filter(
        (file) =>
          file && typeof file.path === 'string' && file.path.startsWith(prefix)
      )
      .map((file) => ({
        path: file.path.slice(prefix.length),
        bytes: readBundleFile(dir, bundle, file.path),
      }));
    return { files };
  }
  if (member.kind === 'composition') {
    const record = JSON.parse(
      new TextDecoder().decode(
        readBundleFile(dir, bundle, listed.path, KAR_CLI_MAX_TEXT_BYTES)
      )
    );
    const directory = listed.path.split('/').slice(0, -1).join('/');
    const hostPath = directory ? `${directory}/host.knolo` : 'host.knolo';
    const hostFile = requireBundleFiles(bundle).find(
      (file) => file && file.path === hostPath
    );
    return {
      record,
      ...(hostFile ? { hostBytes: readBundleFile(dir, bundle, hostPath) } : {}),
    };
  }
  if (member.kind === 'excerpt') {
    const excerpt = JSON.parse(
      new TextDecoder().decode(
        readBundleFile(dir, bundle, listed.path, KAR_CLI_MAX_TEXT_BYTES)
      )
    );
    const parentPath = `excerpts/${member.alias}.parent.knolo`;
    const parentFile = requireBundleFiles(bundle).find(
      (file) => file && file.path === parentPath
    );
    return {
      excerpt,
      ...(parentFile
        ? { parentBytes: readBundleFile(dir, bundle, parentPath) }
        : {}),
    };
  }
  return { bytes: readBundleFile(dir, bundle, listed.path) };
}

function loadOverrideMember(member, file) {
  if (member.kind === 'domain-pack') return { files: readDomainFiles(file) };
  if (member.kind === 'composition') {
    const directory = resolve(file);
    const directoryRecord = existsSync(
      path.join(directory, 'composition.json')
    );
    const nestedPath = directoryRecord
      ? path.join(directory, 'composition.json')
      : directory;
    const record = readBoundedJson(nestedPath);
    const hostFile = directoryRecord
      ? path.join(directory, 'host.knolo')
      : undefined;
    const hostBytes =
      hostFile && existsSync(hostFile)
        ? readBounded(hostFile, KAR_CLI_MAX_IMAGE_BYTES)
        : undefined;
    return { record, ...(hostBytes ? { hostBytes } : {}) };
  }
  if (member.kind === 'excerpt') return { excerpt: readBoundedJson(file) };
  return { bytes: readBounded(file, KAR_CLI_MAX_IMAGE_BYTES) };
}

const BUNDLE_SHA256_PATTERN = /^sha256-[0-9a-f]{64}$/;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const WINDOWS_FORBIDDEN_CHAR_PATTERN = /[<>:"|?*]/;
const WINDOWS_RESERVED_NAME_PATTERN =
  /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\s*\.|$)/i;
const WINDOWS_DRIVE_PREFIX_PATTERN = /^[A-Za-z]:/;
const MAX_BUNDLE_FILES = 65536;
const OWN_PROP = Object.prototype.hasOwnProperty;

function bundleMismatchError(message) {
  const error = new Error(message);
  error.code = 'COMPOSITION_DIGEST_MISMATCH';
  return error;
}

function describeBundlePath(value) {
  if (typeof value === 'string') return value;
  try {
    return String(value);
  } catch {
    return '[invalid path]';
  }
}

function requireBundleFiles(bundle) {
  let rawFiles;
  let isArray = false;
  let length;
  try {
    if (!bundle || typeof bundle !== 'object') {
      throw bundleMismatchError('bundle.json must include a files array.');
    }
    rawFiles = bundle.files;
    isArray = Array.isArray(rawFiles);
    if (isArray) {
      length = rawFiles.length;
    }
  } catch (error) {
    if (error && error.code === 'COMPOSITION_DIGEST_MISMATCH') throw error;
    throw bundleMismatchError('bundle.json must include a files array.');
  }
  if (!isArray) {
    throw bundleMismatchError('bundle.json must include a files array.');
  }
  if (
    typeof length !== 'number' ||
    !Number.isSafeInteger(length) ||
    Object.is(length, -0) ||
    length < 0 ||
    length > MAX_BUNDLE_FILES
  ) {
    throw bundleMismatchError(
      'bundle.json files must be a dense bounded array.'
    );
  }
  const files = [];
  for (let index = 0; index < length; index += 1) {
    try {
      if (!OWN_PROP.call(rawFiles, index)) {
        throw bundleMismatchError('bundle.json files must not be sparse.');
      }
      files.push(rawFiles[index]);
    } catch (error) {
      if (error && error.code === 'COMPOSITION_DIGEST_MISMATCH') throw error;
      throw bundleMismatchError('bundle.json files could not be read.');
    }
  }
  return files;
}

export function readBundleFile(
  dir,
  bundle,
  relative,
  maxBytes = KAR_CLI_MAX_IMAGE_BYTES
) {
  const bundleFiles = requireBundleFiles(bundle);
  if (typeof relative !== 'string' || relative.length === 0) {
    throw bundleMismatchError(
      `${describeBundlePath(relative)} is missing a valid sha256 entry in bundle.json.`
    );
  }
  let matchedSha256;
  let matchedCount = 0;
  for (const item of bundleFiles) {
    if (!item || typeof item !== 'object') continue;
    let hasPath;
    let entryPath;
    try {
      hasPath = OWN_PROP.call(item, 'path');
      entryPath = hasPath ? item.path : undefined;
    } catch {
      throw bundleMismatchError(
        `bundle.json entry for ${relative} could not be read.`
      );
    }
    if (!hasPath || entryPath !== relative) continue;
    matchedCount += 1;
    if (matchedCount > 1) {
      throw bundleMismatchError(
        `bundle.json has duplicate entries for ${relative}.`
      );
    }
    try {
      const hasSha256 = OWN_PROP.call(item, 'sha256');
      matchedSha256 = hasSha256 ? item.sha256 : undefined;
    } catch {
      throw bundleMismatchError(
        `${relative} is missing a valid sha256 entry in bundle.json.`
      );
    }
  }
  if (
    matchedCount === 0 ||
    typeof matchedSha256 !== 'string' ||
    !BUNDLE_SHA256_PATTERN.test(matchedSha256)
  ) {
    throw bundleMismatchError(
      `${relative} is missing a valid sha256 entry in bundle.json.`
    );
  }
  const bytes = readBounded(
    safeJoin(dir, relative, { checkSymlinks: true }),
    maxBytes
  );
  if (digest(bytes) !== matchedSha256) {
    throw bundleMismatchError(`${relative} does not match bundle.json.`);
  }
  return bytes;
}

function cacheFile(sha) {
  if (typeof sha !== 'string' || !sha.startsWith('sha256-')) return undefined;
  const file = path.join(
    homedir(),
    '.knolo',
    'cache',
    'sha256',
    `${sha.slice('sha256-'.length)}.knolo`
  );
  if (!existsSync(file)) return undefined;
  const bytes = readFileSync(file);
  return digest(bytes) === sha ? bytes : undefined;
}

function readDomainFiles(directory) {
  const root = resolve(directory);
  const files = [
    {
      path: 'domain.yaml',
      bytes: readBounded(
        path.join(root, 'domain.yaml'),
        KAR_CLI_MAX_IMAGE_BYTES
      ),
    },
  ];
  collectDomain(files, root, 'rules', (name) => /\.(ya?ml|json)$/i.test(name));
  collectDomain(files, root, 'plans', (name) => name.endsWith('.json'));
  collectDomain(files, root, 'fixtures', (name) => name.endsWith('.json'));
  return files;
}

function collectDomain(files, root, folder, accept) {
  const dir = path.join(root, folder);
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).filter(accept).sort()) {
    files.push({
      path: `${folder}/${name}`,
      bytes: readBounded(path.join(dir, name), KAR_CLI_MAX_IMAGE_BYTES),
    });
  }
}

async function domainResolver() {
  const authoring = await loadAuthoring();
  const { loadDomainDirectory } = await import('./kar-produce.mjs');
  return (files) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'knolo-domain-'));
    try {
      for (const file of files) {
        const target = safeJoin(dir, file.path, { checkSymlinks: true });
        mkdirSync(path.dirname(target), { recursive: true });
        writeExclusiveFile(target, file.bytes, target);
      }
      const loaded = loadDomainDirectory(authoring, dir);
      if (!loaded.ok) return null;
      return {
        id: loaded.pack.id,
        version: String(loaded.pack.version),
        root: authoring.domainPackRoot(loaded.pack),
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function subjectFrom(record, flags) {
  const kind = required(flags, 'subject');
  if (kind === 'composition')
    return { kind, compositionRoot: record.compositionRoot };
  if (kind === 'v5-image') {
    const member = memberByAlias(record, flags.alias);
    const image =
      member?.kind === 'v5-image'
        ? member
        : record.host.kind === 'v5-image'
          ? record.host
          : null;
    if (!image)
      throw new Error('--subject v5-image needs --alias or a host image.');
    return {
      kind,
      stateRoot: image.stateRoot,
      objectRoot: image.objectRoot,
      commitDigest: image.commitDigest,
    };
  }
  if (kind === 'excerpt') {
    const member = memberByAlias(record, required(flags, 'alias'));
    if (!member || member.kind !== 'excerpt')
      throw new Error('--alias is not an excerpt.');
    return { kind, excerptRoot: member.excerptRoot };
  }
  if (kind === 'kar-result') {
    return {
      kind,
      karRoot: required(flags, 'kar-root'),
      knowledgeRoot: required(flags, 'knowledge-root'),
      stateRoot: required(flags, 'state-root'),
    };
  }
  throw new Error(
    '--subject must be composition, v5-image, excerpt, or kar-result.'
  );
}

async function signAttestation(api, attestation, flags) {
  const key = readBoundedJson(flags['sign-key']);
  const principal = flags.principal ?? key.principal;
  const keyId = flags['key-id'] ?? key.keyId;
  const issuedAt = parseUnixMs(
    flags['issued-at'] ?? key.issuedAt,
    'Signing requires --issued-at and --expires-at as unix milliseconds. The CLI does not read the clock.'
  );
  const expiresAt = parseUnixMs(
    flags['expires-at'] ?? key.expiresAt,
    'Signing requires --issued-at and --expires-at as unix milliseconds. The CLI does not read the clock.'
  );
  if (!principal || !keyId)
    throw new Error('Signing requires --principal and --key-id.');
  const privateKey = decodeBase64(key.privateKey ?? key.seed);
  let keyringRoot =
    typeof key.keyringRoot === 'string' ? key.keyringRoot : undefined;
  if (flags.keyring) {
    const computed = (await loadAuthorityRoot())(loadKeyring(flags.keyring));
    if (keyringRoot && keyringRoot !== computed)
      throw new Error('Signing key keyringRoot does not match --keyring.');
    keyringRoot = computed;
  }
  const envelope = {
    format: 'composition-signature-1',
    version: 1,
    attestationRoot: attestation.attestationRoot,
    algorithm: 'Ed25519',
    principal,
    keyId,
    issuedAt,
    expiresAt,
    ...(keyringRoot ? { keyringRoot } : {}),
  };
  const payload = api.attestationSignaturePayload(envelope);
  const cryptoKey =
    privateKey.length === 32
      ? await crypto.subtle.importKey(
          'raw',
          privateKey,
          { name: 'Ed25519' },
          false,
          ['sign']
        )
      : await crypto.subtle.importKey(
          'pkcs8',
          privateKey,
          { name: 'Ed25519' },
          false,
          ['sign']
        );
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, cryptoKey, payload)
  );
  return api.withCompositionSignature(attestation, {
    principal,
    keyId,
    issuedAt,
    expiresAt,
    signature,
    ...(envelope.keyringRoot ? { keyringRoot: envelope.keyringRoot } : {}),
  });
}

function loadPublicKey(file) {
  const json = readBoundedJson(file);
  const encoded =
    json && typeof json === 'object' ? (json.publicKey ?? json.key) : json;
  if (typeof encoded !== 'string')
    throw new Error('Public key file must contain a base64 publicKey.');
  return decodeBase64(encoded);
}

function loadKeyring(file) {
  const json = readBoundedJson(file);
  if (!json || !Array.isArray(json.keys))
    throw new Error('Keyring must contain keys.');
  return {
    version: json.version,
    sequence: json.sequence,
    keys: json.keys.map((key) => ({
      ...key,
      publicKey:
        typeof key.publicKey === 'string'
          ? decodeBase64(key.publicKey)
          : Uint8Array.from(key.publicKey),
    })),
    rotations: json.rotations ?? [],
  };
}

function memberByAlias(record, alias) {
  if (!alias) return undefined;
  return record.members.find((member) => member.alias === alias);
}

function compositionPath(file) {
  const resolved = resolve(file);
  return existsSync(path.join(resolved, 'composition.json'))
    ? path.join(resolved, 'composition.json')
    : resolved;
}

function digest(bytes) {
  return `sha256-${createHash('sha256').update(bytes).digest('hex')}`;
}

function decodeBase64(value) {
  if (typeof value !== 'string' || value.length === 0)
    throw new Error('Expected base64.');
  return new Uint8Array(Buffer.from(value, 'base64'));
}

export function safeJoin(root, relative, options = {}) {
  const checkSymlinks = Boolean(
    options &&
      typeof options === 'object' &&
      Object.hasOwn(options, 'checkSymlinks')
      ? options.checkSymlinks
      : false
  );
  if (
    typeof relative !== 'string' ||
    relative.length === 0 ||
    relative.startsWith('/') ||
    relative.includes('\\') ||
    CONTROL_CHAR_PATTERN.test(relative)
  ) {
    throw new Error(`Unsafe path ${relative}`);
  }
  const parts = relative.split('/');
  if (
    parts.some(
      (part) =>
        part.length === 0 ||
        part === '.' ||
        part === '..' ||
        part.endsWith('.') ||
        part.endsWith(' ') ||
        WINDOWS_FORBIDDEN_CHAR_PATTERN.test(part) ||
        WINDOWS_RESERVED_NAME_PATTERN.test(part)
    )
  ) {
    throw new Error(`Unsafe path ${relative}`);
  }
  const base = path.resolve(root);
  const resolved = path.resolve(base, relative);
  const basePrefix = base.endsWith(path.sep) ? base : `${base}${path.sep}`;
  if (resolved !== base && !resolved.startsWith(basePrefix)) {
    throw new Error(`Unsafe path ${relative}`);
  }
  if (checkSymlinks) {
    assertContainedWithoutSymlinks(base, parts, relative);
  }
  return resolved;
}

function assertContainedWithoutSymlinks(base, parts, relative) {
  let canonicalBase = null;
  try {
    canonicalBase = realpathSync(base);
  } catch (error) {
    if (error && error.code === 'ENOENT') return;
    throw error;
  }
  const canonicalPrefix = canonicalBase.endsWith(path.sep)
    ? canonicalBase
    : `${canonicalBase}${path.sep}`;
  let current = canonicalBase;
  for (const part of parts) {
    current = path.join(current, part);
    let stat;
    try {
      stat = lstatSync(current);
    } catch (error) {
      if (error && error.code === 'ENOENT') break;
      throw error;
    }
    if (stat.isSymbolicLink()) {
      throw new Error(`Unsafe path ${relative}`);
    }
    const canonicalCurrent = realpathSync(current);
    if (
      canonicalCurrent !== canonicalBase &&
      !canonicalCurrent.startsWith(canonicalPrefix)
    ) {
      throw new Error(`Unsafe path ${relative}`);
    }
  }
}

function isSymlink(file) {
  try {
    return lstatSync(file).isSymbolicLink();
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

function pathOccupied(file) {
  try {
    lstatSync(file);
    return true;
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
}

function writeExclusiveFile(target, data, label = target) {
  try {
    writeFileSync(target, data, { flag: 'wx' });
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      throw new Error(`Refusing to overwrite ${label}`);
    }
    throw error;
  }
}

function failClosed(error) {
  if (error && error.name === 'KarError') {
    console.log('COMPOSITION_KAR_UNBOUND');
    console.log(error.message);
    process.exitCode = 1;
    return;
  }
  if (error && typeof error.code === 'string') {
    console.log(error.code);
    console.log(error.message);
    process.exitCode = 1;
    return;
  }
  throw error;
}

const BOOLEAN_FLAGS = new Set([
  '--json',
  '--require-material',
  '--content-only',
  '--require-queryable',
  '--require-policy',
]);

function parseFlags(args, label, usage) {
  const spec = SUBCOMMAND_SPECS.get(label);
  const flags = Object.assign(Object.create(null), { _: [] });
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (BOOLEAN_FLAGS.has(arg)) {
      if (!spec.flags.has(arg))
        throw new Error(`Unknown flag ${arg} for ${label}.\n${usage}`);
      flags[arg.slice(2)] = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (!key || key === '_') throw new Error(`Invalid flag ${arg}`);
      if (!spec.flags.has(arg))
        throw new Error(`Unknown flag ${arg} for ${label}.\n${usage}`);
      const value = args[index + 1];
      if (!value || value.startsWith('--'))
        throw new Error(`Missing value for --${key}`);
      index += 1;
      if (key === 'member' || key === 'object') {
        flags[key] = flags[key] ?? [];
        flags[key].push(value);
      } else {
        if (Object.hasOwn(flags, key))
          throw new Error(`Duplicate flag --${key}.\n${usage}`);
        flags[key] = value;
      }
      continue;
    }
    if (arg.startsWith('-'))
      throw new Error(`Unknown flag ${arg} for ${label}.\n${usage}`);
    flags._.push(arg);
  }
  if (flags._.length > spec.maxPositionals) {
    throw new Error(
      `Unexpected argument "${flags._[spec.maxPositionals]}".\n${usage}`
    );
  }
  return flags;
}

function parseUnixMs(raw, message) {
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw) || raw < 0) throw new Error(message);
    return raw;
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim()))
    throw new Error(message);
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(message);
  return value;
}

function required(flags, name) {
  if (!flags[name]) throw new Error(`Missing --${name}`);
  return flags[name];
}

function resolve(file) {
  return path.resolve(process.cwd(), file);
}

async function loadAuthorityRoot() {
  try {
    const loaded = await loadCoreModule(
      [
        path.resolve(__dirname, '../../core/dist/knowledge_key_rotation_v5.js'),
        '@knolo/core',
      ],
      (mod) => Boolean(mod?.authorityKeyringRootV1)
    );
    return loaded.authorityKeyringRootV1;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not load authorityKeyringRootV1. Build packages/core first. (${detail})`
    );
  }
}

async function loadComposition() {
  try {
    return await loadCoreModule(
      [
        path.resolve(__dirname, '../../core/dist/composition/index.js'),
        '@knolo/core/composition',
      ],
      (loaded) =>
        Boolean(
          loaded?.createCompositionRecord &&
          loaded?.verifyCompositionRecord &&
          loaded?.karCompositionBinder
        )
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not load @knolo/core/composition. Build packages/core first. (${detail})`
    );
  }
}

async function loadAuthoring() {
  try {
    return await loadCoreModule(
      [
        path.resolve(
          __dirname,
          '../../core/dist/experimental/kar/authoring/index.js'
        ),
        '@knolo/core/experimental/kar/authoring',
      ],
      (loaded) =>
        Boolean(
          loaded?.domainPackRoot &&
          loaded?.parseAuthoringDocument &&
          loaded?.interpretDomainPack
        )
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not load @knolo/core/kar/authoring. Build packages/core first. (${detail})`
    );
  }
}
