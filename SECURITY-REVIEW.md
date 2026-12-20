# Dependency security review

## Result

The backend dependency audit is clean after upgrading Mongoose to `9.13.6`.
The lockfile resolves the MongoDB Node.js driver to `7.9.1`. The final
`npm --prefix server audit` reports **0 vulnerabilities**.

## Findings and remediation

The previous lockfile used Mongoose `8.24.15` and MongoDB driver `6.20.0`.
The driver was a production dependency through Mongoose and was covered by
these advisories:

- **GHSA-qmhq-mh7j-xr7c (critical):** crafted MongoDB SRV responses could
  redirect `mongodb+srv://` database traffic outside the expected domain.
- **GHSA-77w5-j825-v4qm (high):** with `timeoutMS` configured, a timed-out
  operation could leave a reply in a pooled connection for a later operation.
- **GHSA-c5cf-gf4q-92vj (moderate):** a specific OIDC callback plus
  `ENVIRONMENT` configuration could send a bearer token to an unapproved host.

The patched driver releases require MongoDB driver 7.x, while Mongoose 8 pins
the driver to the 6.20 minor line. Mongoose 9.13.6 is compatible with Node.js
20.19.0 or newer and resolves MongoDB driver 7.9.1, which includes the
advisory fixes. The upgrade was performed directly to a supported Mongoose 9
release; no force audit fix or dependency override was used.

The API uses `mongoose.connect()` without callbacks, and the Mongoose 9
migration-guide changes do not affect the current foundation code. Atlas SRV
and local standard MongoDB URIs are both accepted by the database connection
configuration test. The dependency review itself did not connect to a live
database or inspect database credentials.

## Stabilization review

The final stabilization implementation adds:

- Administrator-only access to non-health application routes.
- Public `GET /api/auth/csrf` and `POST /api/auth/login` bootstrap endpoints.
- MongoDB-backed sessions that expire after a configurable lifetime.
- Session regeneration and invalidation during login/logout.
- HTTP-only, SameSite cookies with `Secure` in production.
- Session-bound CSRF validation for authenticated state changes.
- MongoDB-backed login attempt counters to retain throttling across restarts.
- Explicit test database fail-safe handling.
- No credential values or database credentials in source or logs.
- Explicit administrator password rotation that uses a fresh salt/hash and invalidates that administrator's sessions transactionally. It is not invoked at startup.
- Optional `recordOrigin` labels for new operational/demo/verification records; old records remain unclassified and unchanged.
- Analytics priority distribution uses the same `getPriorityDetails` scorer as the repair queue, with severity, impact and equipment criticality loaded.
- The login attempt aggregation update uses Mongoose 9's `updatePipeline: true` and `returnDocument: 'after'`; no remaining `new: true` findOneAndUpdate option was found in the server JavaScript sources.
- Final pre-release review fixed environment-load ordering so `.env` values are read before CORS and session settings are initialized. Existing administrator accounts no longer require retaining the initial bootstrap password after creation.

## Findings and remediation

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `server/src/controllers/authController.js` | 12-15,47-58 | Login throttling was process-local before stabilization; a restart or separate process could reset counters | 8/10 |
| 2 | 🟡 MEDIUM | `server/src/controllers/authController.js` | 59-61,86-93 | Concurrent requests could pass a non-atomic pre-check before counters were incremented | 8/10 |

Both medium findings are remediated. Login attempts now use MongoDB-backed `LoginAttempt` records and an atomic pipeline update before credential verification. The final follow-up security review found no remaining vulnerabilities.

The final pre-release pass also confirmed and fixed these request-handling issues:

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 3 | 🟡 MEDIUM | `server/src/middleware/auth.js` | 13-27,55-67 | Malformed percent-encoded cookies could throw during authentication; the async middleware was not consistently wrapped for Express 4, risking an unhandled rejection | 9/10 |
| 4 | 🟡 MEDIUM | `server/src/controllers/authController.js` | 72-93 | Login attempts were counted before CSRF and required-field validation, allowing invalid requests to consume the IP's login allowance | 9/10 |
| 5 | ⚪ LOW | `server/src/app.js` | 14-24 | Without explicit trusted-proxy configuration, clients behind a reverse proxy could share the proxy IP for rate limiting; blindly trusting forwarded headers would permit spoofing | 8/10 |

Malformed cookies now produce a controlled HTTP 400 response, and all `requireAuth` route mounts pass through the Express 4 async error wrapper. Login throttling is recorded only after CSRF and required-field validation. Optional `TRUST_PROXY` accepts explicit proxy addresses/subnets and rejects wildcard trust; with no setting, Express's default untrusted-proxy behavior remains. Per-IP throttling can still affect users who share a public IP.

## Verification

- `npm --prefix server test` — 29 passed, 0 failed.
- `npm --prefix server audit` — 0 vulnerabilities.
- `npm --prefix client test` — 2 passed, 0 failed.
- `npm --prefix client run build` — passed.
- `npm --prefix client audit` — 0 vulnerabilities.

The default unit/API tests use mocked model operations and do not connect to MongoDB. The optional integration workflow is guarded to use only `labrescue_test`; the most recent live run was reported as 9/9 passing, with Atlas confirming zero documents in its six test collections. This final review did not rerun the integration workflow. No actual administrator password was changed, the rotation command was not run, and no existing Atlas application record was accessed, tagged or migrated.

Remaining deployment prerequisites: local HTTP is development-only; production requires HTTPS, narrowly scoped `CORS_ORIGINS`, operational secret-manager injection, and explicit browser verification at short mobile viewports. Existing legacy/verification data remain unclassified but are included in the documented all-origin analytics scope.
