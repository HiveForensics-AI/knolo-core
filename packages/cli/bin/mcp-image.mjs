import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { runMountCli } from './mount.mjs';
import { splitAtHeadings } from './sections.mjs';

// knolo_search returns the first 1,600 bytes of a chunk by default. A chunk
// with its header fits into that.
const MAX_BODY_BYTES = 1_300;
const encoder = new TextEncoder();
const READER = 'docs:reader';
const POLICY = {
  version: 1,
  default: 'deny',
  rules: [
    { effect: 'allow', action: 'query', principal: READER, kind: 'chunk' },
    { effect: 'allow', action: 'read', principal: READER, kind: 'chunk' },
  ],
};

function filesNextTo(packPath) {
  const base = packPath.slice(0, -path.extname(packPath).length || undefined);
  const dir = path.dirname(packPath);
  return {
    id: path.basename(base).replace(/[^a-zA-Z0-9_.-]/g, '-'),
    imagePath: `${base}.v5`,
    policyPath: `${base}.policy.json`,
    configPath: path.join(dir, 'knolo-mcp.json'),
    auditDir: path.join(dir, 'knolo-receipts'),
  };
}

/** A source folder can hold the output. Its JSON files are not documents. */
export function isMcpOutput(file, packPath) {
  const { policyPath, configPath, auditDir } = filesNextTo(packPath);
  return (
    file === policyPath ||
    file === configPath ||
    file.startsWith(auditDir + path.sep)
  );
}

/**
 * Writes the V5 image, its policy, and the config of the MCP server next to
 * the pack at packPath.
 */
export async function writeMcpImage(core, docs, packPath) {
  const { id, imagePath, policyPath, configPath, auditDir } =
    filesNextTo(packPath);
  if (imagePath === packPath)
    throw new Error('output.path must not end in .v5 to build for MCP.');
  const objects = docs.flatMap(chunksOf);
  const image = core.createKnowledgeImageV5({
    actor: 'knolo-build',
    policy: POLICY,
    objects,
  });
  writeFileSync(imagePath, image.bytes);
  writeFileSync(policyPath, `${JSON.stringify(POLICY, null, 2)}\n`);
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  // The same command as for any other image. It checks the image and the policy
  // and keeps the other settings of an existing config.
  const args = [`sha256:${sha256}`, '--id', id, '--path', imagePath];
  args.push('--policy', policyPath, '--config', configPath);
  args.push('--audit-dir', auditDir);
  await runMountCli(['add', ...args], { core, print: () => {} });
  return { imagePath, configPath, chunkCount: objects.length };
}

/** Passages that say which lines of which file they are. */
function chunksOf(doc) {
  const sections = /\.md$/iu.test(doc.id)
    ? splitAtHeadings(doc.text)
    : [{ text: doc.text, titles: [] }];
  const chunks = [];
  let line = 1;
  for (const { text, titles } of sections) {
    const passages = passagesOf(text);
    for (const passage of passages) {
      // The header already has the heading.
      if (titles.length > 0 && passages.length > 1 && isHeading(passage.text))
        continue;
      const from = line + passage.from;
      const locator = `lines ${from}-${line + passage.to}${passage.part}`;
      const header = [`source: ${doc.id}`, `locator: ${locator}`];
      if (titles.length > 0) header.push(`section: ${titles.join(' > ')}`);
      chunks.push({
        kind: 'chunk',
        bytes: encoder.encode(`${header.join('\n')}\n\n${passage.text}`),
        meta: { path: doc.id, locator, namespace: doc.namespace },
      });
    }
    line += text.split('\n').length - 1;
  }
  return chunks;
}

const isHeading = (text) => /^ {0,3}#{1,6}(?:[ \t].*)?$/u.test(text);

/** Cuts a section between its lines, and where it can between paragraphs. */
function passagesOf(text) {
  const rows = text.split('\n').flatMap((content, index) => {
    const pieces = piecesOf(content);
    return pieces.map((piece, at) => ({
      piece,
      index,
      part: pieces.length > 1 ? `, part ${at + 1}` : '',
    }));
  });
  const passages = [];
  let start = 0;
  while (start < rows.length) {
    let end = start;
    let size = 0;
    let paragraph = start;
    while (end < rows.length) {
      const { piece, part } = rows[end];
      if (end > start && (part || rows[end - 1].part)) break;
      size += Buffer.byteLength(piece) + 1;
      if (end > start && size > MAX_BODY_BYTES) break;
      if (!piece.trim()) paragraph = end;
      end += 1;
    }
    if (end < rows.length && paragraph > start) end = paragraph;
    const slice = rows.slice(start, end);
    while (slice.length > 0 && !slice[0].piece.trim()) slice.shift();
    while (slice.length > 0 && !slice.at(-1).piece.trim()) slice.pop();
    if (slice.length > 0)
      passages.push({
        text: slice.map((row) => row.piece).join('\n'),
        from: slice[0].index,
        to: slice.at(-1).index,
        part: slice[0].part,
      });
    start = end;
  }
  return passages;
}

/** Cuts a line that is too long for one passage, at a sentence or a space. */
function piecesOf(line) {
  const pieces = [];
  const end = line.trimEnd().length;
  let from = 0;
  do {
    // A character has at least one byte, so more characters never fit.
    const rest = Buffer.from(
      line.slice(from, Math.min(end, from + MAX_BODY_BYTES + 1))
    );
    let length = rest.toString().length;
    if (rest.length > MAX_BODY_BYTES) {
      // Bytes of a character that was cut become U+FFFD.
      const head = rest
        .toString('utf8', 0, MAX_BODY_BYTES)
        .replace(/\uFFFD$/u, '');
      const ends = [...head.matchAll(/[.!?](?=\s)|[。！？]|\s/gu)];
      const best = ends.findLast(([mark]) => mark.trim()) ?? ends.at(-1);
      length = best?.index > head.length / 2 ? best.index + 1 : head.length;
    }
    // The indentation of a line is part of its code, YAML or list.
    const piece = line.slice(from, from + length).trimEnd();
    pieces.push(from === 0 ? piece : piece.trimStart());
    from += length;
  } while (from < end);
  return pieces;
}
