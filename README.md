# USSTM Portal

The official portal for the **Undergraduate Science Society of Toronto Metropolitan (USSTM)** and its affiliated student clubs and course unions at Toronto Metropolitan University (TMU).

The USSTM Portal gives individuals explicit authority to act for USSTM and its associated clubs using their personal identities, avoiding shared club logins or treating organizations as user accounts.

---

## Features

- **Public Events & Calendar**: Discover upcoming events across USSTM and affiliated clubs, complete with dates, locations, and participating club attribution.
- **Public Events API**: Unauthenticated REST endpoint (`GET /api/v1/events`) with interval filtering, caching, and CORS support for external consumers.
- **Club Profiles & Public Clubs API**: Clubs keep their own description, links, and public email up to date, published through `GET /api/v1/clubs`.
- **Board Member Profiles & Public Board API**: Photos, groups, and ordering for the website's team page, published through `GET /api/v1/board`.
- **Website Pages**: Editors write the website's pages in Markdoc, with revision history, published through `GET /api/v1/pages`.
- **Page Preview and Files**: Editors preview unsaved Pages as the website renders them, and upload images and PDFs into them.
- **Website**: A server-rendered Astro app that shows those Pages, and keeps serving its last copy if the Portal is unavailable.
- **Contact Form**: The `{% contact-form /%}` tag, handled by the website and sent through Postmark, with no client JavaScript.
- **Academic Feedback Form**: The old website's form at `/academics/feedback-form`, passed on to the same Google Apps Script.
- **Office Hours**: Dedicated shift slot scheduling and shift booking management for USSTM Board Members.
- **EPH 442B Room Booking**: Signed-in weekday room calendar from 8 AM to 10 PM, with Club and Board Member reservations, shared daily/weekly quotas, and Administrator booking on behalf.
- **Resource Directory**: Curated operational links, funding forms, reimbursement guides, and room booking resources for active student leaders.
- **Granular Authority & Grants**: Four fixed authorization grants (Club Access, Board Member, Editor, Administrator) managed by Administrators and anchored by a deployment Superuser.
- **Immutable Audit History**: Full traceability and audit logging for privileged administrative mutations.
- **Secure Authentication**: Google OAuth 2.0 PKCE flow issuing cryptographically signed ECDSA (P-256) JWT session cookies.

---

## Repository Structure

This repository is organized as a lightweight `pnpm` workspace:

```text
usstm-portal/
├── apps/
│   ├── portal/            # Main web application (TanStack Start, React 19, Vite, Tailwind CSS v4, Drizzle ORM)
│   ├── auth/              # Dedicated authentication service (Hono, Arctic, Google OAuth)
│   └── website/           # Public website, usstm.ca (Astro, server-rendered)
├── packages/
│   ├── auth-session/      # Shared session token schemas and cryptographic verification routines
│   └── content/           # Markdoc tags and validation for website Pages
├── deployment/            # Production deployment tooling (Caddyfile, Docker Compose, Restic backups, deploy.sh)
├── docs/                  # Architecture Decision Records (ADRs), domain documentation, and API specifications
└── tests/                 # End-to-end and production stack integration tests
```

---

## Prerequisites

- **Node.js**: `^24.18.0` (managed via [`.nvmrc`](.nvmrc))
- **pnpm**: `>= 11.0.0`
- **Docker & Docker Compose v2**: For running PostgreSQL locally and managing the production container stack

---

## Getting Started

### 1. Clone & Install Dependencies

```sh
git clone https://github.com/usstm/usstm-portal.git
cd usstm-portal
nvm use
pnpm install
```

### 2. Configure Environment Variables

Create a local environment configuration by copying [`.env.example`](.env.example):

```sh
cp .env.example .env.local
```

#### Generate Session Signing Keys

Generate an ECDSA P-256 keypair for signing session tokens:

```sh
pnpm --filter @usstm/auth generate:session-key
```

Copy the generated private JWK to `AUTH_SESSION_PRIVATE_JWK` and the public JWK to `PORTAL_AUTH_PUBLIC_JWK` in `.env.local`.

#### Google OAuth Credentials

Configure Google OAuth in `AUTH_CLIENTS` within `.env.local`:

