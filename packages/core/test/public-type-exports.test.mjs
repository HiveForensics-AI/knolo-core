import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const app = path.join(fileURLToPath(new URL('.', import.meta.url)), 'app.ts');

/** The messages of the TypeScript compiler for an app that uses this package. */
function compile(source) {
  const options = {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile, readFile } = host;
  const isApp = (name) => path.resolve(name) === path.resolve(app);
  host.fileExists = (name) => isApp(name) || fileExists.call(host, name);
  host.readFile = (name) => (isApp(name) ? source : readFile.call(host, name));
  host.getSourceFile = (name, ...rest) =>
    isApp(name)
      ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2022, true)
      : getSourceFile.call(host, name, ...rest);
  return ts
    .getPreEmitDiagnostics(ts.createProgram([app], options, host))
    .map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n'));
}

test('a TypeScript app can write a Cortex model adapter with the exported types', () => {
  const source = `
import { createCortexSession } from '@knolo/core/cortex';
import type {
  CortexModelAdapter, CortexPlanOutput, CortexRefineInput, CortexRefineOutput,
  CortexRejectedRefV1, CortexRetrieverResult, CortexRoundV1, CortexSelectInput,
  CortexSelectOutput, CortexSynthesizeInput, CortexSynthesizeOutput,
} from '@knolo/core/cortex';

class Adapter implements CortexModelAdapter {
  async planQuestion(input: { question: string }): Promise<CortexPlanOutput> {
    return { subquestions: [input.question] };
  }
  selectEvidence(input: CortexSelectInput): CortexSelectOutput {
    return { selectedIds: input.hits.map((hit) => hit.id), reason: input.query };
  }
  refineQuery(input: CortexRefineInput): CortexRefineOutput {
    return { query: input.question, reason: String(input.gaps.length) };
  }
  synthesizeAnswer(input: CortexSynthesizeInput): CortexSynthesizeOutput {
    return { text: input.evidence.map((item) => item.excerpt).join(' ') };
  }
}
async function search(input: { query: string; limit: number }): Promise<CortexRetrieverResult> {
  return { hits: [{ id: input.query }] };
}
export const rejected = (round: CortexRoundV1): CortexRejectedRefV1[] => round.rejected;
export const session = (image: Uint8Array) =>
  createCortexSession({ image, model: new Adapter(), retriever: search });
`;
  assert.deepEqual(compile(source), []);
});

test('the types of public function arguments and results are exported', () => {
  const names = {
    '@knolo/core':
      'GraphQueryExpandOptions KnowledgePublishFindingCodeV5 LiveDocumentPatch PackManifestV4 QuantizedVector',
    '@knolo/core/node': 'DurableKnowledgeSyncReplayStoreOptionsV1',
    '@knolo/core/composition':
      'AttestationSignature ComposedMemberView ComposedQueryInput ComposedQueryMemberResult CompositionHostInput CompositionMemberInput CompositionMemberStatus CompositionPolicyInput CompositionRole ExcerptObject PolicyEntry',
    '@knolo/core/kar':
      'AnchorSpec CoveragePair EvidenceChoice KarCoverageCaseInput KarCoverageSlotState KarDossierFrontier KarDossierManifest KarExplanationEvidence KarImageInput KarIssue PathStep Profile Rational Relation WitnessRecord',
    '@knolo/core/kar/authoring':
      'CegBindingSource CegBuildRecord CegConcept CegDiff CegEvidenceSelector CegLimits CegRelationSource CegSeverity CegSourceBuilder DomainBindingRule DomainConcept DomainConceptKind DomainFixture DomainRelationRef DomainRule DomainTestReport EvidenceCatalog EvidenceObject InterpretedDomain InterpretedSource KarCoveragePackCase KarImageInput ProducerLimits',
    '@knolo/core/experimental/kar':
      'AnchorSpec CoveragePair KarImageInput Rational WitnessRecord',
    '@knolo/core/experimental/kar/authoring':
      'CegAliasProposal DomainBindingRule DomainConcept DomainConceptKind DomainRelationRef InterpretedDomain InterpretedSource KarImageInput',
    '@knolo/core/kite':
      'KiteChangeKind KiteCompletenessRule KiteConflict KiteDeclaration KiteWorldObligation KiteWorldStep',
  };
  const source = Object.entries(names).flatMap(([entry, list]) =>
    list.split(' ').map((name) => `import('${entry}').${name}`)
  );
  const lines = source.map((type, index) => `export type T${index} = ${type};`);
  lines.push(
    "import { inspectPackV4 } from '@knolo/core';",
    'export const list = (pack: ArrayBuffer): string[][] =>',
    '  inspectPackV4(pack).sections.map((section) => section.capabilities);'
  );
  assert.deepEqual(compile(lines.join('\n')), []);
});
