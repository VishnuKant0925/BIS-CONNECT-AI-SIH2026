# BIS Connect AI · Phase 4 operations

**Release state — private evaluation.** The invited deployment is a template for a controlled pilot. Production publication requires a decision by the responsible operators. Do not expose development mode, a direct Next.js port or the internal API.

## Workstation and reproducible checks

Use the Node and Python versions in the README. On Windows use `npm.cmd`. The preview command keeps an isolated local catalogue under `.local/preview-phase5`. The earlier `.local/preview-phase3` folder is left untouched. One process owns each embedded database directory. Stop the preview before browser tests.

```sh
npm ci
npm run setup
npm run models:full
npm audit --omit=dev --audit-level=high
npm run check
npm run build
npm run test:e2e
npm run test:gateway
npm run eval:search
npm run test:recovery
npm run test:pilot
```

The gateway test uses a disposable database, a synthetic session and the built Next.js app. It simulates the identity an authenticated edge would supply. Browser tests exercise a virtual WebAuthn authenticator. The 40-second pilot alternates 20 simulated users between two local API instances backed by one in-memory database and a local model service. It is a smoke test for mixed traffic. The separate `npm run test:load` runs the 15-minute search workload. Reserve ports 3000, 4000, 8000, 18009 and 18011. Never set TEST_DATABASE_URL to a live database.

Inspect `.local/release-evaluation.json` for dataset and retrieval fingerprints, model ID, release numbers, ranking and grounding checks. A release report is valid only for a successful run on the matching revision. CI stores that file and the aggregate mixed-load report, with no chat logs. The [release record](release-review.md) covers human review.

## Network and identity

```text
Invited browser → TLS and invite authentication on nginx → Next.js → Express
                                                                    ├─ PostgreSQL with pgvector
                                                                    └─ private FastAPI inference
Deployment job → PostgreSQL migrations, staged imports and role setup
```

Only nginx binds a host port, by default 127.0.0.1 on 8443. For a remote trial, use a private tunnel that preserves the canonical HTTPS host and certificate. A public DNS record or public listener needs separate approval. The Compose networks isolate the database, models and API from public ingress. Treat anyone able to run a container on a private network as a privileged operator.

Nginx authenticates each invite via Basic over HTTPS, overwrites the invite header and strips the Basic credential. The API trusts this header only under the private topology. A deployment that skips nginx or exposes the web container loses that trust boundary. A pilot invite does not grant a reviewer role. Each operator still needs a verified account, current passkey session and independent role key. Browser cookies use the secure host-only prefix in HTTPS mode. A new script nonce accompanies each app page render.

## Isolated Linux rehearsal

The CI workflow uses Linux x64, Docker Compose v2 or newer, Bash, OpenSSL, curl and Node. On a dedicated Linux runner with a local default Docker context, provision both models, then run `bash deploy/rehearse.sh`. It creates synthetic credentials in a private temporary directory, an ephemeral localhost certificate, a random Compose project and two API instances on a dedicated stack. It checks TLS and invite enforcement, hidden metrics, staged coverage and role restrictions, then dumps the test database and restores it into a second test database. It runs the monitor with the bootstrap exception and tears down the random project and volumes. Never use the script for a persistent environment. Review any failed cleanup on the disposable runner.

A green YAML parse or Compose config check does not prove a container boots. Require a green Linux rehearsal on the exact candidate revision. Review dependency advisories and scan the built images before accepting them. The base image digests are pinned. Refresh the pins in a reviewed change and repeat all checks before adopting updates.

## Private operator setup

1. Prepare a dedicated Linux x64 host, a supported Docker Engine with Compose, sufficient disk for images and model weights, private access, trusted time and a verified backup destination. Fetch the pinned model files into `.local/e5` and `.local/qwen` using the setup commands. The inference container reads them through read-only mounts.
2. Put secrets outside the repository and all synced folders. Point BIS_SECRET_DIR to an absolute directory accessible only to the deployment operator. File-backed Compose mounts preserve host permissions. Give the actual container users read access only to their mounts. Never put passwords, private keys or cookies into issue reports, Git or command arguments.
3. Use a unique cryptographically random value per secret. Use 32 random bytes represented as 64 hexadecimal characters for the five application and database values. Save one value per file, without quotes. Supply a trusted certificate for the exact hostname. Keep each invite individual and revocable.
4. Use a private environment file containing non-secret settings and paths. The example below assumes localhost and a locally trusted certificate. Omit both role UUIDs only for restricted onboarding.

```dotenv
BIS_ORIGIN=https://localhost:8443
BIS_PORT=8443
BIS_SECRET_DIR=/srv/bis-private/credentials
DB_POOL_SIZE=10
MAX_INFLIGHT=64
EDITOR_ACCOUNT=
REVIEWER_ACCOUNT=
```

| Secret filename | Reader | Contents |
| --- | --- | --- |
| owner | Database and deployment job | Superuser bootstrap credential |
| runtime | Deployment job and API | Separate bis_runtime login password |
| editor, reviewer | API | Two independent operator secrets |
| rate | API replicas | Shared random key for short-lived pseudonymous counters |
| fullchain.pem, private.key | TLS gateway | Certificate chain and matching private key |
| invites | TLS gateway | Nginx-compatible password file, one entry per invite. Use htpasswd interactively with a supported password hash. Use unique logins with 1–64 letters, digits, periods, underscores or hyphens. |

Keep the Compose project name and volume identity stable for persistent upgrades. The following example names a new private project. Confirm the volume and take a backup before updating an existing installation.

