# Phase 5 · Guided certification and conversation

Work started 27 December 2026 from revision `55f8c81`. The scope comes from the published wording of [SIH26107](https://sih.gov.in/sih2026PS), read on that date.

## Coverage of the problem statement

| Expected capability | Where it lives | State |
| --- | --- | --- |
| Answer questions about Indian Standards | Assistant and Standards | Every matched product explains its group, listed tests and editions. No standard or clause text is indexed, because rights have not been granted. |
| Recommend standards from a description | Hybrid search | **Extended** to 712 product mappings in four schemes |
| Related standards | Related standards panel | **Added** |
| Certification schemes and processes | Certification planner | **Added** for Schemes I, II, IV and X, and foreign manufacturers under Scheme I |
| Consumer queries and hallmarking | Consumer help | Guidance and official handoff. No live verification. |
| Testing laboratories | Testing labs | **Extended** to 349 laboratories across 651 standards, with state and edition filters |
| Multilingual interaction | Whole interface | English and Hindi, by decision. Search in other scripts still works for some products but is not promised. |
| Conversational, context-aware use | Assistant | **Added** earlier turns. Follow-up context covers the current product. |

## What was added

| Feature | Main files | Behaviour to preserve |
| --- | --- | --- |
| Certification planner | `apps/api/src/plan.ts`, `apps/web/components/certification.tsx` | `plan.ts` holds step order only. Every sentence comes from a published, in-date guide. Hidden steps are announced. |
| Related standards | `related` in `apps/api/src/search.ts`, `apps/web/components/related.tsx` | Same IS number first, then products that share a specific word and pass a similarity threshold. Never described as applicable. |
| Earlier turns | `apps/web/app/page.tsx` | At most ten turns in page memory. New question clears them. Nothing is sent or stored. |
| Listen and copy | `apps/web/components/answer-tools.tsx` | Listen appears only if the device has an installed voice for the language. Remote voices are excluded. |
| Browse by scheme | `search` and the catalogue | Applies to browsing with an empty search box. |
| Usage insights | `insights` in `apps/api/src/reviews.ts`, review page | Thirty-day counts by topic for operators. No question text exists to show. |

| Four schemes and product groups | `labels.json`, `release.ts`, migration 006 | Every row is checked against the BIS page. Search must still find each product by its own name. |
| Order facts | `facts.ts`, `changes.ts` | Shows gazette references and dates. Never says that certification is or is not compulsory. |
| Laboratory search | `labs.py`, `scope.ts`, `lab-finder.tsx` | A dated copy of public LIMS pages without contact details. Hidden after 30 days unless rechecked. |

The first new routes were `GET /v1/plan` and `GET /v1/related`. `GET /v1/categories`, `/v1/changes` and `/v1/labs/search` followed. All are read-only and work under the restricted database role.

## Moving an existing database

Product release 3 and guide release 2 replace earlier versions. A new database publishes them in development. In an existing one, a reviewer must publish the new version of each `products` and `guide` source in Source review. New sources, such as Scheme IV, publish on their own in development and wait for a reviewer in production.

## Still open

* Voice input is left out. Browser speech recognition can send audio to a third party, which conflicts with the privacy promise.
* A second passkey or account recovery needs a schema change and an identity decision.
* More products need checked sources and qualified reviewers.
* The laboratory evidence expires after 25 January 2027. Other evidence starts to expire after 25 March 2027. Tests that use it will fail until it is reviewed again.
* The human release gates in the [release review](release-review.md) still apply. Public access remains on hold.
