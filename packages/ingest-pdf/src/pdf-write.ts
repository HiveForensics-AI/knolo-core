export type SimplePdfPageV1 = {
  lines: string[];
};

function pdfEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function pageContent(lines: string[]): string {
  const commands = ['BT', '/F1 10 Tf', '50 740 Td'];
  for (let index = 0; index < lines.length; index += 1) {
    if (index > 0) commands.push('0 -14 Td');
    commands.push(`(${pdfEscape(lines[index] ?? '')}) Tj`);
  }
  commands.push('ET');
  return commands.join('\n');
}

function objectBytes(id: number, body: string): string {
  return `${id} 0 obj\n${body}\nendobj\n`;
}

/** Write a classic uncompressed text-layer PDF for local fixtures. */
export function writeSimplePdf(pages: SimplePdfPageV1[]): Uint8Array {
  if (!Array.isArray(pages) || pages.length === 0)
    throw new Error('A PDF needs at least one page.');
  const fontId = 3 + pages.length * 2;
  const objects: string[] = [];
  objects.push(objectBytes(1, '<< /Type /Catalog /Pages 2 0 R >>'));
  const kids = pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
  objects.push(
    objectBytes(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`)
  );
  for (let index = 0; index < pages.length; index += 1) {
    const pageId = 3 + index * 2;
    const contentId = pageId + 1;
    const stream = pageContent(pages[index]?.lines ?? []);
    objects.push(
      objectBytes(
        pageId,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`
      )
    );
    objects.push(
      objectBytes(
        contentId,
        `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`
      )
    );
  }
  objects.push(
    objectBytes(
      fontId,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
    )
  );

  let body = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += object;
  }
  const xrefStart = Buffer.byteLength(body, 'latin1');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  body += xref;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(body, 'latin1'));
}
