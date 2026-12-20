# LabRescue

LabRescue is a laboratory equipment downtime monitoring and repair prioritization application. It helps a small laboratory record equipment, report faults, coordinate repairs, and understand downtime using a transparent rule-based priority score.

## Features

- Responsive dashboard with equipment, repair, downtime, and maintenance metrics.
- Equipment registration, editing, search, filters, pagination, service history, and retirement.
- Fault reporting with severity, laboratory impact, reporter details, downtime start, and repair status history.
- Duplicate active-fault protection and consistent equipment/fault statuses through MongoDB transactions.
- Priority-ordered repair queue with score factors and plain-language reasons.
- Searchable and filterable equipment and fault lists.
- Date-range summary analytics, equipment status, fault priority/status charts, and downtime visualizations.
- Record-origin summaries that distinguish operational, demo, verification and legacy/unclassified data without changing old records.
- Fictional laboratory seed data and validation/error, loading, and empty states.

## Technology and architecture

- **Frontend:** React 18, Vite 6, browser Fetch API, responsive CSS.
- **Backend:** Node.js, Express 4, Mongoose 9.
- **Database:** MongoDB Atlas or local MongoDB configured through environment variables.

```text
client/
  src/app/                 # App shell and page navigation
  src/components/          # Shared UI, dialogs, badges and indicators
  src/features/dashboard/  # Dashboard and analytics pages
  src/features/equipment/  # Equipment management page
  src/features/faults/     # Fault reporting and repair queue
  src/services/            # API client and display formatting
  src/styles/              # Responsive design system
server/
  src/config/              # MongoDB connection
  src/controllers/         # HTTP handlers and input validation
  src/middleware/           # Async wrapper and centralized errors
  src/models/               # Equipment and FaultReport schemas
  src/routes/               # REST endpoints
  src/services/             # Transaction, priority and downtime rules
  src/utils/                # Search and pagination helpers
  scripts/seed.js           # Fictional demo-data upserts
  scripts/rotateAdminPassword.js # Explicit administrator password rotation
  scripts/integrationWorkflow.js # Isolated end-to-end API workflow
  tests/                    # Unit and HTTP API tests
```

The backend owns validation and business rules. Equipment is not hard-deleted; retirement preserves its fault history. Fault creation and resolution update the fault and equipment in MongoDB transactions. MongoDB must support transactions: use Atlas or run local MongoDB as a replica set (a standalone local server is not sufficient).

## Requirements and installation

- Node.js **20.19.0 or newer** and npm (Mongoose 9 requirement).
- MongoDB Atlas, or a local MongoDB replica set.

In PowerShell from the repository root:

```powershell
Copy-Item server\.env.example server\.env
npm install --prefix server
npm install --prefix client
```

