# Technical documentation

This document describes how BIS Connect AI works as of Phase 5. Start with the [README](../README.md) for an overview and setup.

**Contents** · [1. Stack](#1-technology-stack) · [2. Request path](#2-request-path) · [3. Search](#3-search-and-ranking) · [4. Answers](#4-answers-and-evidence) · [5. Planner and related standards](#5-planner-and-related-standards) · [6. AI service](#6-ai-service) · [7. Data model](#7-data-model) · [8. Source review](#8-source-review) · [9. API](#9-api-reference) · [10. Accounts](#10-accounts-and-sessions) · [11. Security](#11-security-and-privacy) · [12. Configuration](#12-configuration) · [13. Deployment](#13-deployment) · [14. Testing](#14-testing) · [15. Changing the system](#15-changing-the-system) · [16. Known gaps](#16-known-gaps)

## 1. Technology stack

Versions are from the current lock files.

| Layer | Technology |
| --- | --- |
| Web | Next.js 16.5.3, React 19.3, Tailwind CSS 4, TypeScript 5.9 |
| API | Node 22, Express 5.3, Zod 4 |
| Shared types | `@bis/contracts`, an npm workspace |
| Database | PGlite 0.6 locally, PostgreSQL 17 with pgvector when hosted |
| AI service | Python 3.12, FastAPI, scikit-learn 1.9, ONNX Runtime 1.32, llama.cpp |
| Accounts | WebAuthn passkeys through SimpleWebAuthn |
| Tests | Node test runner, Python unittest, Playwright |
| Deployment | Docker Compose and nginx |

## 2. Request path

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web proxy
    participant A as Express API
    participant D as Database
    participant M as AI service
    U->>W: POST /api/ask
    W->>W: Check route, content type and 8 KB limit
    W->>A: POST /v1/ask
    A->>A: Apply limits, validate and choose a topic
    opt Topic is unclear
        A->>M: POST /v1/intent
        M-->>A: Topic and confidence
    end
    A->>M: POST /v1/embed
    M-->>A: 384-number vector
    A->>D: Keyword and vector search
    D-->>A: Active listings with sources
    A->>M: POST /v1/generate with approved sentences
    M-->>A: One of those sentences
    A->>D: Lock and recheck sources, save the trace
    A-->>W: Answer with citations
    W-->>U: JSON response
```

This shows a product question. Service guides, laboratory help and exact IS numbers skip some model calls. No database transaction stays open during a model call.

| Model call | Time allowed | If it fails |
| --- | --- | --- |
| Intent | 1.2 s | The topic becomes `unknown` |
| Embedding | 1.25 s | Keyword search only |
| Generation | 4.8 s | The first approved sentence is used |

## 3. Search and ranking

The code is in `apps/api/src/search.ts`, with vocabulary in `language.ts` and `vocabulary.ts`.

```mermaid
flowchart TD
    A["Search text"] --> B["Normalise script and digits"]
    B --> C{"Contains an IS number?"}
    C -->|Yes| D{"Valid number, part,<br/>section and year?"}
    D -->|No| X["Return nothing"]
    D -->|Yes| E["Exact database match"]
    C -->|No| F["Map words to shared concepts"]
    F --> G{"Known false match?<br/>For example, cricket helmet"}
    G -->|Yes| X
    G -->|No| H["Up to 48 keyword matches"]
    G -->|No| I["Up to 24 vector matches"]
    H --> J["Require product qualifiers"]
    I --> J
    J --> K["Rank by word overlap, rank fusion,<br/>similarity and title"]
    K --> L{"One clear product?"}
    L -->|Yes| M["Return the product"]
    L -->|No| N["Return choices to confirm"]
```

- An exact number never falls back to the nearest title. A wrong year or part returns nothing.
- A match found only by vectors is offered as a suggestion that the user must confirm.
- Only sources that are published and in date can be searched.
- The scheme and product group filters apply when browsing with an empty search box.

## 4. Answers and evidence

`assistant.ts` builds an answer. `rag.ts` writes product claims, `guidance.ts` selects service guides and `orders.ts` holds two dated examples of product orders. `facts.ts` writes the "About this standard" and "Order on record" text, `changes.ts` handles upcoming and ended orders, and `scope.ts` searches laboratories.

| Status | Meaning |
| --- | --- |
| `answered` | The evidence supports the guidance shown |
| `clarify` | The user must choose or add a detail |
| `limited` | Evidence is missing, or the question needs an official decision |

For a clear product match, the API writes three sentences from the database row. Qwen can return only one of them, because a grammar restricts its output and the API compares the result again. **The model selects wording. It does not write facts, dates or links.**

Before responding, `validateClaims` in `evidence.ts` checks every citation inside the transaction that saves the trace:

1. The source is published, in date and at the same version.
2. The URL, locator and check date match the stored record.
3. The URL uses HTTPS on an approved BIS host.
4. Product titles, designations and sentences match the listing.
5. Guide text matches the stored guide exactly.
6. "About this standard" and "Order on record" text is rebuilt from stored facts and must be identical.

If any check fails, the content is removed and the user is asked to search again.

### What an answer can say

| Block | Built from | Shown when |
| --- | --- | --- |
| About this standard | Product group, test names and editions in LIMS | A product or IS number matches |
| Order on record | Gazette references in the BIS listing row | The question is about certification |
| Enforcement date | BIS list of upcoming orders | The product is on that list |
| This order has ended | Rescinded and withdrawn orders on the BIS lists | No listed product fits better |
| Current LIMS entries | Laboratory data | The question asks for a laboratory |

"About this standard" describes what the official lists show. It never describes the wording of the standard, which the project may not index. Test names appear as LIMS prints them, including its spelling.

## 5. Planner and related standards

`plan.ts` contains only the order of the steps. The text comes from published guides.

```mermaid
flowchart LR
    A["Choose a listed product"] --> B{"Which scheme?"}
    B -->|"Scheme I"| C{"Where is it made?"}
    B -->|"Scheme II"| D["CRS registration<br/>4 steps"]
    B -->|"Scheme IV"| H["Certificate of conformity<br/>5 steps, 6 from abroad"]
    B -->|"Scheme X"| I["Machinery and switchgear<br/>8 steps, 9 from abroad"]
    C -->|India| E["Scheme I licence<br/>12 steps"]
    C -->|"Outside India"| F["FMCS route<br/>4 steps"]
    D --> G["Made outside India?<br/>Show a coverage warning"]
```

If a guide is withdrawn or expired, its step disappears and the page says that some steps are hidden.

Related standards list up to three products under the same IS number, then up to three similar products. A similar product must reach a vector similarity of 0.86 and share a specific product word. These entries are browsing suggestions and do not mean that a standard applies.

### Laboratories

`services/ai/labs.py` reads the public LIMS search one standard at a time with a pause, and saves progress. `--export` joins the scope with the laboratory directory and writes `apps/api/data/labs.json`. It leaves out expired, suspended and derecognised laboratories, and stores no contact people, phone numbers or emails.

`scope.ts` keeps the file in memory. Results appear only while the `limsScope` source is published, in date and at the same version as the file. Entries whose validity has passed are hidden at request time.

## 6. AI service

| Endpoint | Model | Purpose |
| --- | --- | --- |
| `POST /v1/intent` | TF-IDF with logistic regression, checked against nearest examples | Suggest a topic or `unknown` |
| `POST /v1/embed` | `Xenova/multilingual-e5-small`, int8 ONNX | Make a 384-dimension vector |
| `POST /v1/generate` | Qwen2.5 0.5B Instruct, Q4_K_M | Pick one supplied sentence |
| `GET /health` | None | Report which models are loaded |

Model files are pinned by revision, size and SHA-256. The service never downloads models at startup. It has no database credentials and must stay on a private network.

## 7. Data model

```mermaid
erDiagram
    sources ||--o{ source_versions : "has"
    source_versions ||--o| product_releases : "describes"
    product_releases ||--o{ product_index : "contains"
    source_versions ||--o{ service_guides : "supports"
    source_versions ||--o{ passages : "may permit"
    sources ||--o{ standards : "supports"
    interactions ||--o{ feedback : "receives"
    accounts ||--o{ private_sessions : "opens"
    accounts ||--o{ saved_cases : "owns"
    sources {
        text id PK
        int version
        text state
    }
    source_versions {
        text source_id PK
        int version PK
        text url
        text locator
        date checked
    }
    product_index {
        text source_id PK
        int version PK
        int serial PK
        text designation
        vector embedding
    }
    service_guides {
        text source_id PK
        int version PK
        text slug PK
        text body_en
        text body_hi
    }
    interactions {
        uuid id PK
        text intent
        text outcome
        jsonb evidence
    }
    saved_cases {
        uuid id PK
        uuid owner_id FK
        text listing_id
        int release
    }
```

Three more tables stand alone: `audit_events`, `passkey_challenges` and `request_budgets`. The `migrations` table records applied changes.

- `active_evidence` is a view of published sources that are still in date.
- `passages` is reserved for text with explicit permission. A trigger rejects sources marked `link_only`, and no passages are loaded today.
- `interactions` stores the topic, outcome and source versions. It never stores the question.
- A product ID joins its scheme and row, so `I327` is Scheme I, item 327.

## 8. Source review

```mermaid
stateDiagram-v2
    [*] --> Staged: Editor or import adds a version
    Staged --> Published: Reviewer approves
    Published --> Withdrawn: Reviewer withdraws
    Published --> Expired: Review date passes
    Withdrawn --> Staged: Corrected version added
    Expired --> Staged: Rechecked version added
```

`Expired` is worked out from the check date and is not a stored state. Laboratory evidence lasts 30 days and all other evidence lasts 90 days.

- A new version of a published source waits as a draft while the current version stays live.
- Editors stage changes. Reviewers publish, withdraw and close reports.
- With account checks on, a person cannot approve their own draft.
- Each decision needs a reason and is written to the audit log.
- Product lists and guides change only through a checked data release, not through the console.

Local first-time setup publishes the bundled data automatically. A hosted database starts with everything staged.

## 9. API reference

The browser calls `/api/...`. The web proxy forwards approved paths to `/v1/...` on the API.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /v1/coverage` | Public | Live product and guide counts |
| `GET /v1/standards` | Public | Search or browse. Accepts `q`, `language`, `scheme`, `category`, `limit` and `offset`. |
| `POST /v1/ask` | Public | Answer a question |
| `GET /v1/plan` | Public | Certification steps. Accepts `listing`, `version`, `origin` and `language`. |
| `GET /v1/related` | Public | Related listings. Accepts `listing`, `version` and `language`. |
| `GET /v1/categories` | Public | Product groups with counts. Accepts `language`. |
| `GET /v1/changes` | Public | Upcoming and ended orders. Accepts `language`. |
| `GET /v1/labs/search` | Public | Laboratories for an IS number. Accepts `q`, `state`, `edition`, `limit` and `offset`. |
| `GET /v1/labs` | Public | Laboratory leads. Needs `edition`, `tests` and `city`. |
| `POST /v1/feedback` | Public | Report an answer |
| `POST /v1/private/start`, `/finish` | Public | Create or use a passkey |
| `GET`, `POST /v1/private/cases` | Account | List or save cases |
| `POST /v1/private/cases/remove`, `/logout`, `/close` | Account | Delete a case, sign out or delete the account |
| `GET /v1/admin` | Editor or reviewer | Sources, reports, audit log and usage counts |
| `POST /v1/admin/sources/:id` | Depends on action | Stage, publish or withdraw |
| `POST /v1/admin/feedback/:id/resolve` | Reviewer | Close a report |
| `GET /health/live`, `/health/ready`, `/metrics` | Internal | Process health, database health and metrics |

"Public" routes still require an invitation in the hosted setup.

Example request to `POST /api/ask`:

```json
{ "text": "bike helmet", "language": "en", "context": {} }
```

Shortened response:

```json
{
  "status": "answered",
  "intent": "standard",
  "title": "Helmet for motorcycle and scooter riders",
  "blocks": [
    {
      "heading": "Listed reference",
      "text": "The Scheme I entry for “Helmet for motorcycle and scooter riders” points to IS 4151:2015.",
      "sources": [{ "id": "productsI", "locator": "Item 327", "version": 2 }]
    }
  ],
  "context": { "listing": { "id": "I327", "version": 2 } }
}
```

Send the returned `context` with the next question to continue the conversation. Unknown fields are rejected.

| Code | Meaning |
| --- | --- |
| 400, 413, 415 | Invalid input, too large or wrong content type |
| 401, 403 | Sign-in needed, or access denied |
| 404, 409 | Not found, or changed since it was read |
| 429, 503 | Limit reached, or service busy or unavailable. Retry later. |

## 10. Accounts and sessions

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web proxy
    participant A as API
    participant D as Database
    U->>W: Create or use a passkey
    W->>A: private/start
    A->>D: Save a challenge for 3 minutes
    A-->>U: Passkey options
    U->>U: Approve on the device
    U->>W: Signed response
    W->>A: private/finish
    A->>D: Use up the challenge
    A->>A: Verify origin and signature
    A->>D: Save a hash of the session token
    A-->>W: Session token
    W-->>U: HttpOnly cookie for 30 minutes
```

Accounts have no name or email address. Each account has one passkey, up to 50 saved cases and no recovery option. Deleting an account also deletes its cases and sessions.

## 11. Security and privacy

| Area | Control |
| --- | --- |
| Input | Strict Zod schemas, 8 KB body limit and parameterised SQL |
| Proxy | Fixed route list and origin checks on account changes |
| Browser | Content Security Policy with a new nonce per page, and no framing |
| Prompt injection | Known patterns are refused, and generated text must match an approved sentence |
| Database | The hosted API uses a restricted role that cannot edit evidence or erase the audit log |
| Privacy | Questions are not stored. Emails, links and most numbers are removed before model calls, but this filter is not perfect. |
| Complaint drafts, chat history | Kept in page memory only |
| Listen | Uses voices installed on the device only |
| Retention | The prune job removes interactions after 30 days unless a report is open |

Hosted limits per invitation each minute are 180 general requests, 30 questions, 40 admin, 30 private and 20 feedback. They are shared by all API copies. Local development uses simpler in-memory limits.

## 12. Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `API_PORT` | `4000` | API port |
| `AI_URL` | `http://127.0.0.1:8000` | Private AI service |
| `DATABASE_URL` | Not set | PostgreSQL address. PGlite is used without it. |
| `BIS_ORIGIN` | `http://localhost:3000` locally | Exact site address. Must be HTTPS in production. |
| `EDITOR_KEY`, `REVIEWER_KEY` | Created by setup | Separate role keys, at least 32 characters |
| `EDITOR_ACCOUNT`, `REVIEWER_ACCOUNT` | Not set | Passkey accounts tied to each role |
| `RATE_KEY` | Not set | Required in production for shared limits |
| `DB_POOL_SIZE` | `10` | Database connections per API copy |
| `MAX_INFLIGHT` | `64` | Active requests per API copy |
| `ENABLE_FIXTURES` | `false`, or `true` in `.env.example` | Fictional laboratory demo. Not allowed in production. |
| `BIS_E5_DIR`, `BIS_QWEN_DIR` | `.local/e5`, `.local/qwen` | Model folders |

`DATABASE_URL`, `EDITOR_KEY`, `REVIEWER_KEY` and `RATE_KEY` can be read from a file by adding `_FILE` to the name.

## 13. Deployment

```mermaid
flowchart LR
    U["Invited browser"] -->|HTTPS| N["nginx<br/>TLS and invitations"]
    N --> W["Web"]
    W --> A["API<br/>one or more copies"]
    A --> D[("PostgreSQL")]
    A --> M["AI service"]
    J["One-time setup job<br/>migrate, seed, set role"] --> D
```

Only nginx opens a port, bound to the local machine by default. Follow the [Phase 4 runbook](phase-4.md) for secrets, operator setup, monitoring, backups and rollback. Local checks covered the Compose configuration only. Confirm that the Linux container rehearsal passed in GitHub Actions for the exact revision before you deploy it.

## 14. Testing

Results from the local Windows run on 27 December 2026:

| Check | Command | Result |
| --- | --- | --- |
| API and database | `npm test -w @bis/api` | 46 passed |
| AI service | `node scripts/ai.mjs test` | 16 passed |
| Browser | `npm run test:e2e` | 20 passed |
| Product names | Part of the API tests | All 712 products are found by their own English and Hindi names |
| Search quality | `npm run eval:search` | 141 of 141 expected products ranked first, 30 of 30 unsupported queries returned nothing |
| Gateway | `npm run test:gateway` | Passed |
| Recovery | `npm run test:recovery` | Passed |
| Mixed load, 20 users | `npm run test:pilot` | 100 requests, no failures, 95% within 273 ms when warm |

The search questions were written and tuned by the project team, so this score does not predict accuracy for new users. The intent model scored 19 of 24 in Phase 1, below the 85% target. The load test ran on one computer.

CI is defined in `.github/workflows/checks.yml` and adds native PostgreSQL and the Linux container rehearsal.

## 15. Changing the system

| Change | Start here | Also do |
| --- | --- | --- |
| Add a product | `apps/api/data/labels.json` | Build a new release with `sources:check`, then get it reviewed |
| Add a guide | `apps/api/data/guides.json` | Build a new index with `sources:guides`, then check both languages |
| Add a spelling or synonym | `apps/api/src/language.ts` | Add matching and misleading test questions |
| Add planner steps | `apps/api/src/plan.ts` | Publish the guide first |
| Change the database | A new file in `apps/api/migrations` | Never edit a released migration. Update role grants in `runtime.ts`. |
| Add an API route | `apps/api/src/app.ts` | Add it to the web proxy's route list |
| Update laboratories | `sources:labs`, then `--export` with the next version | Get the `limsScope` version reviewed. The toy shortlist is separate, in `directory.ts`. |
| Update order changes | `apps/api/data/changes.json` | Run `sources:check`, raise the version and get it reviewed |

The full data refresh steps are in [Phase 2](phase-2.md). Run `npm run check`, `npm run build` and `npm run test:e2e` before merging.

## 16. Known gaps

- No standards text, live licence lookup or live laboratory data.
- Laboratory data covers listed products only and is a dated copy.
- BIS removed the machinery regulation from Scheme X on 16 January 2026 (S.O. 239(E)), so only its switchgear products are listed.
- No voice input, because browser speech services can send audio to third parties.
- No account recovery or second passkey.
- Independent accuracy, language, accessibility and security reviews have not been done.
- Tests that use bundled evidence will start to fail after its review dates pass. The first date is 25 January 2027.
