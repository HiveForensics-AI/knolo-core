import { compareWindows, shareCounts } from './compare.mjs';

const byId = (id) => document.getElementById(id);
const share = byId('share');
const status = byId('status');
const files = byId('files');
const context = document.modelContext;
let revision = 0;
let counts;
let sharing;

function stop() {
  sharing?.abort();
  sharing = undefined;
  share.textContent = 'Share counts via WebMCP';
  share.disabled = !counts || typeof context?.registerTool !== 'function';
  byId('access').textContent = share.disabled
    ? 'WebMCP is unavailable. You can still compare files locally.'
    : 'Sharing is off. The tool exposes only the four numbers above.';
}

function clear() {
  revision++;
  counts = undefined;
  stop();
  byId('result').hidden = true;
  for (const id of ['narrow', 'wide', 'finding']) byId(id).textContent = '';
  status.textContent = 'Choose an example or a set of files to begin.';
}

async function compare(load) {
  clear();
  const ticket = revision;
  status.textContent = 'Checking both receipts…';
  try {
    const [a, b, image] = await load();
    if (ticket !== revision) return;
    counts = compareWindows(a, b, image);
    for (const key of ['narrow', 'wide']) {
      const n = counts[key + 'Hits'];
      byId(key).textContent =
        n + (n === 1 ? ' hit' : ' hits') + ' · limit ' + counts[key + 'Limit'];
    }
    byId('finding').textContent =
      counts.wideHits > counts.narrowHits
        ? 'The wider search found more authorized hits. Review them before answering.'
        : 'The wider search returned the same authorized hits.';
    status.textContent = 'Both receipts replayed against the same image.';
    byId('result').hidden = false;
    stop();
  } catch {
    if (ticket === revision)
      status.textContent =
        'Cannot compare. Check the image, principal, query and plans. Only the limits should differ.';
  }
}

for (const [i, id] of ['more', 'exact'].entries()) {
  byId(id).onclick = () =>
    compare(async () => {
      const pairs = await (await fetch('./pairs.json')).json();
      const image = await (await fetch('./demo.v5')).arrayBuffer();
      return [...pairs[i], new Uint8Array(image)];
    });
}

byId('choose').onclick = () => files.click();
files.onchange = () => {
  const picked = [...files.files];
  files.value = '';
  compare(async () => {
    const bundles = picked.filter((file) => /\.json$/i.test(file.name));
    const image = picked.find((file) => /\.v5$/i.test(file.name));
    if (picked.length !== 3 || !image || bundles.length !== 2)
      throw new Error();
    return [
      JSON.parse(await bundles[0].text()),
      JSON.parse(await bundles[1].text()),
      new Uint8Array(await image.arrayBuffer()),
    ];
  });
};

share.onclick = async () => {
  if (sharing) return stop();
  if (!counts) return;
  const controller = new AbortController();
  sharing = controller;
  share.textContent = 'Stop sharing';
  try {
    await shareCounts(context, counts, controller.signal);
    if (!controller.signal.aborted)
      byId('access').textContent =
        'Sharing limits and hit counts with knolo_search_windows.';
  } catch {
    if (controller.signal.aborted) return;
    stop();
    byId('access').textContent = 'Tool registration failed. Sharing is off.';
  }
};

byId('reset').onclick = clear;
window.addEventListener('pagehide', clear);
