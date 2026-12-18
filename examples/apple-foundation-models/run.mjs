import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { openTurn } from './turn.mjs';

const [binary, config, mode, terms, question, ...extra] = process.argv.slice(2);
const model = mode === '--ask';
if (
  !binary ||
  !isAbsolute(binary) ||
  !config ||
  !isAbsolute(config) ||
  extra.length ||
  (mode !== undefined && !model) ||
  (model &&
    (!terms?.trim() || !question?.trim() || Buffer.byteLength(question) > 512))
) {
  throw new Error(
    'Pass absolute executable and config paths, optionally --ask "keywords" "question".'
  );
}

const exchange = await openTurn(config, terms);
const child = spawn(binary, model ? ['--ask', terms, question] : [], {
  stdio: ['pipe', 'pipe', 'inherit'],
  timeout: 90_000,
});
const exited = new Promise((resolve) => {
  child.once('error', () => resolve(null));
  child.once('close', resolve);
});
const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
let result;
try {
  child.stdin.on('error', () => child.kill());
  for await (const line of lines) {
    if (result || Buffer.byteLength(line) > 2048)
      throw new Error('Unexpected native output.');
    const reply = await exchange(JSON.parse(line));
    if (Object.hasOwn(reply, 'answer')) {
      result = reply;
      child.stdin.end();
    } else {
      child.stdin.write(JSON.stringify(reply) + '\n');
    }
  }
  const status = await exited;
  if (status !== 0 || !result) throw new Error('No completed selection.');
  if (!model && !result.answer?.includes('Annual enterprise refunds')) {
    throw new Error('The smoke needs the support fixture.');
  }
  console.log(JSON.stringify({ modelCalled: model, ...result }, null, 2));
} finally {
  lines.close();
  if (child.exitCode === null && !child.signalCode) child.kill();
}
