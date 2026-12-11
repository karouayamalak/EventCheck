# EventCheck — UML Documentation Package

This directory contains the complete, consistent UML documentation package for **EventCheck**, a university club event management, ticketing, hackathon team approval, and QR access-control platform.

All diagrams are authored in **PlantUML** (`.puml`) and pre-rendered to **SVG** (`.svg`), **PNG** (`.png`), and **vector PDF** (`.pdf`) formats, plus a combined 6-page PDF ([`EventCheck-UML-Diagrams.pdf`](EventCheck-UML-Diagrams.pdf)) for immediate viewing and inclusion in project reports or slides.

---

## 1. Diagram Inventory

| # | Diagram | Source (`.puml`) | Vector (`.svg`) | Raster (`.png`) | Vector PDF (`.pdf`) | Primary Focus |
|---|---|---|---|---|---|---|
| 1 | **Use Case Diagram** | [`01-use-case.puml`](01-use-case.puml) | [`01-use-case.svg`](01-use-case.svg) | [`01-use-case.png`](01-use-case.png) | [`01-use-case.pdf`](01-use-case.pdf) | Actors, RBAC boundaries, Individual vs. Team workflows, external services |
| 2 | **Domain Class Diagram** | [`02-class-diagram.puml`](02-class-diagram.puml) | [`02-class-diagram.svg`](02-class-diagram.svg) | [`02-class-diagram.png`](02-class-diagram.png) | [`02-class-diagram.pdf`](02-class-diagram.pdf) | 24 persisted domain entities, typed attributes, methods, multiplicities, ORM blueprint |
| 3 | **Sequence Diagram: QR Check-In** | [`03-qr-checkin-sequence.puml`](03-qr-checkin-sequence.puml) | [`03-qr-checkin-sequence.svg`](03-qr-checkin-sequence.svg) | [`03-qr-checkin-sequence.png`](03-qr-checkin-sequence.png) | [`03-qr-checkin-sequence.pdf`](03-qr-checkin-sequence.pdf) | Auth/RBAC verification, HMAC check, atomic `VALID -> USED` update, audit logging |
| 4 | **State Machine: Ticket Lifecycle** | [`04-ticket-state-machine.puml`](04-ticket-state-machine.puml) | [`04-ticket-state-machine.svg`](04-ticket-state-machine.svg) | [`04-ticket-state-machine.png`](04-ticket-state-machine.png) | [`04-ticket-state-machine.pdf`](04-ticket-state-machine.pdf) | `INDIVIDUAL` & `TEAM` issuance, `VALID`, `USED`, `CANCELLED`, `EXPIRED` states & guards |
| 5 | **Activity Diagram: Registration & Approval** | [`05-reservation-activity.puml`](05-reservation-activity.puml) | [`05-reservation-activity.svg`](05-reservation-activity.svg) | [`05-reservation-activity.png`](05-reservation-activity.png) | [`05-reservation-activity.pdf`](05-reservation-activity.pdf) | `INDIVIDUAL` auto-reservation vs. `TEAM` application, club review, atomic N-seat capacity & invite linking |
| 6 | **Deployment & Component Diagram** | [`06-deployment.puml`](06-deployment.puml) | [`06-deployment.svg`](06-deployment.svg) | [`06-deployment.png`](06-deployment.png) | [`06-deployment.pdf`](06-deployment.pdf) | Client browser, Vercel, Render (FastAPI), Neon (PostgreSQL), CI/CD, external APIs |

### Visual Previews

#### 1. Use Case Diagram
![Use Case Diagram](01-use-case.png)

#### 2. Domain Class Diagram
![Domain Class Diagram](02-class-diagram.png)

#### 3. Sequence Diagram: QR Ticket Check-In
![QR Check-In Sequence Diagram](03-qr-checkin-sequence.png)

#### 4. State Machine Diagram: Ticket Lifecycle
![Ticket Lifecycle State Machine](04-ticket-state-machine.png)

#### 5. Activity Diagram: Registration & Hackathon Approval
![Registration and Hackathon Approval Activity Diagram](05-reservation-activity.png)

#### 6. Deployment & Component Architecture Diagram
![Deployment and Component Architecture Diagram](06-deployment.png)

---

## 2. Source-of-Truth Classification

To maintain strict traceability with the teacher's specification (`Projets GL 2026 V2.pdf`), every modeled capability is categorized below:

