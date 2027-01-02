// A LangGraph-style graph that treats Knolo as a verified retriever node.
//
// The graph is dependency free: `StateGraph` below mirrors the
// `@langchain/langgraph` surface used here (addNode / addEdge /
// addConditionalEdges / compile / invoke) so the same three nodes can be lifted
// into a real `@langchain/langgraph` graph unchanged.
//
// Node contract:
//   retrieve -> verifies the pinned Knowledge Image, runs KnoLoRetriever from
//               `@knolo/langchain`, and records the receipt id (the V5 query
//               result root) for the retrieval.
//   verify   -> replays the V5 query against the pinned image and re-checks the
//               receipt id, so a recording cannot drift from the pin.
//   answer   -> emits a grounded answer that cites the receipt id, or abstains.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  mountKnowledgeImageV5,
  queryKnowledgeImageV5,
  verifyKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from '@knolo/core';
import { KnoLoRetriever } from '@knolo/langchain';

export const START = '__start__';
export const END = '__end__';

/** Minimal LangGraph-shaped state graph with last-value channels. */
export class StateGraph {
  #nodes = new Map();
  #edges = new Map();
  #routers = new Map();

  addNode(name, action) {
    if (typeof action !== 'function') {
      throw new TypeError(`Node ${name} requires a function.`);
    }
    if (this.#nodes.has(name)) throw new Error(`Duplicate node: ${name}`);
    this.#nodes.set(name, action);
    return this;
  }

  addEdge(from, to) {
    const targets = this.#edges.get(from) ?? [];
    targets.push(to);
    this.#edges.set(from, targets);
    return this;
  }

  addConditionalEdges(from, router, mapping = {}) {
    this.#routers.set(from, { router, mapping });
    return this;
  }

  compile() {
    const nodes = this.#nodes;
    const edges = this.#edges;
    const routers = this.#routers;
    for (const from of [...edges.keys(), ...routers.keys()]) {
      if (from !== START && !nodes.has(from)) {
        throw new Error(`Edge source is not a node: ${from}`);
      }
    }
    const stepLimit = nodes.size * 4 + 8;

    return {
      async invoke(input = {}) {
        let state = { ...input };
        let cursor = edges.get(START)?.[0];
        if (!cursor) throw new Error('Graph has no node after START.');
        for (let step = 0; cursor !== END; step += 1) {
          if (step > stepLimit) throw new Error('Graph did not reach END.');
          const current = cursor;
          const action = nodes.get(current);
          if (!action) {
            throw new Error(`No node or edge registered for: ${current}`);
          }
          const patch = await action(state);
          state = { ...state, ...(patch ?? {}) };
          const router = routers.get(current);
          if (router) {
            const route = router.router(state);
            const target = router.mapping[route] ?? route;
            if (!target) {
              throw new Error(
                `Conditional edge from ${current} has no target.`
              );
            }
            cursor = target;
            continue;
          }
          const targets = edges.get(current) ?? [];
          if (targets.length > 1) {
            throw new Error(
              `Node ${current} has ${targets.length} outgoing edges; this graph uses conditional edges for branching.`
            );
          }
          cursor = targets[0] ?? END;
        }
        return state;
      },
    };
  }
}

/**
 * Load a Knowledge Image and fail closed unless it matches its pin.
 * The sha256 pins the exact bytes; the state root pins the retrieval state.
 */
export async function loadPinnedImage({ imagePath, pins } = {}) {
  if (!imagePath) throw new Error('Pinned image path is required.');
  if (!pins?.sha256 || !pins?.stateRoot) {
    throw new Error('Pins require both sha256 and stateRoot.');
  }
  const bytes = new Uint8Array(await readFile(imagePath));
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sha256 !== pins.sha256) {
    throw new Error(
      `Pinned image sha256 mismatch: expected ${pins.sha256}, got ${sha256}.`
    );
  }
  const verification = verifyKnowledgeImageV5(bytes);
  if (verification.stateRoot !== pins.stateRoot) {
    throw new Error(
      `Pinned image state root mismatch: expected ${pins.stateRoot}, got ${verification.stateRoot}.`
    );
  }
  return {
    bytes,
    sha256,
    stateRoot: verification.stateRoot,
    image: mountKnowledgeImageV5(bytes),
  };
}

