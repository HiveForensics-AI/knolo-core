// Offline two-pack compose-and-attest demo for Knolo (#308, References #294).
// Builds two Apache-2.0 V5 Knowledge Images and one derived host image,
// composes them without altering any image's stateRoot, runs a composed query,
// creates and verifies a `cited` attestation, and demonstrates fail-closed
// rejection on tampered member bytes and tampered attestation roots.
//
// Usage:
//   node examples/compose-packs/two-pack-demo/demo.mjs
//   node examples/compose-packs/two-pack-demo/demo.mjs --json
//   node examples/compose-packs/two-pack-demo/demo.mjs --out /path/to/dir

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RECEIPT_INTEGRITY_DISCLAIMER =
  'A receipt is an integrity check; it does not mean a claim is proven.';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const knoloBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const knoloBoxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');

const PACK_SPECS = [
  {
    alias: 'refund-policy',
    role: 'upstream',
    fileName: 'refund-policy.v5',
    skillsDir: path.join(here, 'packs/refund-policy/skills'),
  },
  {
    alias: 'escalation-sla',
    role: 'upstream',
    fileName: 'escalation-sla.v5',
    skillsDir: path.join(here, 'packs/escalation-sla/skills'),
  },
  {
    alias: 'billing-handbook',
    role: 'derived-host',
    fileName: 'billing-handbook.v5',
    skillsDir: path.join(here, 'packs/billing-handbook/skills'),
  },
];

function safeIsArray(value) {
  try {
    return Array.isArray(value);
  } catch {
    return false;
  }
}

function hasExoticObjectBrand(value) {
  const probes = [
    () => Date.prototype.getTime.call(value),
    () => Map.prototype.has.call(value, undefined),
    () => Set.prototype.has.call(value, undefined),
    () => RegExp.prototype.exec.call(value, ''),
  ];
  for (const probe of probes) {
    try {
      probe();
      return true;
    } catch {
      // Not this exotic built-in brand.
    }
  }
  return false;
}

function assertReadableOptionsObject(value) {
  if (value === undefined) {
    return {};
  }
  if (value === null || typeof value !== 'object') {
    throw new TypeError('options must be a plain object when provided.');
  }
  let proto;
  try {
    if (Array.isArray(value)) {
      throw new TypeError('options must be a plain object when provided.');
    }
    proto = Object.getPrototypeOf(value);
  } catch (err) {
    if (err instanceof TypeError && err.message.startsWith('options must be')) {
      throw err;
    }
    throw new TypeError('options object is not readable.');
  }
  if (
    (proto !== Object.prototype && proto !== null) ||
    hasExoticObjectBrand(value)
  ) {
    throw new TypeError('options must be a plain object when provided.');
  }
  return value;
}

function safeReadOption(obj, key) {
  try {
    if (!Object.hasOwn(obj, key)) {
      return undefined;
    }
    return obj[key];
  } catch {
    throw new TypeError(`Cannot read option "${key}".`);
  }
}

export function validatePositiveInt(value, name, max = 1000) {
  if (
    typeof value !== 'number' ||
    Object.is(value, -0) ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new RangeError(
      `${name} must be a positive safe integer between 1 and ${max}.`
    );
  }
  return value;
}

function validateQueryTerm(value) {
  if (typeof value !== 'string') {
    throw new TypeError('queryTerm must be a string.');
  }
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 128 ||
    !/^[A-Za-z0-9 _-]+$/.test(trimmed)
  ) {
    throw new RangeError(
      'queryTerm must be a non-empty ASCII alphanumeric search term.'
    );
  }
  return trimmed;
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function fileSha256(filePath) {
  const bytes = await readFile(filePath);
  return sha256Hex(bytes);
}

function isolatedEnv(homeDir) {
  const env = { ...process.env };
  for (const key of [
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_HUB_URL',
    'KNOLO_MCP_CONFIG',
    'HOMEDRIVE',
    'HOMEPATH',
  ]) {
    delete env[key];
  }
  env.HOME = homeDir;
  env.USERPROFILE = homeDir;
  env.GROK_HOME = path.join(homeDir, 'grok');
  return env;
}

function runNodeScript(scriptPath, args, { cwd = repoRoot, env } = {}) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    env: env ?? process.env,
    encoding: 'utf8',
  });
  if (result.error) {
    throw result.error;
  }
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function extractLastJson(stdout) {
  const matches = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = 0; i < stdout.length; i += 1) {
    const ch = stdout[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        matches.push(stdout.slice(start, i + 1));
        start = -1;
      }
    }
  }
  if (matches.length === 0) {
    throw new Error(`Expected JSON object in CLI output, got:\n${stdout}`);
  }
  return JSON.parse(matches[matches.length - 1]);
}