Edit `server/.env` locally and set `MONGODB_URI` to your local URI or Atlas URI. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` to bootstrap the first administrator, plus `CORS_ORIGINS` for browser origins and `SESSION_TTL_HOURS` for session length. If the API is behind a reverse proxy, set `TRUST_PROXY` to the exact comma-separated proxy IP addresses or subnets; leave it empty otherwise. Wildcard proxy trust is rejected. Existing administrator credentials are not automatically changed at startup. `ADMIN_PASSWORD_NEW` is only used for the explicit password-rotation procedure below and should be injected for that one process, not stored in `.env`.

The default test suite uses mocked database models and does not connect to MongoDB. The optional end-to-end workflow requires a database named exactly `labrescue_test`, transaction support, and an explicit opt-in flag. Each run uses unique fictional identifiers in that fixed database and removes only records matching identifiers created by that run. It never drops a database or collection, performs unscoped deletions, or connects to the application database. A MongoDB test user with `readWrite` limited to `labrescue_test` is sufficient. Never point tests at the Atlas application database.

Required environment variable names:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Application MongoDB connection |
| `MONGODB_URI_TEST` | Dedicated test database; required for database integration tests |
| `LABRESCUE_RUN_INTEGRATION_TESTS` | Explicit opt-in (`1`) for the isolated end-to-end workflow |
| `PORT` | Backend port; defaults to `5000` |
| `ADMIN_USERNAME` | Initial administrator username |
| `ADMIN_PASSWORD` | Bootstrap password, needed only when creating the first administrator |
| `ADMIN_PASSWORD_NEW` | One-shot rotation input; inject only into the rotation command process |
| `SESSION_TTL_HOURS` | Session lifetime, limited to 1–24 hours |
| `CORS_ORIGINS` | Comma-separated production browser origins |
| `TRUST_PROXY` | Optional exact comma-separated trusted proxy IP addresses/subnets; wildcard values are rejected |
| `NODE_ENV` | Set to `production` outside local HTTP development |

Do not commit `server/.env` or any real credential values.

### Rotate the administrator password

The server does not rotate passwords automatically. Use an approved secret manager or secure process-environment injection to provide `ADMIN_PASSWORD_NEW` for a single command invocation, with `ADMIN_USERNAME` identifying the existing account:

```powershell
npm --prefix server run rotate-admin-password
```

The command requires a password of at least 16 characters, generates a fresh salt and scrypt hash, updates the account in a MongoDB transaction, and invalidates all sessions for that administrator. It fails if the account is missing, does not print the password, and must not be run with the application database for testing. Clear the one-shot variable from the invoking environment afterward. The command was not run during the latest verification.

### Start the application

Open two terminals in the repository root.

Terminal 1 — backend API:

```powershell
npm --prefix server run dev
```

Terminal 2 — Vite frontend:

```powershell
npm --prefix client run dev
```

Open the Vite URL shown in the frontend terminal (normally `http://localhost:5173`). The Vite development server proxies `/api` requests to `http://localhost:5000`.

To load the fictional demonstration laboratory:

```powershell
npm --prefix server run seed
```

The seed script upserts only records carrying its dedicated demo seed keys; it never deletes records. New seeded records receive `recordOrigin: demo`; existing seed-key records are not assigned an origin by a seed rerun. It contains six fictional equipment assets and three fictional fault reports. Reporter names and contacts use non-real demonstration values. Run it only against the `labrescue` demo database.

## REST API

All application endpoints are prefixed with `/api` and require an administrator session except `/api/health` and `/api/auth/csrf`/`/api/auth/login`. JSON errors use `{ "message": "..." }`. Equipment and fault list responses contain `items` and pagination metadata (`page`, `limit`, `total`, `totalPages`, `hasNextPage`, `hasPreviousPage`). List `limit` is from 1 to 100.

| Method and path | Description |
| --- | --- |
| `GET /health` | API and MongoDB connection status |
| `GET /auth/csrf` | Bootstrap a CSRF token for login |
| `POST /auth/login` | Administrator login |
| `GET /auth/me` | Restore the current authenticated session |
| `POST /auth/logout` | Invalidate the current session |
| `GET /equipment?q=&status=&labName=&category=&criticality=&page=&limit=` | Search, filter and paginate equipment |
| `POST /equipment` | Register equipment |
| `GET /equipment/:id` | Get equipment details |
| `PATCH /equipment/:id` | Edit equipment; request `{"status":"retired"}` to retire it |
| `GET /faults?q=&status=&priority=&equipmentId=&page=&limit=` | Search, filter and paginate priority-sorted reports |
| `POST /faults` | Report a fault |
| `GET /faults/:id` | Read a fault with priority explanation and history |
| `PATCH /faults/:id/status` | Advance repair status and add a history event |
| `GET /analytics/summary?from=&to=` | Equipment counts, date-window fault counts/distributions, source counts, unioned downtime and average repair time |

Example fault request:

```json
{
  "equipment": "<equipment-id>",
  "title": "Centrifuge vibration",
  "description": "Unusual vibration at high speed; taken out of service.",
  "severity": 4,
  "impact": 3,
  "reporterName": "Alex Demo",
  "reporterContact": "alex.demo@example.invalid",
  "downSince": "2026-12-19T08:30:00.000Z"
}
```

