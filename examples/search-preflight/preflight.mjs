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
const ids = z.array(z.string().min(1)).min(1);
const reviewSchema = z.strictObject({
  host: z.enum(['mcp', 'ai-sdk', 'mastra', 'openai-agents']),
  mount: z.string().min(1),
  bundleSha256: digest,
  scope: z
    .union([
      z.strictObject({ visible: ids }),
      z.strictObject({ imageIds: ids }),
    ])
    .optional(),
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
    .or(z.literal('empty'))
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

function checkControl(receipt) {
  requireCheck(
    receipt.queryResult.plan.textQuery.terms.some((term) => term.text.trim()),
    'A no-hit control needs a searchable term.'
  );
}

// An explicit imageIds list goes to the adapter. For an unscoped request,
// first check the complete visible list so adding a mount needs a new review.
function select(config, id, scope) {
  requireCheck(
    scope || config.mounts.length === 1,
    'Use a config with exactly one mount or specify the search scope.'
  );
  const visible = config.mounts.filter((m) =>
    m.agents.includes(config.agentId)
  );
  const order = scope?.visible ?? scope?.imageIds ?? [id];
  if (scope?.visible) {
    requireCheck(
      order.length === visible.length &&
        visible.every((m, i) => m.id === order[i]),
      'The visible mounts or their order changed.'
    );
  }
  const byName = new Map(visible.map((m) => [m.id, m]));
  const mounts = order.map((name) => byName.get(name));
  requireCheck(
    order.includes(id) &&
      new Set(order).size === order.length &&
      mounts.every(Boolean),
    'Mount unavailable to this agent.'
  );
  return mounts;
}

async function imageBytes(mount, config) {
  const info = await stat(mount.path);
  requireCheck(
    info.isFile() && info.size <= config.maxImageBytes,
    'Check image size and path.'
  );
  return readFile(mount.path);
}

function describe(need, hits, id, scoped) {
  const positions = new Map();
  for (const [index, hit] of hits.entries()) {
    if (hit.imageId === id) {
      positions.set(hit.objectId, {
        hit,
        rank: index + 1,
        mountRank: positions.size + 1,
      });
    }
  }
  return need.map(({ objectId, start, end, byRank }) => {
    const position = positions.get(objectId);
    if (!position) return { status: 'absent', missingBytes: end - start };
    const { rank, mountRank, hit } = position;
    const missingBytes = Math.min(end - start, Math.max(0, end - hit.end));
    const late = byRank !== undefined && rank > byRank;
    return {
      status: late ? 'too-late' : missingBytes ? 'short' : 'covered',
      rank,
      ...(scoped ? { mountRank } : {}),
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

function objects(bytes) {
  return new Map(
    core.mountKnowledgeImageV5(bytes).objects.map((o) => [o.id, o.bytes])
  );
}

// Preserve each source's order within the combined response. A receipt from
// another mount cannot stand in for this one, even for identical image bytes.
function groupHits(response, mounts) {
  const groups = new Map(mounts.map((m) => [m.id, []]));
  requireCheck(
    response?.version === 1 &&
      Array.isArray(response.hits) &&
      Array.isArray(response.receipts) &&
      response.receipts.length === mounts.length &&
      mounts.every((m, i) => response.receipts[i]?.imageId === m.id) &&
      response.hits.every((h) => groups.has(h?.imageId)),
    'Expected one receipt per requested mount and only in-scope hits.'
  );

  for (const hit of response.hits) groups.get(hit.imageId).push(hit);
  return groups;
}

async function exportReceipt(receiptId, auditDir, source) {
  requireCheck(
    /^qr_[a-f0-9]{24}$/.test(receiptId),
    'Expected a local query receipt.'
  );
  let bundle;
  try {
    bundle = await runReceiptCli(
      [
        'export',
        receiptId,
        '--audit-dir',
        auditDir,
        '--policy',
        source.policyPath,
        '--principal',
        source.principal,
        '--redact',
      ],
      { core, print() {} }
    );
  } catch {
    throw new PreflightError(
      'Cannot export every receipt. Check policy and audit retention.'
    );
  }
  return Buffer.from(JSON.stringify(bundle, null, 2) + '\n');
}

function retestSettings(current, probe, observed, bytes) {
  const { limit, maxHits, maxExcerptBytes } = current;
  // Use the observed positions only to propose a configuration.
  // Test it independently, preserving any already-higher limits.
  const rank = Math.max(
    ...observed.ranges.map((item) => item.mountRank ?? item.rank)
  );
  requireCheck(
    rank <= observed.appliedLimit && bytes <= probe.maxExcerptBytes,
    'Retest exceeds probe budget.'
  );
  // Newly included hits may begin with a multi-byte character.
  const floor =
    rank > Math.min(limit, maxHits) ? Math.min(4, probe.maxExcerptBytes) : 0;
  return {
    limit: Math.max(limit, rank),
    maxHits: Math.max(maxHits, rank),
    maxExcerptBytes: Math.max(maxExcerptBytes, bytes, floor),
  };
}

export async function preflight(input, raw, review) {
  const parsed = reviewSchema.safeParse(review);
  requireCheck(
    parsed.success,
    'Invalid review. Check the host, pin, ranges and budgets.'
  );
  const { host, mount: id, bundleSha256, limit, probe, scope } = parsed.data;
  const config = parseKnoloMcpConfig(input);
  const mounts = select(config, id, scope);
  const mount = mounts.find((item) => item.id === id);
  requireCheck(
    !config.autoRebuild &&
      !config.grokHome &&
      !config.sessionId &&
      config.mounts.every((m) => !m.kar && !m.kite && !m.sourceRoots),
    'Use a static text mount and a plain local config.'
  );
  const image = await imageBytes(mount, config);
  const original = replay(raw, image, mount);
  requireCheck(
    original.bundleSha256 === bundleSha256,
    'Baseline receipt pin mismatch.'
  );
  const { query, returned, match } = original.receipt;
  const empty = parsed.data.need === 'empty';
  const need = empty ? [] : (parsed.data.need ?? returned);
  if (empty) {
    requireCheck(
      !returned.length && !probe,
      'Use a zero-hit baseline without a probe for a no-hit control.'
    );
    checkControl(original.receipt);
  } else {
    requireCheck(
      returned.length > 0,
      'An empty baseline has no evidence to require.'
    );
  }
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
  const pinned = objects(image);
  requireCheck(
    need.every(({ objectId, start, end }) =>
      isUtf8(pinned.get(objectId).subarray(start, end))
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
      {
        query,
        limit,
        ...(scope?.visible ? {} : { imageIds: scope?.imageIds ?? [id] }),
      }
    );
    const groups = groupHits(response, mounts);
    const sources = [];
    const files = {};
    for (const [i, source] of mounts.entries()) {
      const row = response.receipts[i];
      const { receiptId, imageId } = row;
      const bytes = await exportReceipt(receiptId, auditDir, source);
      const data = source === mount ? image : await imageBytes(source, config);
      const verified = replay(bytes, data, source);
      const { receipt } = verified;
      if (empty) checkControl(receipt);
      const appliedLimit = receipt.queryResult.plan.limit;
      requireCheck(
        receipt.query === query &&
          receipt.imageId === imageId &&
          appliedLimit === Math.min(limit, caps.maxHits),
        'The executed search does not match the request and host settings.'
      );
      const hits = groups.get(imageId);
      checkResponse(
        { hits, receipts: [row] },
        receipt,
        source === mount ? pinned : objects(data)
      );
      const key = source === mount ? name : name + '-' + (i + 1);
      files[key] = bytes;
      sources.push({
        imageId,
        hits: hits.length,
        appliedLimit,
        match: receipt.match,
        receiptId,
        bundleSha256: verified.bundleSha256,
        evidence: key,
      });
    }
    Object.assign(evidence, files);
    const target = sources.find((s) => s.imageId === id);
    const ranges = describe(need, response.hits, id, scope);
    return {
      // Silence on the target alone does not imply an empty response.
      covered: empty
        ? response.hits.length === 0
        : ranges.every((item) => item.status === 'covered'),
      ...settings,
      appliedLimit: target.appliedLimit,
      match: target.match,
      hits: response.hits.length,
      excerptBytes: response.hits.reduce(
        (n, hit) => n + hit.end - hit.start,
        0
      ),
      ranges,
      receiptId: target.receiptId,
      bundleSha256: target.bundleSha256,
      ...(scope ? { sources } : {}),
    };
  }

  try {
    const report = {
      host,
      mount: id,
      bundleSha256,
      ...(scope ? { scope } : {}),
      baselineMatch: match,
      need: empty ? 'empty' : need,
      current: await run('current', current),
    };
    if (report.current.covered || !probe) return { report, evidence };
    const unchanged = (settings) =>
      Object.keys(current).every((key) => settings[key] === current[key]);
    if (mounts.length > 1 && unchanged(probe)) return { report, evidence };

    // If every requested passage already ranks in time, extra hits can
    // only cost more audit space and may push a later source out of view.
    const bytes = Math.max(...need.map((span) => span.end));
    const onlyShort =
      mounts.length > 1 &&
      bytes <= probe.maxExcerptBytes &&
      report.current.ranges.every(
        (r) => r.status === 'covered' || r.status === 'short'
      );
    let step = onlyShort ? 'retest' : 'probe';
    try {
      if (!onlyShort) {
        report.probe = await run('probe', probe);
        // A wide probe can deliver all bytes yet miss a rank deadline.
        // Try the observed per-mount rank before giving up.
        if (
          !report.probe.covered &&
          (mounts.length === 1 ||
            report.probe.ranges.some((r) => r.missingBytes))
        ) {
          return { report, evidence };
        }
        step = 'retest';
      }
      const next = retestSettings(
        current,
        probe,
        report.probe ?? report.current,
        bytes
      );
      if (unchanged(next)) return { report, evidence };
      report.retest = await run('retest', next);
      if (report.retest.covered) {
        const changed = (keys) =>
          Object.fromEntries(
            keys
              .filter((key) => next[key] !== current[key])
              .map((key) => [key, next[key]])
          );
        report.verifiedChanges = {
          request: changed(['limit']),
          config: changed(['maxHits', 'maxExcerptBytes']),
        };
      }
    } catch {
      report.failedStep = step;
    }
    return { report, evidence };
  } finally {
    await rm(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
