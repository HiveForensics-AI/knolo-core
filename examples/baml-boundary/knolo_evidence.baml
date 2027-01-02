// Typed BAML schema for grounding structured model outputs in pinned Knolo MCP evidence.
class KnoloEvidenceChunk {
  imageId string
  receiptId string @description("Audit receipt identifier matching qr_<24-hex>")
  excerpt string
}

class KnoloGroundedDecision {
  verdict string @description("Concise grounded answer derived solely from the supplied excerpts")
  receiptIds string[] @description("Exact qr_ receipt IDs supporting the verdict")
  caveats string[] @description("Explicit boundaries or missing information")
}

function SynthesizeKnoloEvidence(question: string, evidence: KnoloEvidenceChunk[]) -> KnoloGroundedDecision {
  client LocalReviewer
  prompt #"
    Answer the user question using ONLY the pinned Knolo evidence below.
    Never invent facts outside the excerpts. Echo the exact receiptId values used.

    Question: {{ question }}
    Evidence: {{ evidence }}

    {{ ctx.output_format }}
  "#
}