async function buildPackImage(spec, workDir) {
  const homeDir = path.join(workDir, `home-${spec.alias}`);
  await mkdir(path.join(homeDir, 'grok'), { recursive: true });
  const env = isolatedEnv(homeDir);
  const configPath = path.join(homeDir, 'box.config.json');

  const initRes = runNodeScript(
    knoloBoxBin,
    ['init', '--config', configPath, '--skills', spec.skillsDir, '--tolerant'],
    { env }
  );
  if (initRes.status !== 0) {
    throw new Error(
      `knolo-box init failed for ${spec.alias}: ${initRes.stderr || initRes.stdout}`
    );
  }

  const buildRes = runNodeScript(
    knoloBoxBin,
    ['build', '--config', configPath],
    { env }
  );
  if (buildRes.status !== 0) {
    throw new Error(
      `knolo-box build failed for ${spec.alias}: ${buildRes.stderr || buildRes.stdout}`
    );
  }

  const builtImagePath = path.join(homeDir, '.knolo', 'box', 'skills.v5');
  const outImagePath = path.join(workDir, spec.fileName);
  const imageBytes = await readFile(builtImagePath);
  await writeFile(outImagePath, imageBytes);

  const inspectRes = runNodeScript(knoloBin, ['inspect', outImagePath], {
    env,
  });
  if (inspectRes.status !== 0) {
    throw new Error(
      `knolo inspect failed for ${spec.alias}: ${inspectRes.stderr || inspectRes.stdout}`
    );
  }
  const inspected = extractLastJson(inspectRes.stdout);
  return {
    alias: spec.alias,
    role: spec.role,
    path: outImagePath,
    format: inspected.format,
    stateRoot: inspected.stateRoot,
    sha256: sha256Hex(imageBytes),
    byteLength: imageBytes.byteLength,
  };
}

async function runTamperChecks(compositionDir, workDir) {
  const results = {};

  for (const alias of ['refund-policy', 'escalation-sla']) {
    const copyDir = path.join(workDir, `tamper-member-${alias}`);
    await cp(compositionDir, copyDir, { recursive: true });
    const memberFile = path.join(copyDir, 'members', `${alias}.knolo`);
    const bytes = await readFile(memberFile);
    bytes[bytes.length - 1] ^= 1;
    await writeFile(memberFile, bytes);

    const verifyRes = runNodeScript(knoloBin, ['compose', 'verify', copyDir]);
    results[alias] = {
      status: verifyRes.status,
      output: (verifyRes.stdout || verifyRes.stderr).trim(),
      failedClosed:
        verifyRes.status !== 0 &&
        verifyRes.stdout.includes('COMPOSITION_DIGEST_MISMATCH'),
    };
  }

  const attestCopyDir = path.join(workDir, 'tamper-attestation');
  await cp(compositionDir, attestCopyDir, { recursive: true });
  const attestPath = path.join(attestCopyDir, 'attestation.json');
  const attestObj = JSON.parse(await readFile(attestPath, 'utf8'));
  const flippedChar = attestObj.compositionRoot.endsWith('0') ? '1' : '0';
  attestObj.compositionRoot =
    attestObj.compositionRoot.slice(0, -1) + flippedChar;
  await writeFile(attestPath, `${JSON.stringify(attestObj, null, 2)}\n`);

  const attestVerifyRes = runNodeScript(knoloBin, [
    'attest',
    'verify',
    attestPath,
    '--composition',
    attestCopyDir,
  ]);
  results.attestation = {
    status: attestVerifyRes.status,
    output: (attestVerifyRes.stdout || attestVerifyRes.stderr).trim(),
    failedClosed:
      attestVerifyRes.status !== 0 &&
      attestVerifyRes.stdout.includes('ATTESTATION_MISMATCH'),
  };

  return results;
}

