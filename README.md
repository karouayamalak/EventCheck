# EventCheck — University Event Management, Ticketing & QR Access Control Platform

[![UML Package](https://img.shields.io/badge/UML-6%20PlantUML%20Diagrams-0F766E?style=flat-square)](docs/uml/README.md)
[![Combined PDF](https://img.shields.io/badge/PDF-Download%20All%20Diagrams-1D4ED8?style=flat-square)](docs/uml/EventCheck-UML-Diagrams.pdf)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy-009688?style=flat-square)](#5-system-architecture--technology-stack)
[![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=flat-square)](#5-system-architecture--technology-stack)
[![Database](https://img.shields.io/badge/Database-PostgreSQL%20(Neon)-336791?style=flat-square)](#5-system-architecture--technology-stack)

**EventCheck** is a university event management, free ticketing, hackathon team approval, and cryptographic QR check-in platform built for student clubs and university administration.

Instead of relying on fragmented registration forms, manual spreadsheets, and unverified screenshots at event doors, EventCheck enforces **atomic capacity guarantees**, **granular role-based access control (RBAC)**, **cryptographically signed single-use QR tickets**, and **distinct registration workflows** for conferences and hackathons.

> **Current Repository Phase:** Milestone 1 (Database & Alembic Migrations) and Milestone 2 (Authentication, JWT & RBAC Foundation) implemented.  
> Full UML diagram package: **[EventCheck-UML-Diagrams.pdf](docs/uml/EventCheck-UML-Diagrams.pdf)**.

---

## Table of Contents

1. [Project Vision & Scope](#1-project-vision--scope)
2. [Role-Based Access Control (RBAC)](#2-role-based-access-control-rbac)
3. [Core Workflows: Conferences vs. Hackathons](#3-core-workflows-conferences-vs-hackathons)
4. [Security, Integrity & Integrations](#4-security-integrity--integrations)
5. [System Architecture & Technology Stack](#5-system-architecture--technology-stack)
6. [UML Architecture & Visual Diagrams](#6-uml-architecture--visual-diagrams)
   - [1. Use Case Diagram](#1-use-case-diagram)
   - [2. Domain Class Diagram](#2-domain-class-diagram)
   - [3. QR Ticket Check-In Sequence Diagram](#3-qr-ticket-check-in-sequence-diagram)
   - [4. Ticket Lifecycle State Machine](#4-ticket-lifecycle-state-machine)
   - [5. Registration & Hackathon Approval Activity Diagram](#5-registration--hackathon-approval-activity-diagram)
   - [6. Deployment & Component Architecture Diagram](#6-deployment--component-architecture-diagram)
7. [Backend Setup, Architecture & Current Status](#7-backend-setup-architecture--current-status)
8. [Repository Structure](#8-repository-structure)

---

## 1. Project Vision & Scope

University clubs organize high-demand **conferences/workshops** alongside selective **hackathons/competitions**. EventCheck models real-world campus operations while remaining strictly aligned with our software engineering specification:

| Layer | What Is Included |
|---|---|
| **Mandatory Core Requirements** | Free ticketing (no payments), atomic zero-overbooking transactions, max **1 ticket per participant per event**, HMAC/JWT signed QR codes, atomic `VALID -> USED` entry scan with duplicate alert (`"Already scanned at HH:MM"`), free **Open-Meteo** 7-day forecast for outdoor events, layered Python API + React/Vite frontend, and 100% free-tier deployment. |
| **Platform Architecture Extensions** | 4-tier RBAC (`University Administrator`, `Club Manager`, `Event Organizer`, `Participant`), dual `INDIVIDUAL` vs. `TEAM` registration modes, `LIMITED` vs. `UNLIMITED` capacity modes, dynamic versioned registration forms (7 field types), club-reviewed hackathon team applications, expiring single-use member invitations, and transactional `OutboxEvent` email dispatch. |
| **Optional Extensions** | Ticket `CANCELLED` and `EXPIRED` states, participant self-cancellation, event reminders, and optional **Google Sheets** synchronization (with **PostgreSQL** always remaining the single source of truth). |

---

## 2. Role-Based Access Control (RBAC)

A single `User` account can hold different responsibilities across contexts without rigid user-class inheritance:

| Role | Scope | Key Capabilities & Enforcement |
|---|---|---|
| **University Administrator** | Platform-wide (`PlatformRole`) | Create, update, activate, and suspend clubs; assign/reassign club managers; manage users & global roles; oversee all club events; view platform-wide analytics. |
| **Club Manager** | Club-scoped (`ClubMembership`) | Manage their own club profile & members; create, configure, and publish events (`INDIVIDUAL`/`TEAM`, `LIMITED`/`UNLIMITED`); configure speakers, mentors, and jury (`EventPerson`); configure ticket categories & versioned forms; assign event organizers & permissions; review, accept, or reject hackathon team applications; view club stats. *Backend enforces club ownership on every operation.* |
| **Event Organizer** | Per-event (`EventOrganizer` + `OrganizerPermission`) | Granted explicit per-event permissions: `SCAN_TICKETS`, `VIEW_PARTICIPANTS`, `VIEW_FORM_RESPONSES`, `VIEW_ATTENDANCE`, `EXPORT_PARTICIPANTS`. *Must pass both event assignment AND permission checks.* |
| **Participant** | Self-scoped | Browse published events & outdoor weather forecasts; reserve free conference tickets; submit hackathon team applications as team leader; accept expiring email invitations to link accounts; view personal QR tickets in **My Tickets** and in-app notifications. |

---

## 3. Core Workflows: Conferences vs. Hackathons

Event managers configure two **independent** axes on every `Event`:
- **Registration Type:** `INDIVIDUAL` (automatic issuance) vs. `TEAM` (club-reviewed application)
- **Ticket Availability:** `LIMITED` (strict atomic `capacity`) vs. `UNLIMITED` (no quota cap, still enforces `registration_status` and `registration_deadline`)

### Workflow A — Conferences & Workshops (`registration_type = INDIVIDUAL`)
1. Participant opens a published event and clicks **"Reserve Ticket"**.
2. Backend loads the active version of the event's dynamic `EventForm`.
3. Participant submits their answers; backend validates inputs against the active form schema.
4. Inside an atomic PostgreSQL transaction, the backend verifies the user does not already hold an active ticket for that event and, if `capacity_type = LIMITED`, atomically reserves 1 seat.
5. Backend issues a `VALID` ticket with a unique **HMAC-SHA256** signed QR token, links the `FormResponse` to that exact form version, queues a confirmation email via `OutboxEvent`, and displays the QR ticket immediately in **My Tickets** (*no manual club approval*).

### Workflow B — Hackathons & Competitions (`registration_type = TEAM`)
1. **Team Submission (`PENDING`):** The team leader clicks **"Apply as a Team"**, enters the team name, identifies themselves as leader, lists all member names and unique emails (validated against `minimum_team_size`..`maximum_team_size`), and completes the event form. The application starts as `PENDING`, consuming **0 capacity** and generating **0 QR tickets**.
2. **Club Manager Review:** Only managers of the owning club can view the team, member list, and form responses on the review dashboard, and either **Accept** or **Reject** the application.
3. **Rejection (`REJECTED`):** Records the decision timestamp, reviewing manager, and optional reason; notifies the team leader; consumes **0 capacity** and generates **0 tickets**.
4. **Atomic Acceptance (`ACCEPTED`):** Inside a row-locked transaction, the backend verifies the application is still `PENDING` and, if `LIMITED`, atomically reserves **all `N` seats** for the team at once (preventing partial acceptance or concurrent overbooking across managers). Upon commit, it creates **`N` individual `Ticket` records** with **`N` distinct signed QR tokens** (never one shared QR code) and generates expiring, single-use `TeamInvitation` tokens (`token_hash`).
5. **Secure Account Linking:** Each member receives an acceptance email with a secure invitation link (containing no QR tokens or sensitive data). After signing in or registering with the **exact invited email**, the member verifies the token and accesses their personal QR ticket in **My Tickets**.

---

## 4. Security, Integrity & Integrations

- **Cryptographic QR Access Control:** Every QR code carries an HMAC-SHA256 signed payload. At entry, the backend verifies JWT authentication, event organizer assignment, `SCAN_TICKETS` permission, QR signature, and event ID match, then executes an atomic `UPDATE tickets SET status = 'USED', checked_in_at = NOW() WHERE ... AND status = 'VALID'`. Repeated scans never revert a ticket to `VALID` and immediately return `409 Conflict` (`"Already scanned at HH:MM"`). Every accepted and rejected scan is persisted in `AttendanceLog`.
- **Dynamic Versioned Registration Forms:** Supports `TEXT`, `EMAIL`, `NUMBER`, `DROPDOWN`, `MULTIPLE_CHOICE`, `CHECKBOX`, and `DATE`. Editing a form creates a new `EventForm` version so previously submitted `FormResponse` records always remain bound to the version active at submission time.
- **Open-Meteo Weather Integration:** Automatically fetches 7-day forecasts from `api.open-meteo.com` (free, keyless) for outdoor events, using DB caching (`weather_cache_json`, `weather_cached_at`), strict timeouts, and graceful degradation.
- **Reliable Async Notifications (`OutboxEvent`):** Covers individual confirmations, team application receipts, club manager alerts, team acceptance/rejection notices, secure invitation links, account-linking confirmations, event updates, and reminders without failing committed DB transactions if the email provider is temporarily slow.

---

## 5. System Architecture & Technology Stack

| Layer | Technology | Role & Design Notes |
|---|---|---|
| **Frontend** | React + Vite, Tailwind CSS, Zustand / Context API | Responsive participant portal, mobile-first camera QR scanner, club review dashboard, cold-start UX handling. Hosted on **Vercel** *(design choice within PDF free-tier options)*. |
| **Backend API** | Python 3.12+, FastAPI, Uvicorn | Layered REST architecture (`Routes -> Services -> Models/Repositories`), automatic OpenAPI (`/docs`), `GET /health` cold-start probe. Hosted on **Render** *(free-tier choice)*. |
| **Data & Migrations** | PostgreSQL 16, SQLAlchemy ORM, Alembic, Pydantic v2 | 24 normalized domain tables, partial unique indexes, row-level locking (`SELECT ... FOR UPDATE`), N+1 prevention (`joinedload`/`selectinload`). Hosted on **Neon** *(persistent free-tier PostgreSQL)*. |
| **Security** | JWT, Argon2 / bcrypt, `qrcode` + HMAC-SHA256 | Strict RBAC & ownership validation, zero SQL string concatenation, environment-based secrets (`.env.example`). |
| **CI/CD & Quality** | GitHub, GitHub Actions, `ruff`, `black`, `ESLint`, `Prettier`, `pytest` | Automated linting, unit & integration tests, and production frontend build checks on every push/PR. |
| **External APIs** | Open-Meteo, Email Provider (SMTP/API), Google Sheets API *(optional)* | Weather forecasting (mandatory), async transactional emails, and optional Google Sheets export. |

---

## 6. UML Architecture & Visual Diagrams

All diagrams below are maintained as editable PlantUML sources in [`docs/uml/`](docs/uml/README.md) with matching vector SVG, high-DPI PNG, and vector PDF exports.

### 1. Use Case Diagram

Captures all 4 primary actors (`University Administrator`, `Club Manager`, `Event Organizer`, `Participant`), external systems (`Email Provider`, `Open-Meteo Weather API`, `Google Sheets API`), club-ownership and per-event RBAC `<<include>>` constraints, and both conference and hackathon registration workflows.

![EventCheck Use Case Diagram](docs/uml/01-use-case.png)

> Source & Exports: [`01-use-case.puml`](docs/uml/01-use-case.puml) · [`01-use-case.svg`](docs/uml/01-use-case.svg) · [`01-use-case.pdf`](docs/uml/01-use-case.pdf)

---

### 2. Domain Class Diagram

Serves as the blueprint for our SQLAlchemy ORM models across **24 domain tables** and **18 enumerations**, modeling multi-club memberships, per-event organizer permissions, hackathon `Team`/`TeamMember`/`TeamApplication`/`TeamInvitation` entities, nullable `Ticket.participant_id` for post-acceptance account linking, versioned forms (`EventForm` -> `FormField`, `FormResponse` -> `FormAnswer`), `AttendanceLog`, `OutboxEvent`, and optional `GoogleSheetIntegration`/`SheetSyncLog`.

![EventCheck Domain Class Diagram](docs/uml/02-class-diagram.png)

> Source & Exports: [`02-class-diagram.puml`](docs/uml/02-class-diagram.puml) · [`02-class-diagram.svg`](docs/uml/02-class-diagram.svg) · [`02-class-diagram.pdf`](docs/uml/02-class-diagram.pdf)

---

### 3. QR Ticket Check-In Sequence Diagram

Traces the numbered (`1–59`) runtime interaction from mobile QR scan to database commit, covering all authorization checks (`401`, `403`), cryptographic HMAC-SHA256 validation (`INVALID_QR`, `WRONG_EVENT`), atomic `VALID -> USED` update, duplicate scan rejection (`409 "Already scanned at HH:MM"`), audit logging, and optional post-commit async Google Sheets sync.

![EventCheck QR Check-In Sequence Diagram](docs/uml/03-qr-checkin-sequence.png)

> Source & Exports: [`03-qr-checkin-sequence.puml`](docs/uml/03-qr-checkin-sequence.puml) · [`03-qr-checkin-sequence.svg`](docs/uml/03-qr-checkin-sequence.svg) · [`03-qr-checkin-sequence.pdf`](docs/uml/03-qr-checkin-sequence.pdf)

---

### 4. Ticket Lifecycle State Machine

Distinguishes the mandatory core lifecycle (`[*] -> VALID -> USED` with irreversible consumption) from optional extensions (`CANCELLED`, `EXPIRED`), and specifies the guard conditions for both `INDIVIDUAL` automatic reservations and `TEAM` club-approved issuance.

![EventCheck Ticket Lifecycle State Machine](docs/uml/04-ticket-state-machine.png)

> Source & Exports: [`04-ticket-state-machine.puml`](docs/uml/04-ticket-state-machine.puml) · [`04-ticket-state-machine.svg`](docs/uml/04-ticket-state-machine.svg) · [`04-ticket-state-machine.pdf`](docs/uml/04-ticket-state-machine.pdf)

---

### 5. Registration & Hackathon Approval Activity Diagram

Contrasts the end-to-end decision logic across swimlanes (`Participant / Team Leader`, `Backend API`, `PostgreSQL`, `Async Worker / Email`, `Club Manager`): immediate `INDIVIDUAL` reservation (`LIMITED` vs. `UNLIMITED`) versus `TEAM` application submission (`PENDING`), Club Manager review (`Reject` vs. atomic `N`-seat `Accept`), and secure member invitation linking.

![EventCheck Registration and Approval Activity Diagram](docs/uml/05-reservation-activity.png)

> Source & Exports: [`05-reservation-activity.puml`](docs/uml/05-reservation-activity.puml) · [`05-reservation-activity.svg`](docs/uml/05-reservation-activity.svg) · [`05-reservation-activity.pdf`](docs/uml/05-reservation-activity.pdf)

---

### 6. Deployment & Component Architecture Diagram

Illustrates the deployed free-tier topology across client browsers, **Vercel** (React + Vite), **Render** (FastAPI, Auth/RBAC, Ticketing/Teams/QR, Weather, SQLAlchemy, Alembic, Outbox Worker), **Neon** (PostgreSQL 16 over TLS), **GitHub Actions** CI/CD, and external APIs (**Open-Meteo**, Email Provider, optional Google Sheets).

![EventCheck Deployment and Component Architecture Diagram](docs/uml/06-deployment.png)

> Source & Exports: [`06-deployment.puml`](docs/uml/06-deployment.puml) · [`06-deployment.svg`](docs/uml/06-deployment.svg) · [`06-deployment.pdf`](docs/uml/06-deployment.pdf)

---

## 7. Backend Setup, Architecture & Current Status

### Current Implementation Status

| Component | Status | Notes |
|---|---|---|
| **UML Architecture Package** | Implemented | 6 PlantUML diagrams + exports in `docs/uml/` |
| **Database Models & Alembic Migrations** | Implemented | 22 SQLAlchemy 2.x models, 17 enums, composite FKs, partial unique indexes (`56edd89cf666`, `1a6f3f140142`) |
| **Authentication & RBAC Foundation** | Implemented | Argon2 password hashing, JWT auth, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, reusable RBAC dependencies |
| **Backend CI** | Implemented | `.github/workflows/backend-ci.yml` (Ruff, Black, pytest) |
| **Clubs, Events, Forms, Reservations & QR Check-In** | Not yet implemented | Planned for upcoming milestones |
| **Notifications, Outbox Worker, Open-Meteo & Frontend** | Not yet implemented | Planned for upcoming milestones |

### Layered Architecture

The backend follows a strict layered architecture:

```text
API Routes (app/api/routes/) -> Services (app/services/) -> Repositories (app/repositories/) -> Models (app/models/)
```

### Environment Variables

Copy `.env.example` to `.env` at the repository root and configure your local values (never commit `.env`):

- **App:** `APP_NAME`, `APP_ENV`, `DEBUG`, `API_V1_PREFIX` (`/api/v1`), `CORS_ORIGINS`
- **Database:** `DATABASE_URL` (`postgresql+psycopg://...`), optional `TEST_DATABASE_URL` for isolated PostgreSQL integration tests
- **Security:** `JWT_SECRET_KEY` (must be >= 32 random chars when `APP_ENV=production`), `JWT_ALGORITHM` (`HS256`), `ACCESS_TOKEN_EXPIRE_MINUTES` (`60`)

### Local Setup & Running the Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"

# Apply Alembic migrations to your configured PostgreSQL database
alembic upgrade head

# Seed initial platform roles (USER, UNIVERSITY_ADMIN) and organizer permissions
python -m app.db.seed

# Start FastAPI development server
uvicorn app.main:app --reload
```

- **Health Check:** `GET /health`
- **Interactive OpenAPI Docs:** `GET /docs` (and `GET /redoc`)

### Implemented Authentication & Authorization Endpoints

- `POST /api/v1/auth/register` — Public JSON registration (`email`, `password`, `full_name`, optional `student_id`). Normalizes email, hashes password with Argon2, rejects role-assignment fields (`422`), rejects duplicate emails (`409`), and always assigns the `USER` platform role server-side.
- `POST /api/v1/auth/login` — Public JSON login (`email`, `password`). Verifies Argon2 hash (with dummy-hash timing protection for unknown emails), rejects inactive accounts, and returns `{"access_token": "...", "token_type": "bearer"}` (`401` on failure).
- `GET /api/v1/auth/me` — Protected endpoint requiring `Authorization: Bearer <token>`. Validates JWT signature, expiration, UUID `sub` claim, and active user status, returning `UserResponse` without `password_hash`.

### Reusable Authorization Rules (`app/core/dependencies.py`)

- `require_university_admin` — Requires `PlatformRole.code == "UNIVERSITY_ADMIN"` (global access).
- `require_club_manager` — Requires `UNIVERSITY_ADMIN` or an active `ClubMembership` (`role=MANAGER`, `is_active=True`) for the target `club_id`.
- `require_event_permission(permission_code)` — Requires an active `EventOrganizer` assignment on the target `event_id` with the exact `PermissionCode`: `SCAN_TICKETS`, `VIEW_PARTICIPANTS`, `VIEW_FORM_RESPONSES`, `VIEW_ATTENDANCE`, or `EXPORT_PARTICIPANTS`.
- `ensure_resource_owner` — Enforces `current_user.id == owner_user_id` (`403` otherwise).

### Running Quality Checks & Tests

```powershell
cd backend
ruff check app tests
black --check app tests
pytest -v
```

> **Note on PostgreSQL Tests:** `tests/test_postgresql_integration.py` runs only when `TEST_DATABASE_URL` is set to an isolated PostgreSQL test database (never `DATABASE_URL`) and skips automatically in environments without `TEST_DATABASE_URL` (such as GitHub Actions).

---

## 8. Repository Structure

```text
EventCheck/
├── .env.example                       # Documented environment variable placeholders
├── .gitignore                         # Python, venv, .env, IDE, OS & cache ignores
├── .github/
│   └── workflows/
│       └── backend-ci.yml             # Ruff, Black & pytest CI on main pushes/PRs
├── README.md                          # Project overview, backend setup & UML architecture
├── docs/
│   └── uml/                           # 6 PlantUML diagrams, SVG/PNG/PDF exports & guide
└── backend/
    ├── pyproject.toml                 # Python 3.12+ dependencies, Ruff, Black & pytest config
    ├── alembic.ini                    # Alembic configuration
    ├── alembic/                       # Migration environment & versioned revisions
    ├── app/
    │   ├── main.py                    # FastAPI app factory, CORS & router mounting
    │   ├── api/                       # API router & versioned route handlers
    │   ├── core/                      # Settings, Argon2/JWT security & RBAC dependencies
    │   ├── db/                        # SQLAlchemy Base, session factory & seed script
    │   ├── models/                    # SQLAlchemy 2.x ORM models & enums
    │   ├── repositories/              # User & authorization data-access queries
    │   ├── schemas/                   # Pydantic v2 request/response schemas
    │   └── services/                  # Auth & authorization business logic
    └── tests/                         # Unit, API, constraint & PostgreSQL integration tests
```

For the full **Requirements-to-UML Traceability Matrix**, source-of-truth breakdown, and instructions for editing or re-rendering PlantUML diagrams, see [`docs/uml/README.md`](docs/uml/README.md).
