import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { cachePath } from './registry/lockfile.mjs';

const hash = (raw) => createHash('sha256').update(raw).digest('hex');
const digest = (raw) => 'sha256-' + hash(raw);
const SHA256 = /^sha256-[a-f0-9]{64}$/;
const MAX_BYTES = 32 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

async function readLocal(file) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > MAX_BYTES) {
    throw new Error('Expected a regular file of at most 32 MiB.');
  }
  return readFile(file);
}

async function readExport(dir) {
  const bytes = await readLocal(path.join(dir, 'manifest.json'));
  const m = JSON.parse(decoder.decode(bytes));
  const ids = new Set();
  if (
    m?.version !== 'knolo-receipt-export-manifest-v1' ||
    !Array.isArray(m.entries) ||
    m.exportedCount !== m.entries.length ||
    typeof m.redactedCaller !== 'boolean'
  ) {
    throw new Error('Expected the manifest from knolo receipt export --all.');
  }
  for (const e of m.entries) {
    if (
      typeof e?.receiptId !== 'string' ||
      !/^qr_[a-f0-9]{24}$/.test(e.receiptId) ||
      ids.has(e.receiptId) ||
      e.file !== e.receiptId + '.receipt.json' ||
      e.type !== 'openclaw-knolo-query-v1' ||
      e.redactedCaller !== m.redactedCaller ||
      typeof e.bundleSha256 !== 'string' ||
      typeof e.pack?.stateRoot !== 'string' ||
      typeof e.pack?.byteSha256 !== 'string' ||
      (e.pack.reference !== undefined &&
        typeof e.pack.reference !== 'string') ||
      !SHA256.test(e.bundleSha256) ||
      !SHA256.test(e.pack.stateRoot) ||
      !/^[a-f0-9]{64}$/.test(e.pack?.byteSha256)
    ) {
      throw new Error('Invalid or duplicate entry in the receipt manifest.');
    }
    ids.add(e.receiptId);
  }
  return { dir, entries: m.entries, digest: digest(bytes), ids };
}

async function readBundle(dir, e) {
  const bytes = await readLocal(path.join(dir, e.file));
  if (digest(bytes) !== e.bundleSha256) return null;
  const b = JSON.parse(decoder.decode(bytes));
  if (
    b?.type !== e.type ||
    b.receipt?.receiptId !== e.receiptId ||
    b.receipt.imageId !== e.imageId ||
    b.receipt.createdAt !== e.createdAt ||
    b.principal !== e.principal ||
    (b.redacted?.caller === true) !== e.redactedCaller ||
    b.pack?.byteSha256 !== e.pack.byteSha256 ||
    b.pack.stateRoot !== e.pack.stateRoot ||
    b.pack.reference !== e.pack.reference
  )
    return null;
  return b;
}

