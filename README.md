# PulseCheck

PulseCheck checks registered API endpoints on a schedule, tracks incidents, and gives teams a dashboard and public status pages.

## What it does

- Monitor HTTP endpoints and view recent checks, response times, and uptime.
- Run scheduled checks through BullMQ workers.
- Open and resolve incidents using each monitor's failure and recovery thresholds.
- Send incident and certificate alerts through email, Slack, Discord, or signed webhooks.
- Publish allow-listed public status pages with uptime history, incidents, and maintenance.
- Schedule maintenance windows and monitor HTTPS certificate expiry.
- Review dashboard summaries and 24-hour response-time sparklines.

## Table of contents

- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Quick start with Docker](#quick-start-with-docker)
- [Local development without Docker](#local-development-without-docker)
- [Configuration reference](#configuration-reference)
- [Email setup](#email-setup)
- [Usage walkthrough](#usage-walkthrough)
- [API overview](#api-overview)
- [Testing](#testing)
- [Security notes](#security-notes)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)
- [License](#license)

## Screenshots

Capture the screens below after starting the app and save each image at the listed path. These links are placeholders until the screenshots are added.

| Screen to capture | Save as |
| --- | --- |
| Dashboard with summary cards and monitor sparklines | `docs/screenshots/dashboard.png` |
| Monitor detail with check history and charts | `docs/screenshots/monitor-detail.png` |
| Incident detail with timeline and notes | `docs/screenshots/incident-detail.png` |
| Alert channel list or editor | `docs/screenshots/alert-channels.png` |
| Status page builder with selected components | `docs/screenshots/status-page-builder.png` |
| Published public status page | `docs/screenshots/public-status-page.png` |
| Maintenance windows list | `docs/screenshots/maintenance-windows.png` |

![Dashboard](docs/screenshots/dashboard.png)

![Monitor detail](docs/screenshots/monitor-detail.png)

![Incident detail](docs/screenshots/incident-detail.png)

![Alert channels](docs/screenshots/alert-channels.png)

![Status page builder](docs/screenshots/status-page-builder.png)

![Public status page](docs/screenshots/public-status-page.png)

![Maintenance windows](docs/screenshots/maintenance-windows.png)

## Architecture

The React app is a static Vite build. Its API URL is embedded at build time and requests are made directly by the browser. The API and each worker are separate Node processes. Redis carries BullMQ jobs; MongoDB stores users, monitors, check results, incidents, alert configuration, and status-page data.

```mermaid
flowchart LR
  B[Browser] --> W[Web app: Vite static SPA]
  W --> A[Express API]
  A --> M[(MongoDB)]
  A --> Q[(Redis / BullMQ)]
  Q --> C[Check worker]
  C --> R[checkResults time-series]
  C --> I[Incident engine]
  I --> NQ[Notification queue]
  NQ --> NW[Notification worker]
  NW --> CH[Email / Slack / Discord / webhook]
  C --> MS[Maintenance tick scheduler]
  MS --> MQ[Maintenance queue]
  MQ --> C
  C --> SS[Daily SSL scheduler]
  SS --> SQ[SSL queue]
  SQ --> C
  RW[Rollup worker] --> M
  RW --> RQ[Hourly and daily rollup scheduler]
  RQ --> Q
  A --> M
  W -->|public slug request| A
  A -->|reads| M
```

The check worker entry point consumes check, maintenance-tick, and SSL jobs. Notification and rollup jobs have their own entry points. The rollup worker repairs recent missing buckets during startup, so the Compose setup keeps it at one replica.

**Key design decisions**

- BullMQ workers run as separate processes from the API. Queue jobs carry IDs and workers reload current data from MongoDB.
- Monitor schedule IDs and periodic maintenance, SSL, and rollup scheduler IDs are deterministic. BullMQ locks a job to one active consumer; duplicate alert delivery is guarded by alert log dedupe records.
- A partial unique index allows one active incident per monitor.
- Check results use a MongoDB time-series collection with a 30-day TTL.
- Alert channel secrets are encrypted at rest using `ENCRYPTION_KEY`.
- User URLs are checked for SSRF at creation and checked again when a worker makes the request.
- Public status responses are assembled from an explicit allow-list instead of returning monitor or incident documents directly.

Scaling the `worker` service to two replicas is supported for check, maintenance, and SSL consumers. Each replica calls the scheduler upsert routines with stable scheduler IDs; queue locks prevent both replicas from processing the same active BullMQ job. Keep `rollup-worker` at one replica because each instance runs the startup repair backfill. If a worker fails after an external alert was accepted but before its job is acknowledged, a retry can still contact that provider again; the app's dedupe log reduces this risk but cannot make a third-party delivery transactional.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, React Router, Vite, Tailwind CSS, Radix UI, Recharts |
| Backend | Node.js, Express 5, TypeScript, Zod, Mongoose |
| Database | MongoDB 7, including time-series check results |
| Queue | Redis 7, BullMQ, ioredis |
| Notifications | Nodemailer, Slack/Discord/webhook delivery |
| Tooling | npm, Docker Compose, Nginx for the static SPA |

## Quick start with Docker

### Prerequisites

- Docker Desktop with the WSL 2 backend enabled on Windows.
- Docker Compose v2.
- Node.js 24 LTS for generating secrets. The application containers use Node 24.

From PowerShell, clone the repository and move into its root directory. Then create your local Compose environment file:

```powershell
Copy-Item .env.example .env
```

Generate fresh secrets and copy the printed values into the matching entries in `.env`:

```powershell
node -e 'const c=require("node:crypto"); console.log("JWT_SECRET="+c.randomBytes(48).toString("base64url")); console.log("OTP_SECRET="+c.randomBytes(48).toString("base64url")); console.log("ENCRYPTION_KEY="+c.randomBytes(32).toString("base64")); console.log("REDIS_PASSWORD="+c.randomBytes(32).toString("hex"))'
```

Keep `JWT_SECRET`, `OTP_SECRET`, and `ENCRYPTION_KEY` distinct. Keep the encryption key safe and stable: replacing it makes existing encrypted alert channel settings unreadable. The Compose file derives the Redis URL from `REDIS_PASSWORD`.

Validate and start the production-like stack:

```powershell
docker compose config --quiet
docker compose up -d --build --wait
```

The first build can take several minutes while Docker downloads images and installs npm packages.

Record the locally built image sizes with:

```powershell
docker image ls
```

On the Linux/amd64 build performed for this setup, Docker reported `393MB` for each server/API worker image and `92.4MB` for the web image. These values depend on platform and dependency updates; rerun `docker image ls` after rebuilding to refresh them.

| Service | Local address |
| --- | --- |
| Web app | <http://localhost:3000> |
| API health | <http://localhost:5000/health> |
| MongoDB | Internal Compose network only |
| Redis | Internal Compose network only |

Open the web app and register an account. The current registration API returns the one-time verification code to the app, so you can finish verification without configuring SMTP. SMTP is required for email alert channels and subsequent email notifications.

Check service state and logs:

```powershell
docker compose ps
docker compose logs -f api worker notification-worker rollup-worker
Invoke-RestMethod http://localhost:5000/health
```

To stop while keeping data:

```powershell
docker compose down
```

To remove the stack and its MongoDB and Redis volumes, deleting all stored data:

```powershell
docker compose down -v
```

### Development Compose override

The development override mounts `server/` and `app/`, uses nodemon/tsx and Vite hot reload, exposes MongoDB and Redis only on loopback for local tools, and starts Mailpit. The Mailpit inbox is at <http://localhost:8025>.

```powershell
docker compose -f docker-compose.yml -f docker-compose.dev.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build --wait
```

The dev web app is at <http://localhost:5173>; the browser calls the API at `http://localhost:5000/api`. Mailpit receives SMTP from the notification worker at `mailpit:1025` inside the Compose network. The base production-like stack does not start Mailpit.

## Local development without Docker

MongoDB can run locally or on MongoDB Atlas. Redis can run in Docker. The default local API port is 3000 and Vite uses 5173.

1. Start the existing Redis container, or create one if needed:

   ```powershell
   docker start redis
   # If the container does not exist:
   docker run --name redis -p 127.0.0.1:6379:6379 -d redis:7-alpine
   ```

2. Configure the backend environment. The server template uses local MongoDB and Redis addresses:

   ```powershell
   Copy-Item server/.env.example server/.env
   ```

   Replace the JWT, OTP, and encryption placeholders. Set `CORS_ORIGINS=http://localhost:5173` and `APP_URL=http://localhost:5173`. Leave the SMTP entries commented out to disable email, or uncomment and fill all four SMTP values.

3. Install and run the API and each worker in separate PowerShell windows:

   ```powershell
   Set-Location server
   npm ci
   npm run dev
   ```

   ```powershell
   Set-Location server
   npm run dev:worker
   ```

   ```powershell
   Set-Location server
   npm run dev:notify-worker
   ```

   ```powershell
   Set-Location server
   npm run dev:rollup-worker
   ```

   The check worker must be running for scheduled and manual checks. The other workers deliver alerts and build rollups.

4. In another window, install and start the frontend:

   ```powershell
   Set-Location app
   npm ci
   $env:VITE_API_URL = "http://localhost:3000/api"
   npm run dev -- --host 0.0.0.0
   ```

   Open <http://localhost:5173>.

The existing `server/.env.example` includes SMTP example values. If you do not intend to configure SMTP, comment out or remove `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`; empty strings fail validation. The backend requires all four fields when any is set.

## Configuration reference

The table includes the environment values read by `server/src/config/envSchema.ts`, plus Compose and Vite values. `PORT`, `DATABASE_URL`, `REDIS_URL`, JWT/OTP secrets, and `ENCRYPTION_KEY` are required by the API; the schema supplies defaults for the other server values. The root `.env.example` contains Docker service URLs. For local development, use `server/.env.example` and its loopback URLs.

| Group | Variable | Required | Example | Purpose / where used |
| --- | --- | --- | --- | --- |
| Compose | `API_PORT` | No | `5000` | Host port for the API container's port 3000. |
| Compose | `WEB_PORT` | No | `3000` | Host port for the static web app. |
| Frontend | `VITE_API_URL` | No | `http://localhost:5000/api` | Browser-facing API base URL; baked into the Vite production build. |
| Server | `NODE_ENV` | No | `production` | Runtime mode and error response detail. |
| Server | `PORT` | No | `3000` | API listen port inside the container; local default is also 3000. |
| Server | `LOG_LEVEL` | No | `info` | Pino logger threshold. |
| Server | `TRUST_PROXY` | No | `false` | Validated as a proxy setting; the current Express app does not apply it with `app.set('trust proxy', ...)`. |
| Server | `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated browser origins allowed on API routes. Public status GETs remain public-origin accessible. |
| Server | `JSON_BODY_LIMIT` | No | `100kb` | Validated JSON body size setting; current Express middleware uses a fixed 200kb limit. |
| Database | `DATABASE_URL` | Yes | `mongodb://mongo:27017/pulsecheck` | MongoDB connection URL. Use `127.0.0.1` locally or `mongo` in Compose. |
| Redis | `REDIS_URL` | Yes | `redis://:password@redis:6379` | ioredis/BullMQ URL. Use `127.0.0.1:6379` locally; Compose builds the URL from `REDIS_PASSWORD`. |
| Redis | `REDIS_PASSWORD` | Compose | generated hex | Redis server password; Compose-only variable. |
| Auth | `JWT_SECRET` | Yes | generated base64url | Signs access and refresh tokens. |
| Auth | `JWT_EXPIRES_IN` | No | `15m` | Access token lifetime. |
| Auth | `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token lifetime. |
| Auth | `OTP_SECRET` | Yes | generated base64url | HMAC secret for email verification and password reset codes. |
| Encryption | `ENCRYPTION_KEY` | Yes | generated base64 | Base64 encoding of exactly 32 random bytes for alert-channel secrets. Preserve it. |
| Workers | `WORKER_CONCURRENCY` | No | `10` | Check worker concurrency. |
| Workers | `SSL_WORKER_CONCURRENCY` | No | `5` | SSL certificate job concurrency. |
| Workers | `NOTIFY_CONCURRENCY` | No | `5` | Notification worker concurrency. |
| Email | `APP_URL` | No | `http://localhost:3000` | Public app origin used to create links in alert messages. It is not the API URL. |
| Email | `SMTP_HOST` | No | `smtp.gmail.com` | SMTP server hostname, not the account email address. |
| Email | `SMTP_PORT` | No | `587` | SMTP port; port 465 uses TLS directly. |
| Email | `SMTP_USER` | No | `alerts@example.com` | SMTP login name. |
| Email | `SMTP_PASS` | No | app password | SMTP password or provider token. |
| Email | `SMTP_FROM` | No | `PulseCheck <alerts@example.com>` | Sender displayed on alert messages. |
| Rate limit | `RATE_LIMIT_GLOBAL_MAX` | No | `300` | Global request maximum per client IP. |
| Rate limit | `RATE_LIMIT_GLOBAL_WINDOW_SEC` | No | `60` | Global rate-limit window in seconds. |
| Rate limit | `RATE_LIMIT_AUTH_MAX` | No | `10` | Auth request maximum per IP and, where present, email. |
| Rate limit | `RATE_LIMIT_AUTH_WINDOW_SEC` | No | `900` | Auth rate-limit window in seconds. |
| Rate limit | `CHECK_NOW_LIMIT` | No | `1` | Manual check request maximum. |
| Rate limit | `CHECK_NOW_WINDOW_SEC` | No | `10` | Manual check rate-limit window in seconds. |
| Rate limit | `ALERT_TEST_LIMIT` | No | `5` | Alert-channel test maximum. |
| Rate limit | `ALERT_TEST_WINDOW_SEC` | No | `60` | Alert-channel test rate-limit window in seconds. |
| Rate limit | `PUBLIC_STATUS_LIMIT` | No | `60` | Public status request maximum per client IP. |
| Rate limit | `PUBLIC_STATUS_WINDOW_SEC` | No | `60` | Public status rate-limit window in seconds. |

`FRONTEND_URL` is not a variable in this codebase. `APP_URL` builds links in email, `CORS_ORIGINS` configures browser API origins, and `VITE_API_URL` is the browser's API address. Because the frontend is a static SPA, it makes no server-side API requests.

## Email setup

For Gmail, enable 2-Step Verification on the Google account, then create an App Password in the account's App Passwords settings if that option is available for the account. Google lists account types where App Passwords are unavailable in its [official App Password help](https://support.google.com/accounts/answer/185833). Use:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-full-address@gmail.com
SMTP_PASS=your-generated-app-password
SMTP_FROM=PulseCheck <your-full-address@gmail.com>
```

`SMTP_HOST` is the SMTP server name. It is not your mailbox address. Google account policies can prevent App Passwords; use an SMTP provider or Mailpit if the setting is unavailable.

Mailtrap or another testing SMTP provider can also be used by copying its assigned hostname, port, username, and password into the same four SMTP settings.

In the dev Compose override, Mailpit is already configured. Send a channel test from the alert channels screen and check the message at <http://localhost:8025>. No real email is delivered by Mailpit.

## Usage walkthrough

1. Register and verify the first account. The current API response provides the OTP to the app's verification screen.
2. Create a monitor with a name and an HTTP endpoint. Save it and check that its scheduled checks appear on the monitor detail page.
3. Open alert channels, create a channel, and select **Test**. With dev Compose, confirm the test mail appears in Mailpit. Slack, Discord, and webhooks need their provider credentials and reachable endpoints.
4. Edit the monitor and attach the channel. When the monitor opens or resolves an incident, the notification worker sends the configured alert.
5. Create a status page, add monitor components, publish it, and open `/status/<slug>` in a signed-out browser. Only public status fields are returned by its API.
6. Create a maintenance window for one or more monitors. During the window, checks are suppressed and the dashboard shows the maintenance state.
7. To trigger a test incident, add a monitor for `https://httpstat.us/500` with the expected status left at 200. The check should fail and open an incident at the configured failure threshold. Attach a test email channel to see the incident notification in Mailpit. This test depends on outbound network access and the remote endpoint's availability.

## API overview

All API routes below are prefixed with `/api`. Authenticated routes require the app's access token.

| Route group | Main methods and paths |
| --- | --- |
| Auth | `POST /auth/register`, `/login`, `/verify-email`, `/resend-otp`, `/forgot-password`, `/reset-password`, `/refresh`, `/logout`; `GET /auth/me`. |
| Monitors | `GET/POST /monitors`; `GET/PATCH/DELETE /monitors/:id`; `PATCH /monitors/:id/pause` and `/resume`. |
| Checks and stats | `GET /monitors/summary`, `/monitors/sparklines`, `/monitors/:id/checks`, `/monitors/:id/stats`; `POST /monitors/:id/check-now`. |
| Incidents | `GET /incidents`, `/incidents/summary`, `/incidents/:id`, `/monitors/:monitorId/incidents`; `PATCH /incidents/:id/acknowledge`; `POST /incidents/:id/notes`. |
| Alert channels | `GET/POST /alert-channels`; `GET/PATCH/DELETE /alert-channels/:id`; `GET /alert-channels/:id/logs`; `POST /alert-channels/:id/test`; `PUT /monitors/:monitorId/alert-channels`. |
| Status pages | `GET/POST /status-pages`; `GET/PATCH/DELETE /status-pages/:id`; `GET /status-pages/slug-available`. |
| Public status | `GET /public/status/:slug` (no login). |
| Maintenance windows | `GET/POST /maintenance-windows`; `GET/PATCH/DELETE /maintenance-windows/:id`; `POST /maintenance-windows/:id/end-now`. |
| SSL | `GET /ssl/summary`, `/ssl/expiring`; `GET /monitors/:id/ssl`; `POST /monitors/:id/ssl/check-now`. |

## Testing

The package manifests do not define a `test` script. The frontend helper tests pass with Node's test runner:

```powershell
Set-Location app
node --test src/lib/*.test.ts
```

Two existing server test files currently run successfully with the installed `tsx` runner:

```powershell
Set-Location server
npx tsx --test src/test/sslDates.test.ts src/test/statusPage.test.ts
```

The full server test glob is currently broken: several tests import helper modules as sibling `.js` files even though those helpers live under `utils/` or `validators/`. The existing server `npm run build` also includes those tests and fails on those imports. The Docker production build uses a separate TypeScript config that excludes tests and successfully compiles the application source. Fixing the existing test imports is outside this container/documentation task.

Existing scripts are `server`: `dev`, `dev:worker`, `dev:notify-worker`, `dev:rollup-worker`, `build`, `start`, `start:worker`, `start:notify-worker`, `start:rollup-worker`, `dev:backfill-rollups`, and `backfill:rollups`; `app`: `dev`, `build`, and `lint`. The app's `npm run build` currently reports an existing TypeScript unused-variable error in `src/components/ui/typography.tsx`; the container's frontend image builds the Vite static output directly and does not change that app file.

Manual checks:

- Start a fresh stack, register, verify, and create a monitor.
- Confirm monitor checks appear, an incident can be opened, and an alert test appears in Mailpit under the dev override.
- Confirm a public status page loads without login.
- Restart the Compose stack and confirm MongoDB data persists.
- Scale check workers to two and confirm checks and alert logs remain deduplicated.
- Confirm all containers report healthy and `docker compose exec api whoami` prints `node`.
- Confirm the browser reaches the API without CORS errors.

Docker acceptance sequence:

```powershell
# Validate and build every production-like image.
docker compose config --quiet
docker compose build --no-cache

# Fresh-clone simulation. This intentionally deletes the named database volumes.
docker compose down -v
docker compose up -d --build --wait
docker compose ps
Invoke-RestMethod http://localhost:5000/health

# Create an account and monitor in the browser; verify checks appear.
# Stop/start without deleting volumes; confirm account and monitor data persist.
docker compose down
docker compose up -d --wait

# Scale only check/maintenance/SSL consumers and review check/alert history for duplicates.
docker compose up -d --scale worker=2

# Confirm the API image uses the non-root Node user and inspect image sizes.
docker compose exec api whoami
docker image ls

# Destructive reset check: volumes and their data are deleted by this command.
docker compose down -v
docker compose up -d --build --wait

# For the Mailpit email check, use the dev override and open localhost:8025.
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build --wait
```

Both Compose configurations validated, and a no-cache production image build completed. An isolated smoke-test stack passed health checks for MongoDB, Redis, API, all worker services, and the web container. The API returned `{"ok":true}`, the web endpoint returned HTTP 200, and the API container reported `node` for `whoami`. The worker service was scaled to two; Redis still had one maintenance scheduler, one SSL scheduler, and the two configured rollup schedulers. The smoke test had no monitors, so check/alert deduplication with live jobs remains a manual test. Port 3000 was occupied during the smoke test, so its web container used port 3100; the documented default remains 3000.

## Security notes

The code scopes user resources to the authenticated owner, validates user URLs against SSRF, rechecks URLs in workers, encrypts channel secrets, applies configured rate limits, and builds public status payloads from an allow-list. The Compose MongoDB and Redis services are private to the Compose network; Redis also requires a password. The browser's API origin is configured using `CORS_ORIGINS`.

This is a portfolio/development deployment, not a hardened public production setup. The Compose MongoDB service has no database authentication and should remain on the private network. Add a TLS reverse proxy and production database credentials before exposing it publicly. The project does not currently include real-time Socket.IO updates, teams/workspaces, or 2FA. The registration flow currently returns its verification OTP to the app.

Keep `.env` files and secrets out of Git. Back up `ENCRYPTION_KEY` alongside your database; encrypted alert settings cannot be recovered without the original key.

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| `ECONNREFUSED 127.0.0.1:6379` | Redis is stopped in local development. | Run `docker start redis`, or start the Redis service in Compose. |
| Mongo connection timeout | MongoDB is stopped, the URL is wrong, or Atlas blocks the client IP. | Check `docker compose ps`, `DATABASE_URL`, and the Atlas IP access list. |
| `ENOTFOUND` from SMTP | `SMTP_HOST` is still an example placeholder or invalid server. | Clear all four SMTP fields to disable mail, configure a real SMTP host, or use dev Compose Mailpit. |
| `ECONNRESET` or TLS failure while sending email | Port and TLS mode do not match the SMTP provider, or outbound TLS is interrupted. | Use provider settings; port 587 uses STARTTLS, while the app uses direct TLS on 465. |
| Checks do not appear | The check worker is stopped or cannot reach MongoDB/Redis. | Check `docker compose logs worker` and confirm dependencies are healthy. |
| Changed environment has no effect | Existing containers still use their prior environment. | Recreate containers with `docker compose up -d --force-recreate`. For Vite API URL changes, rebuild the web image. |
| Browser reports CORS blocked | `CORS_ORIGINS` does not match the exact browser origin, including port. | For production Compose use `http://localhost:3000`; dev override uses `http://localhost:5173`. Recreate the API after editing. |
| Port already in use | Another local app uses port 3000, 5000, 5173, 6379, 27017, or 8025. | Stop that app or change the host-side port mapping in Compose. |
| Docker Desktop runs out of memory | WSL 2 has too little memory for builds and Mongo indexes. | Increase Docker Desktop resources or set a WSL `.wslconfig` memory limit appropriate to the machine, then run `wsl --shutdown`. |
| Saved alert channel no longer decrypts | `ENCRYPTION_KEY` changed from the key used to save the channel. | Restore the original key from a secure backup; otherwise recreate the channel. |

## Roadmap

Potential follow-ups include real-time updates, workspaces/teams, API keys, 2FA, SSL-expiry dashboards beyond the current checks and alerts, and production deployment hardening.

## License

No license has been selected yet. All rights reserved unless a license is added to this repository.
