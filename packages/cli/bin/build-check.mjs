/**
 * Compares two packs file by file. Returns one line for each file whose text,
 * title or namespace differs, and for each file that only one pack has.
 */
export function describeChanges(oldPack, newPack) {
  const before = contentsById(oldPack);
  const after = contentsById(newPack);
  const ids = [...new Set([...before.keys(), ...after.keys()])].sort();
  return ids
    .filter((id) => before.get(id) !== after.get(id))
    .map((id) => {
      if (!after.has(id)) return `removed  ${id}`;
      return `${before.has(id) ? 'changed' : 'added  '}  ${id}`;
    });
}

function contentsById(pack) {
  const contents = new Map();
  pack.blocks.forEach((text, block) => {
    const id = pack.docIds?.[block] ?? `block ${block}`;
    const parts = [text, pack.headings?.[block], pack.namespaces?.[block]];
    contents.set(id, (contents.get(id) ?? '') + JSON.stringify(parts));
  });
  return contents;
}
