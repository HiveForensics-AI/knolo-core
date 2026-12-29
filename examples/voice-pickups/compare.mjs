// SPDX-License-Identifier: Apache-2.0
// Only this step sees the two cuts. Query the handbook by rule ID, never by line.
const voice = ['role', 'performer', 'language'];
const spoken = ['text', 'direction'];

function index(cues, side) {
  if (!Array.isArray(cues)) throw new Error('Expected a cue array for ' + side);
  const result = new Map();
  for (const [i, cue] of cues.entries()) {
    const bad = (why) => new Error(side + ' cue ' + (i + 1) + ': ' + why);
    if (!cue || typeof cue.id !== 'string' || !/^C[0-9]{3,8}$/u.test(cue.id))
      throw bad('use a stable ID such as C012');
    if (result.has(cue.id)) throw bad('duplicate ID');
    if (!['line', 'narration', 'silent'].includes(cue.track))
      throw bad('expected line, narration or silent');
    if (
      !Number.isSafeInteger(cue.startMs) ||
      cue.startMs < 0 ||
      !Number.isSafeInteger(cue.durationMs) ||
      cue.durationMs <= 0
    )
      throw bad(
        'expected a nonnegative startMs and positive durationMs in integer milliseconds'
      );
    for (const field of [...voice, ...spoken]) {
      if (Object.hasOwn(cue, field) && typeof cue[field] !== 'string')
        throw bad('expected a string for ' + field);
    }
    result.set(cue.id, cue);
  }
  return result;
}

function needsClarification(cue) {
  if (!cue) return false;
  if (cue.track === 'silent')
    return [cue.role, cue.performer, cue.text].some((s) => s?.trim());
  if (![cue.text, cue.performer, cue.language].every((s) => s?.trim()))
    return true;
  return cue.track === 'line' ? !cue.role?.trim() : Boolean(cue.role?.trim());
}

function decision(previous, next) {
  if (needsClarification(previous) || needsClarification(next)) return 'VXCAST';
  const wasSpoken = previous && previous.track !== 'silent';
  if (!next || next.track === 'silent') return wasSpoken ? 'VXCUT' : null;
  if (!wasSpoken) return 'VXNEW';
  if (
    previous.track !== next.track ||
    voice.some((k) => previous[k] !== next[k])
  )
    return 'VXROLE';
  if (spoken.some((k) => (previous[k] ?? '') !== (next[k] ?? '')))
    return 'VXWORDS';
  if (previous.durationMs !== next.durationMs) return 'VXFIT';
  if (previous.startMs !== next.startMs) return 'VXMOVE';
  return 'VXKEEP';
}

export function compare({ approved, revised }) {
  const prior = index(approved, 'approved');
  const current = index(revised, 'revised');
  const rows = [];
  // Revised order for the session. Append removed cues in their old order.
  for (const id of new Set([...current.keys(), ...prior.keys()])) {
    const rule = decision(prior.get(id), current.get(id));
    if (rule) rows.push({ id, rule });
  }
  return rows;
}