export async function runTwoPackDemo(rawOptions) {
  const options = assertReadableOptionsObject(rawOptions);
  const rawOutDir = safeReadOption(options, 'outDir');
  const rawQueryTerm = safeReadOption(options, 'queryTerm');
  const rawQueryLimit = safeReadOption(options, 'queryLimit');
  const rawRunTamperCheck = safeReadOption(options, 'runTamperCheck');
  const rawKeepWorkDir = safeReadOption(options, 'keepWorkDir');

  if (
    rawOutDir !== undefined &&
    (typeof rawOutDir !== 'string' || rawOutDir.trim().length === 0)
  ) {
    throw new TypeError('outDir must be a non-empty string when provided.');
  }
  if (
    rawRunTamperCheck !== undefined &&
    typeof rawRunTamperCheck !== 'boolean'
  ) {
    throw new TypeError('runTamperCheck must be a boolean when provided.');
  }
  if (rawKeepWorkDir !== undefined && typeof rawKeepWorkDir !== 'boolean') {
    throw new TypeError('keepWorkDir must be a boolean when provided.');
  }

  const queryTerm = validateQueryTerm(
    rawQueryTerm === undefined ? 'refund' : rawQueryTerm
  );
  const queryLimit = validatePositiveInt(
    rawQueryLimit === undefined ? 5 : rawQueryLimit,
    'queryLimit'
  );
  const runTamperCheck =
    rawRunTamperCheck === undefined ? true : rawRunTamperCheck;
  const userProvidedOut = rawOutDir !== undefined;
  const keepWorkDir =
    rawKeepWorkDir === undefined ? userProvidedOut : rawKeepWorkDir;

  const workDir = userProvidedOut
    ? path.resolve(rawOutDir)
    : await mkdtemp(path.join(tmpdir(), 'knolo-two-pack-demo-'));
  await mkdir(workDir, { recursive: true });

  try {
    const built = {};
    for (const spec of PACK_SPECS) {
      built[spec.alias] = await buildPackImage(spec, workDir);
    }

    const upstreamRefund = built['refund-policy'];
    const upstreamEscalation = built['escalation-sla'];
    const derivedHandbook = built['billing-handbook'];

    const membersPath = path.join(workDir, 'members.json');
    const membersDoc = {
      format: 'composition-members-1',
      version: 1,
      members: [
        {
          alias: 'refund-policy',
          kind: 'v5-image',
          path: upstreamRefund.path,
        },
        {
          alias: 'escalation-sla',
          kind: 'v5-image',
          path: upstreamEscalation.path,
        },
      ],
    };
    await writeFile(membersPath, `${JSON.stringify(membersDoc, null, 2)}\n`);

    const compositionDir = path.join(workDir, 'composition');
    const composeCreate = runNodeScript(knoloBin, [
      'compose',
      'create',
      '--members',
      membersPath,
      '--host',
      derivedHandbook.path,
      '--out',
      compositionDir,
    ]);
    if (composeCreate.status !== 0) {
      throw new Error(
        `knolo compose create failed: ${composeCreate.stderr || composeCreate.stdout}`
      );
    }

    const composeVerify = runNodeScript(knoloBin, [
      'compose',
      'verify',
      compositionDir,
    ]);
    if (composeVerify.status !== 0) {
      throw new Error(
        `knolo compose verify failed: ${composeVerify.stderr || composeVerify.stdout}`
      );
    }

    const compositionRecord = JSON.parse(
      await readFile(path.join(compositionDir, 'composition.json'), 'utf8')
    );

    const eql = `FROM chunk SEARCH "${queryTerm}" LIMIT ${queryLimit}`;
    const composeQuery = runNodeScript(knoloBin, [
      'compose',
      'query',
      '--composition',
      compositionDir,
      '--eql',
      eql,
      '--json',
    ]);
    if (composeQuery.status !== 0) {
      throw new Error(
        `knolo compose query failed: ${composeQuery.stderr || composeQuery.stdout}`
      );
    }
    const queryOutput = JSON.parse(composeQuery.stdout);

    const attestationPath = path.join(compositionDir, 'attestation.json');
    const attestCreate = runNodeScript(knoloBin, [
      'attest',
      'create',
      '--composition',
      compositionDir,
      '--subject',
      'composition',
      '--statement',
      'cited',
      '--out',
      attestationPath,
    ]);
    if (attestCreate.status !== 0) {
      throw new Error(
        `knolo attest create failed: ${attestCreate.stderr || attestCreate.stdout}`
      );
    }

    const attestVerify = runNodeScript(knoloBin, [
      'attest',
      'verify',
      attestationPath,
      '--composition',
      compositionDir,
    ]);
    if (attestVerify.status !== 0) {
      throw new Error(
        `knolo attest verify failed: ${attestVerify.stderr || attestVerify.stdout}`
      );
    }
    const attestationRecord = JSON.parse(
      await readFile(attestationPath, 'utf8')
    );

    const tamperChecks = runTamperCheck
      ? await runTamperChecks(compositionDir, workDir)
      : null;

    // Re-verify original pack bytes and stateRoots stayed strictly immutable.
    const immutability = {};
    for (const pack of [upstreamRefund, upstreamEscalation, derivedHandbook]) {
      const afterSha256 = await fileSha256(pack.path);
      const afterInspect = runNodeScript(knoloBin, ['inspect', pack.path]);
      if (afterInspect.status !== 0) {
        throw new Error(
          `Post-compose knolo inspect failed for ${pack.alias}: ${afterInspect.stderr}`
        );
      }
      const afterStateRoot = extractLastJson(afterInspect.stdout).stateRoot;
      immutability[pack.alias] = {
        sha256Unchanged: afterSha256 === pack.sha256,
        stateRootUnchanged: afterStateRoot === pack.stateRoot,
        sha256: afterSha256,
        stateRoot: afterStateRoot,
      };
    }

    return {
      workDir: keepWorkDir ? workDir : null,
      disclaimer: RECEIPT_INTEGRITY_DISCLAIMER,
      packs: {
        upstream: [upstreamRefund, upstreamEscalation],
        derivedHost: derivedHandbook,
      },
      composition: {
        createOutput: composeCreate.stdout.trim(),
        verifyOutput: composeVerify.stdout.trim(),
        format: compositionRecord.format,
        compositionRoot: compositionRecord.compositionRoot,
        hostStateRoot: compositionRecord.host.stateRoot,
        members: compositionRecord.members.map((member) => ({
          alias: member.alias,
          kind: member.kind,
          stateRoot: member.stateRoot,
        })),
      },
      query: {
        eql,
        compositionRoot: queryOutput.compositionRoot,
        results: queryOutput.results.map((row) => ({
          alias: row.alias,
          status: row.status,
          hitCount: safeIsArray(row.hits) ? row.hits.length : 0,
        })),
      },
      attestation: {
        createOutput: attestCreate.stdout.trim(),
        verifyOutput: attestVerify.stdout.trim(),
        statement: attestationRecord.statement,
        subject: attestationRecord.subject,
        compositionRoot: attestationRecord.compositionRoot,
        signed: attestationRecord.signature !== undefined,
      },
      immutability,
      tamperChecks,
    };
  } finally {
    if (!keepWorkDir) {
      await rm(workDir, { recursive: true, force: true });
    }
  }
}

