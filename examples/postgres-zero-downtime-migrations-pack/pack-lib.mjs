// Shared build steps for the PostgreSQL Zero-Downtime Migrations pack.
// build.mjs writes the result to verification/; verify.mjs writes it to a
// temporary directory and compares the two byte for byte.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(
  process.env.KNOLO_REPO_ROOT || path.join(here, '../..')
);
export const skillsDir = path.join(here, 'skills');
export const verificationDir = path.join(here, 'verification');
export const boxBin = path.join(repo, 'packages/box/bin/knolo-box.mjs');
export const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
const coreEntry = path.join(repo, 'packages/core/dist/index.js');

export const LICENSE = 'Apache-2.0';
export const QUERY =
  'FROM chunk SEARCH "lock_timeout ACCESS EXCLUSIVE" LIMIT 5';
// Fixed metadata keeps rebuilt receipts byte-identical.
export const CREATED_AT = '2026-12-12T00:00:00.000Z';
export const CALLER = {
  agentId: 'migration-reviewer',
  runId: 'postgres-zero-downtime-check',
};

// Every file build.mjs writes. verify.mjs compares each one.
export const ARTIFACTS = [
  'skills.v5',
  'export-report.json',
  'pins.json',
  'policy.json',
  'search.receipt.json',
  'search.verify.json',
  'search.cite.json',
  'redacted.receipt.json',
  'redacted.verify.json',
  'verified-answer.json',
  'search.verify-tampered.json',
];

export function assertRepo() {
  for (const file of [boxBin, cliBin, coreEntry]) {
    if (!existsSync(file)) {
      throw new Error(
        `Missing ${path.relative(repo, file)}. Set KNOLO_REPO_ROOT to a knolo-core checkout and run npm run build --workspace @knolo/core --workspace @knolo/box.`
      );
    }
  }
}

