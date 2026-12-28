// Print a static SVG. Only numeric fields, request ordinals and fixed labels
// from the synthetic example can reach the output.
import { readFile, stat } from 'node:fs/promises';
import { compareHar } from './waterfall.mjs';
import { sample } from './sample.mjs';

async function load(file) {
  const info = await stat(file);
  if (!info.isFile() || info.size > 16 * 1024 * 1024)
    throw new Error('Expected a HAR file up to 16 MiB');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    throw new Error('Cannot read HAR JSON');
  }
}

const files = process.argv.slice(2);
if (files.length !== 0 && files.length !== 2)
  throw new Error('Usage: node chart.mjs [before.har after.har]');
const inputs = files.length ? await Promise.all(files.map(load)) : sample;
const { before, after, pairs } = compareHar(...inputs);
const labels = files.length
  ? []
  : ['Checkout', 'Stylesheet', 'Quote', 'Related'];
const height = 207 + pairs.length * 70;
const limit = Math.max(5, before.elapsed, after.elapsed);
const tick = (us) =>
  limit >= 1000000 ? `${+(us / 1000000).toFixed(2)} s` : ms(Math.round(us));
const x = (us) => +(189 + (us / limit) * 575).toFixed(2);
const ms = (us) => `${us / 1000} ms`;
const signed = (us) => (us > 0 ? '+' : '') + ms(us);
const summary = `Last response ${ms(before.elapsed)} → ${ms(after.elapsed)}. Sum of request times ${ms(before.sum)} → ${ms(after.sum)}.`;
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1050 ${height}" role="img" aria-labelledby="title desc">`,
  '<title id="title">Request timing comparison</title>',
  `<desc id="desc">${summary} Each pair shows the earlier capture above the later one.</desc>`,
  '<rect width="100%" height="100%" fill="#f8fafc" rx="12"/>',
  '<g font-family="Segoe UI, Arial, sans-serif" font-size="15" fill="#182d43">',
  '<text x="32" y="43" font-size="24" font-weight="700">Network waterfall</text>',
  `<text x="32" y="76" font-size="17">${summary}</text>`,
  '<rect x="720" y="30" width="20" height="11" rx="3" fill="#506c89"/><text x="750" y="41">Before</text>',
  '<rect x="845" y="30" width="20" height="11" rx="3" fill="#006d66"/><text x="875" y="41">After</text>',
  '<text x="32" y="125">Request</text><text x="1018" y="125" text-anchor="end">Change in finish</text>',
];
for (let step = 0; step <= 5; step++) {
  const t = (limit * step) / 5;
  svg.push(
    `<text x="${x(t)}" y="125" text-anchor="middle" fill="#506279">${tick(t)}</text>`,
    `<path d="M${x(t)} 140 V${height - 67}" stroke="#dce4ec"/>`
  );
}
for (const [i, pair] of pairs.entries()) {
  const y = 155 + i * 70;
  const label = pair.id + (labels[i] ? '  ·  ' + labels[i] : '');
  svg.push(`<text x="32" y="${y + 20}" font-weight="600">${label}</text>`);
  for (const [row, top, color] of [
    [pair.before, y, '#506c89'],
    [pair.after, y + 19, '#006d66'],
  ]) {
    svg.push(
      `<rect x="${x(row.start)}" y="${top}" width="${+(x(row.end) - x(row.start)).toFixed(2)}" height="13" fill="${color}" rx="3"><title>${ms(row.start)} to ${ms(row.end)}</title></rect>`
    );
  }
  svg.push(
    `<text x="1018" y="${y + 20}" text-anchor="end" font-weight="600">${signed(pair.after.end - pair.before.end)}</text>`
  );
}
svg.push(
  `<text x="32" y="${height - 25}" fill="#506279">Bars run from request start to response end, relative to each page start.</text>`,
  '</g></svg>'
);
console.log(svg.join('\n'));
