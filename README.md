  # BIS Connect AI

A bilingual assistant that helps people find Indian Standards and use Bureau of Indian Standards (BIS) services. Every answer links to an official source.

Built for Smart India Hackathon 2026, problem statement [SIH26107](https://sih.gov.in/sih2026PS): *AI-powered Intelligent Assistant for Indian Standards and BIS Services for Industries and Consumers*.

> **Independent pilot.** This is not a BIS product. It cannot grant a licence, verify a mark or decide legal compliance. Public release is on hold until the [release review](docs/release-review.md) is complete.

**Contents** · [Features](#features) · [Architecture](#architecture) · [Project flowchart](#project-flowchart) · [Quick start](#quick-start) · [Try it](#try-it) · [Commands](#commands) · [Project structure](#project-structure) · [Documentation](#documentation) · [Limits](#limits)

## Features

| Who it helps | What they can do |
| --- | --- |
| Manufacturers, MSMEs and startups | Describe a product and find candidate standards. Get a certification checklist for Schemes I, II, IV and X or foreign manufacture. Find laboratories by product, state and edition. See which orders are upcoming or ended. |
| Consumers | Learn how to check a gold HUID, a CM/L licence or an R-number. Draft a complaint that stays on their device. |
| Students and teachers | Find BIS training and Standards Clubs. |
| Everyone | Ask in English or Hindi, browse by scheme or product group, listen to an answer or copy it with its sources. |
| Returning users | Save products to a private account protected by a passkey. |
| Editors and reviewers | Stage, approve and withdraw sources, handle reports and see which topics lack evidence. |

The collection holds:

- **712 product mappings**: 636 in Scheme I, 66 in Scheme II, 2 in Scheme IV and 8 in Scheme X
- **47 bilingual service guides**
- **349 laboratories** with 8,157 scope entries for 651 standards, read from the public BIS LIMS search
- **83 order changes**: 30 enforcement dates and 53 ended orders

## Architecture

```mermaid
flowchart LR
    U["User's browser"] --> W["Web app<br/>Next.js, port 3000"]
    W -->|"approved routes only"| A["API<br/>Express, port 4000"]
    A --> D[("PostgreSQL + pgvector<br/>PGlite on a local machine")]
    A -->|"scrubbed text"| M["AI service<br/>FastAPI, port 8000"]
    M --> C["Intent classifier<br/>TF-IDF + logistic regression"]
    M --> E["Multilingual E5<br/>search vectors"]
    M --> Q["Qwen2.5 0.5B<br/>picks an approved sentence"]
    U -.->|"source links"| B["Official BIS websites"]
```

The API makes every decision. The AI service has no database access, and all its models run locally, so questions are not sent to an outside AI provider.

## Project flowchart

How one question becomes an answer:

```mermaid
flowchart TD
    A["User asks a question<br/>in English or Hindi"] --> B["Check the input and<br/>normalise digits and script"]
    B --> C{"What is it about?"}
    C -->|"known words"| D["Rules choose the topic"]
    C -->|"unclear"| E["Local classifier<br/>suggests the topic"]
    D --> F{"Asks for clause text or<br/>tries to override the rules?"}
    E --> F
    F -->|Yes| G["Limited answer with a link<br/>to the official document"]
    F -->|No| H{"Which evidence fits?"}
    H -->|"IS number"| I["Exact match on number,<br/>part and edition"]
    H -->|"product"| J["Keyword + vector search"]
    H -->|"BIS process"| K["Reviewed service guide"]
    H -->|"lab, hallmark, complaint"| L["Guidance and<br/>official service link"]
    I --> M{"One clear match?"}
    J --> M
    M -->|No| N["Ask the user to choose, or<br/>say that nothing matched"]
    M -->|Yes| O["Qwen picks one of three<br/>approved sentences"]
    G --> P{"Are all sources still<br/>published and in date?"}
    K --> P
    L --> P
    N --> P
    O --> P
    P -->|Yes| Q["Show the answer with sources"]
    P -->|No| R["Remove the content and<br/>ask the user to search again"]
```

If the AI service is off, the app still works with keyword search and stored wording.

## Quick start

**You need** Node 22.15 or newer in the 22 line, npm 10 or newer, and Python 3.12. The AI models need 64-bit Windows or Linux.

```powershell
git clone https://github.com/VishnuKant0925/BIS-CONNECT-AI-SIH2026.git
cd BIS-CONNECT-AI-SIH2026
npm.cmd ci
npm.cmd run setup
npm.cmd run models:full
npm.cmd run preview
```

Open <http://localhost:3000>. Use `localhost` rather than `127.0.0.1`, because passkeys depend on it. Press Ctrl+C to stop.

- On Linux or macOS, type `npm` instead of `npm.cmd`.
- `models:full` downloads about 630 MB. Skip it to use keyword search only.
- `setup` creates `.env` with random local review keys. Never commit or share that file.
- No cloud account or API key is needed.

| Service | Address |
| --- | --- |
| App | <http://localhost:3000> |
| Review console | <http://localhost:3000/review> |
| API readiness | <http://127.0.0.1:4000/health/ready> |
| AI health | <http://127.0.0.1:8000/health> |

`preview` and `dev` use separate local databases. Do not run them together. An older `dev` database may need a reviewer to publish the newest product list first.

## Try it

1. Ask **Bike helmet**, then choose **Is certification compulsory?** The first answer stays above the second.
2. Open **Related standards**, then **Plan certification**. Switch the place of manufacture and download the plan.
3. Ask **दो कारखाने, एक लाइसेंस?** in Hindi and open the cited source.
4. Under **Standards**, search **IS १६२४०:२०२३** or **लैपटॉप**, or browse by scheme and product group. Open **Upcoming and ended orders**.
5. Ask **helmet** to see the assistant request more detail.
6. Under **Testing labs**, search **pressure cooker** and filter by state. You can also ask **Industrial safety helmet testing lab in Haryana**.
7. Use **My cases** to create a passkey and save a product.
8. Report an answer, then open **Source review** with the `REVIEWER_KEY` from your `.env`.

Do not enter real HUIDs, licence numbers, receipts or personal details.

## Commands

Prefix each with `npm.cmd run` on Windows or `npm run` elsewhere.

| Command | Purpose |
| --- | --- |
| `preview` | Start everything with the preview database |
| `dev` | Start everything with the development database |
| `check` | Type checks, lint, API tests and Python tests |
| `build` | Production build |
| `test:e2e` | Browser tests. Run `build` first. |
| `test:gateway` | Invitation, role and session checks. Run `build` first. |
| `eval:search` | Search quality on the project's own test questions |
| `test:recovery` | Backup and restore rehearsal |
| `test:pilot` | 40-second mixed load test |
| `sources:check`, `sources:guides` | Compare stored evidence with the live BIS pages |
| `sources:labs` | Collect laboratory scope from LIMS. Slow, and safe to stop and resume. |
| `reviews:due` | List sources close to expiry. Stop the app first. |

Browser tests need ports 3000, 4000 and 8000 free.

## Project structure

```text
apps/
  web/              Next.js interface, review console and API proxy
  api/
    src/            Search, answers, evidence checks, accounts and review
    data/           Product labels, guides, search vectors, laboratories and order changes
    migrations/     Numbered database changes
    test/           API and database tests
packages/contracts/ Shared request rules and types
services/ai/        Intent classifier, encoder, generator and source checkers
scripts/            Setup, start, evaluation, load and recovery tools
tests/              Browser tests and search questions
deploy/             TLS gateway configuration and Linux rehearsal
docs/               Technical and operating documents
```

## Documentation

| Document | Read it for |
| --- | --- |
| [Technical documentation](docs/technical-documentation.md) | Design, data model, API, security, configuration and testing |
| [Architecture notes](docs/architecture.md) | Trust boundaries and component responsibilities |
| [Phase 5](docs/phase-5.md) | Latest features and the match with SIH26107 |
| [Phase 4](docs/phase-4.md) | Private deployment and operations |
| [Phase 2](docs/phase-2.md) | Data refresh, retrieval and accounts |
| [Phase 1](docs/phase-1.md) and [validation](docs/validation.md) | Original scope, model baseline and field study plan |
| [Release review](docs/release-review.md) | Decisions needed before public access |

## Limits

- Answers cover selected products only. An empty result does not mean that no standard applies.
- Standards and clause text are not included, because the project has no permission to index them.
- Laboratory entries are a dated copy of LIMS, not a live lookup. They cover the listed products only. Confirm with the laboratory before sending a sample.
- Sources expire unless they are reviewed: 30 days after checking for laboratories and 90 days for the rest. The toy laboratory shortlist is valid through 25 January 2027 and the wider laboratory data through 26 January 2027.
- A lost passkey cannot be recovered.
- Search scores come from questions written by the project team. Independent testing is still needed.
- Public release also needs content permissions, expert review, a supervised pilot and a successful Linux deployment rehearsal.

No licence file has been added yet, so reuse terms are not defined. BIS names, listings and linked documents belong to their owners.