export async function loadCore() {
  return import(pathToFileURL(coreEntry).href);
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function runNode(bin, args, { env = {}, quiet = false } = {}) {
  const result = spawnSync(process.execPath, [bin, ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  if (!quiet) {
    process.stdout.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
  }
  return result;
}

export function knolo(args, options) {
  return runNode(cliBin, args, options);
}

function mustSucceed(result, label) {
  if (result.status !== 0) {
    throw new Error(`${label} exited ${result.status}: ${result.stderr}`);
  }
  return result.stdout;
}

/**
 * Build skills/ into a V5 image with @knolo/box, export it with the publish
 * check, and write pins.json, policy.json, and export-report.json to outDir.
 */
export function buildImage({ outDir, publisher, quiet = false }) {
  const env = { HOME: publisher, USERPROFILE: publisher };
  const configPath = path.join(publisher, 'box.config.json');
  const managed = path.join(publisher, 'managed-skills');
  const boxOut = path.join(publisher, '.knolo/box');
  rmSync(path.join(publisher, '.knolo'), { recursive: true, force: true });
  mkdirSync(managed, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const box = (args) =>
    mustSucceed(runNode(boxBin, args, { env, quiet }), `knolo-box ${args[0]}`);
  box([
    'init',
    '--config',
    configPath,
    '--skills',
    skillsDir,
    '--managed-skills',
    managed,
    '--agent',
    'publisher',
    '--force',
  ]);
  box(['build', '--config', configPath]);
  box(['status', '--config', configPath]);
  mustSucceed(
    runNode(cliBin, ['verify', path.join(boxOut, 'skills.v5')], { env, quiet }),
    'knolo verify'
  );
  box([
    'export',
    '--config',
    configPath,
    '--out',
    outDir,
    '--license',
    LICENSE,
  ]);

  // builtAt is wall-clock time. Keep the committed value while the pin is
  // unchanged, so a rebuild of unchanged skills leaves the checkout clean.
  const pins = readJson(path.join(boxOut, 'pins.json'));
  const committedPins = path.join(verificationDir, 'pins.json');
  if (existsSync(committedPins)) {
    const prior = readJson(committedPins).scopes?.skills;
    const next = pins.scopes.skills;
    if (
      prior &&
      prior.sha256 === next.sha256 &&
      prior.stateRoot === next.stateRoot &&
      prior.sourceDigest === next.sourceDigest
    ) {
      next.builtAt = prior.builtAt;
    }
  }
  writeJson(path.join(outDir, 'pins.json'), pins);
  copyFileSync(
    path.join(boxOut, 'policy.json'),
    path.join(outDir, 'policy.json')
  );

  // The export report records an absolute path; store a repo-relative one.
  const reportPath = path.join(outDir, 'export-report.json');
  const report = readJson(reportPath);
  for (const image of report.images ?? []) {
    if (image.path) image.path = `verification/${image.scope}.v5`;
  }
  writeJson(reportPath, report);
  return { pins, report };
}

/**
 * Query the exported image, record an openclaw-knolo-query-v1 receipt, export
 * full and redacted bundles with `knolo receipt export`, then verify and cite
 * both with the CLI and record the tamper checks.
 */
export async function buildReceipts({ outDir, quiet = false }) {
  const core = await loadCore();
  const imagePath = path.join(outDir, 'skills.v5');
  const policyPath = path.join(outDir, 'policy.json');
  const bytes = readFileSync(imagePath);
  const byteSha256 = sha256Hex(bytes);
  const policy = readJson(policyPath);

  core.verifyKnowledgeImageV5(bytes);
  const image = core.mountKnowledgeImageV5(bytes);
  const queryResult = core.queryKnowledgeImageV5(image, QUERY);
  const authorization = core.evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  if (authorization.allowedHits.length === 0) {
    throw new Error(`No allowed hits for ${QUERY}`);
  }
  const first = image.objects.find(
    (object) => object.id === authorization.allowedHits[0].objectId
  );
  // The receipt id is derived from the result, so it changes when the pack does.
  const receiptId = `qr_${sha256Hex(
    `${image.stateRoot}\n${queryResult.resultRoot}`
  ).slice(0, 24)}`;
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId,
    createdAt: CREATED_AT,
    imageId: 'skills',
    byteSha256,
    stateRoot: image.stateRoot,
    caller: CALLER,
    query: QUERY,
    match: 'all',
    hitCount: authorization.allowedHits.length,
    durationMs: 0,
    queryResult,
    authorization,
    returned: [
      {
        objectId: first.id,
        start: 0,
        end: Math.min(160, first.bytes.length),
      },
    ],
  };
  const raw = {
    ...body,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(body)
    ),
  };

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'knolo-pg-receipts-'));
  try {
    const auditDir = path.join(tmp, 'audit');
    mkdirSync(auditDir);
    writeJson(path.join(auditDir, `${receiptId}.json`), raw);

    const exportBundle = (name, redact) => {
      const out = path.join(tmp, name);
      mustSucceed(
        knolo(
          [
            'receipt',
            'export',
            receiptId,
            '--audit-dir',
            auditDir,
            '--policy',
            policyPath,
            ...(redact ? ['--redact'] : []),
            '--out',
            out,
          ],
          { quiet: true }
        ),
        `knolo receipt export ${name}`
      );
      copyFileSync(out, path.join(outDir, name));
      return path.join(outDir, name);
    };
    const verifyBundle = (bundlePath, name) => {
      const stdout = mustSucceed(
        knolo(['receipt', 'verify', bundlePath, '--pack', imagePath], {
          quiet,
        }),
        `knolo receipt verify ${path.basename(bundlePath)}`
      );
      const report = JSON.parse(stdout);
      writeJson(path.join(outDir, name), report);
      return report;
    };
    const citeBundle = (bundlePath, name) => {
      const out = path.join(tmp, name);
      mustSucceed(
        knolo(
          ['receipt', 'cite', bundlePath, '--pack', imagePath, '--out', out],
          { quiet }
        ),
        `knolo receipt cite ${path.basename(bundlePath)}`
      );
      copyFileSync(out, path.join(outDir, name));
      return readJson(out);
    };

    const full = exportBundle('search.receipt.json', false);
    const redacted = exportBundle('redacted.receipt.json', true);
    verifyBundle(full, 'search.verify.json');
    verifyBundle(redacted, 'redacted.verify.json');
    citeBundle(full, 'search.cite.json');
    citeBundle(redacted, 'verified-answer.json');

    const cases = tamperCases({ full, redacted, imagePath, tmp });
    writeJson(path.join(outDir, 'search.verify-tampered.json'), {
      ok: false,
      cases,
    });
    return { receiptId, byteSha256, stateRoot: image.stateRoot };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Each case changes one thing in a copy and runs `knolo receipt verify`.
 * Every case must be rejected; the recorded error is the CLI's own message.
 */
export function tamperCases({ full, redacted, imagePath, tmp }) {
  const mutateBundle = (source, mutate) => {
    const bundle = readJson(source);
    mutate(bundle);
    return bundle;
  };
  const definitions = [
    {
      name: 'replayed-plan-changed',
      mutation:
        'receipt.queryResult.plan.search changed in the redacted bundle',
      bundle: () =>
        mutateBundle(redacted, (bundle) => {
          bundle.receipt.queryResult.plan.search = 'vacuum';
        }),
    },
    {
      name: 'caller-changed',
      mutation: 'receipt.caller.agentId changed in the full bundle',
      bundle: () =>
        mutateBundle(full, (bundle) => {
          bundle.receipt.caller.agentId = 'someone-else';
        }),
    },
    {
      name: 'policy-widened',
      mutation: 'policy default changed from deny to allow',
      bundle: () =>
        mutateBundle(redacted, (bundle) => {
          bundle.policy.default = 'allow';
        }),
    },
    {
      name: 'hit-count-inflated',
      mutation: 'receipt.hitCount increased by one in the redacted bundle',
      bundle: () =>
        mutateBundle(redacted, (bundle) => {
          bundle.receipt.hitCount += 1;
        }),
    },
    {
      name: 'image-byte-flipped',
      mutation: 'last byte of a copy of skills.v5 inverted',
      pack: () => {
        const copy = Buffer.from(readFileSync(imagePath));
        copy[copy.length - 1] ^= 0xff;
        return copy;
      },
    },
  ];

  return definitions.map((definition) => {
    let bundlePath = redacted;
    let packPath = imagePath;
    if (definition.bundle) {
      bundlePath = path.join(tmp, `${definition.name}.receipt.json`);
      writeJson(bundlePath, definition.bundle());
    }
    if (definition.pack) {
      packPath = path.join(tmp, `${definition.name}.v5`);
      writeFileSync(packPath, definition.pack());
    }
    const result = knolo(
      ['receipt', 'verify', bundlePath, '--pack', packPath],
      { quiet: true }
    );
    if (result.status === 0) {
      throw new Error(`Tampered case ${definition.name} was accepted.`);
    }
    return {
      name: definition.name,
      mutation: definition.mutation,
      ok: false,
      exitCode: result.status,
      error: (result.stderr || '').trim(),
    };
  });
}

/** Build the image and every receipt artifact into outDir. */
export async function buildAll({ outDir, quiet = false }) {
  assertRepo();
  const ownPublisher = !process.env.KNOLO_PACK_PUBLISHER;
  const publisher =
    process.env.KNOLO_PACK_PUBLISHER ||
    mkdtempSync(path.join(os.tmpdir(), 'knolo-pg-publisher-'));
  try {
    const { pins } = buildImage({ outDir, publisher, quiet });
    const receipts = await buildReceipts({ outDir, quiet });
    return { pin: pins.scopes.skills, ...receipts };
  } finally {
    if (ownPublisher) rmSync(publisher, { recursive: true, force: true });
  }
}
