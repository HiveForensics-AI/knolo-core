// src/index.ts
export { mountPack, hasSemantic } from './pack.runtime.js';
export { mountPackFromBuffer } from './pack.runtime.js';
export {
  isPackV4,
  inspectPackV4,
  parsePackV4,
  serializePackV4,
  PACK_V4_MAGIC,
} from './pack.v4.js';
export {
  canonicalCbor,
  compressKnowledgeImageV5,
  decodeCbor,
  decodeCanonicalCbor,
  V5_MAX_CBOR_DEPTH,
  createKnowledgeImageV5,
  digestBytes,
  digestDomain,
  inspectKnowledgeImageV5,
  isKnowledgeImageV5,
  migrateV4ToV5,
  mountKnowledgeImageV5,
  openKnowledgeImageV5,
  stateRoot,
  verifyKnowledgeImageV5,
  KNOWLEDGE_IMAGE_V5_MAGIC,
  KNOWLEDGE_IMAGE_V5_VERSION,
  V5_OPTIONAL_SEGMENT_VQF_QUERY_INDEX,
  V5_SEGMENT_FLAG_VQF1,
  knowledgePolicyRootV5,
  knowledgeObjectIdV1,
  knowledgeObjectRootV1,
  knowledgeCommitStateV1,
} from './knowledge_image_v5.js';
export {
  KNOWLEDGE_PUBLISH_SECRET_RULES_V5,
  checkKnowledgePublishV5,
  matchKnowledgePublishSecretsV5,
} from './knowledge_publish_check_v5.js';
export type {
  KnowledgePublishCheckOptionsV5,
  KnowledgePublishFindingCodeV5,
  KnowledgePublishFindingV5,
  KnowledgePublishReportV5,
  KnowledgePublishSecretRuleV5,
} from './knowledge_publish_check_v5.js';
export {
  KNOWLEDGE_FRESHNESS_RECEIPT_VERSION,
  checkKnowledgeFreshnessEntriesV1,
  checkKnowledgeImageFreshnessV5,
  extractFreshnessMetadataFromText,
  parseIsoCalendarDate,
  verifyKnowledgeFreshnessReceiptV1,
} from './knowledge_freshness_v5.js';
export type {
  ExtractedFreshnessMetadataV1,
  KnowledgeFreshnessCheckOptionsV1,
  KnowledgeFreshnessEntryInputV1,
  KnowledgeFreshnessEntryReportV1,
  KnowledgeFreshnessFindingCodeV1,
  KnowledgeFreshnessFindingV1,
  KnowledgeFreshnessPackPinV1,
  KnowledgeFreshnessPolicyV1,
  KnowledgeFreshnessReceiptV1,
  KnowledgeFreshnessStatusV1,
  KnowledgeFreshnessSummaryV1,
  KnowledgeFreshnessVerificationV1,
} from './knowledge_freshness_v5.js';
export type {
  CompressKnowledgeImageV5Options,
  KnowledgeImageReaderV5,
  VqfCompressionMode,
} from './knowledge_image_v5.js';
export {
  KnowledgeImageStoreV5,
  KnowledgeTransactionV5,
} from './knowledge_store_v5.js';
export type {
  KnowledgeSnapshotV5,
  KnowledgeTransactionOptionsV5,
} from './knowledge_store_v5.js';
export {
  compareKnowledgeSyncImagesV5,
  createKnowledgeSyncSummaryV1,
  fastForwardKnowledgeImageV5,
  syncSummaryRootV1,
  verifyKnowledgeSyncSummaryV5,
} from './knowledge_sync_v5.js';
export {
  createKnowledgeSyncRequestV1,
  createKnowledgeSyncResponseV1,
  syncRequestPayloadV1,
  syncRequestRootV1,
  syncResponsePayloadV1,
  syncResponseRootV1,
  verifyKnowledgeSyncRequestV5,
  verifyKnowledgeSyncRequestV5Async,
  verifyKnowledgeSyncResponseV5,
  verifyKnowledgeSyncResponseV5Async,
} from './knowledge_sync_protocol_v5.js';
export {
  decodeKnowledgeSyncRequestV1,
  decodeKnowledgeSyncResponseV1,
  encodeKnowledgeSyncRequestV1,
  encodeKnowledgeSyncResponseV1,
  KNOWLEDGE_SYNC_MAX_WIRE_BYTES_V1,
} from './knowledge_sync_wire_v5.js';
export {
  acceptKnowledgeExchangeTransferV1,
  claimKnowledgeExchangeReplayV1,
  createKnowledgeExchangeDecisionV1,
  createKnowledgeExchangeOfferV1,
  createKnowledgeExchangeReceiptV1,
  decodeKnowledgeExchangeDecisionV1,
  decodeKnowledgeExchangeOfferV1,
  decodeKnowledgeExchangeReceiptV1,
  describeKnowledgeExchangeArtifactV1,
  encodeKnowledgeExchangeDecisionV1,
  encodeKnowledgeExchangeOfferV1,
  encodeKnowledgeExchangeReceiptV1,
  exchangeDecisionPayloadV1,
  exchangeDecisionRootV1,
  exchangeOfferPayloadV1,
  exchangeOfferRootV1,
  exchangeReceiptPayloadV1,
  exchangeReceiptRootV1,
  KNOWLEDGE_EXCHANGE_MAX_WIRE_BYTES_V1,
  KNOWLEDGE_EXCHANGE_VERIFICATION_CODES_V1,
  verifyKnowledgeExchangeArtifactV1,
  verifyKnowledgeExchangeDecisionV1,
  verifyKnowledgeExchangeOfferV1,
  verifyKnowledgeExchangeReceiptV1,
} from './knowledge_exchange_v1.js';
export {
  createKnowledgeCapsuleV1,
  decodeKnowledgeCapsuleV1,
  encodeKnowledgeCapsuleV1,
  verifyKnowledgeCapsuleV1,
} from './knowledge_capsule_v1.js';
export type {
  KnowledgeCapsuleObjectV1,
  KnowledgeCapsuleV1,
} from './knowledge_capsule_v1.js';
export {
  KnowledgeSyncReplayCacheV1,
  deserializeKnowledgeSyncReplayStateV1,
  exchangeKnowledgeSyncImageOverTransportV5,
  exchangeKnowledgeSyncOverTransportV5,
  serializeKnowledgeSyncReplayStateV1,
  verifyKnowledgeSyncExchangeV5,
  verifyKnowledgeSyncExchangeV5Async,
} from './knowledge_sync_exchange_v5.js';
export {
  parseKnowledgeQueryV5,
  queryKnowledgeImageV5,
  verifyKnowledgeQueryResultV5,
} from './knowledge_query_v5.js';
export {
  createKnowledgeQueryIndexV5,
  candidateObjectIdsForKnowledgeQueryIndexV1,
  deserializeKnowledgeQueryIndexV1,
  queryIndexFromKnowledgeImageV5,
  serializeCompressedKnowledgeQueryIndexV1,
  serializeKnowledgeQueryIndexV1,
  verifyKnowledgeQueryIndexV5,
} from './knowledge_query_index_v5.js';
export {
  appendKnowledgeQueryHistoryV5,
  createKnowledgeQueryHistoryV5,
  deserializeKnowledgeQueryHistoryV1,
  serializeKnowledgeQueryHistoryV1,
  verifyKnowledgeQueryHistoryV5,
} from './knowledge_query_history_v5.js';
export {
  evaluateKnowledgeQueryPolicyV5,
  verifyKnowledgeAuthorizationResultV5,
} from './knowledge_policy_v5.js';
export {
  authorityEnvelopePayloadV1,
  authorityEnvelopeRootV1,
  delegationPayloadV1,
  delegationRootV1,
  verifyKnowledgeAuthorityEnvelopeV5,
  verifyKnowledgeAuthorityEnvelopeV5Async,
} from './knowledge_authority_v5.js';
export {
  signKnowledgeKeyRotationWithEd25519,
  applyKnowledgeKeyRotationWithEd25519,
  verifyKnowledgeAuthorityEnvelopeWithEd25519,
  verifyKnowledgeKeyRotationWithEd25519,
  signKnowledgeSyncRequestWithEd25519,
  signKnowledgeSyncResponseWithEd25519,
  signKnowledgeExchangeOfferWithEd25519,
  signKnowledgeExchangeDecisionWithEd25519,
  signKnowledgeExchangeReceiptWithEd25519,
  verifyKnowledgeExchangeOfferWithEd25519,
  verifyKnowledgeExchangeDecisionWithEd25519,
  verifyKnowledgeExchangeReceiptWithEd25519,
  acceptKnowledgeExchangeTransferWithEd25519,
  signKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeRunAuthorityWithEd25519,
  verifyKnowledgeSyncRequestWithEd25519,
  verifyKnowledgeSyncResponseWithEd25519,
  verifyKnowledgeSyncExchangeWithEd25519,
  exchangeKnowledgeSyncOverTransportWithEd25519,
} from './knowledge_crypto_v5.js';
export {
  runAuthorityPayloadV1,
  runAuthorityRootV1,
  verifyKnowledgeRunAuthorityV5,
  verifyKnowledgeRunAuthorityV5Async,
} from './knowledge_run_authority_v5.js';
export {
  inspectKnowledgeRuntimeV5,
  verifyKnowledgeRuntimeDiagnosticsV5,
} from './knowledge_runtime_diagnostics_v5.js';
export {
  inspectKnowledgeStudioManagementV5,
  verifyKnowledgeStudioManagementV5,
} from './knowledge_studio_v5.js';
export {
  executeKnowledgeSyncHostDeploymentV5,
  KnowledgeSyncTransferErrorV1,
} from './knowledge_sync_host_v5.js';
export { executeKnowledgeAuthorizedOperationV5 } from './knowledge_authorized_operations_v5.js';
export type {
  KnowledgeSyncHostDeploymentOptionsV1,
  KnowledgeSyncHostDeploymentResultV1,
  KnowledgeSyncHostImageTransferV1,
  KnowledgeSyncHostImageTransportV1,
  KnowledgeSyncHostMonitorEventV1,
  KnowledgeSyncHostMonitorV1,
  KnowledgeSyncTransferCheckpointKeyV1,
  KnowledgeSyncTransferCheckpointStoreV1,
  KnowledgeSyncPeerDiscoveryInputV1,
  KnowledgeSyncPeerDiscoveryV1,
  KnowledgeSyncPeerV1,
  KnowledgeSyncTransferCheckpointV1,
} from './knowledge_sync_host_v5.js';
export type {
  KnowledgeAuthorizedOperationV1,
  KnowledgeAuthorizedOperationRequestV1,
  KnowledgeAuthorizedOperationAuditEventV1,
  KnowledgeAuthorizedOperationBoundaryV1,
} from './knowledge_authorized_operations_v5.js';
export {
  authoritySessionRootV1,
  verifyKnowledgeAuthoritySessionWithEd25519,
} from './knowledge_authority_session_v5.js';
export {
  applyKnowledgeKeyRotationV5,
  authorityKeyPayloadV1,
  authorityKeyringRootV1,
  deserializeAuthorityKeyringV1,
  keyRotationPayloadV1,
  keyRotationRootV1,
  serializeAuthorityKeyringV1,
  verifyKnowledgeKeyRotationV5,
  verifyKnowledgeKeyRotationV5Async,
} from './knowledge_key_rotation_v5.js';
export {
  ANALYZER_PROFILES,
  analyzerProfileDigest,
  resolveAnalyzerProfile,
} from './analyzer.js';
export {
  query,
  lexConfidence,
  validateQueryOptions,
  validateSemanticQueryOptions,
  applyHardConstraints,
  queryWithPlan,
} from './query.js';
export { createRetrievalPlan } from './retrieval_plan.js';
export { queryWithReceipt, verifyReceipt, packDigest } from './receipt.js';
export {
  KNOLO_MCP_EVIDENCE_RECEIPT_VERSION,
  KNOLO_RECEIPT_BUNDLE_VERSION,
  OPENCLAW_KNOLO_QUERY_RECEIPT_VERSION,
  commitReceiptCallerField,
  redactKnoloReceiptBundleV1,
  verifyKnoloReceiptBundleV1,
} from './receipt_bundle.js';
export type {
  KnoloReceiptBundleReportV1,
  KnoloReceiptBundleVerifyOptionsV1,
  KnoloReceiptBundleV1,
} from './receipt_bundle.js';
export { makeContextPatch } from './patch.js';
export { buildPack } from './builder.js';
export { LivePack, createLivePack } from './live.js';
export {
  createPatchPack,
  appendPatch,
  mergePatchPacks,
  serializePatchPack,
  deserializePatchPack,
  applyPatchPack,
} from './patch_pack.js';
export {
  quantizeEmbeddingInt8L2Norm,
  encodeScaleF16,
  decodeScaleF16,
} from './semantic.js';
export { cosineSimilarity, normalizeVector } from './semantic/cosine.js';
export {
  createPackFingerprint,
  serializeSidecar,
  parseSidecar,
  validateSidecarForPack,
} from './semantic/sidecar.js';
export { rerankCandidates } from './semantic/rerank.js';
export {
  assertProviderCompatible,
  ensureProviderModelId,
} from './semantic/provider.js';
export {
  listAgents,
  getAgent,
  resolveAgent,
  buildSystemPrompt,
  isToolAllowed,
  assertToolAllowed,
  validateAgentRegistry,
  validateAgentDefinition,
} from './agent.js';
export { getClaimGraph, validateClaimGraph } from './graph/claim_graph.js';
export { buildClaimGraph } from './graph/build_claim_graph.js';
export {
  createGraphLog,
  appendOp,
  applyClaimGraphLog,
  mergeClaimGraphLogs,
  serializeClaimGraphLog,
  deserializeClaimGraphLog,
} from './graph/log.js';
export { expandQueryWithGraph } from './graph/query_expand.js';
export * from './memory/index.js';
export type {
  MountOptions,
  PackMeta,
  Pack,
  PackChunk,
} from './pack.runtime.js';
export type { PackManifestV4 } from './pack.v4.js';
export type { QueryOptions, Hit, QueryWithPlanResult } from './query.js';
export type { RetrievalPlan } from './retrieval_plan.js';
export type {
  QueryReceipt,
  ReceiptOptions,
  ReceiptDecision,
  EvidenceSpan,
} from './receipt.js';
export type {
  CreateKnowledgeImageOptions,
  Digest,
  KnowledgeObjectInput,
  KnowledgeCommitV1,
  KnowledgeEventV1,
  KnowledgeImageSegment,
  KnowledgeImageV5,
  KnowledgeImageVerification,
  KnowledgeObjectV1,
  MigrationReceiptV1,
  CborValue,
  KnowledgePolicyRuleV1,
  KnowledgePolicyV1,
} from './knowledge_image_v5.js';
export type {
  KnowledgeQueryFilterV1,
  KnowledgeQueryJoinV1,
  KnowledgeQueryHitV1,
  KnowledgeQueryOrderV1,
  KnowledgeQueryPlanV1,
  KnowledgeQueryResultV1,
  KnowledgeQueryScalarV1,
  KnowledgeTextQueryModeV1,
  KnowledgeTextQueryRankV1,
  KnowledgeTextQueryTermV1,
  KnowledgeTextQueryV1,
} from './knowledge_query_v5.js';
export type { KnowledgeQueryIndexV1 } from './knowledge_query_index_v5.js';
export type {
  KnowledgeQueryHistoryEntryV1,
  KnowledgeQueryHistoryV1,
} from './knowledge_query_history_v5.js';
export type {
  KnowledgeStudioManagementInputV1,
  KnowledgeStudioManagementV1,
} from './knowledge_studio_v5.js';
export type {
  KnowledgeAuthorizationDecisionV1,
  KnowledgeAuthorizationResultV1,
  KnowledgePolicyActionV1,
} from './knowledge_policy_v5.js';
export type {
  KnowledgeAuthorityEnvelopeV1,
  KnowledgeAuthorityAsyncVerificationOptionsV1,
  KnowledgeAuthorityVerificationOptionsV1,
  KnowledgeAuthorityVerificationV1,
  KnowledgeDelegationV1,
} from './knowledge_authority_v5.js';
export type {
  Ed25519AuthorityKeyV1,
  Ed25519AuthorityKeyringV1,
  UnsignedKnowledgeKeyRotationV1,
} from './knowledge_crypto_v5.js';
export type {
  KnowledgeAuthorityKeyV1,
  KnowledgeAuthorityKeyringV1,
  KnowledgeKeyRotationAsyncVerificationOptionsV1,
  KnowledgeKeyRotationRecordV1,
  KnowledgeKeyRotationVerificationOptionsV1,
} from './knowledge_key_rotation_v5.js';
export type {
  KnowledgeAuthorityKeyringProviderV1,
  KnowledgeAuthoritySessionInputV1,
  KnowledgeAuthoritySessionV1,
} from './knowledge_authority_session_v5.js';
export type {
  KnowledgeRunAuthorityAsyncVerificationOptionsV1,
  KnowledgeRunAuthorityEnvelopeV1,
  KnowledgeRunAuthorityVerificationOptionsV1,
  KnowledgeRunAuthorityVerificationV1,
} from './knowledge_run_authority_v5.js';
export type {
  KnowledgeRuntimeDiagnosticsInputV1,
  KnowledgeRuntimeDiagnosticsV1,
} from './knowledge_runtime_diagnostics_v5.js';
export type {
  KnowledgeFastForwardResultV1,
  KnowledgeSyncPlanV1,
  KnowledgeSyncRelationV1,
  KnowledgeSyncSummaryV1,
} from './knowledge_sync_v5.js';
export {
  applyKnowledgeSyncMergeV5,
  planKnowledgeSyncMergeV5,
  verifyKnowledgeMergePlanV5,
} from './knowledge_merge_v5.js';
export type {
  KnowledgeMergeApplyOptionsV1,
  KnowledgeMergeConflictV1,
  KnowledgeMergeDecisionV1,
  KnowledgeMergePlanV1,
  KnowledgeMergeResolutionV1,
  KnowledgeMergeResultV1,
} from './knowledge_merge_v5.js';
export {
  checkpointKnowledgeRunV1,
  completeKnowledgeRunV1,
  createKnowledgeRunV1,
  deserializeKnowledgeRunV1,
  failKnowledgeRunV1,
  resumeKnowledgeRunV1,
  serializeKnowledgeRunV1,
  startKnowledgeRunV1,
  verifyKnowledgeRunV1,
  knowledgeRunInputRootV1,
  knowledgeRunToolValueDigestV1,
  recordKnowledgeRunToolCallV1,
  recordKnowledgeRunToolResultV1,
} from './knowledge_run_v5.js';
export { executeKnowledgeAgentRunV1 } from './knowledge_agent_runtime_v5.js';
export type {
  CreateKnowledgeRunOptionsV1,
  KnowledgeRunCheckpointV1,
  KnowledgeRunEventKindV1,
  KnowledgeRunEventV1,
  KnowledgeRunStateV1,
  KnowledgeRunStatusV1,
  KnowledgeRunV1,
} from './knowledge_run_v5.js';
export type {
  KnowledgeAgentExecutionOptionsV1,
  KnowledgeAgentExecutionResultV1,
  KnowledgeAgentStepContextV1,
  KnowledgeAgentStepV1,
} from './knowledge_agent_runtime_v5.js';
export type {
  KnowledgeSyncMessageAsyncVerificationOptionsV1,
  KnowledgeSyncMessageVerificationOptionsV1,
  KnowledgeSyncRequestV1,
  KnowledgeSyncResponseV1,
} from './knowledge_sync_protocol_v5.js';
export type {
  KnowledgeExchangeDecisionV1,
  KnowledgeExchangeOfferDraftV1,
  KnowledgeExchangeOfferV1,
  KnowledgeExchangeReceiptV1,
  KnowledgeExchangeVerificationCodeV1,
  KnowledgeExchangeVerificationOptionsV1,
} from './knowledge_exchange_v1.js';
export type {
  KnowledgeSyncExchangeAsyncVerificationOptionsV1,
  KnowledgeSyncExchangeVerificationOptionsV1,
  KnowledgeSyncReplayCacheOptionsV1,
  KnowledgeSyncTransportExchangeOptionsV1,
  KnowledgeSyncTransportExchangeResultV1,
  KnowledgeSyncTransportV1,
} from './knowledge_sync_exchange_v5.js';
export type {
  KnowledgeSyncImageTransportExchangeOptionsV1,
  KnowledgeSyncImageTransportExchangeResultV1,
  KnowledgeSyncImageTransportV1,
  KnowledgeSyncReplayEntryV1,
  KnowledgeSyncReplayStateV1,
} from './knowledge_sync_exchange_v5.js';
export type { LiveDocumentPatch, LivePackOptions } from './live.js';
export type {
  PatchPack,
  PatchPackV1,
  PatchOpV1,
  PatchUpsertV1,
  PatchRemoveV1,
} from './patch_pack.js';
export type {
  EmbeddingProvider,
  SemanticSidecar,
  SemanticQueryOptions,
  RetrievalEvidence,
} from './semantic/types.js';
export type { QuantizedVector } from './semantic.js';
export type { ContextPatch } from './patch.js';
export type { BuildInputDoc, BuildPackOptions } from './builder.js';
export type { AnalyzerProfile } from './analyzer.js';
export type {
  AgentPromptTemplate,
  AgentToolPolicy,
  AgentRetrievalDefaults,
  AgentDefinitionV1,
  AgentRegistry,
  ResolveAgentInput,
  ResolvedAgent,
} from './agent.js';
export type { ClaimGraph, ClaimNode, ClaimEdge } from './graph/claim_graph.js';
export type { ClaimGraphLog, ClaimOp } from './graph/log.js';
export type { GraphQueryExpandOptions } from './graph/query_expand.js';

export { parseToolCallV1FromText } from './tool_parse.js';
export { nowIso, createTrace } from './trace.js';
export { assertToolCallAllowed } from './tool_gate.js';
export {
  getAgentRoutingProfileV1,
  getPackRoutingProfilesV1,
} from './routing_profile.js';
export {
  isRouteDecisionV1,
  validateRouteDecisionV1,
  selectAgentIdFromRouteDecisionV1,
} from './router.js';
export { isToolCallV1, isToolResultV1 } from './tools.js';
export type {
  ToolId,
  ToolCallV1,
  ToolResultErrorV1,
  ToolResultV1,
  ToolSpecV1,
} from './tools.js';
export type { TraceEventV1 } from './trace.js';
export type { AgentRoutingProfileV1 } from './routing_profile.js';
export type { RouteCandidateV1, RouteDecisionV1 } from './router.js';
