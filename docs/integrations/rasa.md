# Rasa

A [Rasa SDK custom action](../../examples/rasa/README.md) queries a pinned
Knolo image through the local MCP server. It returns matching excerpts, object
IDs and a query receipt to the conversation. The action handles empty queries
and unavailable search without exposing local process details.

The offline smoke runs the Rasa action executor against a synthetic image and
checks the returned receipt. No model API key is required. A receipt verifies
the query record, not the truth of a claim.