```sh
docker compose -p bis-invited --env-file /srv/bis-private/pilot.env config --quiet
docker compose -p bis-invited --env-file /srv/bis-private/pilot.env up --build -d --scale api=2
docker compose -p bis-invited --env-file /srv/bis-private/pilot.env ps -a
docker compose -p bis-invited --env-file /srv/bis-private/pilot.env exec -T api node apps/api/dist/monitor.js --allow-staged
```

Expect the init job to exit successfully. The first hosted seed stays staged. Verify an unauthenticated browser receives a challenge, then use an invite. Two authorised people register separate passkeys. Verify the account IDs from **My cases → Account details** with each person through a trusted channel. Set both operator UUIDs and recreate all API replicas using the same project and scale. Give each person only their own role key. The reviewer can then examine individual references under **Source review** and approve only the reviewed scope. Never use a development role key on the host. Recheck **Coverage & limits** in English and Hindi.

The deployment job migrates and seeds before provisioning the restricted role. Only the job and database see the owner secret. Changing the bootstrap password file alone does not rotate an existing PostgreSQL role. Coordinate password rotation in PostgreSQL with the deployment job and API restart. Rotate the rate key consistently across replicas. Revoke a leaked invite by replacing the password file and recreating the gateway. Preserve at least one verified recovery administrator outside the application.

For managed PostgreSQL use the owner connection only in a separate migration job. Configure the API with a restricted DATABASE_URL_FILE with sslmode=verify-full and the provider's trusted CA. Never set BIS_DB_ROLE for external databases. The built-in provisioning command assumes a dedicated database and role administration rights. Have the database administrator adapt the explicit grants in runtime.ts for shared clusters. The reference Compose database connects over an isolated local bridge. That arrangement assumes a single trusted host.

## Operations and alerts

| Signal | Expected response |
| --- | --- |
| /health/live | Internal process probe. A repeated failure warrants inspecting or restarting the instance. |
| /health/ready | Database and schema probe. A draining or unhealthy instance responds 503. Stop routing to unhealthy instances. |
| /metrics | Private Prometheus text with bounded route groups, status families, counts, elapsed seconds, in-flight requests and uptime. Scrape each replica on the internal network. |
| monitor.js | Run on every replica through the deployment scheduler. Exit 0 means checks passed, 1 means monitoring failed and 2 means operator intervention. Configure notifications in the infrastructure before inviting people. |
| manage.js reviews | Run daily. Review notices start 14 days before expiry. Expired evidence automatically leaves search. |
| manage.js prune | Run daily as a maintenance job after retention approval. It removes expired sessions and challenges, old request counters and interactions older than 30 days without unresolved feedback. The API role cannot delete interactions. |

A regular monitor run must omit `--allow-staged`. That flag relaxes missing coverage and account assignments for the isolated bootstrap only. API failure, missing models and expired evidence still raise alerts. A monitor cannot distinguish every unreviewed module. Compare live counts with the approved scope and check representative cases. The API can continue lexical retrieval if inference fails. Investigate diminished quality promptly.

Use aggregate rates and timings. Initial investigation thresholds are repeated health failures, more than one percent 5xx over five minutes at meaningful traffic, repeated 429 or 503 responses, or retrieval p95 above five seconds in the controlled workload. Measure p95 using timed probes or the load tests. Cumulative duration divided by requests gives a mean. Store no raw question, cookie or invite header in monitoring. Set up notification recipients, escalation hours and health-based routing in the target environment. Compose health checks alone do not provide failover or paging.

Per-invite budgets reset per minute. General requests allow 180, chat 30, admin 40, private account endpoints 30 and feedback 20. The shared SQL update is atomic. The keyed identity changes by minute and group. A sweep every five minutes removes expired counters. The gateway also bounds request size and rate by address. The default API cap is 64 active HTTP responses per process. Keep total pool capacity, including deployment and monitoring jobs, below PostgreSQL's available connections. Scaling the API does not replicate the database or inference service. Rehearse target traffic before changing the limits.

## Incident response and rollback

* For a factual incident, withdraw the affected source first, confirm suppression in search and chat, and preserve the audit trail. Record the locator and incident ID. Reissue a corrected higher version only after independent review.
* For unauthorised access, stop the gateway, revoke the affected invite and operator access, rotate credentials, invalidate affected sessions under the approved procedure, preserve redacted evidence and escalate to the assigned incident owner. Reopen only after containment and verification.
* Before an upgrade, record the image digests, environment version, schema, release IDs, active withdrawals and backup timestamp. Retain the previous compatible images. Stop writes for the cutover where schema compatibility is uncertain. Apply migrations and seed through the init job. Check the monitor, permissions, invite denial, consented sample journeys and withdrawal before resuming.
* For application rollback, isolate traffic and restore the prior compatible image set with the matching configuration. Keep migration 005 in place. Avoid reverting to a build that omits invite, identity or evidence controls. If no compatible build exists, keep access closed and ship a tested correction.
* For data loss, restore a verified backup to an isolated database, reconcile later withdrawals and deletions, verify role grants and audit history, measure actual recovery time and data loss, then switch over with approval. Never restore a rehearsal dump into a live volume or remove a persistent volume to solve a startup issue.

Implementation references include the [Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting), [Next.js CSP guide](https://nextjs.org/docs/app/guides/content-security-policy), [Compose secrets guide](https://docs.docker.com/compose/how-tos/use-secrets/), [nginx authentication reference](https://nginx.org/en/docs/http/ngx_http_auth_basic_module.html) and [PostgreSQL privileges](https://www.postgresql.org/docs/17/sql-grant.html).
