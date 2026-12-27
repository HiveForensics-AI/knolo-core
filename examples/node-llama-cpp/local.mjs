// Optional in-process CPU example. The model extracts facts, the host
// checks them against complete cards, then answers the time queries.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  getLlama,
  LlamaGrammarEvaluationState,
  resolveChatWrapper,
} from 'node-llama-cpp';
import { chatEncoder, prepareInput } from './evidence.mjs';
import { caller, fixture, questions } from './fixture.mjs';
import { task, checkRules, grammar } from './dispatch.mjs';

const modelPath = process.argv[2];
if (!modelPath || !isAbsolute(modelPath)) {
  throw new Error('Pass an absolute path to a local GGUF file.');
}

const llama = await getLlama({
  gpu: false,
  build: 'never',
  progressLogs: false,
});
try {
  const model = await llama.loadModel({ modelPath, gpuLayers: 0 });
  const wrapper = resolveChatWrapper(model);
  const encode = chatEncoder(model, wrapper);
  const context = await model.createContext({ contextSize: 256, threads: 2 });
  const sequence = context.getSequence();
  const contextSize = sequence.contextSize;
  const format = await llama.createGrammar({ grammar });

  for (const swapped of [false, true]) {
    const parent = resolve(tmpdir());
    const dir = await mkdtemp(join(parent, 'knolo-llama-'));
    try {
      const service = await fixture(dir, { swapped });
      const input = await prepareInput({
        service,
        caller,
        imageId: 'desk',
        queries: questions,
        task,
        encode,
        contextSize,
        reserve: 56,
      });
      const run = { swapped, wrapper: wrapper.wrapperName, contextSize };
      if (input.abstain) {
        console.log(JSON.stringify({ ...run, ...input, generated: false }));
        continue;
      }

      await sequence.clearHistory();
      const tokens = [];
      for await (const token of sequence.evaluate(input.tokens, {
        temperature: 0,
        grammarEvaluationState: new LlamaGrammarEvaluationState({
          model,
          grammar: format,
        }),
      })) {
        tokens.push(token);
        if (tokens.length >= input.reserve) break;
      }
      // Re-check the prefix the native sequence actually retained. A
      // context shift would invalidate the evidence used to check a quote.
      const retained = sequence.contextTokens;
      if (!input.tokens.every((token, i) => retained[i] === token)) {
        throw new Error('The sequence no longer contains the exact input.');
      }
      const report = {
        ...run,
        topChoiceTokens: input.first,
        inputTokens: input.tokens.length,
        reserve: input.reserve,
        outputTokens: tokens.length,
        evidence: input.sources,
      };
      const lookup = checkRules(model.detokenize(tokens), input.cards);
      if (!lookup) {
        console.log(
          JSON.stringify({ ...report, abstain: 'uncorroborated-rules' })
        );
        continue;
      }
      const times = ['17:59', '18:00', '19:00'];
      const shelves = times.map(lookup);
      const expected = swapped ? ['B', 'A', 'A'] : ['A', 'B', 'B'];
      console.log(
        JSON.stringify({
          ...report,
          times,
          shelves,
          correct: shelves.every((v, i) => v === expected[i]),
        })
      );
    } finally {
      if (dirname(dir) === parent)
        await rm(dir, { recursive: true, force: true });
    }
  }
} finally {
  await llama.dispose();
}
