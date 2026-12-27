# Architecture and operational boundaries

The public client calls only the Next.js same-origin route under /api. That proxy forwards a small allowlist to Express /v1. It caps JSON payloads and does not forward browser cookies or arbitrary destinations. Express owns identity checks, query validation, routing, publication, database access and source links. FastAPI runs in the private network and has no database credentials. The classifier cannot publish facts.

## Phase 3 evidence lifecycle

Versioned products and short original service answers reference published pages. Migration 004 defines the review window and active view. Search admits only current evidence. Exact identifiers bypass vector ranking. Guide aliases can select an answer while a dense-only suggestion requires confirmation. Before writing the anonymous interaction, the API validates links, versions and row or guide locators again inside a transaction. See the [deployment runbook](phase-4.md) for controls and remaining limits.

## Component map

| Location | Responsibility |
| --- | --- |
| apps/web/app | Bilingual search and conversation, review console, same-origin proxy |
| apps/web/components | Catalogue, lab and consumer panels, claim-level source links |
| packages/contracts | Shared Zod request schemas and TypeScript response types |
| apps/api/src | Product guidance, source review workflow, feedback and database adapters |
| apps/api/migrations | Ordered SQL applied transactionally under an advisory lock |
| services/ai | Offline seed examples, classifier, ranking and diagnostic evaluation |
| tests | Chrome workflows against a built Next.js client and private local services |

## Request and trust model

1. The UI stores the active question and typed product facts in memory. New question clears them. A language change reruns the same intent with the same input facts.
2. Exact identifiers and deterministic routes have priority. Unrecognised input may reach the private intent service after a best-effort scrub of numeric tokens, URLs and emails. This filter cannot detect every personal detail. Do not forward this traffic to third-party models.
3. The private service uses word and character TF-IDF, logistic regression and reciprocal rank fusion of sparse and latent semantic ranks over original examples. This routing model is separate from the E5 product encoder and Qwen constrained response generator. The current release does not index BIS standard text or generate clauses.
4. The catalogue reads published source versions and matches identifiers or approved aliases. Structured response templates depend on specific source IDs. Guidance remains limited when evidence is unavailable. The response contains official links, source locators, review dates and version IDs. Rerun the query after a source change. Previously rendered browser pages are not pushed live updates.
5. The interaction table stores a random ID, intent, status, evidence map, timestamp and optional retrieval metadata containing result IDs, match method and response mode. Passkeys and opt-in saved cases live in separate tables. Feedback is a fixed category. Review reasons are stored, so never enter personal details there. Use the prune command on a reviewed schedule to remove records older than 30 days except open issues.

## Data and scale

Development uses one PGlite owner process. Hosted environments require PostgreSQL with pgvector. The database reserves a vector column for permitted passages and rejects inserts against link-only sources. The five legacy navigation records remain bounded. The product index joins active source versions, uses exact, GIN and HNSW indexes, and pages results. See [Phase 2](phase-2.md) for releases, private accounts and retrieval evaluation. Do not turn a link-only entry into licensed content through the API.

The Compose gateway is the only published port. It terminates TLS, authenticates invitees, strips their Basic credentials and replaces the invite header. The web proxy passes the resulting identity to the API on an isolated network. Per-minute, keyed counters are shared by API replicas through PostgreSQL. Operator endpoints also require a passkey session bound to the role and an independent operator key. The API role cannot alter indexed evidence, edit existing source versions or erase audit history. A separate deployment job owns migrations, data imports and role provisioning. See [Phase 4](phase-4.md) before changing network or role boundaries.

## Interface summary

| Route on Express | Purpose |
| --- | --- |
| GET /v1/coverage | Live published product and guide counts and next review date |
| GET /metrics | Internal aggregate request and timing metrics |
| GET /health/live and /health/ready | Process and database health |
| GET /v1/standards?q=IS%209873&language=en | Exact, multilingual and hybrid search |
| GET /v1/plan?listing=I260&version=3&origin=india | Ordered, cited certification steps for a listed product |
| GET /v1/related?listing=I260&version=3 | Entries sharing the IS number or a similar product name |
| POST /v1/ask | Text, language, optional facts and ISO asOf date for the illustrative toy window |
| GET /v1/labs/search?q=IS%202347&state=Haryana | Dated LIMS scope for one standard |
| GET /v1/categories, GET /v1/changes | Product groups, and upcoming or ended orders |
| GET /v1/labs?edition=2025&tests=A,B&city=Jodhpur | Explicit demo scope example and BIS route |
| POST /v1/feedback | Interaction UUID and fixed reason |
| GET /v1/admin | Sources, candidate revisions, recent issues and audit events |
| POST /v1/admin/sources/{id} | Version-checked stage, publish or withdraw |
| POST /v1/admin/feedback/{id}/resolve | Reviewer closes an issue with a reason |

Use the browser through /api instead of /v1. Review calls require a bearer key. Error responses with HTTP 400, 401, 403, 404, 409, 413, 415, 429 or 503 describe validation, access, state or service issues. Clients should show a retry option for transient failures.

## Evidence used for the pilot

The [official SIH entry](https://sih.gov.in/sih2026PS) is SIH26107. The source manifest in apps/api/src/seed.ts holds the BIS and MeitY links and locators used by each answer. Product-family examples come from the [BIS toy manual](https://www.bis.gov.in/wp-content/uploads/2023/11/PM-9873-Nov-2023.pdf#page=3) and [transition notice](https://www.bis.gov.in/wp-content/uploads/2026/01/CIRCULAR-EXTENSION-of-IS-9873-Part-1.pdf#page=2). Review the [Scheme II listing](https://www.bis.gov.in/product-certification/products-under-compulsory-certification/scheme-ii-registration-scheme/?lang=en) together with [MeitY FAQ 49](https://www.crsbis.in/BIS/app_srv/tdc/gl/docs/FAQsbyMeitY_19102026.pdf). Verification stays with [BIS Care](https://www.bis.gov.in/bis-apps/?lang=en). No privileged BIS access or live verification is assumed.
