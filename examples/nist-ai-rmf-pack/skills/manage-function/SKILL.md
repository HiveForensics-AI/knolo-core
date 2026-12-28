# NIST AI RMF MANAGE function

Use this checklist to act on what GOVERN set up and MEASURE produced, following the MANAGE function of the NIST AI Risk Management Framework (AI RMF 1.0, NIST AI 100-1, January 2023): allocate resources, treat risks, monitor deployed systems, and decide when to stop. It is an engineering orientation, not a compliance certification or a substitute for the framework text.

## Risk treatment is a decision, not a default

MANAGE requires a determination of whether the AI system achieves its intended purpose and its stated objectives, and whether it should proceed. Every mapped risk ends in one of the classic treatments: mitigate it, transfer it, avoid it by not deploying, or explicitly accept it with a documented rationale. "We accept the risk because the model is useful" is not an accepted risk until someone with authority writes it down.

## What the four MANAGE categories cover

- MANAGE 1: a determination is made as to whether the AI system achieves its intended purpose and stated objectives in its deployment context, and whether it should proceed.
- MANAGE 2: resources required to manage AI risks are taken into account, along with viable non-AI alternatives, and the system's benefits are weighed against its costs.
- MANAGE 3: AI risks and benefits from third-party resources are regularly monitored, and risk controls are adjusted as needed over time.
- MANAGE 4: post-deployment AI system monitoring plans are implemented, including mechanisms for capturing and responding to incidents, and for learning from them; systems are monitored, and mechanisms for capturing feedback and for orderly decommissioning or discontinuation are in place.

## Practices worth adopting verbatim

Set a risk priority order: which risks get resources first, and what makes an incident serious. Connect monitoring to the metrics chosen in MEASURE so "the system is fine" is a measured claim with a timestamp. Predefine incident response: who is contacted, who can disable the system, and how fast. Schedule periodic re-evaluation of risks that were accepted. Plan the end from the beginning: a system that cannot be shut down cleanly is a risk by itself, and decommissioning needs its own procedure.

## Source trail

- NIST AI RMF 1.0 (NIST AI 100-1, January 2023) core function MANAGE and its categories MANAGE 1 through 4, on the NIST AI Resource Center, [airc.nist.gov](https://airc.nist.gov/), checked 2026-12-28.
- NIST AI RMF Playbook, MANAGE sections, [airc.nist.gov/docs/AI_RMF_Playbook.pdf](https://airc.nist.gov/docs/AI_RMF_Playbook.pdf), checked 2026-12-28.

This pack paraphrases public framework material and does not reproduce it. The framework text prevails over this summary.