Fault status progression is `reported` → `acknowledged` → `in_progress` → `resolved` → `closed`. Resolution records `resolvedAt`, marks the report inactive, and returns non-retired equipment to `operational`. Only one active report is allowed for each equipment item; status and downtime timestamps are validated.

## Priority and downtime

The repair queue and analytics use the same backend `getPriorityDetails` function. Analytics selects fault severity and impact and populates equipment criticality before calculating its priority distribution. Both apply the same high/medium/low thresholds and rule factors. The analytics query continues to filter faults by overlap with the requested downtime interval.

Each fault receives a score out of 100:

```text
severity points     = severity / 5 × 35
criticality points  = equipment criticality / 5 × 30
impact points       = laboratory impact / 5 × 25
age points          = min(hours down / 168, 1) × 10
score               = round(sum of points)
```

Scores are **high** at 75–100, **medium** at 50–74, and **low** below 50. Open faults age until the seven-day cap; resolved faults stop accumulating age at `resolvedAt`. API responses include each factor's input, points, maximum points, and a human-readable explanation. Faults sort by score descending, then oldest downtime first.

Downtime ends at the current time for active faults and at `resolvedAt` for resolved reports. Analytics clips intervals to the requested date range and merges overlaps per equipment before summing, so simultaneous reports do not inflate an asset's downtime. Average repair duration is calculated from resolved fault durations.

## Record origins and scopes

New API-created equipment and faults are marked `operational`; new seed-created demo rows are marked `demo`. The schema also permits `verification` for explicitly designated synthetic verification fixtures. Existing database records are not backfilled: a missing origin is reported as `unclassified`. Dashboard and analytics include all origins, including unclassified legacy records; the dashboard's default analytics window is the same rolling 30 local-calendar-day interval as analytics' initial selection. Analytics returns current equipment origin counts and selected-period fault origin counts. No origin filter or migration is performed, and the known Phase 4/overlap verification records remain unchanged and unclassified until separately approved.

## Verification

```powershell
npm --prefix server test
npm --prefix server run test:integration
npm --prefix server audit
npm --prefix client test
npm --prefix client run build
npm --prefix client audit
```

The default backend suite covers schema validation, repair transactions (including simulated write failures), duplicate report prevention, authentication/bootstrap protection, mocked password rotation/session invalidation, record-origin assignment, Mongoose 9 aggregation-pipeline update options, priority bands/explanations, downtime overlap handling, date bounds, and HTTP validation. The optional integration workflow covers authentication/CSRF and protected routes, equipment registration/editing/duplicate-tag rejection, fault creation and priority, duplicate prevention, repair transitions and history, equipment status synchronization, analytics consistency, invalid requests, and logout. It requires explicit opt-in and a dedicated transaction-capable test database. The frontend suite covers local date ranges and the 30-calendar-day dashboard period.

Latest verified results (2026-12-20): backend unit tests **29/29**, frontend tests **2/2**, frontend production build passed, dependency audits reported **0 vulnerabilities**, and the isolated MongoDB integration workflow passed **9/9** in the previously reported run. Manual browser checks passed for the dashboard, analytics priorities, mobile navigation, fault-report forms and equipment forms. Chrome mobile emulation still exhibits an unexplained visual-viewport displacement during equipment-table horizontal scrolling; see Security and known limitations.

To run the integration workflow from PowerShell, set the dedicated test URI and opt-in flag in the same terminal that runs npm. The workflow reads these process environment variables directly; it does not load `server/.env`. Use a test-only MongoDB user with `readWrite` restricted to `labrescue_test`. Do not use or paste the application URI or real credentials:

```powershell
$env:MONGODB_URI_TEST = "mongodb+srv://<test-user>:<test-password>@<cluster-host>/labrescue_test?retryWrites=true&w=majority"
$env:LABRESCUE_RUN_INTEGRATION_TESTS = "1"
npm --prefix server run test:integration
Remove-Item Env:MONGODB_URI_TEST
Remove-Item Env:LABRESCUE_RUN_INTEGRATION_TESTS
```

