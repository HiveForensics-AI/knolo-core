// Original synthetic HAR 1.2 fields used by the reader. No browser capture is needed.
function page(id, second, rows) {
  const at = (ms) =>
    new Date(Date.UTC(2026, 0, 1, 0, 0, second, ms)).toISOString();
  return {
    page: { id, startedDateTime: at(0) },
    entries: rows.map(([path, start, connect, send, wait, receive]) => ({
      pageref: id,
      startedDateTime: at(start),
      request: { method: 'GET', url: `https://shop.example/${path}` },
      time: connect + send + wait + receive,
      timings: { connect, ssl: connect ? 30 : -1, send, wait, receive },
    })),
  };
}

// Path, start, connect (includes TLS), send, wait, receive, all in milliseconds.
const before = page('before', 0, [
  ['checkout', 0, 0, 5, 55, 20],
  ['theme.css', 100, 0, 5, 100, 55],
  ['quote', 100, 40, 5, 170, 45],
  ['related', 120, 0, 5, 95, 100],
]);

const after = page('after', 1, [
  ['checkout', 0, 0, 5, 55, 20],
  ['theme.css', 160, 0, 5, 40, 45],
  ['quote', 160, 40, 5, 250, 45],
  ['related', 180, 0, 5, 25, 70],
]);

export const sample = [before, after].map(({ page, entries }) => ({
  log: { version: '1.2', pages: [page], entries },
}));
