import { isUtf8 } from 'node:buffer';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod/v4';
import * as core from '@knolo/core';
import { parseKnoloMcpConfig } from '@knolo/mcp';
import { citeReceiptBundle } from '@knolo/tools';
import { runReceiptCli } from '../../packages/cli/bin/receipt.mjs';
import { search } from './hosts.mjs';

const count = z.int().min(1).max(1000);
const digest = z.string().regex(/^sha256-[a-f0-9]{64}$/);
const reviewSchema = z.strictObject({
  host: z.enum(['mcp', 'ai-sdk', 'mastra', 'openai-agents']),
  mount: z.string().min(1),
  bundleSha256: digest,
  limit: count,
  need: z
    .array(
      z.strictObject({
        objectId: digest,
        start: z.int().nonnegative(),
        end: z.int().positive(),
        byRank: count.optional(),
      })
    )
    .min(1)
    .max(1000)
    .optional(),
  probe: z
    .strictObject({
      limit: count,
      maxHits: count,
      maxExcerptBytes: z.int().min(1).max(65536),
    })
    .optional(),
});

export class PreflightError extends Error {}
function requireCheck(ok, message) {
  if (!ok) throw new PreflightError(message);
}

// Only support complete, caller-redacted, single-image text search records.
// A hand-written EQL expression is not an input to knolo_search.
function replay(bytes, image, mount) {
  const bundle = JSON.parse(
    new TextDecoder('utf8', { fatal: true }).decode(bytes)
  );
  const { report, answer } = citeReceiptBundle(bundle, image, bytes);
  requireCheck(
    report.redactedCaller &&
      report.integrity === 'record-and-replay' &&
      report.decision === 'allow' &&
      report.principal === mount.principal &&
      report.byteSha256 === mount.sha256 &&
      report.stateRoot === mount.stateRoot,
    'Expected an allowed redacted search for this pin and principal.'
  );
  const { receipt } = bundle;
  const { plan, hits } = receipt.queryResult;
  requireCheck(
    plan.kind === 'chunk' &&
      plan.search === null &&
      plan.textQuery?.rank === 'relevance' &&
      !plan.filters.length &&
      !plan.joins?.length &&
      !plan.orderBy &&
      receipt.returned.length === hits.length &&
      receipt.returned.every(
        (span, i) =>
          span.objectId === hits[i].objectId && span.start === 0 && span.end > 0
      ),
    'Expected an ordered prefix excerpt for each text search hit.'
  );
  return { receipt, bundleSha256: answer.bundleSha256 };
}

function describe(need, hits) {
  return need.map(({ objectId, start, end, byRank }) => {
    const index = hits.findIndex((hit) => hit.objectId === objectId);
    const hit = hits[index];
    if (!hit) return { status: 'absent', missingBytes: end - start };
    const rank = index + 1;
    const missingBytes = Math.min(end - start, Math.max(0, end - hit.end));
    const late = byRank !== undefined && rank > byRank;
    return {
      status: late ? 'too-late' : missingBytes ? 'short' : 'covered',
      rank,
      receivedEnd: hit.end,
      missingBytes,
    };
  });
}

// A valid audit record alone cannot tell us which bytes reached the caller.
export function checkResponse(response, receipt, objects) {
  const { hits, receipts } = response;
  const { planRoot, resultRoot } = receipt.queryResult;
  requireCheck(
    receipts.length === 1 && hits.length === receipt.returned.length,
    'Expected a single search receipt covering every hit.'
  );
  for (const item of [...receipts, ...hits]) {
    requireCheck(
      item.imageId === receipt.imageId &&
        item.receiptId === receipt.receiptId &&
        item.stateRoot === receipt.stateRoot &&
        item.match === receipt.match &&
        item.planRoot === planRoot &&
        item.resultRoot === resultRoot,
      'Result identifiers differ from the exported receipt.'
    );
  }
  for (const [i, hit] of hits.entries()) {
    const { objectId, start, end } = receipt.returned[i];
    requireCheck(
      hit.objectId === objectId &&
        hit.start === start &&
        hit.end === end &&
        hit.kind === 'chunk' &&
        typeof hit.excerpt === 'string' &&
        Buffer.from(hit.excerpt).equals(
          objects.get(objectId).subarray(start, end)
        ),
      'Received text or range differs from the pinned evidence.'
    );
  }
}