### A. Explicit Teacher PDF Requirements (`Projets GL 2026 V2.pdf`)
- **Core Domain & MVP (Project 7)**: Platform for student clubs/associations to manage conferences and hackathons; authentication; event creation with ticket categories (`Standard`, `Étudiant`, `Staff`); free ticket reservation; mobile-first organizer QR scanner page.
- **Zero Overbooking & Uniqueness**: Atomic database transaction during reservation; maximum **1 ticket per user per event**; quota must never be exceeded.
- **Anti-Fraud QR Validation**: Cryptographically signed QR token (HMAC/JWT); first scan atomically transitions ticket from `VALID` (`VALIDE`) to `USED` (`UTILISE`) with timestamp; any second scan is rejected with a red alert (`"Already scanned at HH:MM"` / `"Déjà scanné à HH:MM"`).
- **Open-Meteo Weather Integration**: Free, keyless Open-Meteo API (`api.open-meteo.com`) to display weather forecasts on the event detail page when an event is outdoors and within the next 7 days, with timeout/caching/graceful fallback.
- **Non-Functional & Engineering Constraints**:
  - Layered Python backend (`Routes -> Services -> Models/Repositories`), auto-generated `/docs` (OpenAPI/Swagger), `GET /health` cold-start endpoint.
  - ORM-only SQL access (no raw SQL concatenation), schema migrations, seeding script, DB indexes, N+1 prevention (`joinedload`/`selectinload`).
  - JWT with expiration, `bcrypt`/`argon2` password hashing, strict RBAC & ownership enforcement (`401`/`403`), typed input validation, strict CORS, `.env` / `.env.example` secret hygiene.
  - React + Vite frontend with loading indicators and cold-start feedback; external URLs for media due to Render's ephemeral filesystem.
  - Code quality (`black`, `ruff`/`flake8`, `ESLint`, `Prettier`), `pytest` unit + integration tests, GitHub + GitHub Actions CI, and 100% free-tier deployment (Frontend on Vercel/Cloudflare/Firebase, Backend on Render, PostgreSQL on Neon/Supabase).
  - **6 targeted UML diagrams** focusing on core business logic.

### B. Confirmed Architecture & Business Rules
- **Multi-Level RBAC Model**: Separates global `University Administrator` (`PlatformRole`), club-scoped `Club Manager` (`ClubMembership`), per-event `Event Organizer` (`EventOrganizer` + granular `OrganizerPermission`: `SCAN_TICKETS`, `VIEW_PARTICIPANTS`, `VIEW_FORM_RESPONSES`, `VIEW_ATTENDANCE`, `EXPORT_PARTICIPANTS`), and `Participant`.
- **Event Registration & Availability Configuration**:
  - `registration_type`: `INDIVIDUAL` (conferences/workshops — automatic ticket issuance, no manual approval) vs. `TEAM` (hackathons/competitions — club-reviewed team applications).
  - `capacity_type`: `LIMITED` (strict atomic capacity check) vs. `UNLIMITED` (no quota limit, while still enforcing `registration_status` and `registration_deadline`).
- **Hackathon Team Application & Club Approval Workflow**:
  - Team leader submits `Team`, `TeamMember` list (`min..max` size, unique emails, leader included), `FormResponse`, and `TeamApplication` (`PENDING` — consumes **0 capacity** and issues **0 tickets**).
  - Club manager of the owning club reviews and either **Rejects** (`REJECTED` with `rejection_reason`, `reviewed_at`, `reviewed_by_id`; 0 tickets, 0 capacity) or **Accepts** (`ACCEPTED` inside an atomic DB transaction checking/reserving all `N` seats at once; no partial team acceptance).
  - Acceptance issues **1 individual `Ticket` + unique signed QR token per team member** (no shared team QR code) and generates expiring, single-use `TeamInvitation` tokens (`token_hash`).
  - Invited members authenticate or register using the exact invited email and verify their invitation token to link `User` to `TeamMember` and `Ticket` in "My Tickets".
- **Dynamic Versioned Registration Forms**: `EventForm`, `FormField` (7 types), `FormResponse`, and `FormAnswer` supporting both individual tickets and team applications while preserving form version bindings.
- **Concrete Stack Selection (within PDF options)**: React + Vite (Frontend), Python + FastAPI + SQLAlchemy + Alembic + Pydantic (Backend), Argon2/bcrypt + JWT (Auth), Python QR library + HMAC-SHA256 (Ticketing), Vercel + Render + Neon (Free Hosting).
- **Event Personnel & Auditability**: `EventPerson` (speakers/mentors/jury), `OutboxEvent` (reliable async email dispatch for all 7+ email templates), and `AttendanceLog` (auditing accepted & rejected scans).

