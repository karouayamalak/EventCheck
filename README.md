# EventCheck — University Event Management, Ticketing & QR Access Control Platform

[![UML Package](https://img.shields.io/badge/UML-6%20PlantUML%20Diagrams-0F766E?style=flat-square)](docs/uml/README.md)
[![Combined PDF](https://img.shields.io/badge/PDF-Download%20All%20Diagrams-1D4ED8?style=flat-square)](docs/uml/EventCheck-UML-Diagrams.pdf)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy-009688?style=flat-square)](#5-system-architecture--technology-stack)
[![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20Vite-61DAFB?style=flat-square)](#5-system-architecture--technology-stack)
[![Database](https://img.shields.io/badge/Database-PostgreSQL%20%2B%20Neon-336791?style=flat-square)](#5-system-architecture--technology-stack)

**EventCheck** is a university event management, free ticketing, hackathon team approval, and QR access-control platform designed for student clubs and university administration.

Instead of relying on fragmented registration forms, manual spreadsheets, and unverified screenshots at event entrances, EventCheck is designed around **atomic capacity guarantees**, **granular role-based access control (RBAC)**, **cryptographically signed single-use QR tickets**, and **distinct registration workflows** for conferences and hackathons.

> **Current Repository Phase:** Milestone 1 (Database & Alembic Migrations), Milestone 2 (Authentication, JWT & RBAC Foundation), Milestone 3 (Club, Event Lifecycle & Ticket Category Management), Milestone 4 (Individual Ticket Reservations & QR Token Security), Milestone 5 (Hackathon Team Management), Milestone 6 (QR Scanner & Attendance), and Milestone 7 (Dynamic Registration Forms & Notifications / Transactional Outbox) implemented.
>
> The workflows and architecture described in this README represent the intended platform design unless explicitly marked as implemented in the current implementation-status section.
>
> Full UML diagram package: **[EventCheck-UML-Diagrams.pdf](docs/uml/EventCheck-UML-Diagrams.pdf)**.

---

## Table of Contents

1. [Project Vision & Scope](#1-project-vision--scope)
2. [Role-Based Access Control (RBAC)](#2-role-based-access-control-rbac)
3. [Core Workflows: Conferences vs. Hackathons](#3-core-workflows-conferences-vs-hackathons)
4. [Security, Integrity & Integrations](#4-security-integrity--integrations)
5. [System Architecture & Technology Stack](#5-system-architecture--technology-stack)
6. [UML Architecture & Visual Diagrams](#6-uml-architecture--visual-diagrams)
7. [Backend Setup, Architecture & Current Status](#7-backend-setup-architecture--current-status)
8. [Repository Structure](#8-repository-structure)
9. [Project Management & Kanban](#9-project-management--kanban)

---

## 1. Project Vision & Scope

University clubs organize high-demand **conferences and workshops** alongside selective **hackathons and competitions**. EventCheck aims to model real-world campus operations while remaining aligned with its software engineering specification.

| Layer | What Is Included |
|---|---|
| **Mandatory Core Requirements** | Free ticketing (no payments), atomic capacity management, maximum one ticket per participant per event, cryptographically signed QR tickets, atomic `VALID -> USED` entry validation, duplicate-scan detection, Open-Meteo forecasts for outdoor events, layered Python API, React/Vite frontend, and free-tier deployment. |
| **Platform Architecture Extensions** | Four-level access-control model (`University Administrator`, `Club Manager`, `Event Organizer`, `Participant`), individual and team registration modes, limited and unlimited capacity modes, dynamic versioned registration forms, club-reviewed hackathon applications, expiring single-use member invitations, and transactional `OutboxEvent` email dispatch. |
| **Optional Extensions** | Ticket `CANCELLED` and `EXPIRED` states, participant self-cancellation, event reminders, and optional Google Sheets synchronization. PostgreSQL remains the intended single source of truth. |

**Implementation note:** These are project requirements and design goals. Features not listed as implemented in Section 7 are not yet available as completed application functionality.

---

## 2. Role-Based Access Control (RBAC)

A single `User` account can hold different responsibilities across contexts without relying on rigid user-class inheritance.

| Role | Scope | Key Capabilities & Enforcement |
|---|---|---|
| **University Administrator** | Platform-wide (`PlatformRole`) | Intended to create, update, activate, and suspend clubs; assign club managers; manage users and global roles; oversee club events; and view platform-wide analytics. |
| **Club Manager** | Club-scoped (`ClubMembership`) | Intended to manage their own club profile and members, create and configure events, manage speakers and mentors (`EventPerson`), configure ticket categories and forms, assign organizers, review hackathon applications, and view club statistics. Backend authorization is designed to enforce club ownership. |
| **Event Organizer** | Per-event (`EventOrganizer` + `OrganizerPermission`) | Receives explicit event-level permissions: `SCAN_TICKETS`, `VIEW_PARTICIPANTS`, `VIEW_FORM_RESPONSES`, `VIEW_ATTENDANCE`, and `EXPORT_PARTICIPANTS`. Access requires both an active event assignment and the relevant permission. |
| **Participant** | Self-scoped | Intended to browse published events, reserve tickets, submit hackathon applications, accept invitations, view personal QR tickets, and receive notifications. |

**Current implementation:** The authentication, reusable authorization foundation, and club/event/category management APIs are implemented. Dynamic forms, ticket reservations, hackathon team applications, QR check-in, and organizer permission endpoints are not yet implemented.

---

## 3. Core Workflows: Conferences vs. Hackathons

The intended design uses two independent configuration axes for each `Event`:

- **Registration Type:** `INDIVIDUAL` (automatic reservation) or `TEAM` (club-reviewed application).
- **Ticket Availability:** `LIMITED` (strict capacity enforcement) or `UNLIMITED` (no quota cap, while still respecting registration status and deadlines).

### Workflow A — Conferences & Workshops (`registration_type = INDIVIDUAL`)

1. A participant opens a published event and selects **Reserve Ticket**.
2. The backend loads the active version of the event's dynamic `EventForm`.
3. The participant submits their answers, which are validated against the active form schema.
4. Within an atomic PostgreSQL transaction, the backend checks that the participant does not already hold an active ticket for the event. If capacity is limited, it reserves one seat atomically.
5. The intended system issues a `VALID` ticket with a unique HMAC-SHA256-signed QR token, links the `FormResponse` to the form version used at submission, queues a confirmation email through `OutboxEvent`, and displays the ticket in **My Tickets**.

Individual reservations are designed to require no manual club approval.

### Workflow B — Hackathons & Competitions (`registration_type = TEAM`)

1. **Team Submission (`PENDING`):** The team leader submits the team name, member details, unique email addresses, and event form responses. The application starts as `PENDING`, consumes zero ticket capacity, and generates no QR tickets.
2. **Club Manager Review:** Only managers of the owning club should be able to review the team application and its form responses.
3. **Rejection (`REJECTED`):** The decision timestamp, reviewing manager, and optional reason are recorded. The team leader is notified. No capacity is consumed and no tickets are generated.
4. **Atomic Acceptance (`ACCEPTED`):** Within a transaction, the backend verifies that the application is still pending. If capacity is limited, it reserves all required team seats together, preventing partial acceptance and concurrent overbooking. After successful acceptance, the intended system creates individual ticket records and distinct signed QR tokens for each member.
5. **Secure Account Linking:** Each member receives an acceptance email with a secure invitation link. After signing in or registering with the invited email address, the member can link their account and access their personal ticket.

**Important design decision:** Hackathon members receive individual tickets, not one shared team QR code. Pending and rejected applications do not consume ticket capacity.

---

## 4. Security, Integrity & Integrations

The following describes the intended security and integration design. Features not listed as implemented in Section 7 remain planned.

- **Cryptographic QR Access Control:** Each QR ticket is designed to carry an HMAC-SHA256-signed payload. At entry, the backend should verify the organizer's authentication, event assignment, `SCAN_TICKETS` permission, QR signature, and event ID. A successful scan should atomically transition the ticket from `VALID` to `USED`. Repeated scans should be rejected with a `409 Conflict` response and an `"Already scanned at HH:MM"` message. Accepted and rejected scans are intended to be recorded in `AttendanceLog`.

- **Dynamic Versioned Registration Forms:** The planned form system supports `TEXT`, `EMAIL`, `NUMBER`, `DROPDOWN`, `MULTIPLE_CHOICE`, `CHECKBOX`, and `DATE`. Editing a form creates a new `EventForm` version so previously submitted responses remain associated with the version active at submission time.

- **Open-Meteo Weather Integration:** The platform is designed to retrieve seven-day forecasts from the free, keyless `api.open-meteo.com` API for outdoor events. Planned safeguards include database caching, request timeouts, and graceful degradation.

- **Reliable Asynchronous Notifications (`OutboxEvent`):** The intended notification system covers individual confirmations, team application receipts, manager alerts, acceptance and rejection notices, invitation links, event updates, and reminders. An outbox-based approach is planned to prevent temporary email-provider failures from affecting committed database transactions.

---

## 5. System Architecture & Technology Stack

The following table describes the selected technologies and intended architecture. Deployment providers are planned choices, not confirmation of a completed public deployment.

| Layer | Technology | Role & Design Notes |
|---|---|---|
| **Frontend** | React + Vite, Tailwind CSS, Zustand / Context API | Planned responsive participant portal, mobile-friendly QR scanner, and club review dashboard. Vercel is the intended hosting option. |
| **Backend API** | Python 3.12+, FastAPI, Uvicorn | Implemented FastAPI foundation with a layered REST architecture, automatic OpenAPI documentation, and `GET /health`. Render is the intended hosting option. |
| **Data & Migrations** | PostgreSQL, SQLAlchemy ORM, Alembic, Pydantic v2 | Implemented PostgreSQL integration, 22 SQLAlchemy models, and versioned database migrations. Neon is the current PostgreSQL provider. |
| **Security** | JWT, Argon2 (`pwdlib`), `python-jose` | Implemented password hashing, JWT authentication, and reusable authorization foundations. HMAC-SHA256 QR signing is part of the planned ticketing design. |
| **CI & Quality** | GitHub, GitHub Actions, Ruff, Black, pytest | Implemented backend CI for linting, formatting checks, and automated tests. Frontend checks are planned for a later milestone. |
| **External APIs** | Open-Meteo, Email Provider, Google Sheets API (optional) | Planned weather forecasts, asynchronous email notifications, and optional spreadsheet synchronization. |

### Architectural Principles

- **Layered backend:** API routes, services, repositories, and ORM models have separate responsibilities.
- **Database integrity:** PostgreSQL constraints, foreign keys, indexes, and migrations protect persisted data.
- **Security by design:** Passwords are hashed, JWTs are validated, and authorization checks are scoped to the relevant resources.
- **Transactional operations:** Critical operations such as ticket reservation and check-in are designed to use database transactions.
- **Configuration through environment variables:** Secrets and environment-specific settings are not committed to the repository.

---

## 6. UML Architecture & Visual Diagrams

The UML package documents the intended system architecture and requirements. Editable PlantUML sources and their exports are maintained in [`docs/uml/`](docs/uml/README.md).

### 1. Use Case Diagram

Captures the four primary actors (`University Administrator`, `Club Manager`, `Event Organizer`, and `Participant`), external systems (`Email Provider`, `Open-Meteo Weather API`, and optional `Google Sheets API`), club-ownership rules, event-level authorization, and the two registration workflows.

![EventCheck Use Case Diagram](docs/uml/01-use-case.png)

> Source & Exports: [`01-use-case.puml`](docs/uml/01-use-case.puml) · [`01-use-case.svg`](docs/uml/01-use-case.svg) · [`01-use-case.pdf`](docs/uml/01-use-case.pdf)

---

### 2. Domain Class Diagram

Documents the domain model, including users, clubs, memberships, events, organizer permissions, ticket categories, tickets, hackathon teams, applications, invitations, forms, attendance records, and notifications.

The conceptual design also includes optional future Google Sheets integration entities. The current SQLAlchemy implementation contains **22 models and 17 enumerations**; optional future entities should not be interpreted as already implemented database models.

![EventCheck Domain Class Diagram](docs/uml/02-class-diagram.png)

> Source & Exports: [`02-class-diagram.puml`](docs/uml/02-class-diagram.puml) · [`02-class-diagram.svg`](docs/uml/02-class-diagram.svg) · [`02-class-diagram.pdf`](docs/uml/02-class-diagram.pdf)

---

### 3. QR Ticket Check-In Sequence Diagram

Describes the intended interaction from a mobile QR scan to database validation and commit. It documents authentication and authorization checks, HMAC-SHA256 verification, event matching, atomic `VALID -> USED` ticket transitions, duplicate-scan rejection, audit logging, and optional post-commit spreadsheet synchronization.

![EventCheck QR Check-In Sequence Diagram](docs/uml/03-qr-checkin-sequence.png)

> Source & Exports: [`03-qr-checkin-sequence.puml`](docs/uml/03-qr-checkin-sequence.puml) · [`03-qr-checkin-sequence.svg`](docs/uml/03-qr-checkin-sequence.svg) · [`03-qr-checkin-sequence.pdf`](docs/uml/03-qr-checkin-sequence.pdf)

---

### 4. Ticket Lifecycle State Machine

Distinguishes the mandatory ticket lifecycle (`VALID -> USED`) from optional future states such as `CANCELLED` and `EXPIRED`. It also documents the intended issuance rules for individual reservations and club-approved team applications.

![EventCheck Ticket Lifecycle State Machine](docs/uml/04-ticket-state-machine.png)

> Source & Exports: [`04-ticket-state-machine.puml`](docs/uml/04-ticket-state-machine.puml) · [`04-ticket-state-machine.svg`](docs/uml/04-ticket-state-machine.svg) · [`04-ticket-state-machine.pdf`](docs/uml/04-ticket-state-machine.pdf)

---

### 5. Registration & Hackathon Approval Activity Diagram

Contrasts the intended individual reservation and team application workflows across the participant, backend, PostgreSQL, asynchronous email worker, and club manager. It includes limited and unlimited capacity decisions, pending applications, rejection, atomic team acceptance, and secure member invitation linking.

![EventCheck Registration and Approval Activity Diagram](docs/uml/05-reservation-activity.png)

> Source & Exports: [`05-reservation-activity.puml`](docs/uml/05-reservation-activity.puml) · [`05-reservation-activity.svg`](docs/uml/05-reservation-activity.svg) · [`05-reservation-activity.pdf`](docs/uml/05-reservation-activity.pdf)

---

### 6. Deployment & Component Architecture Diagram

Illustrates the **target deployment architecture**, including client browsers, Vercel (React + Vite), Render (FastAPI), Neon (PostgreSQL), GitHub Actions, and external services such as Open-Meteo and an email provider. These are planned deployment components, not a claim that the complete platform is already deployed.

![EventCheck Deployment and Component Architecture Diagram](docs/uml/06-deployment.png)

> Source & Exports: [`06-deployment.puml`](docs/uml/06-deployment.puml) · [`06-deployment.svg`](docs/uml/06-deployment.svg) · [`06-deployment.pdf`](docs/uml/06-deployment.pdf)

---

## 7. Backend Setup, Architecture & Current Status

### Current Implementation Status

| Component | Status | Notes |
|---|---|---|
| **UML Architecture Package** | Implemented | Six PlantUML diagrams and their exports in `docs/uml/`. |
| **Database Models & Alembic Migrations** | Implemented | 22 SQLAlchemy 2.x models, 17 enums, composite foreign keys, partial unique indexes, and database integrity constraints. |
| **Authentication & JWT** | Implemented | Argon2 password hashing, JWT creation and validation, registration, login, and current-user endpoint. |
| **Authorization Foundation** | Implemented | Reusable university-admin, club-manager, event-permission, and resource-ownership checks. |
| **Backend CI** | Implemented | `.github/workflows/backend-ci.yml` runs Ruff, Black, and pytest. |
| **Club Management** | Implemented | Club CRUD, admin status updates (`PENDING`/`ACTIVE`/`SUSPENDED`), and club manager assignment/deactivation. |
| **Event Lifecycle & Ticket Categories** | Implemented | Event creation under active clubs, visibility rules, publish/cancel lifecycle, and row-locked category quota management. |
| **Individual Ticket Reservations & QR Signing** | Implemented | Atomic `INDIVIDUAL` event reservations, cancellation with counter integrity, participant ticket listing/retrieval, and HMAC-SHA256 QR token signing with SHA-256 hash storage. |
| **QR Check-In Scanner, Organizers & Attendance** | Implemented | Event organizer permission management (`SCAN_TICKETS`, `VIEW_ATTENDANCE`), atomic single-use QR check-in (`POST /check-in`), paginated attendance logs, and database-aggregated attendance statistics. |
| **Dynamic Registration Forms** | Implemented | Versioned event registration forms (`FieldType`: `TEXT` with `validation_rules_json`, `EMAIL`, `NUMBER`, `DROPDOWN`, `MULTIPLE_CHOICE`, `CHECKBOX`, `DATE`), activation/deactivation, public active-form retrieval, ticket/team-application form submissions, and organizer response listing (`VIEW_FORM_RESPONSES`). |
| **Hackathon Team Management (Creation, Invitations, Submission, Review & Ticket Issuance)** | Implemented | Team creation, member invitations (hashed single-use tokens), application submission, manager listing/rejection, and atomic acceptance with per-member `Standard` ticket + QR issuance. |
| **Notifications & Transactional Outbox** | Implemented | Authenticated notification listing, filtering, unread counts, mark-read/mark-all-read endpoints, and transactional outbox with recipient snapshots, `FOR UPDATE SKIP LOCKED` worker concurrency, savepoint idempotency (`uq_notifications_outbox_user`), and retry limits. |
| **Open-Meteo Weather Integration** | Not yet implemented | Planned for an upcoming development milestone. |
| **Frontend & Frontend Integration** | Not yet implemented | React/Vite frontend integration is planned (independent local repo in `frontend/` is git-ignored). |
| **Public Application Deployment** | Not yet completed | Deployment architecture and hosting choices are documented for a later milestone. |

### Layered Architecture

The backend follows a layered architecture:

```text
API Routes (app/api/routes/)
        |
        v
Services (app/services/)
        |
        v
Repositories (app/repositories/)
        |
        v
Models (app/models/)
```

- **API Routes:** Handle HTTP requests, responses, and dependency injection.
- **Services:** Contain business logic and coordinate application operations.
- **Repositories:** Encapsulate database queries and data-access operations.
- **Models:** Define the SQLAlchemy ORM entities and relationships.

### Environment Variables

Copy `.env.example` to `.env` at the repository root and configure your local values. Never commit `.env` or expose its secrets.

Main configuration variables include:

- **Application:** `APP_NAME`, `APP_ENV`, `DEBUG`, `API_V1_PREFIX`, `CORS_ORIGINS`
- **Database:** `DATABASE_URL` (`postgresql+psycopg://...`)
- **Testing:** Optional `TEST_DATABASE_URL` for an isolated PostgreSQL integration-test database
- **Security:** `JWT_SECRET_KEY`, `JWT_ALGORITHM` (default `HS256`), `ACCESS_TOKEN_EXPIRE_MINUTES` (default `60`), `QR_HMAC_SECRET_KEY`

In production, both `JWT_SECRET_KEY` and `QR_HMAC_SECRET_KEY` must be sufficiently strong random values (at least 32 characters). The application rejects insecure placeholder or short secrets.

### Local Setup & Running the Backend

Requirements: Python 3.12 or later and access to a configured PostgreSQL database.

From the repository root, create your local environment file using `.env.example`, then run:

```powershell
# Create and activate the virtual environment
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install the backend and development dependencies
python -m pip install -e ".[dev]"

# Apply database migrations
alembic upgrade head

# Seed initial platform roles and organizer permissions
python -m app.db.seed

# Start the FastAPI development server
uvicorn app.main:app --reload
```

Available endpoints:

- **Health Check:** `GET /health`
- **Interactive OpenAPI Documentation:** `GET /docs`
- **Alternative API Documentation:** `GET /redoc`

### Implemented Authentication Endpoints

- **`POST /api/v1/auth/register`** — Public JSON registration using `email`, `password`, `full_name`, and optional `student_id`. Normalizes email, hashes the password with Argon2, rejects unsupported role-assignment fields, rejects duplicate email addresses, and assigns the ordinary `USER` platform role on the server side.

- **`POST /api/v1/auth/login`** — Public JSON login using `email` and `password`. Verifies the password hash, uses dummy-hash verification for unknown email addresses to reduce timing differences, rejects inactive accounts, and returns an access token.

  Successful response:

  ```json
  {
    "access_token": "...",
    "token_type": "bearer"
  }
  ```

  Authentication failures return `401 Unauthorized`.

- **`GET /api/v1/auth/me`** — Protected endpoint requiring `Authorization: Bearer <token>`. Validates the JWT signature, expiration, UUID `sub` claim, and active user status. Returns the authenticated user's public information without exposing `password_hash`.

### Implemented Club Management Endpoints (`/api/v1/clubs`)

- **`POST /api/v1/clubs`** — Create a club (`UNIVERSITY_ADMIN` only; `409` on duplicate name/slug).
- **`GET /api/v1/clubs`** — List `ACTIVE` clubs publicly, or filter across all statuses as `UNIVERSITY_ADMIN`.
- **`GET /api/v1/clubs/{club_id}`** — Retrieve an `ACTIVE` club publicly, or any club as `UNIVERSITY_ADMIN` or an active `MANAGER` of that club.
- **`PATCH /api/v1/clubs/{club_id}`** — Update club profile (`name`, `description`, `logo_url`) as owning `Club Manager` or `UNIVERSITY_ADMIN`.
- **`PATCH /api/v1/clubs/{club_id}/status`** — Update administrative status (`PENDING`, `ACTIVE`, `SUSPENDED`) as `UNIVERSITY_ADMIN` only.
- **`GET /api/v1/clubs/{club_id}/managers`** — List active manager memberships (owning `Club Manager` or `UNIVERSITY_ADMIN`).
- **`POST /api/v1/clubs/{club_id}/managers`** — Assign or reactivate a user as club `MANAGER` (`UNIVERSITY_ADMIN` only).
- **`DELETE /api/v1/clubs/{club_id}/managers/{user_id}`** — Deactivate a club manager membership (`UNIVERSITY_ADMIN` only).

### Implemented Event & Ticket Category Endpoints (`/api/v1`)

- **`POST /api/v1/clubs/{club_id}/events`** — Create a `DRAFT` event under an `ACTIVE` club (owning `Club Manager` or `UNIVERSITY_ADMIN`). `TEAM` events automatically receive a dedicated `Standard` ticket category in the same transaction.
- **`GET /api/v1/events`** — List `PUBLISHED` events publicly (filterable by `club_id`, `registration_type`), or non-published events for owning club managers and `UNIVERSITY_ADMIN`.
- **`GET /api/v1/events/{event_id}`** — Retrieve a `PUBLISHED` event publicly, or any event as owning `Club Manager` or `UNIVERSITY_ADMIN`.
- **`PATCH /api/v1/events/{event_id}`** — Update event details, dates (`registration_deadline <= starts_at < ends_at`), capacity, team size bounds, or `registration_status` inside a row-locked transaction (`registration_type` is immutable; cancelled/completed events cannot reopen registration).
- **`POST /api/v1/events/{event_id}/publish`** — Transition `DRAFT -> PUBLISHED` (requires at least one active ticket category).
- **`POST /api/v1/events/{event_id}/cancel`** — Transition `DRAFT` or `PUBLISHED` to `CANCELLED` and close registration.
- **`GET /api/v1/events/{event_id}/categories`** — List ticket categories for an event.
- **`POST /api/v1/events/{event_id}/categories`** — Create a ticket category (`quota > 0` or `null` for unlimited) under a parent `Event` `FOR UPDATE` lock; enforces case-insensitive uniqueness and ensures active finite quotas do not exceed `Event.capacity`.
- **`PATCH /api/v1/events/{event_id}/categories/{category_id}`** — Update category name, quota, or `is_active`; prevents reducing quota below `reserved_count`, deactivating the last active category while registration is `OPEN`, or renaming/deactivating the `TEAM` `Standard` category.

### Implemented Ticket Reservation Endpoints & QR Security (`/api/v1`)

- **`POST /api/v1/events/{event_id}/tickets`** — Reserve a free individual ticket (`201 Created`, requires `Authorization: Bearer <token>`). Returns `TicketWithQRResponse` containing the signed `qr_token` (never `qr_token_hash`).
  - **Reservation business rules:**
    - Rejects `TEAM` events (`409 Conflict`; teams use the future team application workflow).
    - Requires the event to be `PUBLISHED` with `registration_status=OPEN`, before `registration_deadline` (if set), and before `ends_at`.
    - Requires the selected `TicketCategory` to belong to the event and have `is_active=True`.
    - Enforces at most one active (`VALID` or `USED`) ticket per participant per event (`409 Conflict` on duplicate).
    - Enforces both overall `Event.capacity` and `TicketCategory.quota` (when non-null).
- **`GET /api/v1/tickets/me`** — List the authenticated participant's tickets (`200 OK`, returns `list[TicketWithQRResponse]` with event and category summaries, ordered newest first).
- **`GET /api/v1/tickets/{ticket_id}`** — Retrieve a single ticket (`200 OK`, returns `TicketWithQRResponse`). Enforces participant ownership (`403 Forbidden` for other users, `404 Not Found` if missing).
- **`POST /api/v1/tickets/{ticket_id}/cancel`** — Cancel a `VALID` ticket (`200 OK`, returns `TicketCancelResponse` with `status=CANCELLED` and `cancelled_at`).
  - **Cancellation business rules:**
    - Enforces participant ownership (`403 Forbidden` for other users).
    - Only `VALID` tickets can be cancelled (`409 Conflict` if `USED` or already `CANCELLED`).
    - Must occur strictly before `Event.starts_at` (`409 Conflict` once the event has started).
    - Verifies `Event.reserved_seats > 0` and `TicketCategory.reserved_count > 0` before decrementing; rolls back with `500 Internal Server Error` if counters are inconsistent rather than clamping to zero.

**Transaction Locking & Capacity Concurrency:**
Reservation and cancellation transactions acquire PostgreSQL `SELECT ... FOR UPDATE` row locks in a consistent order — **`Event -> TicketCategory -> Ticket`** — to prevent deadlocks, lost updates, and overbooking across concurrent requests.

**QR Token Signing & Hash Storage Architecture:**
- Signed QR tokens use the deterministic format `v1.<ticket_id>.<event_id>.<hmac_hex>`, where `<hmac_hex>` is an HMAC-SHA256 signature over `v1.<ticket_id>.<event_id>` using `QR_HMAC_SECRET_KEY`.
- Signature verification validates format, UUIDs, and uses constant-time comparison (`hmac.compare_digest`).
- PostgreSQL stores **only the SHA-256 hex digest** of the full signed token in `Ticket.qr_token_hash` (never the raw token or HMAC secret). Because the token is deterministic per `(ticket_id, event_id)` and `QR_HMAC_SECRET_KEY`, the authenticated owner can re-obtain their `qr_token` on `GET /api/v1/tickets/me` and `GET /api/v1/tickets/{ticket_id}`, while a database read leak cannot forge or reconstruct valid QR payloads.

### Implemented Hackathon Team Endpoints (`/api/v1`)

- **`POST /api/v1/events/{event_id}/teams`** — Create a team (`201 Created`, authenticated user becomes `LEADER` with `ACCEPTED` status; `404`/`409`).
- **`GET /api/v1/teams/me`** — List teams where the authenticated user is leader or a linked member (`200 OK`).
- **`GET /api/v1/teams/{team_id}`** — Retrieve team details (`200 OK`; accessible to leader, linked members, owning club manager, or university admin; `403`/`404`).
- **`POST /api/v1/teams/{team_id}/members`** — Add a non-leader member (`201 Created`, leader only; enforces `maximum_team_size` and conflict checks).
- **`DELETE /api/v1/teams/{team_id}/members/{member_id}`** — Remove a non-leader member (`204 No Content`, leader only; cascades invitations).
- **`POST /api/v1/teams/{team_id}/members/{member_id}/invitations`** — Create a single-use invitation token (`201 Created`, leader only; raw token returned once, SHA-256 hash stored).
- **`POST /api/v1/team-invitations/accept`** / **`POST /api/v1/team-invitations/decline`** — Accept or decline an invitation using the matching authenticated email (`200 OK`; `401`/`403`/`404`/`409`).
- **`POST /api/v1/teams/{team_id}/submit`** — Submit a complete team application (`201 Created`, leader only; validates team size bounds and all members `ACCEPTED`; `PENDING` applications consume zero capacity).
- **`GET /api/v1/events/{event_id}/applications`** — List team applications for an event (`200 OK`, optional `?status=PENDING|ACCEPTED|REJECTED`, owning club manager or university admin only; `401`/`403`/`404`).
- **`POST /api/v1/applications/{application_id}/accept`** — Atomically accept a `PENDING` application (`200 OK`, owning club manager or university admin only; `401`/`403`/`404`/`409`). Locks `Event -> Standard TicketCategory -> TeamApplication -> Team -> TeamMember` (`ORDER BY id ASC`), increments `Event.reserved_seats` and `Standard.reserved_count` by the team's member count, and issues one `VALID` `Standard` ticket (with signed QR token and stored SHA-256 `qr_token_hash`) per accepted member in a single transaction, rolling back completely on any capacity or conflict failure.
- **`POST /api/v1/applications/{application_id}/reject`** — Reject a `PENDING` application with a non-blank `rejection_reason` (`200 OK`, owning club manager or university admin only; `401`/`403`/`404`/`409`/`422`; leaves capacity counters and team/members intact).

### Implemented Event Organizer & QR Attendance Endpoints (`/api/v1`)

- **`GET /api/v1/events/{event_id}/organizers`** — List event organizer assignments and granted permissions (`200 OK`, owning club manager or university admin only).
- **`POST /api/v1/events/{event_id}/organizers`** — Assign an active organizer with explicit `PermissionCode` grants (`201 Created`, owning club manager or university admin only; `409` on duplicate active assignment).
- **`PUT /api/v1/events/{event_id}/organizers/{organizer_id}/permissions`** — Replace an active organizer's granted permissions (`200 OK`).
- **`DELETE /api/v1/events/{event_id}/organizers/{organizer_id}`** — Revoke an organizer assignment (`204 No Content`).
- **`POST /api/v1/events/{event_id}/check-in`** — Verify an HMAC-signed QR token (`CheckInRequest`), check stored `qr_token_hash`, and atomically transition `VALID -> USED` under a `Ticket` `FOR UPDATE` lock (`200 OK`, `CheckInResponse`; requires `UNIVERSITY_ADMIN`, owning `ClubManager`, or active organizer with `SCAN_TICKETS`; logs every accepted and rejected scan to `attendance_logs` without storing raw QR tokens).
- **`GET /api/v1/events/{event_id}/attendance`** — List paginated attendance scan logs newest-first (`200 OK`, `AttendanceListResponse`; query params: optional `scan_result`, `limit` `1..200` default `50`, `offset >= 0`; requires `UNIVERSITY_ADMIN`, owning `ClubManager`, or active organizer with `VIEW_ATTENDANCE`; excludes `raw_qr_hash`; `401`/`403`/`404`).
- **`GET /api/v1/events/{event_id}/attendance/statistics`** — Return database-aggregated event ticket counts (`total_tickets`, `total_active_tickets`, `valid_tickets`, `used_tickets`, `cancelled_tickets`, `expired_tickets`), `checked_in_count`, `attendance_rate` (`checked_in_count / total_active_tickets`, `0.0` when `0`), and `scan_counts` (`200 OK`, `AttendanceSummaryResponse`; requires `VIEW_ATTENDANCE`; `401`/`403`/`404`).

### Implemented Dynamic Forms Endpoints (`/api/v1`)

- **Form creation & versioning:**
  - **`POST /api/v1/events/{event_id}/forms`** — Create a registration form for an event (`201 Created`, `EventFormCreateRequest` -> `EventFormResponse`; requires `UNIVERSITY_ADMIN` or owning `ClubManager`).
  - **`GET /api/v1/events/{event_id}/forms`** — List all form versions for an event (`200 OK`, `list[EventFormResponse]`; requires `UNIVERSITY_ADMIN` or owning `ClubManager`).
  - **`PUT /api/v1/events/{event_id}/forms/{form_id}`** — Update an event form (`200 OK`, `EventFormUpdateRequest` -> `EventFormResponse`; requires `UNIVERSITY_ADMIN` or owning `ClubManager`). If responses already exist for `form_id`, a new `version_number` is created rather than mutating submitted answers in place.
- **Supported field types & validation:**
  - Supported `FieldType` values: `TEXT` (supports short-text and multiline/long-text behavior plus `min_length`/`max_length` via `validation_rules_json`), `EMAIL`, `NUMBER`, `DROPDOWN`, `MULTIPLE_CHOICE`, `CHECKBOX`, and `DATE`.
  - Fields support required/optional flags and ordering.
- **Activation, deactivation & public retrieval:**
  - **`POST /api/v1/events/{event_id}/forms/{form_id}/activate`** — Activate a form version for the event (`200 OK`, `EventFormResponse`; requires `UNIVERSITY_ADMIN` or owning `ClubManager`).
  - **`POST /api/v1/events/{event_id}/forms/{form_id}/deactivate`** — Deactivate a form version (`200 OK`, `EventFormResponse`; requires `UNIVERSITY_ADMIN` or owning `ClubManager`).
  - **`GET /api/v1/events/{event_id}/form`** — Retrieve the active form for an event (`200 OK`, `EventFormResponse`; public for `PUBLISHED` events, or owning `ClubManager` / `UNIVERSITY_ADMIN` for unpublished events; `404` if missing or hidden).
- **Participant submissions & organizer response access:**
  - **`POST /api/v1/events/{event_id}/form/responses`** — Submit a response to the active event form (`201 Created`, `FormSubmitRequest` -> `FormResponseDetail`; `401`/`403`/`404`/`409`/`422`).
    - Request associates the submission with either `ticket_id` or `team_application_id` (mutually exclusive XOR) alongside `answers: [{field_id, value}]`.
    - For team applications, submission is authorized for the team leader or a linked `TeamMember` with `InvitationStatus.ACCEPTED` (including while `TeamApplication.status` is `PENDING`).
    - Locks `Event` -> active `EventForm` with `SELECT ... FOR UPDATE` in the same lock order as form editing to prevent concurrent submission/update races.
    - Example request:
      ```json
      {
        "ticket_id": "11111111-1111-1111-1111-111111111111",
        "answers": [
          {
            "field_id": "22222222-2222-2222-2222-222222222222",
            "value": "Backend Track"
          }
        ]
      }
      ```
  - **`GET /api/v1/events/{event_id}/form/responses`** — List paginated form responses (`200 OK`, `FormResponseListResponse`; query params: optional `form_id`, `limit` `1..200` default `50`, `offset >= 0`; requires `UNIVERSITY_ADMIN`, owning `ClubManager`, or active organizer with `PermissionCode.VIEW_FORM_RESPONSES`; `401`/`403`/`404`).

### Implemented Notifications & Transactional Outbox (`/api/v1`)

- **Authenticated notification endpoints (strictly scoped to `current_user.id`):**
  - **`GET /api/v1/notifications`** — List the authenticated user's notifications with pagination and filtering (`200 OK`, `NotificationListResponse` containing `total`, `unread_count`, `limit`, `offset`, `items`; query params: optional `is_read`, optional `type`, `limit` `1..200` default `50`, `offset >= 0`; `401`).
  - **`POST /api/v1/notifications/read-all`** — Mark all unread notifications belonging to the authenticated user as read (`200 OK`, `MarkAllReadResponse` `{updated_count}`; `401`).
  - **`POST /api/v1/notifications/{notification_id}/read`** — Mark a single notification owned by the authenticated user as read (`200 OK`, `NotificationResponse`; `401`/`403`/`404`).
- **Transactional Outbox architecture (`NotificationService` & `OutboxEvent`):**
  - **Atomic enqueueing:** Business workflows create and flush `OutboxEvent` rows inside their existing database transaction (never committing inside the enqueue helper) so notification intent is persisted atomically with the domain change.
  - **Wired business triggers:**
    - `TicketService.reserve_ticket` -> `RESERVATION_CONFIRMED`
    - `TeamService.submit_application` -> `TEAM_APPLIED`
    - `TeamService.accept_application` -> `TEAM_ACCEPTED`
    - `TeamService.reject_application` -> `TEAM_REJECTED`
    - `EventService.update_event` -> `EVENT_UPDATED`
    - `EventService.cancel_event` -> `EVENT_CANCELLED`
  - **Recipient snapshots:** Target recipient user IDs are snapshotted in the outbox payload at operation time so subsequent ticket reservations or membership changes do not retroactively alter who receives an earlier event notification.
  - **Worker concurrency & atomic processing:** `NotificationService.process_pending_outbox_events(batch_size=50, max_retries=3)` claims pending rows on PostgreSQL with `SELECT ... FOR UPDATE SKIP LOCKED`, creates notifications, and marks the outbox event `PROCESSED` atomically.
  - **Idempotency & retry handling:** Notification creation uses savepoints together with the database unique constraint `uq_notifications_outbox_user` on `(outbox_event_id, user_id)` so duplicate deliveries cannot create duplicate notifications for the same user without aborting the outer transaction. Failed deliveries roll back notification writes, record retry counts in a separate transaction, and transition to terminal `FAILED` after `max_retries`.

### Reusable Authorization Rules (`app/core/dependencies.py`)

The current authorization foundation provides:

- **`require_university_admin`** — Requires the `UNIVERSITY_ADMIN` platform role.
- **`require_club_manager`** — Requires an administrator or an active `ClubMembership` with `role=MANAGER` for the requested club.
- **`require_event_permission(permission_code)`** — Requires an active `EventOrganizer` assignment for the requested event and the exact permission code: `SCAN_TICKETS`, `VIEW_PARTICIPANTS`, `VIEW_FORM_RESPONSES`, `VIEW_ATTENDANCE`, or `EXPORT_PARTICIPANTS` (ready for upcoming event-operations and QR check-in endpoints).
- **`ensure_resource_owner`** — Checks that the authenticated user's ID matches the resource owner ID.

### Running Quality Checks & Tests

From the backend directory, with the virtual environment activated:

```powershell
ruff check app tests
black --check app tests
pytest -v

# Run ticket reservation & integrity tests specifically
pytest -v tests/test_tickets.py tests/test_ticket_cancellation_integrity.py

# Run PostgreSQL integration & concurrency tests (requires isolated TEST_DATABASE_URL in .env)
pytest -v tests/test_postgresql_integration.py
```

**PostgreSQL Integration Tests:** `tests/test_postgresql_integration.py` uses `TEST_DATABASE_URL` to connect to an isolated PostgreSQL test database. It must not point to the development database configured through `DATABASE_URL`. These tests skip automatically when the dedicated test database configuration is unavailable, such as in the current GitHub Actions workflow.

---

## 8. Repository Structure

```text
EventCheck/
├── .env.example
├── .gitignore
├── .github/
│   └── workflows/
│       └── backend-ci.yml
├── README.md
├── docs/
│   └── uml/
│       ├── README.md
│       ├── 01-use-case.puml
│       ├── 02-class-diagram.puml
│       ├── 03-qr-checkin-sequence.puml
│       ├── 04-ticket-state-machine.puml
│       ├── 05-reservation-activity.puml
│       ├── 06-deployment.puml
│       └── ... diagram exports
└── backend/
    ├── pyproject.toml
    ├── alembic.ini
    ├── alembic/
    │   └── versions/
    ├── app/
    │   ├── main.py
    │   ├── api/
    │   ├── core/
    │   ├── db/
    │   ├── models/
    │   ├── repositories/
    │   ├── schemas/
    │   └── services/
    └── tests/
```

For the full **Requirements-to-UML Traceability Matrix**, diagram source-of-truth details, and instructions for editing or re-rendering PlantUML diagrams, see [`docs/uml/README.md`](docs/uml/README.md).

---

## 9. Project Management & Kanban

EventCheck development is organized using a Kanban workflow to coordinate milestones across the team.

- **Board Columns:** Tasks are tracked through **Backlog**, **To Do**, **In Progress**, **In Review**, and **Done**.
- **Milestone Structure:** Each milestone contains detailed implementation tasks and clear team responsibilities.
- **Engineering Traceability:** Development progress is tracked through feature Git branches, conventional commits, pull requests, code reviews, and automated testing.
- **Trello Board:** [View the EventCheck Development Board](https://trello.com/b/RMYIJS7W/eventcheck-development-project-management)

---

**Project principle:** EventCheck is being developed incrementally. The repository documents both the implemented engineering foundation and the target architecture, with implementation status stated explicitly so that progress remains verifiable.