- Create an OAuth 2.0 Client ID in Google Cloud Console.
- Set Authorized JavaScript origins to `http://localhost:3000`.
- Set Authorized redirect URI to `http://localhost:3001/auth/callback/google`.
- Update `clientId` and `clientSecret` in the `AUTH_CLIENTS` JSON array.

#### Superuser Setup

Set `PORTAL_SUPERUSER_EMAIL` in `.env.local` to the email address authorized to bootstrap initial administrators.

### 3. Start Local Database & Run Migrations

Start the local PostgreSQL 17 container:

```sh
pnpm db:up
```

Run Drizzle database schema migrations:

```sh
pnpm db:migrate
```

### 4. Start Development Servers

Start `@usstm/portal`, `@usstm/auth`, and `@usstm/website` concurrently in development mode:

```sh
pnpm dev
```

- **Portal Web App**: [http://localhost:3000](http://localhost:3000)
- **Auth Service**: [http://localhost:3001](http://localhost:3001)
- **Website**: [http://localhost:4321](http://localhost:4321)

The website needs no settings in development. It reads the Portal's public API (`PORTAL_API_URL`) and builds links from its own address (`WEBSITE_ORIGIN`); both are required in production. It keeps responses in memory for about a minute, so a change in the Portal takes that long to appear. To run a production build:

```sh
pnpm --filter @usstm/website build
PORTAL_API_URL=http://localhost:3000 WEBSITE_ORIGIN=http://localhost:4321 PORT=4321 pnpm --filter @usstm/website start
```

`GET /health` reports that the website is running, whether or not the Portal is.

#### Page previews

The Page editor's **Preview** button sends the unsaved title, description, and body to the Portal, which checks the Editor and the body, then asks the website to render them. The browser never calls the website for this. The website answers on a second port that only serves `POST /preview`; on the public port that path is a `404`.

| Setting               | App     | Meaning                                                                                         |
| --------------------- | ------- | ----------------------------------------------------------------------------------------------- |
| `PREVIEW_PORT`        | Website | The internal port. Without it there is no preview listener. **Never publish or proxy it.**      |
| `WEBSITE_PREVIEW_URL` | Portal  | How the Portal reaches that port, such as `http://website:4331`. Without it the editor says so. |

`pnpm dev` needs neither: it uses port 4331. Anyone who can reach the port can have the website render their own text, so keep it on the private network. The preview loads styles, fonts, and images from `WEBSITE_ORIGIN`, so a Portal content security policy must allow that address in `base-uri`, `style-src`, `font-src`, and `img-src` (see [`deployment/Caddyfile`](deployment/Caddyfile)). Links, forms, and embedded content do not work in a preview.

In `pnpm dev`, uploaded files are kept in `apps/portal/.local-files`, and the website passes `/local-files/` on to the Portal so that they show there too.

#### Contact form

Put `{% contact-form /%}` on any Page. The form posts to that Page, and the website sends the message through Postmark with the visitor as reply-to.

| Setting                 | Meaning                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `POSTMARK_SERVER_TOKEN` | Postmark server API token.                                                                                       |
| `CONTACT_FROM_EMAIL`    | Sender address, verified in Postmark.                                                                            |
| `CONTACT_RECIPIENTS`    | JSON object with one address for every topic. See [`.env.example`](.env.example).                                |
| `CONTACT_PUBLIC_EMAIL`  | Optional. The address visitors are told to email if the form cannot help. Defaults to USSTM's general address.   |
| `TRUSTED_PROXIES`       | Behind a proxy, its addresses or ranges, such as `172.18.0.0/16`. Without it, all visitors share one rate limit. |

The first three go together. With none of them the website runs and the form says it is unavailable; with only some, the website refuses to start. In `pnpm dev` without a token nothing is sent: the form accepts messages and logs that one would have been sent.

Each visitor may send 5 messages in 10 minutes, and everyone together 60 in an hour. The counts are kept in memory. A post is accepted only from the website itself (`WEBSITE_ORIGIN`). The website needs outbound HTTPS to `api.postmarkapp.com`. `POSTMARK_TEST_API_URL` exists for tests and accepts only an address on the same machine.

#### Academic feedback form

`/academics/feedback-form` is a page in code, not a Page. Its questions and the names it sends are in [`apps/website/src/lib/feedback/questions.ts`](apps/website/src/lib/feedback/questions.ts). Do not reword or tidy them: the script that receives them may depend on each one.

The website checks the answers and posts them to the Google Apps Script the old website used. It needs no settings, but it does need outbound HTTPS to `script.google.com` and `script.googleusercontent.com`. Answers are never logged. It has the same limits as the contact form, counted separately.

**A production build sends real submissions**, including one run locally with `start`. In `pnpm dev` nothing is sent, and the log says that it would have been. To try it against a fake, set `FEEDBACK_TEST_SCRIPT_URL` to an `http://` address on the same machine; no other address is accepted.

---

## Common Scripts

The root `package.json` provides scripts to manage all workspace packages:

| Command                  | Description                                                                                   |
| :----------------------- | :-------------------------------------------------------------------------------------------- |
| `pnpm dev`               | Run `@usstm/portal`, `@usstm/auth`, and `@usstm/website` in development mode                  |
| `pnpm build`             | Build all workspace applications for production                                               |
| `pnpm lint`              | Lint code across all workspaces with ESLint                                                   |
| `pnpm format`            | Check code formatting with Prettier                                                           |
| `pnpm format:write`      | Auto-format files with Prettier                                                               |
| `pnpm typecheck`         | Run TypeScript type checking across all workspaces                                            |
| `pnpm test`              | Run unit tests across all workspaces with Vitest                                              |
| `pnpm test:integration`  | Run workspace integration test suites                                                         |
| `pnpm db:up`             | Spin up local PostgreSQL container via Docker Compose                                         |
| `pnpm db:migrate`        | Apply pending Drizzle migrations to local database                                            |
| `pnpm db:test:up`        | Spin up dedicated test database container                                                     |
| `pnpm db:test:reset`     | Reset and re-seed the test database                                                           |
| `pnpm run ci`            | Run the complete CI verification pipeline (format, lint, typecheck, migrations, tests, build) |
| `pnpm deploy:production` | Execute the production deployment script ([`deployment/deploy.sh`](deployment/deploy.sh))     |

---

## Domain Model & Terminology

This project enforces strict domain boundaries. Please refer to [`CONTEXT.md`](CONTEXT.md) before contributing:

- **Member**: An individual person admitted to the portal. Avoid _user_, _account_, or _club account_.
- **Active Member / Deactivated Member**: Members with active grants vs. deactivated members whose past activity remains attributed.
- **Club**: An organization associated with USSTM. Avoid _group account_.
- **USSTM Club**: The protected club representing USSTM itself.
- **Club Access**: Authority granted to a member for a specific club.
- **Board Member**: A member authorized to staff Office Hours and manage shift bookings.
- **Shift Slot / Shift / Booking**: Recurring intervals, specific dated occurrences, and reservations by board members.
- **Administrator**: A member authorized to manage clubs, events, members, resources, and bookings.
- **Superuser**: Single deployment-owned identity managing administrators.
- **Audit Entry**: Immutable record attributing administrative modifications.

---

## Documentation

- **Domain Model**: [`CONTEXT.md`](CONTEXT.md)
- **Architecture Decision Records (ADRs)**: [`docs/adr/`](docs/adr/)
- **Public Events API Specification**: [`docs/api/events.md`](docs/api/events.md)
- **Public Clubs API Specification**: [`docs/api/clubs.md`](docs/api/clubs.md)
- **Public Board API Specification**: [`docs/api/board.md`](docs/api/board.md)
- **Public Pages API Specification**: [`docs/api/pages.md`](docs/api/pages.md)
- **Production Deployment Guide**: [`docs/production-deployment.md`](docs/production-deployment.md)
- **Agent Guidelines & Issue Tracking**: [`docs/agents/`](docs/agents/) and [`AGENTS.md`](AGENTS.md)

---

## Production Deployment

The production stack runs Caddy (automated TLS reverse proxy), Portal (Nitro), Auth (Hono), PostgreSQL 17, and an automated restic nightly backup service on a single Docker host.

To deploy or update production:

```sh
pnpm deploy:production
```

For complete setup requirements, backup restoration, and health checks, see the [Production Deployment Guide](docs/production-deployment.md).
