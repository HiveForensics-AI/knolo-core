// TypeScript side of the differential conformance run. Runs in process.
import {
  mountKnowledgeImageV5,
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
} from '../../packages/core/dist/index.js';
import {
  createKarDossier,
  createKarSession,
  evaluateKar,
  renderKarDossier,
} from '../../packages/core/dist/kar/index.js';
import {
  deriveKiteWorld,
  resolveKiteBounds,
} from '../../packages/core/dist/kite/index.js';
import {
  parseKiteChanges,
  parseKiteCompleteness,
  parseKiteRules,
} from '../../packages/core/dist/kite/rules.js';
import { prepareImage } from '../../packages/core/dist/experimental/kar/graph.js';

const text = (bytes) => Buffer.from(bytes).toString('utf8');
const hex = (bytes) => Buffer.from(bytes).toString('hex');

const RUN = {
  image(bytes) {
    const image = mountKnowledgeImageV5(new Uint8Array(bytes));
    return [
      image.stateRoot,
      image.commitDigest,
      image.activeSuperblock,
      image.commit.sequence,
      image.segments.length,
      ...image.objects.map(
        (item) =>
          `object ${item.id} ${hex(Buffer.from(item.kind))} ${hex(item.bytes)}`
      ),
      ...image.events.map((item) => `event ${item.id} ${item.actorCounter}`),
    ].join('\n');
  },
  query(bytes, expression) {
    const result = queryKnowledgeImageV5(
      new Uint8Array(bytes),
      parseKnowledgeQueryV5(text(expression))
    );
    return [
      result.planRoot,
      result.resultRoot,
      ...result.hits.map((hit) => hit.objectId),
    ].join('\n');
  },
  kar(bytes, sidecar, proposition, planText) {
    const image = new Uint8Array(bytes);
    const graph = JSON.parse(text(sidecar));
    const plan = JSON.parse(text(planText));
    const session = createKarSession({ image, graph });
    const evaluation = evaluateKar(session, {
      proposition: text(proposition),
      plan,
    });
    const dossier = createKarDossier({
      image,
      graph,
      plan,
      proposition: text(proposition),
    });
    return JSON.stringify({
      evaluation,
      karRoot: evaluation.certificate.roots.karRoot,
      manifest: dossier.manifest,
      markdown: renderKarDossier(dossier),
    });
  },
  kite(world) {
    const input = JSON.parse(text(world));
    // Rust and Python validate a world as they read it. In TypeScript the
    // session does that before it calls deriveKiteWorld.
    const contract = { obligations: input.obligations };
    const rules = parseKiteRules(input.rules, contract);
    parseKiteCompleteness(input.completeness, rules);
    parseKiteChanges(
      { format: 'knolo-kite-changes-1', changes: input.changes },
      contract
    );
    resolveKiteBounds(input.bounds);
    const d = deriveKiteWorld(input);
    return JSON.stringify([
      d.verdict,
      d.baseWorld,
      d.agrees,
      d.witness,
      d.worldsChecked,
      d.variantsChecked,
      d.counterfactualChanges,
      d.invarianceRoot,
      d.negativeCollections,
      d.obligationIds,
      d.sourcePartitions,
      input.obligations.filter((item) => item.met).map((item) => item.id),
      input.obligations.filter((item) => !item.met).map((item) => item.id),
    ]);
  },
};

export function runTypescript({ operation, fields }) {
  try {
    return { outcome: 'ok', text: RUN[operation](...fields) };
  } catch (error) {
    return {
      outcome: 'error',
      text: error?.code ?? String(error?.message ?? error),
    };
  }
}

/** The roots a KAR sidecar must name to be bound to `image`. */
export function karBinding(bytes) {
  let image;
  try {
    image = mountKnowledgeImageV5(new Uint8Array(bytes));
  } catch {
    return null;
  }
  const evidence = image.objects
    .map((item) => ({
      id: item.id,
      text: new TextDecoder().decode(item.bytes),
    }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const prepared = prepareImage({ version: 1, evidence });
  if (!prepared) return null;
  return {
    ids: evidence.map((item) => item.id),
    roots: {
      stateRoot: image.stateRoot,
      objectRoot: image.commit.objectRoot,
      commitDigest: image.commitDigest,
      knowledgeRoot: prepared.knowledgeRoot,
    },
  };
}