// The export contains no image bytes. Use only explicit files or the local
// content-addressed cache. Never open a path supplied by a receipt or manifest.
async function imageReader(files, options) {
  const { cwd, homeDir, readImage, core } = options;
  const images = new Map();
  for (const file of files) {
    if (/^https?:\/\//i.test(file))
      throw new Error('--pack requires a local image.');
    try {
      const bytes = await readImage(path.resolve(cwd, file));
      images.set(hash(bytes), bytes);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  const sources = new Map();
  return async (bundle) => {
    const sha = bundle.pack.byteSha256;
    let bytes = images.get(sha);
    if (!bytes && !files.length) {
      bytes = await readImage(cachePath(homeDir, sha));
      images.set(sha, bytes);
    }
    if (!bytes) return null;
    core.verifyKnoloReceiptBundleV1(bundle, bytes);
    if (!sources.has(sha)) {
      const image = core.mountKnowledgeImageV5(bytes);
      sources.set(sha, new Map(image.objects.map((o) => [o.id, o.meta?.path])));
    }
    return sources.get(sha);
  };
}

async function check(dir, entry, verify) {
  let b;
  try {
    b = await readBundle(dir, entry);
  } catch {
    return { error: 'Bundle is missing or unreadable.' };
  }
  try {
    if (!b) return { error: 'Bundle does not match the export manifest.' };

    const paths = await verify(b);
    if (!paths)
      return { error: 'No supplied image matches the recorded digest.' };
    return {
      query: b.receipt.query,
      spans: b.receipt.returned.map(({ objectId, start, end }) => ({
        source: paths.get(objectId) || objectId,
        start,
        end,
      })),
    };
  } catch (cause) {
    // Never copy filesystem or verifier error messages into a shareable report.
    return {
      error:
        cause?.code === 'ENOENT'
          ? 'Local image missing. Supply it with --pack.'
          : 'Pack, policy or query replay failed verification.',
    };
  }
}

// Export redaction removes the caller, not the question. Keep only the fields
// needed for review, and withhold free text containing private-looking values.
function display(value) {
  if (
    typeof value !== 'string' ||
    /(?:^|[^a-z0-9._-])(?:\/|[a-z]:[\\/]|\\\\|~[\\/])\S|(?:https?|file):|[\u0000-\u001f\u007f]/i.test(
      value
    ) ||
    /\b(?:kno_|gh[pousr]_|github_pat_|sk-|xox[baprs]-|AKIA)[\w-]+|\bBearer\s+|(?:token|password|secret|api[-_]?key)\s*[:=]|\$[A-Z_]+|\b[A-Z_]{3,}=|[^\s@]+@[^\s@]+\.[a-z]{2,}\b/i.test(
      value
    )
  ) {
    return '[withheld]';
  }
  return value;
}

function escape(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function pin(pack) {
  const label = pack.reference
    ? escape(display(pack.reference))
    : 'Local image';
  return `<strong>${label}</strong>
    <div>Image SHA-256 <code>${pack.byteSha256}</code></div>
    <div>State root <code>${pack.stateRoot}</code></div>`;
}

function changes(current, previous) {
  if (!previous) return '';
  const added = current.entries.filter((e) => !previous.ids.has(e.receiptId));
  const list = (values) =>
    values.map((value) => `<li>${value}</li>`).join('') || '<li>None</li>';
  const changes = new Set();
  const previousPins = new Map();
  const key = (e) =>
    e.pack.reference
      ? 'ref:' + e.pack.reference.split('@')[0]
      : 'mount:' + e.imageId;
  for (const e of previous.entries) {
    if (!previousPins.has(key(e))) previousPins.set(key(e), new Set());
    previousPins.get(key(e)).add(pin(e.pack));
  }
  for (const e of current.entries) {
    const old = previousPins.get(key(e));
    const next = pin(e.pack);
    if (old && !old.has(next)) {
      changes.add(`Previous <ul>${list([...old])}</ul>Current ${next}`);
    }
  }
  return `<section><h2>Changes since the previous export</h2>
    <p>Previous manifest <code>${previous.digest}</code></p>
    <h3>Added receipts</h3><ul>${list(added.map((e) => e.receiptId))}</ul>
    <h3>Changed pack pins</h3><ul>${list([...changes])}</ul></section>`;
}

function render(meta, current, previous, rows, counts) {
  const title = escape(meta.title);
  const pins = new Map();
  for (const { pack } of current.entries) {
    const label = pin(pack);
    if (!pins.has(label)) pins.set(label, pins.size + 1);
  }
  const sections = current.entries.map((e, i) => {
    const row = rows[i];
    const timestamp = Number.isFinite(Date.parse(e.createdAt))
      ? new Date(e.createdAt).toISOString()
      : 'Time unavailable';
    const evidence = row.error
      ? 'Evidence withheld until verification succeeds.'
      : row.spans
          .map(
            (span) =>
              `<li>${escape(display(span.source))} · bytes [${span.start}, ${span.end})</li>`
          )
          .join('');
    return `<article>
      <h3><span class="${row.error ? 'failed' : 'passed'}">${row.error ? 'Failed' : 'Verified'}</span> ${e.receiptId}</h3>
      <p>${timestamp}${e.redactedCaller ? ' · Caller redacted' : ''} · Pack ${pins.get(pin(e.pack))}</p>
      ${
        row.error
          ? `<p>${row.error} ${evidence}</p>`
          : `<p class="query">${escape(display(row.query))}</p>
      ${evidence ? `<ul>${evidence}</ul>` : '<p>No cited passages.</p>'}`
      }
      <div>Bundle SHA-256 <code>${e.bundleSha256}</code></div>
    </article>`;
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="knolo-report" content="${encodeURIComponent(JSON.stringify(meta))}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${title}</title>
<style>
body{margin:auto;max-width:54rem;padding:2rem 5%;color:#1d2939;background:white;font:1rem/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
header{border-top:5px solid #157163}h1,h2,h3{line-height:1.25}h2{margin-top:2rem}
code{font-size:.9em}li{margin:.5rem 0}ol{padding-left:1.4rem}
article,section{border-top:1px solid #c8d3dc;padding:.45rem 0;break-inside:avoid}
.query{font-size:1.15rem}.passed{color:#12644f}.failed{color:#9b211c}
span{padding-right:.5rem}footer{margin-top:2rem;border-top:2px solid #157163}
</style></head><body>
<header><h1>${title}</h1><p>Generated ${meta.generatedAt}</p>
<p>${rows.length} receipts · ${counts.verified} verified · ${counts.failed} failed · ${counts.redacted} redacted</p>
<p>Export manifest <code>${current.digest}</code></p>
<h2>Pack pins</h2><ol>${[...pins.keys()].map((p) => `<li>${p}</li>`).join('')}</ol></header>
${changes(current, previous)}
<main><h2>Receipt checks</h2>${sections.join('\n') || '<p>No receipts in this export.</p>'}</main>
<footer><p>A verified receipt identifies the knowledge version and evidence used. It cannot establish whether the content is true.</p></footer>
</body></html>
`;
}

function readMetadata(bytes) {
  const data = /<meta name="knolo-report" content="([^"]+)">/.exec(
    decoder.decode(bytes)
  );
  if (!data) throw new Error('Missing receipt report metadata.');
  const { generatedAt, title } = JSON.parse(decodeURIComponent(data[1]));
  if (
    typeof generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(generatedAt)) ||
    new Date(generatedAt).toISOString() !== generatedAt ||
    typeof title !== 'string' ||
    title !== display(title)
  ) {
    throw new Error('Invalid receipt report metadata.');
  }
  return { generatedAt, title };
}

export async function runReceiptReport(args, options) {
  const checking = args[0] === 'verify';
  const string = { type: 'string' };
  const { values: v } = parseArgs({
    args: checking ? args.slice(1) : args,
    options: {
      from: string,
      previous: string,
      pack: { type: 'string', multiple: true },
      ...(checking ? { report: string } : { out: string, title: string }),
    },
  });
  if (!v.from || !(checking ? v.report : v.out)) {
    throw new Error(
      'Pass --from <export-dir> and ' +
        (checking ? '--report' : '--out') +
        ' <report.html>.'
    );
  }
  const cwd = options.cwd ?? process.cwd();
  const file = path.resolve(cwd, checking ? v.report : v.out);
  const saved = checking ? await readLocal(file) : null;
  const meta = saved
    ? readMetadata(saved)
    : {
        generatedAt: new Date().toISOString(),
        title: display(v.title || 'Knolo receipt report'),
      };
  const current = await readExport(path.resolve(cwd, v.from));
  const previous = v.previous
    ? await readExport(path.resolve(cwd, v.previous))
    : null;
  for (const e of previous?.entries ?? []) {
    if (!(await readBundle(previous.dir, e)))
      throw new Error('Previous bundle does not match its manifest.');
  }
  const verify = await imageReader(v.pack ?? [], {
    ...options,
    cwd,
    homeDir: options.homeDir ?? homedir(),
  });
  const rows = [];
  for (const e of current.entries)
    rows.push(await check(current.dir, e, verify));
  const failed = rows.filter((r) => r.error).length;
  const counts = {
    verified: rows.length - failed,
    failed,
    redacted: current.entries.filter((e) => e.redactedCaller).length,
  };
  const html = render(meta, current, previous, rows, counts);
  if (Buffer.byteLength(html) > MAX_BYTES) {
    throw new Error('Report exceeds 32 MiB. Use a smaller audit export.');
  }
  if (checking) {
    if (failed) throw new Error(failed + ' receipt(s) failed verification.');
    if (!saved.equals(Buffer.from(html)))
      throw new Error(
        'Report does not match the supplied export. Include the same --previous directory if used.'
      );
  } else await options.writeNewFile(file, html, { batch: true });
  (options.print ?? console.log)(JSON.stringify(counts));
  return counts;
}
