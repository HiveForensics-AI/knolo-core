import { lstat, open, writeFile } from 'node:fs/promises';
import { matchKnowledgePublishSecretsV5 } from '@knolo/core';
import { isDeniedPath } from './deny.js';
import { BoxError } from './errors.js';
import { FILE_BYTE_CAP, WINDOW_LINES } from './limits.js';

function invalid(line: number): never {
  throw new BoxError('BOX_CONFIG', `Invalid WebVTT near line ${line}.`);
}

function millis(value: string, line: number): number {
  const parts = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/u.exec(value);
  if (!parts) invalid(line);
  const total =
    Number(parts[1] ?? 0) * 3600000 +
    Number(parts[2]) * 60000 +
    Number(parts[3]) * 1000 +
    Number(parts[4]);
  if (!Number.isSafeInteger(total)) invalid(line);
  return total;
}

// Produce a section per cue. Four spaces keep caption text literal in Markdown,
// including any headings, fences or inline tags in the original payload.
function render(text: string) {
  const lines = text.split(/\r\n|\r|\n/u);
  if (!/^WEBVTT(?:[ \t]|$)/u.test(lines[0]) || text.includes('\0')) invalid(1);
  let i = 0;
  const blank = (line: string) => /^[ \t]*$/u.test(line);
  while (i < lines.length && !blank(lines[i])) {
    if (lines[i].includes('-->')) invalid(i + 1);
    i++;
  }

  const sections: string[] = [];
  let last = -1;
  while (i < lines.length) {
    if (blank(lines[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < lines.length && !blank(lines[i])) i++;
    const head = lines[start];
    if (/^NOTE(?:[ \t]|$)/u.test(head)) continue;
    if (
      /^(?:STYLE|REGION)[ \t]*$/u.test(head) &&
      sections.length === 0 &&
      !lines[start + 1]?.includes('-->')
    ) {
      continue;
    }

    // The optional identifier and the positioning settings do not become text.
    const timing = head.includes('-->') ? start : start + 1;
    if (timing + 1 >= i) invalid(start + 1);
    const match = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+(.*))?$/u.exec(
      lines[timing]
    );
    if (!match || match[3]?.includes('-->')) invalid(timing + 1);
    const begin = millis(match[1], timing + 1);
    if (begin < last || millis(match[2], timing + 1) <= begin) {
      invalid(timing + 1);
    }
    last = begin;
    const body = lines.slice(timing + 1, i);
    if (body.some((line) => line.includes('-->'))) invalid(timing + 1);
    if (body.length + 2 > WINDOW_LINES) {
      throw new BoxError(
        'BOX_CONFIG',
        `Split the long cue near line ${timing + 1} to keep its timestamp with its text.`
      );
    }
    if (matchKnowledgePublishSecretsV5(body.join('\n')).length) {
      throw new BoxError(
        'BOX_SECRET',
        'Caption text matched a publish secret check.'
      );
    }
    const title = `## Cue ${sections.length + 1} | ${match[1]} → ${match[2]} | VTT lines ${start + 1}-${i}`;
    sections.push([title, '', ...body.map((line) => `    ${line}`)].join('\n'));
  }
  if (!sections.length) {
    throw new BoxError('BOX_CONFIG', 'No captions found in this WebVTT track.');
  }
  const md = sections.join('\n\n') + '\n';
  if (Buffer.byteLength(md) > FILE_BYTE_CAP) {
    throw new BoxError(
      'BOX_CONFIG',
      'Split this track. The Markdown exceeds the files scope byte limit.'
    );
  }
  return { md, cues: sections.length };
}

async function readTrack(file: string) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > FILE_BYTE_CAP) {
    throw new BoxError(
      'BOX_CONFIG',
      `Expected a regular WebVTT file up to ${FILE_BYTE_CAP} bytes.`
    );
  }
  const handle = await open(file, 'r');
  try {
    const buf = Buffer.alloc(FILE_BYTE_CAP + 1);
    let size = 0;
    while (size < buf.length) {
      const { bytesRead } = await handle.read(
        buf,
        size,
        buf.length - size,
        null
      );
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size > FILE_BYTE_CAP)
      throw new BoxError(
        'BOX_CONFIG',
        'WebVTT exceeds the files scope byte limit.'
      );
    try {
      return new TextDecoder('utf8', { fatal: true }).decode(
        buf.subarray(0, size)
      );
    } catch {
      throw new BoxError('BOX_CONFIG', 'Expected a UTF-8 WebVTT file.');
    }
  } finally {
    await handle.close();
  }
}

export async function importCaptions(args: readonly string[]) {
  const [input, flag, output] = args;
  if (
    args.length !== 3 ||
    flag !== '--out' ||
    !/\.vtt$/iu.test(input) ||
    !/\.md$/iu.test(output) ||
    isDeniedPath(input) ||
    isDeniedPath(output)
  ) {
    throw new BoxError(
      'BOX_CONFIG',
      'Use captions <track.vtt> --out <new-file.md> with permitted paths.'
    );
  }
  const { md, cues } = render(await readTrack(input));
  await writeFile(output, md, { flag: 'wx', mode: 0o600 });
  return { cues };
}
