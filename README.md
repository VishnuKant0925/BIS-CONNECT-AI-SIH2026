# BIS Connect AI

An independent bilingual assistant for the **SIH26107** problem statement. **BIS Connect AI** helps users identify candidate Indian Standards (IS numbers), inspect source provenance and review dates, explore certification/registration guides, browse dated testing-lab leads, and reach the appropriate official BIS service.

> **Important disclaimer:** This project is an independent private pilot. It **cannot** grant a licence, authenticate a hallmark/HUID/CM/L/R-number, reproduce copyrighted BIS standard clauses, or determine legal compliance. Always verify regulatory decisions directly with the Bureau of Indian Standards (BIS).

---

## Table of Contents

- [Features & Current Coverage](#features--current-coverage)
- [Architecture Overview](#architecture-overview)
- [Prerequisites](#prerequisites)
- [Clone & Quick Start](#clone--quick-start)
  - [Windows (PowerShell)](#windows-powershell)
  - [Linux / macOS](#linux--macos)
  - [Optional: AI Model Modes](#optional-ai-model-modes)
- [Ways to Run the Project](#ways-to-run-the-project)
  - [1. Standard Local Development (`dev`)](#1-standard-local-development-dev)
  - [2. Isolated Local Preview (`preview`)](#2-isolated-local-preview-preview)
  - [3. Individual Services](#3-individual-services)
  - [4. Local Native PostgreSQL + pgvector](#4-local-native-postgresql--pgvector)
  - [5. Docker Compose Deployment (Linux x64)](#5-docker-compose-deployment-linux-x64)
- [Local Service Addresses](#local-service-addresses)
- [Complete User Guide](#complete-user-guide)
  - [Assistant & Bilingual Q&A](#assistant--bilingual-qa)
  - [Standards Catalogue](#standards-catalogue)
  - [Testing Labs](#testing-labs)
  - [Consumer Help & Local Complaint Draft](#consumer-help--local-complaint-draft)
  - [My Cases (Passkey Saved Variants)](#my-cases-passkey-saved-variants)
  - [Coverage & Limits](#coverage--limits)
  - [Source Review Console (`/review`)](#source-review-console-review)
- [Guided Walkthrough](#guided-walkthrough)
- [Configuration & Environment Variables](#configuration--environment-variables)
- [All NPM Scripts](#all-npm-scripts)
- [Development Checks & Evaluation](#development-checks--evaluation)
- [Repository Structure](#repository-structure)
- [Troubleshooting](#troubleshooting)
- [Public Release Blockers & Docs](#public-release-blockers--docs)

---

## Features & Current Coverage

- **251 product-to-standard mappings** from BIS compulsory certification tables (**200 Scheme I**, **51 Scheme II**, release `v2`), plus **5 legacy navigation entries**.
- **24 bilingual service guides** (15 Product Certification FAQ, 4 CRS Registration, 3 Hallmarking FAQ, 2 FMCS).
- **Exact IS number parsing** with support for Indic numeral sets (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam), localized `IS` prefixes, parts, sections, and editions — exact lookups never fall back to semantic guesses.
- **Hybrid multilingual search** combining PostgreSQL GIN term overlap, `pgvector` HNSW cosine similarity (`Xenova/multilingual-e5-small`), Reciprocal Rank Fusion (RRF), and conflict rejection against misleading near-matches.
- **Constrained local RAG** using `Qwen2.5-0.5B-Instruct` (`Q4_K_M`) with a GBNF grammar so generated sentences can only select verbatim from pre-verified, source-linked claims (falls back cleanly to extractive sentences when unavailable).
- **Date-aware order & transition summaries** (toys transition circular, domestic pressure cooker QCO + amendment, two-wheeler rider helmet QCO).
- **Post-generation evidence verification** rechecks publication state, expiry windows (30 days for LIMS shortlist, 90 days for all other sources), versions, URLs, and locators under `FOR SHARE` row locks before responding.
- **Passkey-protected saved cases** (`My cases`) via WebAuthn with optional variant saving (up to 50 records) and preparation-sheet downloads.
- **Editor / Reviewer workflow** (`/review`) with separate role keys, version checks, withdrawal suppression, feedback resolution, audit trail, and production passkey account bindings.
- **Zero third-party AI requests** in the default path; raw user questions are never persisted to the database.

---

## Architecture Overview

```text
Browser
  │
  ▼ (production Compose: TLS + Basic Auth via deploy/nginx.conf)
apps/web   (Next.js 16 + React 19 + Tailwind v4, CSP nonce in proxy.ts)
  │  └─ /api/[...path] same-origin allowlist proxy (8 KB cap, cookie <-> X-Case-Token)
  ▼
apps/api   (Express 5 + strict TypeScript + Zod 4 + Helmet + Pino)
  ├── PostgreSQL + pgvector  (local dev: embedded PGlite; prod: PG 17 + pgvector)
  └── services/ai            (private FastAPI + scikit-learn + ONNX E5 + llama.cpp Qwen)
```

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16, React 19, Tailwind CSS v4, local `@fontsource-variable` fonts, `@simplewebauthn/browser` |
| Backend | Express 5, TypeScript (strict), Zod 4, `pg`, `@electric-sql/pglite` + `pgvector`, `@simplewebauthn/server` |
| Shared contracts | `@bis/contracts` (`packages/contracts`) |
| AI service | Python 3.12, FastAPI, Uvicorn, scikit-learn (TF-IDF + LogisticRegression + TruncatedSVD), ONNX Runtime (`multilingual-e5-small`), `llama-cpp-python` (`Qwen2.5-0.5B-Instruct-GGUF`) |
| Deployment | Docker Compose v2, `pgvector/pgvector:pg17`, `nginx-unprivileged` |

---

## Prerequisites

| Tool | Required version | Notes |
| --- | --- | --- |
| **Git** | Any modern version | To clone the repository |
| **Node.js** | `>=22.15.0` (Node 22 line) | Pinned in `.nvmrc` (`22.15.0`) |
| **npm** | `>=10` | Bundled with Node 22 |
| **Python** | `3.12` (with `venv`) | Required for the AI service & source checks |
| **Disk space** | ~1 GB+ free | ~630 MB for both pinned AI models plus dependencies |
| **Docker & Compose v2** | Optional | Only needed for Linux x64 deployment / rehearsal |
| **PostgreSQL 17 + `pgvector`** | Optional | Only needed for hosted/external DB; local dev uses embedded PGlite automatically |

> **Platform note for full local AI:** `npm run models:full` requires **Windows or Linux x64** and **Python 3.12** (uses pinned `llama-cpp-python` assets). On macOS or ARM machines, use `npm run models` for E5 semantic search or skip model downloads for keyword + extractive mode.

---

## Clone & Quick Start

Clone the repository and move into the project folder:

```sh
git clone https://github.com/VishnuKant0925/BIS-CONNECT-AI-SIH2026.git
cd BIS-CONNECT-AI-SIH2026
```

### Windows (PowerShell)

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run models:full
npm.cmd run dev
```

### Linux / macOS

```sh
npm ci
npm run setup
npm run models:full   # Linux x64 only; on macOS use `npm run models` or skip
npm run dev
```

#### What each setup command does

1. **`npm ci`**: Installs exact locked Node workspace dependencies (`apps/web`, `apps/api`, `packages/contracts`).
2. **`npm run setup`** ([scripts/setup.mjs](scripts/setup.mjs)):
   - Creates `.env` from `.env.example` (if missing) and generates two random 64-character hex keys: `EDITOR_KEY` and `REVIEWER_KEY`. **Keep `.env` private and never commit it.**
   - Creates `.venv` and installs pinned Python packages from `services/ai/requirements.txt`.
   - Compiles shared TypeScript contracts (`@bis/contracts`).
3. **`npm run models:full`** ([scripts/models.mjs](scripts/models.mjs)):
   - Installs the pinned `llama-cpp-python` CPU package from `services/ai/requirements-llm.txt`.
   - Downloads and SHA-256-verifies both public models into `.local/e5/` and `.local/qwen/` (~630 MB total). Startup never downloads models from the internet.
4. **`npm run dev`** ([scripts/dev.mjs](scripts/dev.mjs)):
   - Builds `@bis/contracts`, starts **FastAPI** (`8000`), **Express API** (`4000`, waits for `/health/ready`), and **Next.js** (`3000`).
   - Automatically opens embedded PGlite, applies SQL migrations `001`–`005`, and seeds the pilot catalogue.

> On subsequent runs, you only need `npm.cmd run dev` (Windows) or `npm run dev` (Linux/macOS). Press **Ctrl+C** to stop all three services. Restart after editing server, AI, or shared contract files; Next.js hot-reloads frontend edits.

### Optional: AI Model Modes

| Command | What is installed | Search & Answer Mode |
| --- | --- | --- |
| `npm run models:full` | E5 encoder + `llama-cpp-python` + Qwen2.5 0.5B (~630 MB) | Exact + hybrid (keyword + semantic) search, **Qwen constrained generation** |
| `npm run models` | E5 encoder only (`Xenova/multilingual-e5-small`, ~135 MB) | Exact + hybrid search, **extractive** index answers |
| *(skip model download)* | scikit-learn intent classifier only | Exact ID + **keyword** search, **extractive** index answers |

Check active model flags anytime at `http://127.0.0.1:8000/health` (`"dense": true/false`, `"generation": true/false`).

> **Note:** You do **not** need to train any model. The lightweight intent classifier (`services/ai/main.py`) fits automatically at startup on the 192 original examples in `services/ai/examples.json`. E5 and Qwen are pre-trained models verified locally by SHA-256.

---

## Ways to Run the Project

### 1. Standard Local Development (`dev`)

```powershell
npm.cmd run dev     # Linux/macOS: npm run dev
```

- Uses embedded PGlite at `.local/development`.
- Preserves your previous saved cases, feedback, and review decisions.
- Newly updated product releases remain **staged** until approved by a reviewer at `/review`.
- Includes the fictional testing-lab demo panel when `ENABLE_FIXTURES=true`.

### 2. Isolated Local Preview (`preview`)

```powershell
npm.cmd run preview # Linux/macOS: npm run preview
```

- Uses a dedicated embedded PGlite directory at `.local/preview-phase3`.
- Refuses to start if `DATABASE_URL` is configured (local-only safeguard).
- **Do not run `dev` and `preview` at the same time** — each embedded database directory allows only one owning process.

### 3. Individual Services

Useful when debugging a single service (run in separate terminals after `npm run setup`):

```sh
npm run dev:ai    # FastAPI inference service on http://127.0.0.1:8000
npm run dev:api   # Express API on http://127.0.0.1:4000
npm run dev:web   # Next.js dev server on http://127.0.0.1:3000
```

### 4. Local Native PostgreSQL + pgvector

Only needed if you want to test against a real PostgreSQL server instead of embedded PGlite:

1. Install **PostgreSQL 17** with the **`pgvector`** extension installed.
2. Create the database and enable the extension:
   ```sql
   CREATE DATABASE bis;
   \c bis
   CREATE EXTENSION IF NOT EXISTS vector;
   ```
3. Uncomment and set `DATABASE_URL` in `.env` (keep `NODE_ENV` unset / `development` for local non-TLS Postgres):
   ```dotenv
   DATABASE_URL=postgresql://<user>:<password>@localhost:5432/bis
   ```
4. Apply migrations and seed manually (when `DATABASE_URL` is set, the API does **not** auto-migrate or seed on startup):
   ```powershell
   npm.cmd run db:migrate
   npm.cmd run db:seed
   ```
   *(Sources seeded against an external `DATABASE_URL` start as **`staged`** — approve them in `/review` using `REVIEWER_KEY` before querying.)*
5. Run `npm.cmd run dev`.

> For **OneDrive** or synced folders: never open the same active embedded PGlite directory on two machines simultaneously, and never treat file sync as a transactional backup. Use a separate hosted PostgreSQL instance for team work.

### 5. Docker Compose Deployment (Linux x64)

The production/invited-pilot stack ([compose.yaml](compose.yaml)) runs 6 hardened, non-root, read-only containers on isolated internal networks:

- **`db`** (`pgvector/pgvector:pg17`) — internal Postgres database
- **`init`** — one-shot job that runs `migrate`, `seed`, and `provision` (creates restricted `bis_runtime` role)
- **`ai`** — FastAPI + E5 + Qwen compiled for Linux glibc (mounts `.local/e5` and `.local/qwen` read-only)
- **`api`** — Express backend (scalable via `--scale api=2`, connects only as `bis_runtime`)
- **`web`** — Next.js production server
- **`edge`** (`nginx-unprivileged`) — the **only** published port (`127.0.0.1:8443`), terminating TLS and Basic Auth invites

**Do not put production secrets in the repository `.env`.** Follow the full [Phase 4 deployment runbook](docs/phase-4.md):

1. Create a private credentials folder outside Git/synced folders:
   ```sh
   sudo mkdir -p /srv/bis-private/credentials
   sudo chmod 700 /srv/bis-private/credentials
   ```
2. Generate 5 **distinct** random secret files (`owner`, `runtime`, `editor`, `reviewer`, `rate`) using `openssl rand -hex 32`, add your TLS `fullchain.pem` and `private.key`, and create an `invites` file (`openssl passwd -6` / `htpasswd`, one login per user). Ensure container users can read their mounted files.
3. Create a non-secret `/srv/bis-private/pilot.env`:
   ```dotenv
   BIS_ORIGIN=https://localhost:8443
   BIS_PORT=8443
   BIS_SECRET_DIR=/srv/bis-private/credentials
   DB_POOL_SIZE=10
   MAX_INFLIGHT=64
   EDITOR_ACCOUNT=
   REVIEWER_ACCOUNT=
   ```
4. Validate, build, and start with 2 API replicas (always keep the same `-p bis-invited` project name to preserve the Postgres volume):
   ```sh
   docker compose -p bis-invited --env-file /srv/bis-private/pilot.env config --quiet
   docker compose -p bis-invited --env-file /srv/bis-private/pilot.env up --build -d --scale api=2
   docker compose -p bis-invited --env-file /srv/bis-private/pilot.env ps -a
   docker compose -p bis-invited --env-file /srv/bis-private/pilot.env exec -T api node apps/api/dist/monitor.js --allow-staged
   ```
5. Have two authorised operators register passkeys under **My cases → Account details**, set their distinct UUIDs as `EDITOR_ACCOUNT` and `REVIEWER_ACCOUNT`, recreate `api` (`up -d --scale api=2 api`), and approve reviewed sources in `/review`. Afterward, run `monitor.js` **without** `--allow-staged`.

To run an automated, disposable end-to-end container rehearsal (including TLS, invite enforcement, staged DB, privilege checks, and `pg_dump`/`pg_restore`) on a clean Linux x64 runner with Docker:

```sh
bash deploy/rehearse.sh
```

For managed external PostgreSQL (RDS, Cloud SQL, Supabase, Neon), do **not** set `BIS_DB_ROLE`; pass `DATABASE_URL_FILE` with `?sslmode=verify-full` and apply the least-privilege grants from [apps/api/src/runtime.ts](apps/api/src/runtime.ts). See [docs/phase-4.md](docs/phase-4.md) for details.

---

## Local Service Addresses

| Service | Local URL | Purpose |
| --- | --- | --- |
| **Web app** | http://localhost:3000 | Main assistant (use `localhost` for WebAuthn passkeys) |
| **Review console** | http://localhost:3000/review | Stage, publish, withdraw sources & resolve feedback |
| **API readiness** | http://127.0.0.1:4000/health/ready | Database schema & drain-state health probe |
| **API liveness** | http://127.0.0.1:4000/health/live | Process liveness probe |
| **Internal metrics** | http://127.0.0.1:4000/metrics | Aggregate Prometheus metrics (never exposed via `/api`) |
| **AI service health** | http://127.0.0.1:8000/health | Shows `examples`, `dense` (E5), and `generation` (Qwen) flags |

---

## Complete User Guide

### Assistant & Bilingual Q&A

- Type a product, IS number, or BIS service question in **English**, **Hindi**, **Hinglish**, or supported regional scripts.
- Click **`हिन्दी` / `English`** in the top bar to switch the UI and answer language; if a question is active, it reruns the same intent and product facts in the new language.
- Follow-up answers stay linked to the active product context (e.g., asking `"Bike helmet"` then `"Is certification compulsory?"`). Click **New question** to clear context completely.
- Every answer displays:
  - A status badge: **Guidance**, **Detail needed** (clarification required), or **Limited evidence**.
  - Retrieval provenance (exact / hybrid / keyword / semantic suggestion) and response mode (local Qwen vs direct index vs confirm match).
  - Clickable official source citations with exact **locator** and **checked date**.
  - A **Report an issue** menu (`Incorrect`, `Outdated`, `Unclear`, `Broken link`) that submits only the interaction UUID and fixed category — never your question text.
- **Privacy reminder:** Do not enter real HUIDs, licence numbers, receipts, invoices, or personal details in chat.

### Standards Catalogue

- Open **Standards** in the navigation bar to search or browse paginated records.
- Search by:
  - **Exact designation**: `IS 9873 (Part 1):2019`, `IS 302-2-7:2010`, or Indic digits like `IS १६२४०:२०२३`.
  - **Product name / multilingual terms**: `Bike helmet`, `प्रेशर कुकर`, `மடிக்கணினி`, `RO purifier`, `সিলিং ফ্যান`.
- Incompatible editions, parts, sections, or unsupported accessories (e.g., `cricket helmet`, `IS 4151:2014`, `IS/ISO 4151`) return no match instead of guessing a nearby standard.

### Testing Labs

- Open **Testing labs** to view a dated **LIMS shortlist** for **IS 9873 (Part 1)** (toy safety), filterable by edition (`2019` / `2025`), test references (`5.2`, `5.21`), and preferred location.
- Click **Copy inquiry** to copy (or download as `inquiry.txt`) a ready-made inquiry message containing the OSL code, edition, and test codes to confirm recognition and exclusions directly with the lab / LIMS.
- When `ENABLE_FIXTURES=true`, an expandable **Open fictional lab demo** lets you inspect how full vs partial test coverage ranks ahead of city preference. These rows are clearly labelled fictional and disabled in production.

### Consumer Help & Local Complaint Draft

- Open **Consumer help** for official handoffs to **BIS Care** (`Verify HUID`, `Verify CM/L licence`, `Verify R-number under CRS`) and consumer complaint guidance.
- Expand **Write a complaint on this device** to draft a complaint. The draft stays **solely in browser page memory** (never sent to the API or stored in the database) and can be exported locally as `consumer-draft.txt` or cleared.

### My Cases (Passkey Saved Variants)

- Visit **http://localhost:3000** (required for WebAuthn — `127.0.0.1` shows a prompt to switch to `localhost`).
- Open **My cases** (or the expandable panel beneath a confirmed product answer):
  - **Create passkey** / **Sign in with passkey** using your device authenticator (no email or password is collected; sessions last 30 minutes in an `HttpOnly`, `SameSite=Strict` cookie).
  - **Save private case**: save up to 50 product variants linked to exact listing IDs and release versions.
  - **Download preparation sheet**: exports a `BIS-preparation-<id>.txt` checklist with citations.
  - **Account details**: shows your pseudonymous account UUID (used when binding production operators).
  - **Delete case / Delete account**: account deletion permanently cascades to saved cases and sessions.
- **Important:** Each account currently holds one passkey with **no email recovery**. Losing access to your passkey strands saved cases.

### Coverage & Limits

- Click **Coverage & limits** in the footer to open a live modal showing published **product mappings**, **service guides**, the **next source review deadline**, privacy notes, and known limits in English or Hindi. If the API is unavailable, it shows an unavailable notice instead of stale counts.

### Source Review Console (`/review`)

Sign in with either `EDITOR_KEY` or `REVIEWER_KEY` from your local `.env` (in production, you must **also** be signed in with the matching assigned passkey account UUID):

| Role | Allowed actions |
| --- | --- |
| **Editor** (`EDITOR_KEY`) | View review queue, stage a new draft revision for non-bundle sources (`https://www.bis.gov.in` or `https://www.crsbis.in`, checked date ≤ today) |
| **Reviewer** (`REVIEWER_KEY`) | Publish staged drafts/releases (cannot self-approve own staged drafts in account-bound mode), withdraw active sources immediately, and resolve open user feedback issues |

- All decisions require a reason (5–240 characters) and write an immutable row to `audit_events`.
- Bulk product/guide sources (`productsI`, `productsII`, `guide*`) cannot be modified via ad-hoc URL edits — update them through the hash-verified release scripts (`sources:check`, `sources:guides`).
- Review windows: **30 days** for `limsToys`, **90 days** for all other sources. Expired or withdrawn sources automatically disappear from search and chat.

---

## Guided Walkthrough

1. Select **Wooden toy safety** → confirm **Non-electric toy** → compare the 2019 and 2025 references → select **Battery-powered toy** and check the new primary candidate (`IS 15644`).
2. Search **IS 9873 (Part 1):2019** under **Standards**, then repeat with Hindi numerals (`IS ९८७३ भाग १ २०१९`).
3. Ask **Two factories, one licence?**, **दो कारखाने, एक लाइसेंस?**, or **CRS sample and CRS test report** to see multi-guide provenance.
4. Ask about a **USB power bank** to compare the Scheme II list with dated MeitY FAQ 49 before opening CRS registration.
5. Switch to **हिन्दी**, open **Verify gold HUID**, and follow the official BIS Care link (never enter a real HUID).
6. Under **Testing labs**, toggle edition (`2025` / `2019`), test references, and location to inspect OSL codes.
7. Ask **Bike helmet** → click **Is certification compulsory?** to inspect the historical order, then try **helmet** to see ambiguity clarification.
8. Search **மடிக்கணினி** (Tamil for laptop) under **Standards** to test cross-script matching.
9. Use **Report an issue** under any answer, then open **`/review`** with `REVIEWER_KEY` to resolve it or withdraw a source and re-test in a fresh session.
10. Open **My cases** on `http://localhost:3000` to create a passkey, save a variant, and export a preparation sheet.

---

## Configuration & Environment Variables

### Local development (`.env`)

Created automatically by `npm run setup` from [.env.example](.env.example):

| Variable | Default / Example | Description |
| --- | --- | --- |
| `API_PORT` | `4000` | Express API listening port |
| `AI_URL` | `http://127.0.0.1:8000` | Private FastAPI inference URL (never point to a public gateway) |
| `ENABLE_FIXTURES` | `true` | Shows fictional lab demo panel in dev (must be `false` in production) |
| `DATABASE_URL` | *(omitted)* | Leave commented out for embedded PGlite; set to a `postgresql://...` URL for native Postgres |
| `EDITOR_KEY` | *(auto-generated 64-char hex)* | Local Editor bearer key for `/review` |
| `REVIEWER_KEY` | *(auto-generated 64-char hex)* | Local Reviewer bearer key for `/review` |

### Production / Compose (`pilot.env` + `BIS_SECRET_DIR`)

Production enforces strict validation in [apps/api/src/config.ts](apps/api/src/config.ts) and [apps/api/src/runtime.ts](apps/api/src/runtime.ts):

| Setting | Source | Description |
| --- | --- | --- |
| `BIS_ORIGIN` | `pilot.env` | Required canonical `https://...` origin (no trailing slash) |
| `BIS_PORT` | `pilot.env` | Host loopback port for Nginx (default `8443`) |
| `BIS_SECRET_DIR` | `pilot.env` | Absolute path to private credentials directory (outside Git/synced folders) |
| `DB_POOL_SIZE` | `pilot.env` | PostgreSQL pool size per API replica (default `10`, max `50`) |
| `MAX_INFLIGHT` | `pilot.env` | Max concurrent active API responses per process (default `64`) |
| `EDITOR_ACCOUNT` / `REVIEWER_ACCOUNT` | `pilot.env` | Paired, distinct operator passkey account UUIDs |
| `owner`, `runtime`, `editor`, `reviewer`, `rate` | `BIS_SECRET_DIR/*` | Five **distinct** 32–128 char URL-safe random secret files |
| `fullchain.pem`, `private.key`, `invites` | `BIS_SECRET_DIR/*` | TLS certificate chain, private key, and Nginx Basic Auth user file |
| `DATABASE_URL_FILE` | Managed PG only | Required `?sslmode=verify-full` (only `sslmode`, `sslrootcert`, `application_name` params allowed); mutually exclusive with `BIS_DB_ROLE` |

---

## All NPM Scripts

| Command | Description |
| --- | --- |
| `npm run setup` | Create `.env` (if missing), `.venv`, install Python deps, build `@bis/contracts` |
| `npm run models` | Download & verify E5 encoder only (~135 MB) |
| `npm run models:full` | Install `llama-cpp-python` + download E5 & Qwen2.5 0.5B (~630 MB, Win/Linux x64) |
| `npm run dev` | Run Web (`3000`), API (`4000`), and AI (`8000`) with `.local/development` |
| `npm run preview` | Run all services with isolated `.local/preview-phase3` (refuses `DATABASE_URL`) |
| `npm run dev:web` / `dev:api` / `dev:ai` | Run a single service |
| `npm run db:migrate` | Apply SQL migrations `001`–`005` |
| `npm run db:seed` | Seed products, guides, and source manifest (staged for hosted DBs) |
| `npm run build` | Build `@bis/contracts`, `@bis/api`, and `@bis/web` |
| `npm run typecheck` | Run TypeScript type checks across workspaces |
| `npm run lint` | Run ESLint with `--max-warnings 0` |
| `npm run format` | Format code with Prettier |
| `npm run test` | Run API integration tests (`node --test`) and Python unit tests |
| `npm run check` | Run `typecheck` + `lint` + `test` |
| `npm run test:e2e` | Run Playwright end-to-end Chrome workflows (auto-starts built app in isolated mode) |
| `npm run test:gateway` | Test built web proxy + restricted `bis_runtime` API + rate limits + cookies |
| `npm run eval:search` | Benchmark lexical vs dense vs hybrid retrieval + Qwen/extractive checks (writes `.local/release-evaluation.json`) |
| `npm run test:recovery` | Run in-memory snapshot backup/restore rehearsal |
| `npm run test:pilot` | Run 40-second, 20-user, 2-API mixed workload smoke test |
| `npm run test:load` | Run 15-minute, 20-user search workload test |
| `npm run sources:check` | Check BIS Scheme I & II tables for drift (use `-- --candidate <n>` to build next snapshot) |
| `npm run sources:guides` | Check official FAQ/guide anchors for drift (use `-- --candidate <n>` to build next snapshot) |
| `npm run reviews:due` | Print published sources expiring within 14 days (exit `2` if any expired) |
| `npm run changes` | Inspect repository changes against the frozen inventory |

---

## Development Checks & Evaluation

Run with ports `3000`, `4000`, `8000`, `18009`, and `18011` free (use `npm.cmd` on Windows):

```powershell
npm.cmd run check
npm.cmd run eval:search
npm.cmd run test:recovery
npm.cmd run build
npm.cmd run test:e2e
npm.cmd run test:gateway
npm.cmd run test:pilot
.\.venv\Scripts\python.exe services/ai/evaluate.py
```

- Set `TEST_DATABASE_URL` to a **disposable** PostgreSQL + `pgvector` database (never a live DB) when running `npm run check` against native Postgres.
- Add `VERBOSE=1` when running `eval:search` to inspect per-query misses.
- `test:e2e` uses local Chrome on desktop and Playwright Chromium in CI.

---

## Repository Structure

```text
BIS-CONNECT-AI-SIH2026/
├── apps/
│   ├── api/                 # Express 5 API, migrations (001–005), data manifests, tests
│   │   ├── data/            # labels.json (251), release.json, guides.json (24), guide-index.json
│   │   ├── migrations/      # Ordered SQL migrations applied under advisory lock
│   │   └── src/             # assistant, search, rag, guidance, evidence, admin, private, runtime, monitor, etc.
│   └── web/                 # Next.js 16 frontend
│       ├── app/             # page.tsx, review/page.tsx, api/[...path]/route.ts
│       ├── components/      # cases, preparation, scope, shared, tools
│       └── proxy.ts         # Per-request CSP nonce middleware
├── packages/
│   └── contracts/           # Shared Zod schemas & TypeScript types (@bis/contracts)
├── services/
│   └── ai/                  # FastAPI intent routing, ONNX E5 encoder, Qwen generator, BIS source fetchers
├── deploy/                  # nginx.conf (TLS + Basic Auth), rehearse.sh (disposable Linux stack test)
├── docs/                    # architecture.md, phase-1.md, phase-2.md, phase-4.md, release-review.md, validation.md
├── scripts/                 # setup, dev, preview, ai, models, evaluate, gateway, load, recovery, changes
├── tests/                   # Playwright specs (smoke, production) & retrieval benchmark fixtures
├── compose.yaml             # Hardened 6-service Docker Compose deployment stack
├── Dockerfile               # Multi-stage api & web production image builds
└── .env.example             # Local development environment template
```

*(`.env`, `.venv/`, `.local/`, and the private developer notebook `.agent/` stay out of Git.)*

---

## Troubleshooting

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| Port `3000`, `4000`, or `8000` already in use | Another `dev`/`preview` session or process is running | Stop the previous process (Ctrl+C) and restart; never run `dev` and `preview` simultaneously |
| PGlite lock / database corruption warning | Two processes opened `.local/development` (or synced via OneDrive) | Stop all Node processes owning that directory; keep only one running owner |
| Passkey button says open `localhost` | You opened `http://127.0.0.1:3000` | Use **http://localhost:3000** for WebAuthn passkeys |
| `/review` rejects key in `dev` | Wrong key or missing `.env` | Copy `EDITOR_KEY` or `REVIEWER_KEY` directly from `.env` |
| Hosted/Postgres search returns `0` results | First seed against external DB leaves all sources **staged** | Sign in at `/review` with your Reviewer credentials and publish the staged sources |
| Answers show `Direct from the index` instead of `Local AI` | Qwen model missing, busy, or timed out (`4.8s`) | Check `http://127.0.0.1:8000/health` for `"generation": true`; run `npm run models:full` if needed |
| `models:full` fails on macOS or ARM | Pinned `llama-cpp-python` target is Windows/Linux x64 | Run `npm run models` for E5 semantic search or skip models for keyword mode |
| `npm run check` / `manage.js` fails on `.local/pg` | Running `db:migrate` while dev server owns PGlite | Stop `npm run dev` before running standalone CLI commands against embedded PGlite |
| `Production requires ... sslmode=verify-full` | External PG URL missing TLS verification flag | Append `?sslmode=verify-full` (and optional `sslrootcert=...`) to `DATABASE_URL_FILE` |

---

## Public Release Blockers & Docs

The current build is a working **private pilot** — keep public deployment disabled until all release checks are signed off:

- Obtain BIS content/link rights permissions and independent domain + bilingual claim review (target ≥95% supported claims, 0 critical unsupported verdicts).
- Complete an independent multilingual evaluation (~600 reviewed queries + 60 safety cases) and supervised usability testing with 12 consenting participants.
- Expand and revalidate the LIMS shortlist beyond the 5 dated IS 9873 (Part 1) entries.
- Execute a real Linux CI container rehearsal (`bash deploy/rehearse.sh`), image vulnerability scans, native PostgreSQL 17 mixed load tests, backup/restore drills, alerting setup, and passkey recovery procedures.
- Record per-module approval decisions in [docs/release-review.md](docs/release-review.md).

### Further Documentation

- [Architecture & security boundaries](docs/architecture.md)
- [Phase 4 deployment & operations runbook](docs/phase-4.md)
- [Release decision record](docs/release-review.md)
- [Phase 2 data refresh, models & accounts](docs/phase-2.md)
- [Phase 1 delivery record & intent baseline](docs/phase-1.md)
- [Fieldwork & validation protocol](docs/validation.md)