export async function preflight(input, raw, review) {
  const parsed = reviewSchema.safeParse(review);
  requireCheck(
    parsed.success,
    'Invalid review. Check the host, pin, ranges and budgets.'
  );
  const { host, mount: id, bundleSha256, limit, probe } = parsed.data;
  const config = parseKnoloMcpConfig(input);
  requireCheck(
    config.mounts.length === 1,
    'Use a config with exactly one mount.'
  );
  const mount = config.mounts.find((item) => item.id === id);
  requireCheck(
    mount?.agents.includes(config.agentId),
    'Mount unavailable to this agent.'
  );
  requireCheck(
    !config.autoRebuild &&
      !config.grokHome &&
      !config.sessionId &&
      !mount.kar &&
      !mount.kite &&
      !mount.sourceRoots,
    'Use a static text mount and a plain local config.'
  );
  const info = await stat(mount.path);
  requireCheck(
    info.isFile() && info.size <= config.maxImageBytes,
    'Check image size and path.'
  );
  const image = await readFile(mount.path);
  const original = replay(raw, image, mount);
  requireCheck(
    original.bundleSha256 === bundleSha256,
    'Baseline receipt pin mismatch.'
  );
  const { query, returned, match } = original.receipt;
  const need = parsed.data.need ?? returned;
  requireCheck(
    returned.length > 0,
    'An empty baseline has no evidence to require.'
  );
  requireCheck(
    need.every(
      (span) =>
        span.start < span.end &&
        returned.some(
          (item) =>
            item.objectId === span.objectId &&
            item.start <= span.start &&
            item.end >= span.end
        )
    ),
    'Every required range must occur in the reviewed search.'
  );
  const { maxHits, maxExcerptBytes } = config;
  const current = { limit, maxHits, maxExcerptBytes };
  requireCheck(
    !probe || Object.keys(current).every((key) => probe[key] >= current[key]),
    'Probe ceilings cannot be below current settings.'
  );
  const objects = new Map(
    core
      .mountKnowledgeImageV5(image)
      .objects.map((object) => [object.id, object.bytes])
  );
  requireCheck(
    need.every(({ objectId, start, end }) =>
      isUtf8(objects.get(objectId).subarray(start, end))
    ),
    'Required text ranges must start and end on UTF-8 boundaries.'
  );
  const evidence = {};
  const work = await mkdtemp(join(tmpdir(), 'knolo-preflight-'));

  async function run(name, settings) {
    const auditDir = join(work, name);
    const { limit, ...caps } = settings;
    const response = await search(
      host,
      { ...config, ...caps, auditDir },
      { query, imageIds: [id], limit }
    );
    const receiptId = response.receipts[0]?.receiptId;
    requireCheck(
      /^qr_[a-f0-9]{24}$/.test(receiptId),
      'Expected a local query receipt.'
    );
    const bundle = await runReceiptCli(
      [
        'export',
        receiptId,
        '--audit-dir',
        auditDir,
        '--policy',
        mount.policyPath,
        '--principal',
        mount.principal,
        '--redact',
      ],
      { core, print() {} }
    );
    const bytes = Buffer.from(JSON.stringify(bundle, null, 2) + '\n');
    const verified = replay(bytes, image, mount);
    const { receipt } = verified;
    const appliedLimit = receipt.queryResult.plan.limit;
    requireCheck(
      receipt.query === query &&
        receipt.imageId === id &&
        appliedLimit === Math.min(limit, caps.maxHits),
      'The executed search does not match the request and host settings.'
    );
    checkResponse(response, receipt, objects);
    evidence[name] = bytes;
    const ranges = describe(need, response.hits);
    return {
      covered: ranges.every((item) => item.status === 'covered'),
      ...settings,
      appliedLimit,
      match: receipt.match,
      hits: response.hits.length,
      excerptBytes: response.hits.reduce(
        (n, hit) => n + hit.end - hit.start,
        0
      ),
      ranges,
      receiptId,
      bundleSha256: verified.bundleSha256,
    };
  }

  try {
    const report = {
      host,
      mount: id,
      bundleSha256,
      baselineMatch: match,
      need,
      current: await run('current', current),
    };
    if (report.current.covered || !probe) return { report, evidence };

    // A failed probe must not erase the actual result or turn the CI gate green.
    try {
      report.probe = await run('probe', probe);
      if (report.probe.covered) {
        // Use the observed positions only to propose a configuration.
        // Test it independently, preserving any already-higher limits.
        const rank = Math.max(...report.probe.ranges.map((item) => item.rank));
        const bytes = Math.max(...need.map((span) => span.end));
        // Newly included hits may begin with a multi-byte character.
        const floor =
          rank > report.current.appliedLimit
            ? Math.min(4, probe.maxExcerptBytes)
            : 0;
        report.retest = await run('retest', {
          limit: Math.max(limit, rank),
          maxHits: Math.max(maxHits, rank),
          maxExcerptBytes: Math.max(maxExcerptBytes, bytes, floor),
        });
        if (report.retest.covered) {
          const changed = (keys) =>
            Object.fromEntries(
              keys
                .filter((key) => report.retest[key] !== current[key])
                .map((key) => [key, report.retest[key]])
            );
          report.verifiedChanges = {
            request: changed(['limit']),
            config: changed(['maxHits', 'maxExcerptBytes']),
          };
        }
      }
    } catch {
      report.failedStep = report.probe ? 'retest' : 'probe';
    }
    return { report, evidence };
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
