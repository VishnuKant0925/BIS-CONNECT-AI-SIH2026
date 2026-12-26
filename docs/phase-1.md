# Phase 1 delivery record

| Scope from the plan | Implemented in this repository | Remaining evidence |
| --- | --- | --- |
| B01–B08 | Fieldwork script, product scope, linked source manifest, access policy, environment, identifier handling, bilingual screens and evaluation protocol | Participant sessions, owner permissions, independent domain and language review |
| B09–B17 | SQL migrations, versioned catalogue, author and reviewer roles, toy product clarification, date-window example, lab fixture filters and Scheme I guidance | Broader edition and order history, verified lab rows, full case-specific paperwork |
| B18–B25 | Power bank and consumer routes, Hindi and English interface, offline routing, exact identifiers, typed answers and follow-up facts | Licensed passage indexing and independent coverage evaluation |
| B26–B30 | Feedback, source withdrawal tests, training diagnostic, mobile browser smoke tests and locally runnable demonstration | Observed pilot outcomes, staging infrastructure and authorised rollout |

## Model baseline

The initial 64-example classifier routed 14 of 24 development questions correctly. After expanding the original bilingual and Romanised seed set to 192 examples, the same diagnostic scored **19/24 (79.2%)** with macro F1 **0.806**. Misses included standard discovery, product matching, laboratory and hallmarking questions. Run services/ai/evaluate.py to reproduce it. None of these questions is an exact training row. The set influenced development, contains only three prompts per intent and has not been independently labelled. Scores cannot be used as a release benchmark. The 85% pilot accuracy target remains unmet.

Structured routing runs before the model and is tested separately. The default dense channel uses latent semantic analysis on original intent examples. To experiment with an approved local sentence-transformer checkpoint, install a compatible sentence-transformers environment separately, set BIS_ENCODER_PATH to the checkpoint directory and re-evaluate both accuracy and latency. No external weights ship with Phase 1.

## Testing limitations

The production web build and the API/AI workflows run locally. The data layer is tested against PostgreSQL in WebAssembly with the vector extension. Docker and a native PostgreSQL service were unavailable on the development workstation. The CI job is configured for PostgreSQL with pgvector. A successful remote CI run, review of content rights and supervised usability testing are still needed.
