# OpenArchive

> Keep knowledge alive: every link preserved, every source verifiable.

OpenArchive is a free digital library and web archive inspired by the Internet Archive. It combines a **Digital Library** of openly licensed texts, audio, video, images and software with a **Web Archive** that saves dated snapshots of public web pages. A trust layer connects both: licence badges, SHA-256 fingerprints and one-click citations.

Course 313 Web Engineering group project by team **Folk Valley**: Luqman Shahzad (team lead) and Ahmed Ali.

## Tech stack

| Layer | Technology | Why |
| --- | --- | --- |
| Framework | [Next.js 16](https://nextjs.org) (App Router, React 19, TypeScript) | Server-rendered React pages, server actions for forms, one codebase for UI and API |
| Database | PostgreSQL 17 with [Drizzle ORM](https://orm.drizzle.team) | Relational data, full-text search and typed queries with versioned SQL migrations |
| Auth | Own implementation: Argon2id, server-side sessions, rate limiting | Meets the SRS security requirements (NFR-10 to NFR-12) without third-party services |
| Web archive | [Playwright](https://playwright.dev) headless Chromium in a separate worker, PostgreSQL job queue (`SKIP LOCKED` + `LISTEN/NOTIFY`) | Captures pages as a real browser shows them, without extra queue infrastructure |
| Testing | Vitest (unit and integration), Playwright + axe (browser and accessibility) | Real PostgreSQL in tests, WCAG 2.2 AA checks |
| Delivery | Docker, Caddy (automatic HTTPS), GitHub Actions CI | One-command production deployment on any server |

## Getting started

Requirements: Node.js 22+ and PostgreSQL 16+ (or Docker for the database).

```bash
docker compose up -d          # start PostgreSQL (skip if you have it installed)
cp .env.example .env          # adjust DATABASE_URL if needed
npm install
npm run db:migrate            # create the tables
npm run db:seed               # optional: an admin account and 11 demo items
npm run dev                   # http://localhost:3000
npm run worker                # in a second terminal: captures pages for the web archive
```

The worker needs a Chromium build. Install one once with `npx playwright install chromium`, or point it at an installed Chrome with `PW_CHANNEL=chrome`.

In development, account emails (confirmation and password reset links) are printed in the terminal instead of being sent.

`npm run db:seed` prints the admin password it creates (or uses `SEED_ADMIN_PASSWORD`). Log in as `admin` to review uploads at `/admin/review`. Uploaded files are stored under `STORAGE_DIR` (default `./storage`).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` / `npm run typecheck` | ESLint and TypeScript checks |
| `npm test` | Unit and integration tests (needs PostgreSQL; uses the `openarchive_test` database) |
| `npm run worker` | Start the web archive capture worker (development) |
| `npm run build:worker` | Bundle the worker into `dist/worker.mjs` (used by `Dockerfile.worker` and the browser tests) |
| `npm run test:e2e` | Browser and accessibility tests against a production build (run `npm run build` and `npm run build:worker` first) |
| `npm run db:generate` | Create a SQL migration after changing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Create an admin account and demo library items (skips items if the library is not empty) |

Before running `npm test` for the first time, create the test database: `createdb openarchive_test` (or `CREATE DATABASE openarchive_test;` in psql).

## Features so far

| Area | What works | Requirements |
| --- | --- | --- |
| Accounts | Register, confirm email, log in, reset password, roles | FR-01 to FR-03 |
| Library | Home page shelves (trending, recent, most viewed), category pages, item pages with in-browser viewers for PDF, text, images, audio and video | FR-06 to FR-08 |
| Trust layer | Licence badges, SHA-256 fingerprints, permanent links and citations | FR-09 |
| Search | Ranked full-text search with filters (category, language, licence, year, tag) and sorting, all in the URL; small typos forgiven | FR-11 to FR-13 |
| Uploads | Three-step upload wizard, open licences only, file type checked from the bytes, 50 MB limit, photo location data removed, owner edit and delete | FR-14, FR-15, NFR-13 |
| Moderation | Review queue for administrators with approve and reject (with a reason) | FR-17 |
| Favorites and collections | Save items to favorites; group them into collections that are private, shared by link, or public, with a note per item; public collections are listed at `/collections` and an administrator can feature one on the home page | FR-25 |
| Administration | Statistics dashboard (members, items, storage, open work) with 30-day trends for uploads, downloads, views, searches, captures, sign-ups and API use; account management with search, suspend and restore (logs the person out and emails them), and role changes with safeguards | FR-26, FR-27 |
| Reports and takedowns | Anyone can report an item or archived copy (copyright, abuse, private information, wrong details) and gets a reference number to check its status; an admin queue with the 48-hour target, take down or keep online with a note, and emails to reporters and uploaders | FR-16, FR-17 |
| Web archive: capture | "Archive now" for any public page: queued, captured in headless Chromium with its styles, images and fonts, a screenshot and its text, with a live status page; respects robots.txt and `noarchive`; daily quota | FR-18, FR-19 |
| Web archive: replay | Permanent `/archive/{timestamp}/{url}` links, a banner with older/newer copies and a citation, the copy shown in a locked-down frame (no scripts, no live web) | FR-20, FR-22 |
| Web archive: timeline and compare | All copies of an address by year with thumbnails, other pages on the same site, and a word-by-word comparison of two copies | FR-21 |
| Web archive: scheduled recapture | “Keep this page archived” every week or month (daily for admins), up to 10 pages per member; the worker queues due copies, pauses a schedule and emails its owner after 3 failed runs in a row; admins see popular unscheduled pages and the upcoming queue | FR-23 |
| Link Doctor | Paste a bibliography or any text: every link (also `www.` and `doi:`) is checked safely in parallel and marked working, moved, broken, not responding or could-not-check, with the archived copy closest to a chosen date; archive all uncovered working links in one click; CSV download; also `POST /api/v1/link-check` | FR-24 |
| Web archive: administration | Exclude a site at its owner's request (hides existing copies and blocks new ones), hide single copies, queue overview | FR-17 |
| API | Library items, archived copies, comparisons and capture jobs, see [docs/API.md](docs/API.md) | FR-28 |
| Information pages | About, Help & FAQ (linkable answers), Contact (form with a spam trap and rate limit, receipt email, admin inbox), Terms, Privacy and Copyright & takedowns, with a shared side menu | FR-29 |
| Search engines | `sitemap.xml` (published items, public collections, fixed pages), `robots.txt`, canonical links, Open Graph and a share-preview image, schema.org JSON-LD for the site, items and collections | FR-30 |

## Project structure

```
src/
  app/                 Pages and API routes (Next.js App Router)
    (auth)/            Log in, register, confirm email, reset password + server actions
    search/, library/  Search and category browsing
    items/[slug]/      Item page, file viewer and download routes, edit form
    upload/            Upload wizard
    admin/             Moderation queue, reports and web archive settings
    report/            Report form, confirmation and status lookup
    collections/       Public collections, collection pages and editing
    archive/, web/     Web archive: capture form and status, replay page, timeline, compare
    replay/            Serves archived pages and their files to the replay frame
    api/v1/            Public REST API (JSON, RFC 9457 errors)
    healthz/           Health check for monitoring
  components/          Shared UI components
  db/                  Drizzle schema, client and SQL migrations
  lib/                 Shared code; lib/server/ is server-only (auth, sessions, items, storage, rate limits)
  proxy.ts             Runs before each request: security headers and access rules
  worker/              Web archive capture worker (headless Chromium)
scripts/               Demo data (db:seed) and the standalone start script
tests/                 Vitest unit and integration tests
e2e/                   Playwright browser and accessibility tests
deploy/                Production Docker Compose, Caddy config
docs/                  Deployment guide and API reference
```

## Security at a glance

- Passwords hashed with **Argon2id**; log-in limited to 5 failures per 15 minutes; generic error messages.
- **Server-side sessions**: the cookie holds a random token (HttpOnly, SameSite=Lax, Secure over HTTPS), and only its SHA-256 hash is stored.
- Email confirmation and password-reset links are **single-use and time-limited**, also stored only as hashes.
- **Strict Content Security Policy** with per-request nonces, HSTS, and no framing.
- **Deny by default**: any page not listed as public in `src/lib/access.ts` needs a log-in, and every protected page re-checks the user on the server.
- Append-only **audit log** in the database.
- **Data retention**: the worker deletes expired sessions, used tokens and finished rate-limit windows hourly, and reports and contact messages after two years; the Caddy access log masks IP addresses to /24 or /48 and drops cookies.
- **Reports** keep only a shortened IP address (/24 or /48), and the status page shows nothing but the status to someone holding the reference.
- **Web archive**: every request the capture browser makes (including redirects) is checked against private, loopback and cloud-metadata addresses after DNS resolution, so a capture cannot reach the server's own network. Archived pages are stored without scripts, frames or event handlers and replayed in a sandboxed frame with a `default-src 'none'` policy that only allows that copy's own files.
- **Uploads**: type detected from the file's bytes (never its name), no HTML or SVG, stored outside the web root under their SHA-256 hash; images lose EXIF/GPS data; files are served with `nosniff` and a sandboxing CSP.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) to put OpenArchive on your own domain with HTTPS.

## Team workflow

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: each member works on their own branch, every feature goes to `main` through a reviewed pull request, and CI must pass.

## Requirements traceability

Functional (FR-01 to FR-31) and non-functional (NFR-01 to NFR-20) requirements come from the proposal's SRS. Code comments, tests, commits and pull requests reference the IDs, for example `feat(auth): email verification (FR-01)`.
