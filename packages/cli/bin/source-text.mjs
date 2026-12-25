import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Read the text to index from one source file. `name` is used in errors. */
export function readSourceText(filePath, name) {
  const content = readFileSync(filePath, 'utf8');
  return path.extname(filePath).toLowerCase() === '.ipynb'
    ? notebookText(content, name)
    : content;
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
    if (notebook.nbformat !== 4 || !Array.isArray(notebook.cells))
      throw unreadable();
  } catch {
    throw unreadable();
  }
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

function fenced(code, language) {
  const runs = (code.match(/`+/gu) ?? []).map((run) => run.length);
  const fence = '`'.repeat(Math.max(3, ...runs.map((length) => length + 1)));
  return `${fence}${language}\n${code}\n${fence}`;
}
