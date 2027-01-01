import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

// Mirror Box's text windows without adding a runtime dependency on the builder.
const MAX_BYTES = 256 * 1024;
const MAX_LINES = 80;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// Called only after the CLI has verified the bundle against these exact bytes.
export async function checkBoxSource({
  core,
  bytes,
  bundle,
  objectId,
  filePath,
}) {
  const { receipt, policy, principal } = bundle;
  if (
    !receipt.returned.some(
      (span) => span.objectId === objectId && span.end > span.start
    )
  )
    throw new Error('Choose an object returned by this query.');

  // A search excerpt may end inside the citation header. Comparing the entire
  // stored passage requires read permission in addition to query permission.
  const image = core.mountKnowledgeImageV5(bytes);
  const read = core.evaluateKnowledgeQueryPolicyV5(
    image,
    receipt.queryResult,
    policy,
    principal,
    'read'
  );
  if (!read.allowedHits.some((hit) => hit.objectId === objectId))
    throw new Error('The receipt principal cannot read this object.');
  const object = image.objects.find((item) => item.id === objectId);
  const { body, recordedLines } = boxPassage(object);
  // Never resolve a path from the bundle, the image, or the citation header.
  const lines = (await readSource(filePath)).split(/\r\n|[\r\n]/u);
  const { start, end } = recordedLines;
  const report = { objectId, stateRoot: image.stateRoot, recordedLines };
  if (
    end <= lines.length &&
    lines
      .slice(start - 1, end)
      .join('\n')
      .trim() === body
  ) {
    return { ...report, status: 'at-locator', matchedLines: recordedLines };
  }

  const needle = body.split('\n');
  let matchedLines = null;
  for (let i = 0; i + needle.length <= lines.length; i++) {
    if (!matchesLines(lines, i, needle)) continue;
    if (matchedLines)
      return { ...report, status: 'ambiguous', matchedLines: null };
    matchedLines = { start: i + 1, end: i + needle.length };
  }
  return { ...report, status: matchedLines ? 'moved' : 'absent', matchedLines };
}

function boxPassage(object) {
  const { scope, path, locator } = object?.meta ?? {};
  const match =
    typeof locator === 'string' &&
    /^lines ([1-9]\d*)-([1-9]\d*)$/u.exec(locator);
  const unsupported = 'Expected a Box files chunk with a line locator.';
  if (
    object?.kind !== 'chunk' ||
    scope !== 'files' ||
    !match ||
    typeof path !== 'string' ||
    !path ||
    /[\r\n\0]/u.test(path)
  ) {
    throw new Error(unsupported);
  }
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (end > MAX_BYTES + 1 || start > end || end - start + 1 > MAX_LINES)
    throw new Error(unsupported);
  const header = `source: ${path}\nlocator: ${locator}\n\n`;
  const text = utf8.decode(object.bytes);
  if (!text.startsWith(header)) throw new Error(unsupported);
  const body = text.slice(header.length);
  if (
    !body ||
    body !== body.trim() ||
    body.includes('\r') ||
    Buffer.byteLength(body) > MAX_BYTES ||
    body.split('\n').length > end - start + 1
  ) {
    throw new Error(unsupported);
  }
  return { body, recordedLines: { start, end } };
}

// Box trims the outside of the whole window. Search complete lines only,
// preserving indentation and blank lines inside it. Count overlapping matches.
function matchesLines(lines, offset, needle) {
  return needle.every((expected, index) => {
    let line = lines[offset + index];
    if (index === 0) line = line.trimStart();
    if (index === needle.length - 1) line = line.trimEnd();
    return line === expected;
  });
}

async function readSource(filePath) {
  const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES)
      throw new Error('Source must be a regular file of at most 256 KiB.');
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        offset,
        bytes.length - offset,
        null
      );
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== stat.size)
      throw new Error('Source changed size during the read.');
    try {
      return utf8.decode(bytes.subarray(0, offset));
    } catch {
      throw new Error('Source is not valid UTF-8.');
    }
  } finally {
    await file.close();
  }
}
