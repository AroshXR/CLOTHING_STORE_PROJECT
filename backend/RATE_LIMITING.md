# Backend rate limiting

Rate limiting is enabled by default. It uses separate Express Rate Limit policies for public traffic, authenticated accounts and expensive actions. Existing role, ownership and PayHere signature checks still apply.

## Default budgets

| Policy | Limit | Window | Key |
| --- | ---: | --- | --- |
| API | 600 | 1 minute | Client IP / IPv6 subnet |
| Login | 30 failed attempts | 15 minutes | Client IP / IPv6 subnet |
| Login identity | 5 failed attempts | 15 minutes | Client IP/subnet + hashed, trimmed username |
| Registration | 5 attempts | 1 hour | Client IP / IPv6 subnet |
| Account | 300 requests | 1 minute | Authenticated account |
| Writes | 60 POST/PUT/PATCH/DELETE requests | 1 minute | Authenticated account |
| Checkout | 10 attempts | 1 minute | Authenticated account |
| Quote | 30 requests | 1 minute | Authenticated account |
| Upload | 30 requests | 15 minutes | Authenticated account |
| Report | 10 requests | 5 minutes | Authenticated account |
| Email | 5 requests | 15 minutes | Authenticated account |
| Review | 10 submissions | 1 hour | Account, or client IP/subnet for guests |
| Availability | 60 checks | 1 minute | Client IP / IPv6 subnet |
| PayHere notification | 600 notifications | 1 minute | Client IP / IPv6 subnet |

The general API allowance includes image/document downloads and unknown routes. CORS preflight requests do not consume allowances. Authenticated requests also consume the account allowance, and mutations consume the shared write allowance. There are no administrator exemptions.

Successful sign-ins release both login counters. Failed attempts are counted even when they target a nonexistent account. The account-specific login key includes the source IP/subnet to avoid allowing another IP to lock a victim out globally. The IP login policy prevents cycling through usernames from the same source.

Upload limits cover images, artwork, avatars, resumes, outfit uploads and rental documents, and run before multer reads or writes files. Reports share a budget across analytics exports, clothing reports, inventory CSV exports, applicant reports and rental reports/PDFs. Email limits apply before manual rental reminders, scheduled interview messages and manual inventory alert checks.

Checkout and quotes have different budgets. Payment status polling uses the broader account allowance; its normal 2.5-second interval is 24 requests per minute. Retrying a checkout still requires the same Idempotency-Key to prevent duplicate orders.

## PayHere callbacks

POST /payment/payhere/notify is registered before the general API limiter and has its own generous budget. Customer browsing and checkout traffic cannot exhaust its notification allowance. It remains unauthenticated for the provider, accepts only form encoding, and verifies the signature, merchant, amount and currency before payment changes.

The local callback proxy aggregates provider traffic under its loopback address, so this separate allowance is deliberately much higher than checkout limits. Repeated signed callbacks remain idempotent. A throttled notification receives HTTP 429 and Retry-After; external providers must retry later, and the invoice stays unconfirmed until a valid notification is processed.

## Responses and diagnostics

Blocked requests return HTTP 429 with a JSON body containing status=error, code=RATE_LIMITED, message, retryAfter (seconds), and requestId. Retry-After and the standard draft-8 RateLimit and RateLimit-Policy headers are exposed through CORS so a browser can display a retry time. Rate limits are checked before expensive handlers; exhausting a route budget does not execute that handler.

Diagnostic logs include the policy, configured allowance/window, retry time and request ID. Login usernames, password values and counter keys are not logged.

## Configuration

Defaults work for the current single backend process. Put overrides in the ignored backend/.env.local file. Each policy supports RATE_LIMIT_<POLICY>_MAX and RATE_LIMIT_<POLICY>_WINDOW_MS, using these names:

API, LOGIN, LOGIN_IDENTITY, REGISTRATION, ACCOUNT, WRITES, CHECKOUT, QUOTE, UPLOAD, REPORT, EMAIL, REVIEW, AVAILABILITY, PAYHERE_NOTIFY.

For example:

~~~dotenv
RATE_LIMIT_API_MAX=600
RATE_LIMIT_LOGIN_IDENTITY_MAX=5
RATE_LIMIT_CHECKOUT_MAX=10
RATE_LIMIT_UPLOAD_WINDOW_MS=900000
~~~

Values must be positive integers; zero does not disable limiting. Invalid configuration fails at startup. Window values cannot exceed 2147483647 milliseconds.

The default MemoryStore is local to one Node process, resets on restart, and is not a distributed security boundary. Before running multiple workers or replicas, configure a shared supported store (such as Redis) with a separate key prefix for each policy and test it with every instance. The current deployment has no Redis dependency or distributed store configuration. Apply connection/request controls at the deployment edge as well, including Socket.IO connection floods; the application policies here cover Express HTTP routes.

## Reverse proxies

TRUST_PROXY is unset/false by default. Client-supplied X-Forwarded-For or Forwarded headers cannot change the counter key in that configuration. IPv4-mapped addresses are normalized and IPv6 clients share a /56 budget to limit address rotation.

If a reverse proxy fronts the whole backend, set TRUST_PROXY to the actual trusted proxy addresses/subnets and ensure that proxy overwrites client forwarding headers. Example, only for a controlled local proxy:

~~~dotenv
TRUST_PROXY=127.0.0.1/32,::1/128
~~~

Do not trust every proxy or use a hop count when clients can also reach the backend directly. The application rejects blanket trust and numeric hop-count settings. The PayHere callback-only tunnel does not require TRUST_PROXY because it intentionally does not forward a client IP header.

## Verification

~~~powershell
npm run test:rate-limits
npm run test:priority
npm run test:payhere
~~~

The rate-limit tests use local HTTP servers, fake credentials and mocked expensive controllers/database lookups. They never load local environment files, connect to the configured store database, send emails or process real payments. The existing priority and PayHere suites validate the unchanged business workflows against isolated MongoDB databases.

References: [Express Rate Limit configuration](https://github.com/express-rate-limit/express-rate-limit/blob/main/docs/reference/configuration.mdx), [Express reverse proxy settings](https://expressjs.com/guide/behind-proxies/).
