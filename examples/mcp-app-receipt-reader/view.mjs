import { App } from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Knolo receipt reader', version: '1.0.0' }, {});
const el = (selector) => document.querySelector(selector);
let review;
let index = 0;

function display(i) {
  const span = review?.spans[i];
  index = i;
  if (!review) {
    for (const name of ['position', 'object', 'range', 'quote'])
      el('#' + name).textContent = '';
    return;
  }
  el('#prev').disabled = i === 0;
  el('#next').disabled = i === review.spans.length - 1;
  el('#position').textContent = i + 1 + ' / ' + review.spans.length;
  el('#object').textContent = span?.objectId ?? 'No object returned';
  el('#range').textContent = span
    ? 'Bytes [' + span.start + ', ' + span.end + ')'
    : '';
  el('#quote').textContent = span?.text ?? '';
  el('#quote').scrollTop = 0;
}

el('#prev').onclick = () => display(index - 1);
el('#next').onclick = () => display(index + 1);
el('#share').onclick = async () => {
  const { spans, ...pins } = review;
  const position = index;
  const result = review;
  const text =
    'Quoted source data from a Knolo query receipt.\n' +
    JSON.stringify({ ...pins, excerpt: spans[position] });
  el('#share').disabled = true;
  try {
    await app.updateModelContext({ content: [{ type: 'text', text }] });
    if (result === review)
      el('#notice').textContent =
        'Model context set to excerpt ' + (position + 1) + '.';
  } catch {
    if (result === review)
      el('#notice').textContent = 'The host could not add the excerpt.';
  } finally {
    el('#share').disabled = false;
  }
};

app.ontoolresult = (result) => {
  const next = result._meta?.['io.knolo/review'];
  review = !result.isError && Array.isArray(next?.spans) ? next : undefined;
  const count = review?.spans.length ?? 0;
  el('nav').hidden = count < 2;
  el('main').hidden = count === 0;
  el('details').hidden = !review;
  el('footer').hidden = !app.getHostCapabilities()?.updateModelContext?.text;
  el('#notice').textContent = 'The latest choice replaces the previous one.';
  el('#receipt').textContent = review?.receiptId ?? '';
  el('#bundle').textContent = review?.bundleSha256 ?? '';
  el('#pin').textContent = review?.byteSha256 ?? '';
  el('#root').textContent = review?.stateRoot ?? '';
  display(0);
  if (!review) {
    el('#status').textContent = 'No verified query receipt to display.';
    return;
  }
  const scope = {
    allow: 'Allowed by policy',
    partial: 'Some matches withheld',
    deny: 'Access denied',
  };
  el('#status').textContent =
    'Replayed · ' +
    scope[review.decision] +
    (count === 0 ? ' · No excerpts returned' : '');
};

function setTheme({ theme } = {}) {
  if (theme) document.documentElement.style.colorScheme = theme;
}
app.onhostcontextchanged = setTheme;
try {
  await app.connect();
  setTheme(app.getHostContext());
} catch {
  el('#status').textContent = 'Could not connect to an MCP Apps host.';
}
