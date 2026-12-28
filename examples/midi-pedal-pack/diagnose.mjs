// MIDI 1.0, single port, clean start. Keep wire order even at the same tick.
export function inspectClip(events) {
  if (!Array.isArray(events) || !events.length)
    throw new Error('Empty or invalid clip');
  const channels = Array.from({ length: 16 }, () => ({
    pedal: false,
    held: new Set(),
    deferred: new Set(),
  }));
  let previous = 0;
  for (const [i, event] of events.entries()) {
    if (
      !Array.isArray(event) ||
      event.length !== 4 ||
      !event.every(Number.isSafeInteger)
    ) {
      throw new Error(`Expected [tick, status, data1, data2] at event ${i}`);
    }
    const [tick, status, key, value] = event;
    if (
      tick < previous ||
      status < 128 ||
      status > 191 ||
      key < 0 ||
      key > 127 ||
      value < 0 ||
      value > 127
    ) {
      throw new Error(`Invalid time or byte at event ${i}`);
    }
    previous = tick;
    const channel = channels[status & 15];
    const kind = status >> 4;
    if (kind === 11 && key === 64) {
      channel.pedal = value >= 64;
      if (!channel.pedal) channel.deferred.clear();
    } else if (kind === 9 && value > 0) {
      if (channel.held.has(key) || channel.deferred.has(key)) {
        throw new Error(`Ambiguous retrigger at event ${i}`);
      }
      channel.held.add(key);
    } else if (kind === 8 || kind === 9) {
      if (!channel.held.delete(key))
        throw new Error(`Unmatched release at event ${i}`);
      if (channel.pedal) channel.deferred.add(key);
    } else {
      throw new Error(
        `Unsupported event ${i}, expected Note On, Note Off or CC64`
      );
    }
  }
  const findings = [];
  for (const [i, state] of channels.entries()) {
    const channel = i + 1;
    if (state.held.size)
      findings.push({ channel, rule: 'held', notes: [...state.held] });
    if (state.deferred.size)
      findings.push({ channel, rule: 'deferred', notes: [...state.deferred] });
    else if (state.pedal) findings.push({ channel, rule: 'carry', notes: [] });
  }
  return findings;
}
