import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(process.env.KNOLO_REPO_ROOT || join(here, '../..'));
const cli = join(repo, 'packages/cli/bin/knolo.mjs');
const load = (name) =>
  import(pathToFileURL(join(repo, 'packages', name, 'dist/index.js')).href);
export const core = await load('core');
const { buildBox, exportBox } = await load('box');
export const verification = join(here, 'verification');
export const skills = join(here, 'skills');
export const license = 'Apache-2.0';
export const query = 'FROM chunk SEARCH "504 reservation" LIMIT 5';
// The clock is an input to both the Box API and the example audit record.
const epoch = '2026-12-13T00:00:00.000Z';
export const searches = {
  'idempotency-keys-and-replay-semantics': 'commit barrier',
  'retryable-status-codes-and-retry-after': 'delay matrix',
  'exponential-backoff-and-full-jitter': 'timer histogram',
  'timeout-budgets-and-deadline-propagation': 'budget ledger',
  'circuit-breakers-and-retry-amplification': 'probe cohort',
};
export const bundles = [
  {
    name: 'search.receipt.json',
    verify: 'search.verify.json',
    cite: 'search.cite.json',
    redact: false,
  },
  {
    name: 'redacted.receipt.json',
    verify: 'redacted.verify.json',
    cite: 'verified-answer.json',
    redact: true,
  },
];
export const artifacts = [
  'skills.v5',
  'pins.json',
  'policy.json',
  'export-report.json',
  ...bundles.flatMap((b) => [b.name, b.verify, b.cite]),
  'search.verify-tampered.json',
].sort();

export const digest = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');
export const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
function save(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

export function knolo(args, expected = 0) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: here,
    encoding: 'utf8',
    timeout: 30000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, expected, result.stderr + result.stdout);
  return expected ? result.stderr.trim() : JSON.parse(result.stdout);
}

async function makeImage(tmp, out) {
  // Box indexes SKILL.md plus bundled knowledge.v5 sidecars. Package the
  // runbooks first so the combined image also contains their procedures.
  const root = join(tmp, 'skills');
  mkdirSync(root);
  for (const name of Object.keys(searches)) {
    const packed = knolo([
      'skill',
      'pack',
      join(skills, name),
      '--out',
      join(root, name),
      '--json',
    ]);
    assert.equal(packed.name, name);
    assert.ok(packed.image?.stateRoot, name);
  }
  const config = {
    output: join(tmp, 'box'),
    grokHome: tmp,
    agents: ['publisher'],
    scopes: {
      skills: { roots: [root] },
      files: { roots: [] },
      memory: { roots: [] },
      transcripts: { roots: [] },
    },
  };
  const pins = await buildBox(config, new Date(epoch));
  assert.deepEqual(pins.skipped, []);
  const report = await exportBox({ config, out, license, scopes: ['skills'] });
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.deepEqual(report.findings, []);
  // Keep the export portable across machines.
  report.images[0].path = 'verification/skills.v5';
  save(join(out, 'export-report.json'), report);
  save(join(out, 'pins.json'), pins);
  copyFileSync(join(config.output, 'policy.json'), join(out, 'policy.json'));
  return pins.scopes.skills;
}

function recordSearch(tmp, out, pin) {
  const image = core.mountKnowledgeImageV5(
    readFileSync(join(out, 'skills.v5'))
  );
  const policy = json(join(out, 'policy.json'));
  const queryResult = core.queryKnowledgeImageV5(image, query);
  const authorization = core.evaluateKnowledgeQueryPolicyV5(
    image,
    queryResult,
    policy,
    'box:reader',
    'query'
  );
  const hits = authorization.allowedHits;
  const objects = hits.map((hit) =>
    image.objects.find((item) => item.id === hit.objectId)
  );
  // Require both runbooks for the same ambiguous gateway timeout.
  for (const skill of [
    'idempotency-keys-and-replay-semantics',
    'retryable-status-codes-and-retry-after',
  ]) {
    assert.ok(
      objects.some((o) => o.meta.path === 'skills/' + skill + '/knowledge.v5'),
      'Query missed ' + skill
    );
  }
  const receiptId =
    'qr_' +
    digest(image.stateRoot + '\n' + queryResult.resultRoot).slice(0, 24);
  const body = {
    version: 'openclaw-knolo-query-v1',
    receiptId,
    createdAt: epoch,
    imageId: 'skills',
    byteSha256: pin.sha256,
    stateRoot: image.stateRoot,
    caller: { agentId: 'retry-reviewer', runId: 'lost-response' },
    query,
    match: 'all',
    hitCount: hits.length,
    durationMs: 0,
    queryResult,
    authorization,
    returned: objects.map((o) => ({
      objectId: o.id,
      start: 0,
      end: o.bytes.length,
    })),
  };
  save(join(tmp, receiptId + '.json'), {
    ...body,
    recordDigest: core.digestDomain(
      'openclaw-query-receipt',
      core.canonicalCbor(body)
    ),
  });
  return receiptId;
}

export function replay(dir, bundle) {
  const file = join(dir, bundle.name);
  const args = [file, '--pack', join(dir, 'skills.v5')];
  const verified = knolo(['receipt', 'verify', ...args]);
  assert.equal(verified.ok, true);
  assert.equal(verified.integrity, 'record-and-replay');
  assert.equal(verified.redactedCaller, bundle.redact);
  const cited = knolo(['receipt', 'cite', ...args]);
  assert.equal(cited.version, 'knolo-verified-answer-v1');
  assert.equal(cited.bundleSha256, 'sha256-' + digest(readFileSync(file)));
  return { verified, cited };
}

export function rejectChanges(dir, tmp) {
  const full = json(join(dir, 'search.receipt.json'));
  const redacted = json(join(dir, 'redacted.receipt.json'));
  const cases = [];
  function reject(name, bundle, pattern) {
    const file = join(tmp, name + '.json');
    save(file, bundle);
    const error = knolo(
      ['receipt', 'verify', file, '--pack', join(dir, 'skills.v5')],
      1
    );
    assert.match(error, pattern);
    cases.push({ name, exitCode: 1, error });
  }
  full.receipt.caller.agentId = 'different-reader';
  reject('edited-caller', full, /record digest mismatch/);
  const changed = structuredClone(redacted);
  changed.receipt.queryResult.plan.search = 'timer histogram';
  reject('edited-query', changed, /query result mismatch/);
  redacted.policy.default = 'allow';
  reject('widened-policy', redacted, /policy root mismatch/);
  return { ok: false, cases };
}

export async function build(out) {
  const tmp = mkdtempSync(join(tmpdir(), 'knolo-http-'));
  try {
    const fresh = join(tmp, 'export');
    const pin = await makeImage(tmp, fresh);
    const receiptId = recordSearch(tmp, fresh, pin);
    for (const bundle of bundles) {
      const destination = join(fresh, bundle.name);
      const exported = knolo([
        'receipt',
        'export',
        receiptId,
        '--audit-dir',
        tmp,
        '--policy',
        join(fresh, 'policy.json'),
        ...(bundle.redact ? ['--redact'] : []),
        '--out',
        destination,
      ]);
      assert.equal(exported.ok, true);
      const { verified, cited } = replay(fresh, bundle);
      save(join(fresh, bundle.verify), verified);
      save(join(fresh, bundle.cite), cited);
    }
    save(join(fresh, 'search.verify-tampered.json'), rejectChanges(fresh, tmp));
    mkdirSync(out, { recursive: true });
    for (const name of artifacts)
      copyFileSync(join(fresh, name), join(out, name));
    return { sha256: pin.sha256, stateRoot: pin.stateRoot, receiptId };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
