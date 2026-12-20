# LabRescue | Laboratory Equipment Maintenance & Repair Prioritization

**MERN stack · Rule-based decision support · Cloud-hosted demo**

[Live application](https://labrescue-mern.onrender.com) | [API health](https://labrescue-mern.onrender.com/api/health) | [Security review](SECURITY-REVIEW.md)

The hosted application requires administrator authentication. Credentials are not published. Render’s free instance may take 50 seconds or more to wake after inactivity.

LabRescue is a laboratory equipment downtime monitoring and repair prioritization application. It helps a small laboratory record equipment, report faults, coordinate repairs, and understand downtime using a transparent rule-based priority score.

## Problem and solution

Laboratories need a consistent way to track equipment failures, assess their impact and decide which repairs should happen first. LabRescue centralizes inventory, fault history, repair queues and downtime analytics, using an explainable weighted score rather than machine learning.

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

## Application Screenshots

### Administrator Login
![Login](docs/screenshots/login.png)

### Dashboard
![Dashboard](docs/screenshots/dashboard.png)

### Equipment Management
![Equipment Management](docs/screenshots/equipment.png)

### Fault Reporting
![Report Fault](docs/screenshots/report-fault.png)

### Repair Priority Queue
![Repair Queue](docs/screenshots/repair-queue.png)

### Analytics
![Analytics](docs/screenshots/analytics.png)

### Mobile Responsive View
<img src="docs/screenshots/mobile.png" alt="Mobile Dashboard" width="300">


## Technology and architecture

- **Frontend:** React 18, Vite 6, browser Fetch API, responsive CSS.
- **Backend:** Node.js, Express 4, Mongoose 9.
- **Database:** MongoDB Atlas or local MongoDB configured through environment variables.

```mermaid
flowchart TD
    U[Desktop or mobile browser] -->|HTTPS| R[Render web service]
    R --> E[Express API and static hosting]
    E -->|React production assets| U
    E --> A[Authentication and CSRF middleware]
    A --> S[Equipment, faults and analytics services]
    S --> M[Mongoose]
    M --> D[(MongoDB Atlas)]
```

In production, Express serves the React build and REST API from one origin.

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

The command requires a password of at least 16 characters, generates a fresh salt and scrypt hash, updates the account in a MongoDB transaction, and invalidates all sessions for that administrator. It fails if the account is missing, does not print the password, and must not be run with the application database for testing. Clear the one-shot variable from the invoking environment afterward. Administrator password rotation was completed before deployment; the old password was rejected and the new password was verified.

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

Latest reported verification (2026-12-20):

| Check | Result |
| --- | --- |
| Backend automated tests | 29/29 passed |
| Frontend automated tests | 2/2 passed |
| Isolated MongoDB integration workflow | 9/9 passed |
| Frontend production build | Passed |
| Dependency audits | 0 vulnerabilities reported |
| Live desktop and mobile checks | 9/9 passed |

The mobile equipment-table scrolling fix was verified on a physical device. Live checks covered HTTPS login, dashboard, equipment, faults, analytics, session persistence, logout and mobile data access. These results reflect the reported test runs, not a continuous security certification.

To run the integration workflow from PowerShell, set the dedicated test URI and opt-in flag in the same terminal that runs npm. The workflow reads these process environment variables directly; it does not load `server/.env`. Use a test-only MongoDB user with `readWrite` restricted to `labrescue_test`. Do not use or paste the application URI or real credentials:

```powershell
$env:MONGODB_URI_TEST = "mongodb+srv://<test-user>:<test-password>@<cluster-host>/labrescue_test?retryWrites=true&w=majority"
$env:LABRESCUE_RUN_INTEGRATION_TESTS = "1"
npm --prefix server run test:integration
Remove-Item Env:MONGODB_URI_TEST
Remove-Item Env:LABRESCUE_RUN_INTEGRATION_TESTS
```

The runner refuses to start unless the database name is exactly `labrescue_test` and the explicit opt-in is set. Its generated run IDs isolate test account, equipment, fault, and login-attempt records from existing records. No database or collection is dropped, and cleanup uses only those run-specific identifiers.

## Cloud deployment (Render)

The application was deployed on December 20, 2026 using one Node web service connected to MongoDB Atlas. The service deploys from `main` and serves both the React production build and `/api` over HTTPS.

| Setting | Value |
| --- | --- |
| Root directory | Repository root |
| Build command (reproduction) | `npm ci --prefix server && npm ci --prefix client && npm run build --prefix client` |
| Start command | `npm start --prefix server` |
| Health check path | `/api/health` |
| Hosting | Render free web service |

Use a supported Node.js version meeting the dependency requirements. Set `NODE_ENV=production`, `MONGODB_URI`, `ADMIN_USERNAME`, and `SESSION_TTL_HOURS` through Render environment variables. Render supplies `PORT`. Use only the exact deployed origin if configuring `CORS_ORIGINS`; same-origin requests do not require cross-origin access. Do not configure wildcard proxy trust. Only configure `TRUST_PROXY` after verifying the actual inbound trusted proxy addresses (outbound IP ranges are not a substitute).

Allow the service's documented outbound IP ranges in Atlas network access and use a least-privilege database account. Do not allow all internet addresses or run integration tests against the deployed application database. Bootstrap credentials are needed only for initial account creation; remove them afterward. Keep all secrets outside Git.

After deployment, verify `/api/health`, login/logout, session persistence, protected writes, cookie flags and mobile usability. The initial database connectivity issue was resolved by allowing the Render outbound ranges and redeploying. This is a portfolio demo, not an institutional production certification.

## Security and known limitations

- The API requires administrator session authentication for all non-health application routes. Login is rate-limited, sessions expire, logout invalidates them, and state-changing requests require a session-bound CSRF token. Do not expose the backend publicly without HTTPS and a reviewed production origin policy.
- Sessions use HTTP-only, SameSite cookies; production sets `Secure`. Configure `CORS_ORIGINS` narrowly for the deployed UI and use HTTPS end-to-end.
- Login attempt counters are persisted and incremented atomically in MongoDB only after CSRF and required credential-field checks pass. The per-IP limit can still affect clients sharing a public IP. Forwarded client IPs are trusted only when `TRUST_PROXY` explicitly lists the proxy addresses/subnets; wildcard trust is rejected. The password rotation command is opt-in and deletes the target administrator's sessions only when explicitly invoked.
- Use fictional data only in the demo; the seed contacts use `.invalid` domains.
- Transactions require MongoDB replica-set support.
- Analytics priority/status distributions use the same scorer as the repair queue and are calculated for the selected period; active-outage bars are based on the latest fault-list view.
- Mobile table scrolling was fixed and verified on a physical device; continued cross-browser testing is recommended.
- No notification delivery, multi-lab tenancy, or predictive analytics is included.
- Do not commit `server/.env`, Atlas connection strings, private keys, credential files, or `node_modules`. `.gitignore` excludes environment files, dependency directories, private-key files and secrets directories; `.env.example` contains placeholders only.

## AI Development Experience – Code0

### Overview

LabRescue was developed with the assistance of the **Code0 VS Code Extension by Frigga Cloud** throughout the software development lifecycle.

Code0 was used for requirement analysis, architecture planning, full-stack implementation, database integration, debugging, security improvements, testing and project finalization.

I followed a phase-based development approach, reviewing proposed plans, approving implementation stages, specifying additional requirements, manually validating application workflows and requesting fixes whenever issues were identified.

### Activity 1: Application Architecture and Project Foundation

**Objective**

Design and establish a structured, maintainable MERN stack application for laboratory equipment downtime monitoring and repair prioritization.

**How Code0 helped**

- Verified the connected LabRescue repository.
- Proposed a modular frontend and backend architecture.
- Designed MongoDB schemas, REST API endpoints and equipment repair workflows.
- Prepared a structured three-day implementation plan.
- Initialized the React frontend using Vite and the Node.js backend using Express.
- Configured MongoDB connectivity, environment variables and the API health-check endpoint.

**Independent verification**

- Reviewed and refined the proposed architecture before approving implementation.
- Specified additional requirements for equipment consistency, downtime accuracy, security and validation.
- Approved development phase by phase instead of implementing all features simultaneously.
- Reviewed the foundation test and production build results.

**Final outcome**

A structured MERN application foundation with separate client and server directories, reusable modules, database configuration and executable verification commands.

### Activity 2: Backend APIs, Repair Prioritization and Downtime Analytics

**Objective**

Implement reliable equipment management, fault reporting and intelligent repair prioritization.

**How Code0 helped**

- Developed Equipment and FaultReport Mongoose models.
- Implemented REST APIs for equipment registration, editing, searching, filtering and retirement.
- Implemented fault reporting, repair status transitions and status history.
- Used MongoDB transactions to maintain equipment and fault status consistency.
- Prevented duplicate active fault reports using a unique partial index.
- Implemented an explainable rule-based repair priority algorithm.

The priority algorithm uses four weighted factors:

| Factor | Weight |
|---|---:|
| Fault severity | 35% |
| Equipment criticality | 30% |
| Operational impact | 25% |
| Equipment downtime | 10% |

Code0 also assisted with implementing interval-merging logic to prevent overlapping fault reports from double-counting equipment downtime.

**Independent verification**

- Reviewed the priority scoring rules and their practical relevance.
- Configured MongoDB Atlas and confirmed database connectivity.
- Manually registered equipment and created fault reports.
- Verified a calculated priority score of 72/100 for a Digital Microscope.
- Tested the complete repair lifecycle from Reported to Closed.
- Confirmed automatic restoration of equipment status to Operational after resolution.
- Reviewed the integration check demonstrating that overlapping four-hour and two-hour intervals produce four unique downtime hours instead of six.

**Final outcome**

A functional backend with explainable repair prioritization, reliable equipment lifecycle management, duplicate prevention and accurate downtime analytics.

### Activity 3: Responsive React Frontend and Workflow Debugging

**Objective**

Develop a professional, responsive interface and improve the reliability of frontend workflows.

**How Code0 helped**

- Developed a responsive dashboard with sidebar navigation, summary cards and equipment status indicators.
- Implemented equipment management, fault reporting, repair queue and analytics pages.
- Created reusable React components for dialogs, status badges, priority breakdowns and API communication.
- Implemented loading states, empty states, form validation and error handling.
- Assisted with investigating inconsistent dashboard and analytics downtime totals.
- Assisted with correcting date-dependent analytics charts and separating successful fault submissions from subsequent refresh errors.

**Independent verification**

During manual browser testing, I identified the following issues:

- Dashboard downtime displayed 30.4 hours while Analytics displayed 42.6 hours.
- Analytics charts remained unchanged when selecting a date with no records.
- A successful fault submission displayed a success notification alongside an HTTP 500 error.

I reported these issues to Code0 and requested targeted stabilization, consistent date handling and regression testing.

I also manually verified equipment registration, search, fault reporting, repair status transitions, dashboard statistics and analytics date filtering.

**Final outcome**

A responsive, API-connected frontend with improved workflow handling, more consistent analytics and clearer user feedback.

### Activity 4: Dependency Security and Administrator Authentication

**Objective**

Identify and resolve security vulnerabilities before public demonstration and submission.

**How Code0 helped**

During the foundation phase, the backend dependency audit reported two critical-severity findings.

Code0 investigated the dependency chain and identified security concerns involving the MongoDB driver used by Mongoose 8.

Following my approval, Code0:

- Reviewed Node.js compatibility and the Mongoose migration guide.
- Performed a controlled upgrade from Mongoose 8 to Mongoose 9.
- Restored standard MongoDB Atlas connection-string support.
- Added database configuration regression tests.
- Documented the security findings and fixes in SECURITY-REVIEW.md.

During subsequent stabilization, Code0 also assisted with:

- Administrator authentication and session management.
- Password hashing and protected API routes.
- CSRF protection.
- Persistent login-attempt throttling.
- Malformed cookie and request handling.
- CORS and trusted-proxy configuration.
- Administrator password rotation procedures.
- Environment variable and credential protection.

**Independent verification**

- Reviewed the initial vulnerability findings.
- Rejected forced dependency upgrades and unsupported dependency overrides.
- Approved a controlled Mongoose major-version migration before further backend development.
- Reviewed security audit and regression test results.
- Required authentication-related findings to be addressed before deployment.
- Ensured that database credentials and environment files were not exposed or committed.

**Final outcome**

Improved dependency security, authenticated application access and documented security procedures. The final recorded backend and frontend dependency audits reported zero known vulnerabilities.

### Activity 5: Testing, Database Verification and Release Preparation

**Objective**

Validate application functionality, improve reliability and prepare LabRescue for GitHub submission and demonstration.

**How Code0 helped**

- Developed backend unit tests and regression tests.
- Assisted with frontend testing and production build verification.
- Created isolated MongoDB integration testing workflows.
- Investigated duplicate Mongoose schema index warnings.
- Improved the seed script to use non-destructive, demo-keyed upserts.
- Assisted with verifying equipment and fault records in MongoDB Atlas.
- Reviewed Git exclusions for environment files, credentials, dependencies and generated artifacts.
- Prepared deployment instructions and project documentation.

**Independent verification**

- Configured MongoDB Atlas and verified the API health endpoint.
- Manually tested the major application workflows.
- Reviewed database verification and automated test results.
- Required fictional demonstration data and prohibited unauthorized deletion of existing database records.
- Reviewed the project files before Git staging and release preparation.
- Kept remaining verification limitations documented rather than claiming unsupported results.

**Final outcome**

A tested MERN application with documented setup instructions, regression coverage, database verification, security documentation and a structured release process.

### Final Verification Summary

| Verification | Recorded result |
|---|---|
| Backend automated tests | 29/29 passed |
| Frontend automated tests | 2/2 passed |
| Isolated MongoDB integration tests | 9/9 passed in a prior verification run |
| Frontend production build | Successful |
| Backend dependency audit | 0 reported vulnerabilities |
| Frontend dependency audit | 0 reported vulnerabilities |
| MongoDB Atlas connectivity | Verified |
| Major application workflows | Manually verified |

The final authentication review did not independently rerun the earlier integration tests. The equipment-table visual viewport behavior on mobile devices was also retained as a verification limitation pending physical-device testing.

### Learning and Independent Understanding

Using Code0 improved my understanding of:

- MERN stack application architecture.
- REST API development and validation.
- MongoDB schemas, indexes and transactions.
- Rule-based algorithms and downtime calculations.
- React component development and API integration.
- Authentication and application security.
- Debugging, regression testing and dependency management.
- Git version control and deployment preparation.

Rather than accepting AI-generated implementation without review, I provided specific requirements, refined development plans, approved implementation phases, manually tested application workflows, identified defects and requested targeted improvements.

Code0 served as an AI-assisted development tool, while requirement decisions, implementation approvals, manual verification and final project submission remained my responsibility.

**AI Development Tool:** [Code0 – Frigga Cloud](https://marketplace.visualstudio.com/items?itemName=frigga.code0)

## Future enhancements

- Role-based access for technicians and laboratory staff.
- Maintenance notifications and scheduled servicing.
- Multi-laboratory support and expanded reporting.
- Automated deployment verification and monitoring.

## Author

**Dendi Jahnavi**

B.Tech – Computer Science and Engineering  
Sreyas Institute of Engineering and Technology

GitHub: [Jahnavi-070](https://github.com/Jahnavi-070)

Developed for the Frigga Cloud Software Developer
Intern Technical Assessment.