// Mirrors the EQL plan KnoLoRetriever issues for a V5 image so the receipt can
// be replayed without a second adapter call.
function searchPlan(queryText, topK) {
  const escaped = queryText.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
  return `FROM * SEARCH "${escaped}" LIMIT ${Math.min(topK, 1000)}`;
}

/**
 * Build the verified retriever graph.
 *
 * @param {object} options
 * @param {string} options.imagePath Path to the pinned Knowledge Image.
 * @param {{sha256: string, stateRoot: string}} options.pins Pin for that image.
 * @param {number} [options.topK] Retrieval limit, defaults to 2.
 */
export function buildKnoloLangGraph({ imagePath, pins, topK = 2 } = {}) {
  const retrieve = async ({ query: queryText }) => {
    if (typeof queryText !== 'string' || !queryText.trim()) {
      return {
        query: '',
        hits: [],
        receiptId: null,
        receipt: null,
        pin: null,
        error: 'Query text is required.',
      };
    }
    const pinned = await loadPinnedImage({ imagePath, pins });
    const retriever = new KnoLoRetriever({ image: pinned.image, topK });
    const documents = await retriever.getRelevantDocuments(queryText);
    const v5Query = documents[0]?.metadata?.v5Query ?? null;
    return {
      pin: { sha256: pinned.sha256, stateRoot: pinned.stateRoot },
      hits: documents.map((document) => ({
        id: document.metadata.id,
        text: document.pageContent,
      })),
      receipt: v5Query
        ? {
            version: v5Query.version,
            stateRoot: v5Query.stateRoot,
            planRoot: v5Query.planRoot,
            resultRoot: v5Query.resultRoot,
          }
        : null,
      receiptId: v5Query?.resultRoot ?? null,
      verified: false,
      error: null,
    };
  };

  const verify = async ({ query: queryText, pin, receipt, receiptId }) => {
    const pinned = await loadPinnedImage({ imagePath, pins });
    if (pinned.stateRoot !== pin?.stateRoot) {
      throw new Error('Retrieval state root does not match the recorded pin.');
    }
    const replayed = queryKnowledgeImageV5(
      pinned.image,
      searchPlan(queryText, topK)
    );
    verifyKnowledgeQueryResultV5(pinned.image, replayed);
    if (replayed.resultRoot !== receiptId) {
      throw new Error(
        `Receipt id mismatch: recorded ${receiptId}, replayed ${replayed.resultRoot}.`
      );
    }
    if (replayed.planRoot !== receipt?.planRoot) {
      throw new Error(
        `Receipt plan root mismatch: recorded ${receipt?.planRoot}, replayed ${replayed.planRoot}.`
      );
    }
    return { verified: true };
  };

  const answer = ({ hits, receiptId, verified, pin }) => {
    return {
      answer: hits[0].text,
      citations: hits.map((hit) => ({ id: hit.id, text: hit.text })),
      decision: 'answer',
      receiptId,
      verified,
      pin,
    };
  };

  const abstain = ({ query: queryText, error }) => ({
    answer: error ?? `No grounded evidence for "${queryText}".`,
    citations: [],
    decision: 'abstain',
  });

  return new StateGraph()
    .addNode('retrieve', retrieve)
    .addNode('verify', verify)
    .addNode('answer', answer)
    .addNode('abstain', abstain)
    .addEdge(START, 'retrieve')
    .addConditionalEdges('retrieve', (state) =>
      state.receiptId ? 'verify' : 'abstain'
    )
    .addEdge('verify', 'answer')
    .addEdge('answer', END)
    .addEdge('abstain', END)
    .compile();
}
