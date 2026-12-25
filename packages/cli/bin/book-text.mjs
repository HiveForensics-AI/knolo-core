import path from 'node:path/posix';
import { decodeHtml, htmlText } from './html-text.mjs';
import { parseXml } from './xml.mjs';
import { openZip } from './zip.mjs';

// Books only hide their fonts with these. The text can be read.
const FONT_ALGORITHMS = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
]);

/** The text of a book is encrypted. */
export class CopyProtectionError extends Error {}

/**
 * Read the chapters of an .epub file in their order. Each has the `name` of its
 * file, a `heading` with the title of the book, and its `text`.
 */
export function bookChapters(bytes) {
  const zip = openZip(bytes);
  const read = (name) => {
    const content = zip.read(name);
    return content && parseXml(content);
  };
  const container = read('META-INF/container.xml');
  const [{ 'full-path': packageName } = {}] = attributesOf(
    container,
    'rootfile'
  );
  const book = packageName && read(packageName);
  if (!book) throw new Error('No EPUB package.');

  const files = new Map(
    attributesOf(book, 'item').map((item) => [item.id, item])
  );
  const isLocked = attributesOf(
    read('META-INF/encryption.xml'),
    'EncryptionMethod'
  ).some(({ Algorithm: algorithm }) => !FONT_ALGORITHMS.has(algorithm));
  if (isLocked) throw new CopyProtectionError();

  const [titleElement] = elementsOf(book, 'title');
  const title = titleElement?.children.join('').replace(/\s+/gu, ' ').trim();
  return attributesOf(book, 'itemref').flatMap(({ idref }) => {
    const { href, 'media-type': type } = files.get(idref) ?? {};
    if (!href || type !== 'application/xhtml+xml') return [];
    const name = decodeURIComponent(href.replace(/#.*$/su, ''));
    const page = zip.read(path.join(path.dirname(packageName), name));
    const text = page ? htmlText(decodeHtml(page), { isBook: true }) : '';
    // The page of a part, or of the table of contents, can have only a heading.
    if (!text.replace(/^#+ .*$/gmu, '').trim()) return [];
    const heading = /^#+ (.*)$/mu.exec(text)?.[1];
    return [
      { name, heading: [title, heading].filter(Boolean).join(': '), text },
    ];
  });
}

function* descendants(element) {
  for (const child of element?.children ?? []) {
    if (typeof child === 'string') continue;
    yield child;
    yield* descendants(child);
  }
}

function elementsOf(root, name) {
  return [...descendants(root)].filter((element) => element.name === name);
}

function attributesOf(root, name) {
  return elementsOf(root, name).map(({ attributes }) => attributes);
}
