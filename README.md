# BIS Connect AI

An independent bilingual assistant for the SIH26107 problem statement. This Phase 3 build helps users identify candidate Indian Standards, see the provenance of a response and reach the appropriate official service. It cannot grant a licence, authenticate a mark or determine legal compliance.

See the [developer notebook](.agent/README.md) for the plan, coding strategy, measured results and a file-by-file change record. Run `npm.cmd run changes -- --phase3` for the Phase 3 change list. Use `npm.cmd run changes` to find subsequent edits.

## Phase 3 preview

On this configured machine run `npm.cmd run preview:phase3` with ports 3000, 4000 and 8000 available. It uses a dedicated local PGlite directory and refuses hosted database configuration. The regular development command keeps the earlier cases and source decisions. There, the new version of an existing product list stays staged until the reviewer approves it. Do not start both modes at once.

Try **Two factories, one licence?**, **CRS sample and CRS test report**, **दो कारखाने, एक लाइसेंस?** or search for **IS १६२४०:२०२३**. Support varies by product and script. English and Hindi are the two answer languages.

## Start locally

Use Node 22.15 or newer in the Node 22 line, npm 10 or newer and Python 3.12. Development uses a local database. The full CPU path uses two pinned public models, Python 3.12 and x64 Windows or Linux. Skip the models command for keyword search and extractive responses. See [Phase 2 operations](docs/phase-2.md) for deployment, data refresh and account setup. In the repository root run

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run models:full
npm.cmd run dev
```

Use npm instead of npm.cmd on Linux or macOS. Setup creates .venv, installs pinned Python dependencies, compiles shared contracts and creates .env with two random local review keys if the file does not already exist. Keep that file private. The existing workstation is already set up. For subsequent runs use only the last command. Stop with Ctrl+C. Restart after changing the server, model or shared contracts. Next.js refreshes frontend edits.

| Service | Local address |
| --- | --- |
| App | http://localhost:3000 |
| Review console | http://localhost:3000/review |
| API readiness | http://127.0.0.1:4000/health/ready |
| AI health | http://127.0.0.1:8000/health |

The API opens local PGlite and applies migrations on startup. Keep a single running owner for the local data directory. For a machine with OneDrive, do not open the same active database on two machines or rely on file sync for a transactional backup. Use a separate hosted database for team use.

## Walkthrough

1. Select **Wooden toy safety**. Confirm **Non-electric toy**. Compare the 2019 and 2025 references. Select **Battery-powered toy** and check the new primary candidate.
2. Search for **IS 9873 (Part 1):2019** under Standards. Repeat with Hindi numerals. The pilot has 251 product-to-standard mappings from BIS, 24 bilingual service guides plus five earlier navigation entries. A standard can appear for more than one product.
3. Ask about a **USB power bank**. Compare the Scheme II list with the dated FAQ. Inspect the limitations before opening the registration service.
4. Switch to Hindi, open the gold HUID guide and use the official verification channel. Do not paste a real number or personal information.
5. Under **Testing labs**, change the edition, required tests and city. Look for the listed OSL codes. Confirm current recognition and exclusions directly in LIMS. Fictional examples live in a separate development-only panel.
6. Report a stale answer. Open **Source review** with the locally generated REVIEWER_KEY. Review an issue or withdraw an entry, then repeat the question in a fresh session. Stage a reviewed revision with EDITOR_KEY, sign out and publish with the reviewer key. Actions are audited. Production additionally requires a verified session bound to the operator's assigned account.

7. Ask **Bike helmet** and choose **Is certification compulsory?** to inspect the order. Try **helmet** to see the clarification. Search **மடிக்கணினி** under Standards.
8. Use **My cases** on localhost to create a passkey. Open a product answer to export a preparation sheet or explicitly save a variant. The complaint draft stays in the browser.

## Development checks

Run the following with ports 3000, 4000 and 8000 free. E2E tests use a built web app, a separate in-memory database and local Chrome. CI uses Playwright Chromium.

```powershell
npm.cmd run check
npm.cmd run eval:search
npm.cmd run test:recovery
npm.cmd run build
npm.cmd run test:e2e
.\.venv\Scripts\python.exe services/ai/evaluate.py
```

The check command runs TypeScript checks, ESLint, API integration tests and Python tests. The Python evaluation measures intent routing. The search command compares keyword, dense and hybrid search and checks two generated answers. [Phase 3 verification](.agent/04-validation.md) and [the original validation notes](docs/validation.md) describe its limits and the field pilot. [Architecture](docs/architecture.md) covers routes, data flows, roles and security.

## Deployment rehearsal

The stack uses Next.js, React, Tailwind, strict TypeScript, Express, FastAPI, scikit-learn and PostgreSQL with pgvector. Libraries and fonts are installed locally. There is no third-party AI request in the default path.

For Docker Compose, use a separate private environment file with POSTGRES_PASSWORD (URL-safe), EDITOR_KEY and REVIEWER_KEY (different random secrets of at least 32 characters) and BIS_ORIGIN (canonical HTTPS origin without trailing slash). Bind separate accounts as explained in [Phase 2 operations](docs/phase-2.md). Supply fresh staging values, never the OneDrive development credentials. With Docker running, use

```powershell
docker compose --env-file .env.staging up --build -d
docker compose --env-file .env.staging ps
docker compose --env-file .env.staging down
```

Compose creates a persistent database volume and runs a migration and seed job before starting the API. Production-mode seed records are staged until a reviewer approves them. The fictional lab directory cannot be enabled in production. The web port is bound to loopback. Database, API and AI ports are private to the Compose network.

For managed PostgreSQL, provision pgvector, configure DATABASE_URL with verified TLS, run the compiled apps/api/dist/manage.js migrate and seed commands in separate deployment jobs using the owner role, and run the application with a restricted role. The prune command deletes interactions older than 30 days except those with unresolved feedback. Review retention obligations before scheduling it. CI includes a PostgreSQL service and image builds. The local checks do not establish that a Docker host has run them.

## Public release blockers

The current build is a working private pilot. Resolve data permissions and obtain domain sign-off. Broaden independently labelled queries, review the expiry windows, expand and revalidate the LIMS shortlist, verify operator identity and rehearse passkey recovery, use least-privilege database roles and trusted edge controls, and validate backups, performance and incident procedures. Keep public deployment disabled until this review is complete.
