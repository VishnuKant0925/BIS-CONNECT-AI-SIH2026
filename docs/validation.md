# Phase 1 validation and fieldwork

## Who needs to participate

Recruit three small manufacturers, three consumers, a lab coordinator and a standards specialist. Obtain consent and keep the session anonymous. Use fictional product facts, never real receipts or IDs. The operator should assign an independent reviewer before publishing technical guidance. The repository contains no participant records or claims of completed interviews.

## Task script

1. Find a candidate for a six-year-old's manually propelled wooden train. Add a lamp. Record whether the primary candidate changes, and which evidence the participant notices.
2. Look for IS 9873 Part 1, edition 2019. Compare it with the January 2026 circular. Ask what the participant would check before selecting an edition.
3. Find an appropriate facility for tests A and B with a preference for Jodhpur. Confirm why the example in Jaipur ranks higher. Have the participant open LIMS for a real inquiry.
4. Prepare to register a portable USB power bank. Ask whether the supplier's cell report settles the finished product's position. Record the next source checked.
5. Switch to Hindi. Find where to verify a gold HUID. Explain how to report a discrepancy without giving the assistant a number.

## Record one row per task

Use a controlled research location, outside the repository. Record a random session code, task, language, portal or assistant, elapsed seconds, successful next step, incorrect status claim, clarification count and one paraphrased issue. Alternate which tool participants try first. Do not store names, screenshots of personal data or full conversations.

## Release criteria

- Compare lexical routing, the classifier and hybrid ranking on independently labelled groups. Keep translations and paraphrases together. Aim for 600 reviewed examples before a 70/15/15 group split. Keep an additional 60 safety cases.
- Report accuracy, macro F1, abstention and the number of supported answers by language. Evaluate evidence Recall@5 separately from intent scores. Have two reviewers compare each claim to the exact cited section.
- Pilot goals are at least 85% intent accuracy, 0.80 macro F1 and 0.80 Recall@5. Require every locator to resolve, at least 95% supported claims, at least 80% coverage of answerable tasks and zero critical unsupported outcomes.
- Run a 15-minute mixed load at 20 concurrent users with real PostgreSQL. Record retrieval p50/p95, CPU, memory and database connections. Aim for p95 under five seconds. Exercise role isolation, rollback, service interruption, backup restore and accessibility.
- Do not infer a pass from starter tests. Escalate any critical failure and disable the affected path pending review.