### C. Optional Improvements
- **Extended Ticket States**: `CANCELLED` and `EXPIRED` lifecycle states (beyond PDF's core `VALID -> USED`).
- **Optional Google Sheets Integration**: `GoogleSheetIntegration` and `SheetSyncLog` synced asynchronously via `OutboxEvent`; PostgreSQL remains the single source of truth.
- **Extended Notifications**: Event update/cancellation alerts and reminders via external Email Provider.

---

## 3. Key Architectural & Modeling Decisions

1. **No Artificial `User` Inheritance (`01-use-case.puml`, `02-class-diagram.puml`)**:
   - A single `User` account can be a `Participant`, a `Team` leader, an `EventOrganizer`, and a `ClubManager` across different events/clubs. Role authority is modeled via `PlatformRole`, `ClubMembership`, `EventOrganizer` + `OrganizerPermission`, and `TeamMember.role`.
2. **Nullable `Ticket.participant_id` + `TeamMember` Linking (`02-class-diagram.puml`, `04-ticket-state-machine.puml`, `05-reservation-activity.puml`)**:
   - When a hackathon team is accepted, every member immediately gets an individual `Ticket` (`status = VALID`, `team_member_id`, `holder_email`, unique `qr_token`). If a member has not registered yet, `participant_id` remains `NULL` until they authenticate with their invited email and verify their expiring single-use `TeamInvitation` (`token_hash`). This prevents creating duplicate `User` accounts and prevents anyone who merely knows an email address from claiming a ticket.
3. **Unified `FormResponse` Binding (`02-class-diagram.puml`)**:
   - `FormResponse` supports optional `ticket_id` (for `INDIVIDUAL` conferences) and optional `team_application_id` (for `TEAM` hackathons), reusing the exact same versioned `EventForm` / `FormField` / `FormAnswer` subsystem.
4. **Atomic Capacity & No Partial Team Acceptance (`02-class-diagram.puml`, `05-reservation-activity.puml`)**:
   - `Event.reserved_seats` (alongside `TicketCategory.reserved_count` when categories are used) is updated atomically inside a DB transaction (`SELECT ... FOR UPDATE` / conditional `UPDATE`). Accepting an `N`-member team reserves all `N` seats atomically when `capacity_type = LIMITED`; if fewer than `N` seats remain, the transaction rolls back and leaves the `TeamApplication` in `PENDING`.
5. **Nullable `ticket_id` on `AttendanceLog` (`02-class-diagram.puml`, `03-qr-checkin-sequence.puml`)**:
   - `Ticket "0..1" -- "0..*" AttendanceLog` ensures forged/invalid QR scan attempts (`INVALID_QR`) are logged alongside valid/duplicate scans (`ACCEPTED`, `ALREADY_USED`, `WRONG_EVENT`).

---

## 4. Requirements-to-UML Traceability Matrix

| ID | Requirement / Business Rule | Source | Represented In Diagrams |
|---|---|---|---|
| **REQ-01** | University Admin manages all clubs, assigns managers, manages global roles, views global stats | Confirmed Rule A | `01-use-case`, `02-class-diagram` (`PlatformRole`, `Club`, `ClubMembership`) |
| **REQ-02** | Club Manager owns & manages only their own club, events, categories, forms, people, stats | Confirmed Rule B & PDF MVP | `01-use-case`, `02-class-diagram` (`Club`, `ClubMembership`, `Event`, `EventPerson`) |
| **REQ-03** | Event Organizer has per-event assignment & granular permissions (`SCAN_TICKETS`, etc.) | Confirmed Rule C & PDF RBAC | `01-use-case`, `02-class-diagram` (`EventOrganizer`, `Permission`, `OrganizerPermission`), `03-qr-checkin-sequence` |
| **REQ-04** | Event `registration_type` (`INDIVIDUAL`/`TEAM`) & `capacity_type` (`LIMITED`/`UNLIMITED`) + deadline/status | Registration Spec Sec 1 & 5 | `01-use-case`, `02-class-diagram` (`Event`), `05-reservation-activity` |
| **REQ-05** | `INDIVIDUAL` conferences issue free QR ticket immediately without club approval; max 1 ticket per user; atomic capacity if `LIMITED` | **Teacher PDF (Mandatory)** & Spec Sec 2 | `01-use-case`, `02-class-diagram` (`Ticket`, `Event`), `04-ticket-state-machine`, `05-reservation-activity` |
| **REQ-06** | `TEAM` hackathons submit `Team`, `TeamMember`s (`min..max`, unique emails, leader included), & `TeamApplication(PENDING)` (0 tickets, 0 capacity) | Registration Spec Sec 3.A, 3.F, 5 | `01-use-case`, `02-class-diagram` (`Team`, `TeamMember`, `TeamApplication`), `05-reservation-activity` |
| **REQ-07** | Club Manager dashboard reviews, accepts (atomic `N` seats, `N` distinct QR tickets), or rejects (`REJECTED` + reason) team applications | Registration Spec Sec 3.B, 3.C, 3.E, 4 | `01-use-case`, `02-class-diagram` (`TeamApplication`, `Ticket`), `04-ticket-state-machine`, `05-reservation-activity` |
| **REQ-08** | Invited team members receive secure expiring single-use links, authenticate/register with matching email, and claim personal QR tickets | Registration Spec Sec 3.D, 6, 7 | `01-use-case`, `02-class-diagram` (`TeamInvitation`, `TeamMember`, `Ticket`), `05-reservation-activity` |
| **REQ-09** | Dynamic customizable & versioned registration forms (7 field types, preserved per version for tickets & team apps) | Confirmed Rule E | `01-use-case`, `02-class-diagram` (`EventForm`, `FormField`, `FormResponse`, `FormAnswer`), `05-reservation-activity` |
| **REQ-10** | Cryptographically signed QR ticket (`HMAC-SHA256`) & verification at entry | **Teacher PDF (Mandatory)** & Rule F | `01-use-case`, `02-class-diagram` (`Ticket`), `03-qr-checkin-sequence`, `05-reservation-activity`, `06-deployment` |
| **REQ-11** | Atomic `VALID -> USED` check-in; duplicate scan rejected (`Already scanned at HH:MM`), no revert to `VALID` | **Teacher PDF (Mandatory)** & Rule F | `03-qr-checkin-sequence`, `04-ticket-state-machine`, `02-class-diagram` (`AttendanceLog`) |
| **REQ-12** | Optional `CANCELLED` & `EXPIRED` ticket lifecycle states | Confirmed Rule F (Optional) | `01-use-case`, `02-class-diagram` (`TicketStatus`), `04-ticket-state-machine` |
| **REQ-13** | Open-Meteo weather forecast for outdoor events within 7 days (free, no key, cached/timeout-safe) | **Teacher PDF (Mandatory)** & Rule G | `01-use-case`, `02-class-diagram` (`Event` weather fields), `06-deployment` |
| **REQ-14** | Email templates (individual confirmation, team submission, manager alert, team acceptance, team rejection, invite, account linked) via `OutboxEvent` | Confirmed Rule G & Spec Sec 8 | `01-use-case`, `02-class-diagram` (`Notification`, `OutboxEvent`), `05-reservation-activity`, `06-deployment` |
| **REQ-15** | Optional Google Sheets sync (`PostgreSQL` stays source of truth) | Confirmed Rule G (Optional) | `01-use-case`, `02-class-diagram` (`GoogleSheetIntegration`, `SheetSyncLog`), `03-qr-checkin-sequence`, `05-reservation-activity`, `06-deployment` |
| **REQ-16** | Free-tier web architecture (React+Vite/Vercel, FastAPI+SQLAlchemy+Alembic/Render, PostgreSQL/Neon, GitHub Actions) | **Teacher PDF (Sec 2 & 3)** & Stack | `06-deployment` |

---

## 5. Opening, Editing, and Re-Rendering the Diagrams

### Editing in VS Code / IDE
1. Open any `.puml` file in `docs/uml/`.
2. Install the **PlantUML** extension (`jebbs.plantuml`) in VS Code, or preview with a PlantUML server (`https://kroki.io` or local Java + `plantuml.jar`).

### Re-rendering via Kroki (Python)
From the repository root, run:
```powershell
python -c "import pathlib, requests; [p.with_suffix('.'+f).write_bytes(requests.post(f'https://kroki.io/plantuml/{f}', data=p.read_bytes()).content) for p in pathlib.Path('docs/uml').glob('*.puml') for f in ('svg','png','pdf')]"
```

### Re-rendering Locally with PlantUML JAR
If you have `plantuml.jar` and Graphviz installed locally:
```powershell
java -jar plantuml.jar -tsvg docs/uml/*.puml
java -jar plantuml.jar -tpng docs/uml/*.puml
```