function parseCliArgs(argv) {
  let json = false;
  let outDir;
  let queryTerm;
  let queryLimit;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--out') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('--out requires a directory path.');
      }
      outDir = next;
      i += 1;
    } else if (arg === '--query') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('--query requires a search term.');
      }
      queryTerm = next;
      i += 1;
    } else if (arg === '--limit') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error('--limit requires a positive integer.');
      }
      if (!/^[1-9][0-9]*$/.test(next)) {
        throw new RangeError('--limit must be a positive base-10 integer.');
      }
      queryLimit = Number(next);
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { help: false, json, outDir, queryTerm, queryLimit };
}

function formatTextSummary(summary) {
  const lines = [
    'Knolo Two-Pack Compose and Attest Demo',
    '======================================',
    `Upstream #1 (refund-policy) stateRoot:     ${summary.packs.upstream[0].stateRoot}`,
    `Upstream #2 (escalation-sla) stateRoot:    ${summary.packs.upstream[1].stateRoot}`,
    `Derived Host (billing-handbook) stateRoot: ${summary.packs.derivedHost.stateRoot}`,
    `Composition Root:                          ${summary.composition.compositionRoot}`,
    `knolo compose verify:                      ${summary.composition.verifyOutput}`,
    `knolo compose query (${summary.query.eql}):`,
    ...summary.query.results.map(
      (row) => `  - ${row.alias}: status=${row.status}, hits=${row.hitCount}`
    ),
    `knolo attest create (statement=cited):     ${summary.attestation.statement}`,
    `knolo attest verify:                       ${summary.attestation.verifyOutput}`,
    `Original images unchanged:                 ${
      summary.immutability['refund-policy'].sha256Unchanged &&
      summary.immutability['escalation-sla'].sha256Unchanged &&
      summary.immutability['billing-handbook'].sha256Unchanged
    }`,
  ];
  if (summary.tamperChecks) {
    const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();
    lines.push(
      `Tampered refund-policy fails closed:       ${summary.tamperChecks['refund-policy'].failedClosed} (${oneLine(summary.tamperChecks['refund-policy'].output)})`,
      `Tampered escalation-sla fails closed:      ${summary.tamperChecks['escalation-sla'].failedClosed} (${oneLine(summary.tamperChecks['escalation-sla'].output)})`,
      `Tampered attestation fails closed:         ${summary.tamperChecks.attestation.failedClosed} (${oneLine(summary.tamperChecks.attestation.output)})`
    );
  }
  lines.push('', summary.disclaimer);
  return lines.join('\n');
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  try {
    const parsed = parseCliArgs(process.argv.slice(2));
    if (parsed.help) {
      console.log(
        'Usage: node examples/compose-packs/two-pack-demo/demo.mjs [--out <dir>] [--query <term>] [--limit <n>] [--json]'
      );
      process.exit(0);
    }
    const summary = await runTwoPackDemo({
      outDir: parsed.outDir,
      queryTerm: parsed.queryTerm,
      queryLimit: parsed.queryLimit,
    });
    if (parsed.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(formatTextSummary(summary));
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`two-pack-demo error: ${message}`);
    process.exit(1);
  }
}
