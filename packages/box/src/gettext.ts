import { lstat, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BoxError } from './errors.js';
import { FILE_BYTE_CAP, WINDOW_LINES } from './limits.js';

type Field = { key: string; value: string };

function invalid(line: number): never {
  throw new BoxError(
    'BOX_CONFIG',
    `Invalid or unsupported PO entry at line ${line}.`
  );
}

function renderCatalog(text: string, name: string) {
  const sections: string[] = [];
  let skipped = 0;
  let fields: Field[] = [];
  let fuzzy = false;
  let start = 0;
  let end = 0;
  let pluralCount: number | undefined;

  function finish() {
    if (fields.length === 0) return;
    const row = fields;
    const pending = fuzzy;
    fields = [];
    fuzzy = false;
    const id = row[0].key === 'msgctxt' ? 1 : 0;
    if (row[id]?.key !== 'msgid') invalid(start);
    const plural = row[id + 1]?.key === 'msgid_plural';
    const forms = row.slice(id + (plural ? 2 : 1));
    if (
      forms.length === 0 ||
      (!plural && forms.length !== 1) ||
      forms.some((f, i) => f.key !== (plural ? `msgstr[${i}]` : 'msgstr'))
    ) {
      invalid(start);
    }

    // The header can include the translator's email. Read only the plural count.
    if (row[id].value === '' && id === 0 && !plural) {
      const count = /^Plural-Forms:\s*nplurals\s*=\s*(\d+)/im.exec(
        forms[0].value
      );
      if (count) pluralCount = Number(count[1]);
      return;
    }
    if (
      pending ||
      forms.some((f) => !f.value.trim()) ||
      (plural && pluralCount !== undefined && forms.length !== pluralCount)
    ) {
      skipped++;
      return;
    }
    // One heading per entry. Keep even multiline messages on a single physical
    // line so a translation cannot become a new heading or cross a window.
    if (row.length + 3 > WINDOW_LINES) {
      throw new BoxError(
        'BOX_CONFIG',
        `PO entry at line ${start} exceeds one ${WINDOW_LINES}-line window.`
      );
    }
    sections.push(
      [
        `## ${JSON.stringify(name)} lines ${start}-${end}`,
        '',
        ...row.map((f) => `    ${f.key} ${JSON.stringify(f.value)}`),
      ].join('\n')
    );
  }

  for (const [index, raw] of text.split(/\r\n|[\r\n]/u).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      finish();
      if (!line || line.startsWith('#~')) fuzzy = false;
      if (
        /^#[,=]/u.test(line) &&
        line
          .slice(2)
          .split(',')
          .some((s) => s.trim() === 'fuzzy')
      ) {
        fuzzy = true;
      }
      continue;
    }
    const match =
      /^(?:(msgctxt|msgid|msgid_plural|msgstr(?:\[\d+\])?)\s+)?(".*")$/u.exec(
        line
      );
    if (!match) invalid(index + 1);
    const [, key, quoted] = match;
    if (key) {
      if (
        key === 'msgctxt' ||
        (key === 'msgid' && fields.at(-1)?.key !== 'msgctxt')
      ) {
        finish();
      }
      if (fields.length === 0) start = index + 1;
      fields.push({ key, value: '' });
    }
    const field = fields.at(-1);
    if (!field) invalid(index + 1);
    try {
      field.value += JSON.parse(quoted);
    } catch {
      invalid(index + 1);
    }
    end = index + 1;
  }
  finish();
  if (!sections.length) {
    throw new BoxError('BOX_CONFIG', 'No translated PO entries to import.');
  }
  return {
    markdown: sections.join('\n\n') + '\n',
    entries: sections.length,
    skipped,
  };
}

export async function importGettext(input: string, out: string) {
  if (!/\.po$/i.test(input) || !/\.md$/i.test(out)) {
    throw new BoxError(
      'BOX_CONFIG',
      'Expected a .po input and a new .md output.'
    );
  }
  const info = await lstat(input);
  if (!info.isFile() || info.size > FILE_BYTE_CAP) {
    throw new BoxError(
      'BOX_CONFIG',
      'Expected a regular PO file up to 256 KiB.'
    );
  }
  const bytes = await readFile(input);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new BoxError('BOX_CONFIG', 'Expected a UTF-8 PO file.');
  }
  const { markdown, entries, skipped } = renderCatalog(
    text,
    path.basename(input)
  );
  if (Buffer.byteLength(markdown) > FILE_BYTE_CAP) {
    throw new BoxError(
      'BOX_CONFIG',
      'Markdown exceeds the 256 KiB files limit.'
    );
  }
  await writeFile(out, markdown, { flag: 'wx' });
  return { entries, skipped, out };
}
