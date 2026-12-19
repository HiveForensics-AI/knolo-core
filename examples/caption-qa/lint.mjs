// Only rule IDs and measurements cross the boundary into the review.
const graphemes = new Intl.Segmenter('und', { granularity: 'grapheme' });
const length = (text) => Array.from(graphemes.segment(text)).length;
const stamp = /^(\d{2}):([0-5]\d):([0-5]\d),(\d{3})$/;

function milliseconds(value) {
  const match = stamp.exec(value);
  if (!match) return NaN;
  const [, hours, minutes, seconds, ms] = match.map(Number);
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
}

export function lint(text) {
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n(?:[ \t]*\n)+/);
  const findings = [];
  let lastStart = 0;
  let activeEnd = 0;
  let activeCue = 0;

  for (const [index, block] of blocks.entries()) {
    const cue = index + 1;
    const [number, timing, ...body] = block.split('\n');
    const times = timing?.split(/[ \t]+-->[ \t]+/) ?? [];
    const [start, end] = times.map(milliseconds);
    const rows = body.map((line) => line.trim());
    if (
      number !== String(cue) ||
      times.length !== 2 ||
      !(start >= lastStart && end > start) ||
      !rows.length ||
      rows.some((row) => !row || /-->|[<>]|\{\\/.test(row))
    ) {
      throw new Error('Expected plain, ordered SRT at cue ' + cue);
    }
    if (start < activeEnd) {
      findings.push({
        cue,
        rule: 'SRT01',
        withCue: activeCue,
        overlapMs: Math.min(activeEnd, end) - start,
      });
    }
    lastStart = start;
    if (end > activeEnd) {
      activeEnd = end;
      activeCue = cue;
    }

    const durationMs = end - start;
    const characters = length(rows.join(' '));
    if (characters * 1000 > 17 * durationMs) {
      findings.push({ cue, rule: 'SRT02', characters, durationMs });
    }
    for (const [i, row] of rows.entries()) {
      const width = length(row);
      if (width > 42) findings.push({ cue, rule: 'SRT03', row: i + 1, width });
    }
    if (rows.length > 2)
      findings.push({ cue, rule: 'SRT04', rows: rows.length });
  }
  return { cues: blocks.length, findings };
}
