import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// The locator of a chunk, such as "lines 21-24".
const FIRST_LINE = /^lines ([1-9]\d{0,6})-\d+$/u;

/** Reads the documents of a V4 pack: a list of { id, text }. */
export function documentsOfPack(pack) {
  return joinPieces(
    pack.blocks.map((text, block) => ({
      id: pack.docIds?.[block] || `block-${block}.txt`,
      text,
    }))
  );
}

/**
 * Reads the documents of a V5 image. Some images have the whole sources, and
 * others only the chunks that were cut from them.
 */
export function documentsOfImage(image) {
  const ofKind = (kind) =>
    image.objects.filter((object) => object.kind === kind);
  const sources = ofKind('source');
  const objects = sources.length > 0 ? sources : ofKind('chunk');
  return joinPieces(
    objects.map(({ bytes, kind, meta }, index) => ({
      id:
        [meta?.docId, meta?.path, meta?.source].find(
          (name) => typeof name === 'string' && name
        ) ?? `${kind}-${index}.txt`,
      firstLine: FIRST_LINE.exec(meta?.locator)?.[1],
      text: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
    }))
  );
}

function joinPieces(pieces) {
  const byId = new Map();
  for (const piece of pieces) {
    if (!byId.has(piece.id)) byId.set(piece.id, []);
    byId.get(piece.id).push(piece);
  }
  return [...byId].map(([id, parts]) => ({
    id,
    text: parts.every(({ firstLine }) => firstLine)
      ? placeLines(parts)
      : parts.map(({ text }) => text).join('\n\n'),
  }));
}

/** Puts the chunks of a box image back to the lines that they came from. */
function placeLines(parts) {
  const output = [];
  for (const { firstLine, text } of parts) {
    // Each chunk starts with its citation, and then has an empty line.
    const body = text.replace(/^source: .*\nlocator: .*\n(?:.+\n)*\n/u, '');
    body.split('\n').forEach((line, i) => {
      output[Number(firstLine) - 1 + i] = line;
    });
  }
  const text = Array.from(output, (line) => line ?? '').join('\n');
  return text.replace(/\n*$/u, '\n');
}

/**
 * Writes each document below a new or empty folder. Returns the documents with
 * the path of their file, relative to that folder.
 */
export function writeDocuments(documents, folder) {
  mkdirSync(folder, { recursive: true });
  if (readdirSync(folder).length > 0)
    throw new Error(`${folder} is not empty. Name a new folder.`);
  const names = fileNames(documents.map(({ id }) => id));
  return documents.map(({ id, text }, index) => {
    const file = path.join(folder, ...names[index]);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text, { flag: 'wx' });
    return { id, file: names[index].join('/') };
  });
}

/**
 * Turns document ids into paths, as lists of names. An id can be anything: a
 * path that leads out of the folder, a URL, or a name with other characters
 * than a file can have. No two ids get the same file.
 */
function fileNames(ids) {
  const paths = ids.map((id) => {
    const names = id
      .split(/[\\/]/u)
      .filter((name) => !['', '.', '..'].includes(name))
      .map((name) =>
        name.replace(/[<>:"|?*\p{Cc}]/gu, '_').replace(/[. ]$/u, '_')
      );
    return names.length > 0 ? names : ['document.txt'];
  });
  // Some file systems do not tell upper case from lower case.
  const keyOf = (names) => names.join('/').normalize('NFC').toLowerCase();
  const taken = new Set();
  for (const names of paths)
    for (let depth = 1; depth < names.length; depth++)
      taken.add(keyOf(names.slice(0, depth)));
  return paths.map((names) => {
    const { name, ext } = path.parse(names.at(-1));
    let unique = names;
    for (let n = 2; taken.has(keyOf(unique)); n++)
      unique = [...names.slice(0, -1), `${name}-${n}${ext}`];
    taken.add(keyOf(unique));
    return unique;
  });
}
