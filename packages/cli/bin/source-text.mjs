import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bookChapters, CopyProtectionError } from './book-text.mjs';
import { csvParts } from './csv-text.mjs';
import { fenced } from './fenced-code.mjs';
import { decodeHtml, htmlText } from './html-text.mjs';
import { wordText } from './word-text.mjs';

/**
 * Read the documents to index from one source file, each with an `id`, a
 * `heading`, and its `text`. `name` is the id of the file.
 */
export function readSourceDocuments(filePath, name) {
  const content = readFileSync(filePath);
  const heading = path.basename(name);
  switch (path.extname(filePath).toLowerCase()) {
    case '.epub':
      return readBook(content, name);
    case '.csv':
    case '.tsv':
      return csvParts(content).map((part) => ({
        id: part.name ? `${name}#${part.name}` : name,
        heading,
        text: part.text,
      }));
    default:
      return [{ id: name, heading, text: readSourceText(content, name) }];
  }
}

function readSourceText(content, name) {
  switch (path.extname(name).toLowerCase()) {
    case '.html':
    case '.htm':
      return htmlText(decodeHtml(content));
    case '.docx':
      return readWord(content, name);
    case '.ipynb':
      return notebookText(content.toString('utf8'), name);
    default:
      return content.toString('utf8');
  }
}

function readWord(content, name) {
  // Old Office files start like this, and so do files with a password.
  if (content.subarray(0, 4).toString('hex') === 'd0cf11e0')
    throw new Error(
      `${name} has a password or is an old .doc file. Save it as .docx without a password, or remove it.`
    );
  try {
    return wordText(content);
  } catch {
    throw new Error(
      `${name} is not a readable Word document. Save it again in Word, or remove it.`
    );
  }
}

function readBook(content, name) {
  try {
    return bookChapters(content).map((chapter) => ({
      id: `${name}#${chapter.name}`,
      heading: chapter.heading,
      text: chapter.text,
    }));
  } catch (error) {
    throw new Error(
      error instanceof CopyProtectionError
        ? `${name} has copy protection, so its text cannot be read. Remove it.`
        : `${name} is not a readable EPUB book. Replace or remove it.`
    );
  }
}

// Cell sources only. Outputs hold images, progress bars, and other text that
// nobody wrote, and metadata is for the editor.
function notebookText(content, name) {
  const unreadable = () =>
    new Error(
      `${name} is not a version 4 Jupyter notebook. Fix, upgrade, or remove it.`
    );
  let notebook;
  try {
    notebook = JSON.parse(content.replace(/^\uFEFF/u, ''));
  } catch {
    throw unreadable();
  }
  if (notebook?.nbformat !== 4 || !Array.isArray(notebook.cells))
    throw unreadable();
  const { language_info: info, kernelspec } = notebook.metadata ?? {};
  const named = info?.name ?? kernelspec?.language;
  const language = /^[\w+#.-]+$/u.test(named ?? '') ? named : '';
  return notebook.cells
    .map((cell) => {
      const parts = [cell?.source].flat();
      if (!parts.every((part) => typeof part === 'string')) throw unreadable();
      const source = parts.join('').trimEnd();
      if (cell.cell_type !== 'code' || !source.trim()) return source;
      return fenced(source, language);
    })
    .filter((source) => source.trim())
    .join('\n\n');
}
