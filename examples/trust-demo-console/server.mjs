#!/usr/bin/env node
// Local trust demo. Binds only to 127.0.0.1 and writes only to a temp dir.
// Usage: node examples/trust-demo-console/server.mjs [--pack <file>] [--port <n>]
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const defaultPack = path.join(
  repo,
  'examples/legal-starter-pack/verification/skills.v5'
);
const defaultPolicy = path.join(
  repo,
  'examples/legal-starter-pack/verification/policy.json'
);
const defaultQuestions = path.join(
  repo,
  'examples/legal-starter-pack/questions.json'
);

export async function startTrustDemo(options = {}) {
  const packPath = path.resolve(options.pack ?? defaultPack);
  const policyPath = path.resolve(options.policy ?? defaultPolicy);
  if (!existsSync(packPath)) {
    throw new Error(`Pack not found: ${packPath}`);
  }
  const core = await import(
    pathToFileURL(path.join(repo, 'packages/core/dist/index.js')).href
  );
  const tools = await import(
    pathToFileURL(path.join(repo, 'packages/knolo-tools/dist/index.js')).href
  );
  const { runReceiptCli } = await import(
    pathToFileURL(path.join(repo, 'packages/cli/bin/receipt.mjs')).href
  );
  const { runReceiptReportCli } = await import(
    pathToFileURL(path.join(repo, 'packages/cli/bin/receipt-report.mjs')).href
  );
  const { verifyReceiptJournal } = await import(
    pathToFileURL(path.join(repo, 'packages/cli/bin/receipt-journal.mjs')).href
  );

  const workDir =
    options.workDir ?? mkdtempSync(path.join(tmpdir(), 'knolo-trust-demo-'));
  const auditDir = path.join(workDir, 'audit');
  const exportDir = path.join(workDir, 'export');
  mkdirSync(auditDir, { recursive: true });
  mkdirSync(exportDir, { recursive: true });
  const packCopy = path.join(workDir, 'skills.v5');
  copyFileSync(packPath, packCopy);
  const policyCopy = path.join(workDir, 'policy.json');
  copyFileSync(policyPath, policyCopy);
  const bytes = readFileSync(packCopy);
  const image = core.mountKnowledgeImageV5(bytes);
  const byteSha256 = sha256(bytes);
  const pathById = new Map(
    image.objects.map((object) => [object.id, object.meta?.path ?? ''])
  );
  const useDefaultPack = packPath === defaultPack;
  const questions =
    useDefaultPack && existsSync(defaultQuestions)
      ? JSON.parse(readFileSync(defaultQuestions, 'utf8')).questions
      : [];
  const lockPath = path.join(workDir, 'knolo.lock.json');
  writeFileSync(
    lockPath,
    `${JSON.stringify(
      {
        registry: 'https://hub.knolo.dev',
        packs: useDefaultPack
          ? {
              'hiveforensicsai/legal-starter': {
                version: '1.0.0',
                sha256: byteSha256,
                stateRoot: image.stateRoot,
                history: [
                  {
                    version: '0.9.0',
                    sha256: '0'.repeat(64),
                    replacedAt: '2026-12-15T00:00:00.000Z',
                  },
                ],
              },
            }
          : {},
      },
      null,
      2
    )}\n`
  );

  const service = await tools.KnoloOpenClawService.create({
    auditDir,
    mounts: [
      {
        id: 'skills',
        path: packCopy,
        sha256: byteSha256,
        stateRoot: image.stateRoot,
        policyPath: policyCopy,
        agents: ['trust-demo'],
        principal: 'box:reader',
      },
    ],
  });

  const state = {
    question: '',
    answer: '',
    originalAnswer: '',
    mode: 'extractive',
    citation: '',
    receiptId: '',
    bundlePath: '',
    answerPath: '',
    verifiedAnswerPath: '',
    verification: null,
    answerVerification: null,
  };

  async function ask(question) {
    const text = String(question ?? '').trim();
    if (!text) throw new Error('Question is required.');
    const search = await service.search(
      { query: text, limit: 3 },
      { agentId: 'trust-demo', runId: 'demo' }
    );
    const hit = search.hits?.[0];
    const sample = questions.find((item) => item.question === text);
    const prepared =
      sample && !sample.abstain
        ? (sample.acceptedAnswers?.[0] ?? sample.expectedAnswer)
        : '';
    // Box prepends the source and locator to the passage. Keep them in the citation.
    const passage = (hit?.excerpt ?? '').replace(
      /^source: .+\nlocator: .+\n(?:when: .+\n)?(?:agent: .+\n)?\n/u,
      ''
    );
    const answer = prepared || passage;
    const mode = prepared ? 'prepared' : passage ? 'extractive' : 'abstain';
    const receiptId = search.receipts?.[0]?.receiptId ?? hit?.receiptId ?? '';
    state.question = text;
    state.answer = answer;
    state.originalAnswer = answer;
    state.mode = mode;
    state.citation = hit
      ? `${pathById.get(hit.objectId) || hit.objectId}: ${hit.excerpt}`
      : '';
    state.receiptId = receiptId;
    state.bundlePath = '';
    state.answerPath = '';
    state.verifiedAnswerPath = '';
    if (receiptId) {
      const bundlePath = path.join(workDir, `${receiptId}.receipt.json`);
      await runReceiptCli(
        [
          'export',
          receiptId,
          '--audit-dir',
          auditDir,
          '--policy',
          policyCopy,
          '--out',
          bundlePath,
          '--redact',
        ],
        { core, cwd: workDir, print: () => {} }
      );
      state.bundlePath = bundlePath;
      if (answer) {
        const answerPath = path.join(workDir, 'answer.txt');
        writeFileSync(answerPath, `${answer}\n`);
        const verifiedAnswerPath = path.join(workDir, 'verified-answer.json');
        if (existsSync(verifiedAnswerPath)) rmSync(verifiedAnswerPath);
        await runReceiptCli(
          [
            'cite',
            bundlePath,
            '--pack',
            packCopy,
            '--answer',
            answerPath,
            '--out',
            verifiedAnswerPath,
          ],
          { core, cwd: workDir, print: () => {} }
        );
        state.answerPath = answerPath;
        state.verifiedAnswerPath = verifiedAnswerPath;
      }
    }
    await refreshVerification();
    return snapshot();
  }

  async function editAnswer(nextAnswer) {
    if (!state.answerPath || !state.verifiedAnswerPath) {
      throw new Error('No answer is available to edit.');
    }
    const answer = String(nextAnswer ?? '');
    if (!answer.trim()) throw new Error('An edited answer cannot be empty.');
    state.answer = answer;
    writeFileSync(state.answerPath, `${state.answer}\n`);
    await refreshVerification();
    return snapshot();
  }

  async function changeAnswerWord() {
    return editAnswer(changeOneWord(state.answer));
  }

  async function tamperReceipt() {
    if (!state.bundlePath) throw new Error('Ask a question first.');
    const bundle = JSON.parse(readFileSync(state.bundlePath, 'utf8'));
    const digest = String(bundle.pack?.byteSha256 ?? '');
    bundle.pack.byteSha256 = `${digest.slice(0, -1)}${digest.endsWith('0') ? '1' : '0'}`;
    writeFileSync(state.bundlePath, `${JSON.stringify(bundle, null, 2)}\n`);
    await refreshVerification();
    return snapshot();
  }

  async function reset() {
    if (state.originalAnswer && state.answerPath) {
      state.answer = state.originalAnswer;
      writeFileSync(state.answerPath, `${state.answer}\n`);
    }
    if (state.receiptId) {
      const bundlePath = path.join(workDir, `${state.receiptId}.receipt.json`);
      if (existsSync(bundlePath)) rmSync(bundlePath);
      await runReceiptCli(
        [
          'export',
          state.receiptId,
          '--audit-dir',
          auditDir,
          '--policy',
          policyCopy,
          '--out',
          bundlePath,
          '--redact',
        ],
        { core, cwd: workDir, print: () => {} }
      );
      state.bundlePath = bundlePath;
      if (state.answer) {
        const verifiedAnswerPath = path.join(workDir, 'verified-answer.json');
        if (existsSync(verifiedAnswerPath)) rmSync(verifiedAnswerPath);
        await runReceiptCli(
          [
            'cite',
            state.bundlePath,
            '--pack',
            packCopy,
            '--answer',
            state.answerPath,
            '--out',
            verifiedAnswerPath,
          ],
          { core, cwd: workDir, print: () => {} }
        );
        state.verifiedAnswerPath = verifiedAnswerPath;
      }
    }
    await refreshVerification();
    return snapshot();
  }

  async function refreshVerification() {
    state.verification = null;
    state.answerVerification = null;
    if (!state.bundlePath) return;
    try {
      const report = await runReceiptCli(
        ['verify', state.bundlePath, '--pack', packCopy],
        { core, cwd: workDir, print: () => {} }
      );
      state.verification = {
        ok: Boolean(report.ok),
        reason: report.ok
          ? 'Receipt matches the pack pin.'
          : 'Receipt verification failed.',
      };
    } catch (error) {
      state.verification = {
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    if (state.verifiedAnswerPath && state.answerPath) {
      try {
        await runReceiptCli(
          [
            'cite',
            '--verify-answer',
            state.verifiedAnswerPath,
            '--answer',
            state.answerPath,
            '--pack',
            packCopy,
            '--receipt',
            state.bundlePath,
          ],
          { core, cwd: workDir, print: () => {} }
        );
        state.answerVerification = {
          ok: true,
          reason: 'Answer digest matches the recorded answer.',
        };
      } catch (error) {
        state.answerVerification = {
          ok: false,
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    }
  }

  async function journal() {
    if (!existsSync(path.join(auditDir, 'journal.jsonl'))) {
      return { present: false };
    }
    const result = await verifyReceiptJournal(auditDir);
    return {
      present: true,
      ok: Boolean(result.ok),
      entries: result.entries ?? 0,
    };
  }

  async function reportHtml() {
    if (!state.receiptId) throw new Error('Ask a question first.');
    rmSync(exportDir, { recursive: true, force: true });
    mkdirSync(exportDir, { recursive: true });
    await runReceiptCli(
      [
        'export',
        '--all',
        '--audit-dir',
        auditDir,
        '--policy',
        policyCopy,
        '--out',
        exportDir,
        '--redact',
      ],
      { core, cwd: workDir, print: () => {} }
    );
    const outPath = path.join(workDir, `report-${Date.now()}.html`);
    await runReceiptReportCli(
      [
        '--from',
        exportDir,
        '--pack',
        packCopy,
        '--out',
        outPath,
        '--audit-dir',
        auditDir,
        '--title',
        'Trust demo evidence report',
      ],
      { core, cwd: workDir, print: () => {} }
    );
    return readFileSync(outPath, 'utf8');
  }

  function snapshot() {
    return {
      question: state.question,
      answer: state.answer,
      mode: state.mode,
      citation: state.citation,
      receiptId: state.receiptId,
      pack: { byteSha256, stateRoot: image.stateRoot },
      verification: state.verification,
      answerVerification: state.answerVerification,
      canEdit: Boolean(
        state.answer && state.answerPath && state.verifiedAnswerPath
      ),
      note: 'Verification shows that the answer and evidence match what was recorded. It does not prove that the content is true.',
    };
  }

  const hostPort = { port: options.port ?? 0 };
  const server = createServer(async (req, res) => {
    try {
      const address = server.address();
      const port =
        typeof address === 'object' && address ? address.port : hostPort.port;
      if (!allowedHost(req.headers.host, port)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Host is not allowed.');
        return;
      }
      if (req.headers.origin && !allowedOrigin(req.headers.origin, port)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Origin is not allowed.');
        return;
      }
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(renderPage(questions, snapshot()));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/state') {
        json(res, { ...(await snapshotWithExtras()) });
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/ask') {
        const body = await readBody(req);
        json(res, await ask(body.question));
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/edit-answer') {
        const body = await readBody(req);
        json(
          res,
          body.changeWord === true
            ? await changeAnswerWord()
            : await editAnswer(body.answer)
        );
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/tamper-receipt') {
        json(res, await tamperReceipt());
        return;
      }
      if (req.method === 'POST' && url.pathname === '/api/reset') {
        json(res, await reset());
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/report') {
        const html = await reportHtml();
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'content-disposition':
            'attachment; filename="trust-demo-report.html"',
        });
        res.end(html);
        return;
      }
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found.');
    } catch (error) {
      res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        })
      );
    }
  });

  async function snapshotWithExtras() {
    return {
      ...snapshot(),
      journal: await journal(),
      lockHistory: JSON.parse(readFileSync(lockPath, 'utf8')),
    };
  }

  await new Promise((resolve) => {
    server.listen(options.port ?? 0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const url = `http://127.0.0.1:${port}/`;

  async function close() {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    if (!options.keepWorkDir) {
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  return {
    server,
    url,
    port,
    workDir,
    close,
    ask,
    editAnswer,
    changeAnswerWord,
    tamperReceipt,
    reset,
    snapshot,
  };
}

function allowedHost(host, port) {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

function allowedOrigin(origin, port) {
  return (
    origin === `http://127.0.0.1:${port}` ||
    origin === `http://localhost:${port}`
  );
}

function renderPage(questions, state) {
  const samples = questions.filter((item) => !item.abstain);
  const initialQuestion = state.question || samples[0]?.question || '';
  const options = samples
    .map(
      (item) =>
        `<option value="${escapeHtml(item.question)}"${item.question === initialQuestion ? ' selected' : ''}>${escapeHtml(item.question)}</option>`
    )
    .join('');
  const sampleOptions =
    options || '<option value="">No prepared questions for this pack</option>';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Knolo trust demo</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; max-width: 52rem; color: #111; }
    label, button, select, textarea { display: block; margin: 0.5rem 0; }
    textarea { width: 100%; min-height: 6rem; }
    .note { color: #333; }
  </style>
</head>
<body>
  <h1>Knolo trust demo</h1>
  <p class="note">Verification shows that the answer and evidence match what was recorded. It does not prove that the content is true.</p>
  <label>Sample question
    <select id="sample"${options ? '' : ' disabled'}>${sampleOptions}</select>
  </label>
  <label>Question
    <textarea id="question">${escapeHtml(initialQuestion)}</textarea>
  </label>
  <button id="ask" type="button">Ask</button>
  <h2>Answer <span id="mode"></span></h2>
  <p>Edit a word yourself or use the button to change one automatically.</p>
  <textarea id="answer"${state.canEdit ? '' : ' readonly'}>${escapeHtml(state.answer)}</textarea>
  <button id="edit" type="button"${state.canEdit ? '' : ' disabled'}>Change one word of the answer</button>
  <button id="tamper" type="button">Change one byte of the receipt</button>
  <button id="reset" type="button">Reset</button>
  <p><a href="/api/report">Download evidence report</a></p>
  <pre id="status"></pre>
  <script>
    const status = document.getElementById('status');
    const question = document.getElementById('question');
    const answer = document.getElementById('answer');
    document.getElementById('sample').addEventListener('change', (event) => {
      question.value = event.target.value;
    });
    async function post(path, body) {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const data = await response.json();
      status.textContent = JSON.stringify(data, null, 2);
      if (!response.ok) return;
      answer.value = data.answer;
      answer.defaultValue = data.answer;
      answer.readOnly = !data.canEdit;
      document.getElementById('edit').disabled = !data.canEdit;
      document.getElementById('mode').textContent = data.mode ? '(' + data.mode + ')' : '';
    }
    document.getElementById('ask').addEventListener('click', () => post('/api/ask', { question: question.value }));
    document.getElementById('edit').addEventListener('click', () =>
      post('/api/edit-answer', answer.value === answer.defaultValue
        ? { changeWord: true }
        : { answer: answer.value })
    );
    document.getElementById('tamper').addEventListener('click', () => post('/api/tamper-receipt'));
    document.getElementById('reset').addEventListener('click', () => post('/api/reset'));
  </script>
</body>
</html>`;
}

function json(res, payload) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 16_384) {
        reject(new Error('Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Request body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function changeOneWord(answer) {
  const edited = answer.replace(/\bseven\b/u, 'eight');
  if (edited !== answer) return edited;
  const match = /\p{L}[\p{L}\p{N}'’-]*/u.exec(answer);
  if (!match) return `${answer} altered`;
  const replacement =
    match[0].toLowerCase() === 'altered' ? 'changed' : 'altered';
  return answer.replace(match[0], replacement);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseArgs(argv) {
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--pack' || arg === '--port') {
      const value = argv[index + 1];
      if (!value) throw new Error(`${arg} requires a value.`);
      flags[arg.slice(2)] = value;
      index += 1;
      continue;
    }
    throw new Error(
      'Usage: node examples/trust-demo-console/server.mjs [--pack <file>] [--port <n>]'
    );
  }
  return flags;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const flags = parseArgs(process.argv.slice(2));
  const demo = await startTrustDemo({
    pack: flags.pack,
    port: flags.port ? Number(flags.port) : 0,
  });
  console.log(`Trust demo listening on ${demo.url}`);
  const stop = async () => {
    await demo.close();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