The runner refuses to start unless the database name is exactly `labrescue_test` and the explicit opt-in is set. Its generated run IDs isolate test account, equipment, fault, and login-attempt records from existing records. No database or collection is dropped, and cleanup uses only those run-specific identifiers.

## Production deployment checklist

1. Deploy the Vite `client/dist` output as static assets and run the Node API on Node.js 20.19 or newer. The client calls the relative `/api` path; route `/api` through the production reverse proxy to the API. The Vite proxy is development-only.
2. Terminate HTTPS at the public edge and forward requests securely to the API. Set `NODE_ENV=production`, the service `PORT`, `MONGODB_URI`, `ADMIN_USERNAME`, and an exact comma-separated `CORS_ORIGINS` allowlist through the deployment platform's environment/secret manager. If the API is behind a proxy, set `TRUST_PROXY` only to the actual trusted proxy IP addresses/subnets; never trust arbitrary forwarded headers or all proxy addresses. Set `SESSION_TTL_HOURS` if the eight-hour default is not suitable. The API sets `Secure` session cookies in production.
3. Use a MongoDB replica set or compatible cluster, a least-privilege application database user, and network restrictions. Do not run the seed script or integration workflow against production.
4. For the first administrator only, inject a strong `ADMIN_PASSWORD` during initial startup. After the account exists, startup no longer needs that bootstrap password. Rotate the account password once before release by injecting `ADMIN_PASSWORD_NEW` for the one-shot `npm --prefix server run rotate-admin-password` process; this operation invalidates that administrator's sessions. Remove both bootstrap/one-shot password secrets when no longer needed, while retaining `ADMIN_USERNAME` and the production connection/configuration values.
5. Verify the production health endpoint, administrator login/logout, CSRF-protected writes, secure cookie flags, CORS behavior from the deployed frontend origin, and the dashboard before opening access to users.

The application has no deployment manifests or automated deployment pipeline. Deployment remains a manual, separately approved operation; this checklist does not authorize or perform a deployment.

## Security and known limitations

- The API requires administrator session authentication for all non-health application routes. Login is rate-limited, sessions expire, logout invalidates them, and state-changing requests require a session-bound CSRF token. Do not expose the backend publicly without HTTPS and a reviewed production origin policy.
- Sessions use HTTP-only, SameSite cookies; production sets `Secure`. Configure `CORS_ORIGINS` narrowly for the deployed UI and use HTTPS end-to-end.
- Login attempt counters are persisted and incremented atomically in MongoDB only after CSRF and required credential-field checks pass. The per-IP limit can still affect clients sharing a public IP. Forwarded client IPs are trusted only when `TRUST_PROXY` explicitly lists the proxy addresses/subnets; wildcard trust is rejected. The password rotation command is opt-in and deletes the target administrator's sessions only when explicitly invoked.
- Use fictional data only in the demo; the seed contacts use `.invalid` domains.
- Transactions require MongoDB replica-set support.
- Analytics priority/status distributions use the same scorer as the repair queue and are calculated for the selected period; active-outage bars are based on the latest fault-list view.
- Manual browser verification confirmed dashboard and analytics priority counts, mobile navigation, and equipment/fault modals at the tested desktop and mobile sizes. A horizontal visual-viewport displacement remains unresolved in Chrome mobile emulation: diagnostics showed no document-level horizontal overflow and only the equipment table wrapper had horizontal scroll. Its root cause is unconfirmed; compare on a physical mobile device before deciding whether it is an application issue or emulation behavior.
- No notification delivery, multi-lab tenancy, or predictive analytics is included.
- Do not commit `server/.env`, Atlas connection strings, private keys, credential files, or `node_modules`. `.gitignore` excludes environment files, dependency directories, private-key files and secrets directories; `.env.example` contains placeholders only.
