# OWASP Top 10 for LLM Applications (2025)

An overview of the ten risk categories for applications built on large language
models. This is an original summary of the OWASP list, written for Knolo readers.

## LLM01 Prompt Injection

Untrusted text reaches the model as instructions. Direct injection is user input;
indirect injection is retrieved content, a web page, a tool result, or a document.
Mitigation: treat model output as untrusted, keep instructions and data separate,
require approval for side effects, and never let retrieved text grant permissions.

## LLM02 Sensitive Information Disclosure

The model reveals secrets from its context, training data, or a tool response.
Mitigation: minimize context, redact before prompting, scope retrieval per principal,
and audit what was returned.

## LLM03 Supply Chain

Models, adapters, plugins, and packages come from third parties. Mitigation: pin by
digest, verify signatures, and track provenance of weights and tools.

## LLM04 Data and Model Poisoning

Attacker-influenced training or retrieval data changes behavior. Mitigation: curate
sources, keep an evidence trail, and evaluate after data changes.

## LLM05 Improper Output Handling

Model output is passed to a shell, SQL, HTML, or `eval` without validation.
Mitigation: encode and validate output for its destination, exactly as you would
treat user input.

## LLM06 Excessive Agency

The model can take actions beyond what the task needs. Mitigation: least privilege,
narrow tools, and human confirmation for destructive actions.

## LLM07 System Prompt Leakage

The system prompt contains secrets or security logic and leaks. Mitigation: never put
secrets in a prompt, and assume the prompt is public.

## LLM08 Vector and Embedding Weaknesses

Retrieval stores can leak across tenants, be poisoned, or return unauthorized chunks.
Mitigation: per-tenant indexes, access checks at retrieval, and integrity pins.

## LLM09 Misinformation

The model states something false with confidence. Mitigation: ground answers in
retrieved evidence, cite sources, and show the uncertainty.

## LLM10 Unbounded Consumption

Cost, tokens, or time are attacker-controlled. Mitigation: quotas, input limits,
timeouts, and output caps.
