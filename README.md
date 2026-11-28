# EduSync: Courses, Groups & Assignment Tracking

**Round 2 – JoinEazy Full Stack Internship, Task 2 (UI/UX, backend logic and database enhancements).**
React + Tailwind frontend, Node/Express API, PostgreSQL. Professors run courses and assign **individual** or **group** work;
students acknowledge their submission after uploading it to OneDrive; for group work **only the group leader** can acknowledge, and the
acknowledgement counts for every member.

| | |
|---|---|
| GitHub repository | https://github.com/Dakshgits/EduSync |
| Round 1 deployment (frontend on Vercel, API on Render) | https://edusync-pink.vercel.app/ — shows Round 2 only **after you redeploy** (see [Deployment](#22-deployment)) |
| Demo video | add your link here after recording (see `docs/SUBMISSION_GUIDE.md`) |

> This repository was **upgraded in place** from the Round 1 project. Authentication, groups, invitations, OneDrive links, two-step confirmation and analytics all still work;
> the database is migrated, not reset.

**Contents:** [1 Overview](#1-overview) · [2 Problem](#2-problem-statement) · [3 Features](#3-key-features) · [4–7 Workflows](#4-student-workflow) · [8 Stack](#8-technology-stack) · [9 Architecture](#9-architecture) · [10 Folders](#10-folder-structure) · [11–12 Database](#11-database-schema) · [13 API](#13-api-reference) · [14–19 Setup](#14-prerequisites) · [20 Demo accounts](#20-demo-accounts) · [21 Screenshots](#21-screenshots) · [22 Deployment](#22-deployment) · [23 Testing](#23-testing) · [24 Limitations](#24-known-limitations) · [UI/UX decisions](#uiux-design-decisions) · [Component architecture](#component-architecture)

---

## 1. Overview

EduSync keeps coursework, groups and submissions in one place. A **professor** creates courses, enrols students and publishes assignments with a OneDrive upload link.
A **student** sees their courses, opens a course to see its assignments, uploads to OneDrive and then **acknowledges** the submission in EduSync. EduSync does not store files and does not
verify the upload: it records the student's (or group leader's) acknowledgement and turns it into progress the professor can monitor.

## 2. Problem statement

Group work is hard to track: who submitted, did the group submit once or five times, and whose job was it? Professors end up chasing links and messages;
students are unsure whether "their group" has handed in. EduSync gives each course a clear list of assignments, a single submission record per student or per group,
and one unambiguous rule: **the group leader acknowledges for the whole group.**

## 3. Key features

- **Authentication:** register / sign in with validation, loading states, show/hide password, live password checklist, JWT in an httpOnly cookie, role-based redirect. Students can **not** become professors by editing a field: public registration always creates a student.
- **Courses:** professors create/edit/delete their own courses, enrol students by email or student ID, and share a **join code** so students can enrol themselves. Students see only the courses they are enrolled in.
- **Dashboards:** student (profile, courses grid, totals, progress, upcoming deadlines, recent assignments, groups, pending acknowledgements) and professor (profile, courses taught, enrolled students, assignments, submitted/pending, completion %, course-wise analytics). Course cards are clickable.
- **Course pages:** students get the course's assignments (search + status filter) and their group; professors get Overview / Assignments / Students / Groups tabs.
- **Assignments:** title, description, course, deadline, OneDrive link, **type INDIVIDUAL or GROUP**, recipients = all or selected students/groups.
- **Acknowledgement:** two-step confirmation ("Yes, I have submitted" → confirm dialog). Individual: each student independently. Group: **leader only, enforced on the server**, reflected for all members.
- **Progress visualisation:** progress bars, segmented per-member bars, status badges (Pending / Submitted / Submitted late / Overdue), animated completion tick.
- **Professor monitoring:** per-assignment and per-course progress, student and group lists, **status filters** (submitted / pending / overdue), a record inspector, analytics charts (Recharts).
- **Ownership:** a professor can only see and change **their own** courses, assignments, students and groups; every endpoint re-checks this on the server.

## 4. Student workflow

1. Register or sign in → the **student dashboard** opens.
2. Join a course (join code) or wait to be enrolled → course cards appear.
3. Click a course → **course page** with that course's assignments and your group.
4. For group work: create a group (you become leader) and invite classmates *enrolled in that course*; they accept.
5. Open an assignment → **Open OneDrive link**, upload your work, come back and acknowledge (see below).

## 5. Professor workflow

1. Sign in with a professor account (created by the administrator/seed; there is no public sign-up).
2. **Courses → New course** → enrol students (paste emails/IDs) or share the join code.
3. **New assignment** → choose course, **Individual or Group**, deadline, OneDrive link, and all or selected students/groups.
4. Monitor from the dashboard, the course page, **Assignments → Monitor**, **Submissions** (filters), **Groups**, **Students** and **Analytics**.

## 6. Individual assignment workflow

- One independent record per targeted student (`submissions.student_id`).
- The student acknowledges **their own** record; nobody else can, including the professor. One student's acknowledgement never changes another's status.
- Duplicates are rejected (`409`); simultaneous double-clicks produce exactly one acknowledgement.
- Progress = acknowledged ÷ targeted students. *Example: 10 students, 7 acknowledged → **70%** (this is in the demo data: "SQL Query Practice").*

## 7. Group assignment workflow

- One record per targeted **group** (`submissions.group_id`), not per member.
- Only a member whose role is **LEADER** may acknowledge. Members get `403 Only the group leader can acknowledge a group submission`; the UI shows a disabled button and names the leader, but the real protection is in `submissionService.acknowledge` (inside a database transaction with a row lock).
- When the leader acknowledges, the single group record becomes acknowledged, so **every member sees it as done** (and so does a student who joins the group later).
- Progress is per group: *4/4 members represented by one acknowledgement = 100% for that group.* Statistics count the group once, never once per member.
- If the leader leaves, leadership passes to the member who joined first; only the current leader can then acknowledge.

## 8. Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, JavaScript, Tailwind CSS, React Router, Axios, Lucide icons, Recharts |
| Backend | Node.js, Express, JWT (`jsonwebtoken`), `bcryptjs` (bcrypt algorithm, cost 12), `pg`, `express-validator`, `helmet`, `cors`, `express-rate-limit` |
| Database | **PostgreSQL** 12+ (the task's "collections" are modelled as relational tables with foreign keys), versioned SQL migrations |
| DevOps | Docker, Docker Compose, nginx (serves the build and proxies `/api`) |

## 9. Architecture

```
Browser (React SPA)
   │  Axios · httpOnly JWT cookie
   ▼
nginx (Docker) / Vite proxy (dev) / Vercel rewrite (production)  ── /api/* ──►  Express API
                                                     authenticate → authorize(role) → validate → controller
                                                     controller → service (business rules, transactions) → model (SQL) → PostgreSQL
```

- **Controllers** translate HTTP; **services** hold the rules (ownership, leader-only, targeting, enrolment); **models** hold parameterised SQL; `services/access.js` holds the reusable ownership checks.
- A single SQL **view** (`submission_progress`) is the source of truth for progress, so every screen and chart agrees.
- The server loads the user from the database on each request: the **role comes from the database, never from the token or the browser**.

## 10. Folder structure

```
EduSync/
├── database/            migrations/001–003 (SQL), ER_DIAGRAM.md
├── backend/
│   ├── src/ config/ controllers/ routes/ middleware/ validators/ services/ models/ database/ utils/
│   └── tests/           api.test.js (42 tests), migration.test.js (upgrade test), helpers.js
├── frontend/
│   ├── src/ components/(common, dashboard, charts, modals, forms) layouts/ pages/(auth, student, admin, shared)
│   │        context/ hooks/ services/ routes/ utils/ test/ui.test.jsx
│   ├── Dockerfile  nginx.conf  vercel.json
├── docs/                screenshots/, GIT_COMMIT_PLAN.md, SUBMISSION_GUIDE.md
├── docker-compose.yml   .env.example   .gitignore   README.md
```

## 11. Database schema

Full diagram, rules and upgrade notes: **[`database/ER_DIAGRAM.md`](database/ER_DIAGRAM.md)**. Summary:

| Table | Purpose |
|---|---|
| `users` | students and professors (`role`: `STUDENT`, `ADMIN` = professor) |
| `courses` | owned by one professor; unique `code`; `join_code` |
| `course_students` | enrolment, `UNIQUE (course_id, student_id)` |
| `groups`, `group_members` | **per course**; one group per student per course; one LEADER per group; members must be enrolled (composite FKs) |
| `group_invitations` | PENDING / ACCEPTED / REJECTED |
| `assignments` | `course_id`, `submission_type` (INDIVIDUAL/GROUP), `target_type` (ALL/SELECTED), deadline, OneDrive link |
| `assignment_students`, `assignment_groups` | selected recipients |
| `submissions` | **one record per student (individual) or per group**; `acknowledged_by`, `acknowledged_at` |
| `submission_confirmations` | acknowledgement log, `UNIQUE (submission_id, student_id)` |
| `submission_progress` *(view)* | confirmed/total, percent and status for every record |

## 12. ER diagram

See [`database/ER_DIAGRAM.md`](database/ER_DIAGRAM.md) (Mermaid; renders on GitHub).

## 13. API reference

Base `/api`. Success `{ success: true, data, message }`; error `{ success: false, error: { code, message, details } }`.
Auth = httpOnly cookie `edusync_token`. Codes: `401` not signed in · `403` not allowed · `404` not found / not visible to you · `409` conflict · `422` validation (`error.details` = `{ field: message }`).
**P** = professor only, **S** = student only.

| Method & path | Who | Description |
|---|---|---|
| `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | public / any | Register (always a student), sign in, sign out, current user |
| `PATCH /auth/profile` · `POST /auth/change-password` | any | Update name · change password |
| `GET /courses` | any | Student: enrolled courses with personal progress · Professor: own courses with roll-ups |
| `POST /courses` | P | Create a course (returns its `join_code`) |
| `GET /courses/:id` | owner / enrolled | Course with stats (404 for a student who isn't enrolled, 403 for another professor) |
| `PUT /courses/:id` · `DELETE /courses/:id` | P (owner) | Edit · delete (cascades) |
| `GET /courses/:id/students` | P (owner) | Roster with each student's progress |
| `POST /courses/:id/students` | P (owner) | Body `{ identifiers: [email or student ID, …] }` → `{ enrolled, already_enrolled, not_found }` |
| `DELETE /courses/:id/students/:studentId` | P (owner) | Remove (blocked if the student is in a group or has acknowledged work) |
| `POST /courses/join` | S | Body `{ code }`, self-enrol |
| `POST /groups` | S | `{ course_id, group_name }`; caller must be enrolled and becomes LEADER |
| `GET /groups?course_id=` | any | Student: own groups · Professor: groups of own courses with roll-ups |
| `GET /groups/me?course_id=` | S | Own group in that course (or `null`) |
| `GET /groups/:id` · `GET /groups/:id/members` | member / owning professor | Detail / members |
| `POST /groups/:id/invitations` · `DELETE /groups/:id/invitations/:invId` | leader | Invite by email/ID (must be enrolled in the same course) · cancel |
| `DELETE /groups/:id/members/:userId` | leader / self | Remove member or leave; a leaving leader hands over leadership |
| `GET /invitations` · `POST /invitations/:id/accept` · `/reject` | S | Received invitations and responses |
| `GET /assignments?course_id=` | any | Student: assignments meant for them with their own status · Professor: own assignments with record counts |
| `GET /assignments/:id` | any (scoped) | Detail (professor also gets target ids and records) |
| `POST /assignments` · `PUT /assignments/:id` · `DELETE /assignments/:id` | P (course owner) | Body: `course_id, title, description, due_date, onedrive_link, submission_type, target_type, student_ids[], group_ids[]`. Course and type are fixed after creation |
| `GET /submissions?course_id=&assignment_id=&group_id=&status=` | any (scoped) | `status` = `SUBMITTED` · `PENDING` · `OVERDUE` |
| `GET /submissions/:id` · `GET /submissions/:id/progress` | owner student / group member / owning professor | Record with members and acknowledgement · progress summary |
| `POST /submissions/:id/confirm` | S | **Acknowledge.** Individual: the owner. Group: the **leader only**. `409` if already acknowledged |
| `GET /analytics/admin` | P | Professor overview (totals, completion, courses, recent activity, deadlines) |
| `GET /analytics/assignments` · `/groups` · `/students` | P | Per assignment / group / student-in-course statistics (`?course_id=` optional) |
| `GET /analytics/student` | S | Student dashboard data |
| `GET /health` | public | Liveness |

## 14. Prerequisites

Node.js 20 LTS, PostgreSQL 12+ (or Docker Desktop for the Docker route), Git. Windows steps are in [section 17](#17-run-with-docker-compose-windows) and [16](#16-run-without-docker-windows).

## 15. Environment configuration

Copy `.env.example` to `.env` (never commit `.env`). Required: `POSTGRES_PASSWORD`, `JWT_SECRET`, `ADMIN_PASSWORD`.

| Variable | Purpose |
|---|---|
| `POSTGRES_USER/PASSWORD/DB`, `DB_HOST`, `DB_PORT` | local database. `DATABASE_URL` (+ `DB_SSL=true`) overrides them for managed databases |
| `JWT_SECRET`, `JWT_EXPIRES_HOURS` | session signing key (16+ chars; generate a random one) and lifetime |
| `CORS_ORIGIN`, `COOKIE_SECURE`, `COOKIE_SAMESITE` | browser origins allowed; cookie flags (`true` / `none` only for cross-site HTTPS) |
| `GROUP_MAX_SIZE` | members + pending invitations per group (default 5) |
| `ADMIN_NAME/EMAIL/PASSWORD` | the first professor, created on start if missing |
| `DEMO_STUDENT_PASSWORD`, `SEED_ON_START` | demo data: loaded on start **only into a completely empty database**; keep `false` in production |
| `ALLOW_SEED_RESET` | lets `npm run seed` (which **wipes** data) run in production mode, local use only |
| `VITE_API_URL` | frontend build: API base (default `/api`) |

## 16. Run without Docker (Windows)

```powershell
cd "$HOME\Projects\EduSync"
Copy-Item .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # paste into JWT_SECRET
notepad .env                                                                # set POSTGRES_PASSWORD, JWT_SECRET

$psql = "C:\Program Files\PostgreSQL\16\bin\psql.exe"
& $psql -U postgres -c "CREATE USER edusync WITH PASSWORD 'YOUR_POSTGRES_PASSWORD' CREATEDB;"
& $psql -U postgres -c "CREATE DATABASE edusync OWNER edusync;"

cd backend; npm install
npm run migrate        # applies migrations 001-003 (safe on an existing database)
npm run seed           # OPTIONAL demo data. WIPES the EduSync tables. Never run on real data
npm run dev            # API on http://localhost:5000

# second PowerShell window
cd "$HOME\Projects\EduSync\frontend"; npm install; npm run dev   # http://localhost:5173
```

**Backend setup** = the `backend` lines above; **frontend setup** = the `frontend` lines. More professors:
`node src/database/createAdmin.js "Dr Rao" rao@college.edu "StrongPass1"` (run in `backend`).

## 17. Run with Docker Compose (Windows)

```powershell
cd "$HOME\Projects\EduSync"
Copy-Item .env.example .env ; notepad .env      # set POSTGRES_PASSWORD, JWT_SECRET
docker compose up --build
```
Frontend http://localhost:3000 · API http://localhost:5000/api/health · PostgreSQL on `localhost:5433`.
`SEED_ON_START=true` loads the demo data into the new, empty database. Reset: `docker compose down -v`.
Verify the database: `docker compose exec db psql -U edusync -d edusync -c "\dt"`.

## 18. PostgreSQL setup

Create a role and database (section 16) or let Compose do it. The backend applies pending migrations on every start; `npm run migrate` does the same by hand.
**Before upgrading a database that holds real data, take a backup** (`pg_dump`), see [Deployment](#22-deployment).

## 19. Docker setup

`docker-compose.yml` runs `db` (PostgreSQL 16, health check, named volume), `backend` (waits for a healthy database, mounts `./database` for the SQL migrations) and `frontend` (nginx).
No credentials are hard-coded; everything comes from `.env`.

## 20. Demo accounts

Demo-only; defined by `.env.example` and the seed script. Change them for anything public.

| Role | Email | Password |
|---|---|---|
| Professor (CS301, CS305) | `admin@edusync.demo` | `Admin@12345` |
| Professor (CS410) | `prof.menon@edusync.demo` | `Admin@12345` |
| Student, leader of Alpha Squad (CS301) | `aarav.sharma@student.edusync.demo` | `Student@12345` |
| Student, group **member** (cannot acknowledge group work) | `ishita.rao@student.edusync.demo` | `Student@12345` |
| Student, leader of Beta Builders | `vihaan.gupta@student.edusync.demo` | `Student@12345` |
| Student who has **not** acknowledged "SQL Query Practice" | `ananya.iyer@student.edusync.demo` | `Student@12345` |
| Student with a pending group invitation (CS410) | `neha.joshi@student.edusync.demo` | `Student@12345` |

Seed data: 2 professors, 13 students, 3 courses (CS301, CS305, CS410), 7 groups, 8 assignments (5 individual, 3 group; all/selected targeting; one overdue), and acknowledgements
such as "SQL Query Practice" = 7 of 10 students (70%). **All OneDrive links are labelled placeholders**; no real uploads exist.
The seed only runs when you ask (`npm run seed`) or into a database with no users.

## 21. Screenshots

All captured from the running application with a headless browser (`docs/screenshots/`).

| | |
|---|---|
| **Login** ![login](docs/screenshots/01-login.png) | **Registration** with live password rules ![register](docs/screenshots/02-registration.png) |
| **Student dashboard** ![student dashboard](docs/screenshots/03-student-dashboard.png) | **Course page** (assignments, group) ![course](docs/screenshots/04-student-course-page.png) |
| **Group member: leader-only** ![member](docs/screenshots/05-group-assignment-member-leader-only.png) | **Leader's two-step confirmation** ![modal](docs/screenshots/07-confirmation-modal.png) |
| **Group acknowledged for all members (3/3 = 100%)** ![ack](docs/screenshots/08-group-acknowledged-progress.png) | **Individual assignment** ![individual](docs/screenshots/10-individual-acknowledged.png) |
| **Professor dashboard** ![prof dashboard](docs/screenshots/11-professor-dashboard.png) | **Professor course page** ![course](docs/screenshots/12-professor-course-overview.png) |
| **Individual monitoring + filter** ![monitor](docs/screenshots/15-professor-status-filter-pending.png) | **Group monitoring (each group counts once)** ![groups](docs/screenshots/16-professor-group-monitoring.png) |
| **Assignment form (type + recipients)** ![form](docs/screenshots/17-professor-assignment-form.png) | **Analytics** ![analytics](docs/screenshots/18-professor-analytics.png) |
| **Mobile 375 px** ![m1](docs/screenshots/m1-mobile-student-dashboard-375.png) | **Mobile menu** ![m2](docs/screenshots/m2-mobile-navigation-drawer-375.png) |

More in the folder: login validation, individual pending state, tablet and 430 px views.

## 22. Deployment

Not deployed by this change; the steps below are what you run. A live URL is only valid once you have redeployed and opened it yourself.

**Upgrading the existing Render + Vercel deployment**
1. **Back up the database** (Render dashboard → your PostgreSQL → *Backups*, or `pg_dump`). Migration `003` changes the schema.
2. Commit and push to GitHub (see `docs/GIT_COMMIT_PLAN.md`).
3. **Render (API)** redeploys. On start it applies migrations `002` and `003` to your existing database automatically. Existing groups/assignments are kept inside a "General Course" (`GEN101`). Keep `SEED_ON_START=false`. PostgreSQL must be 12+.
4. **Vercel (frontend)** redeploys. `frontend/vercel.json` already forwards `/api` to your Render URL, so the login cookie stays first-party. For a different backend, edit the `destination` there.
5. Open the site, sign in as your professor, and check *Courses → General Course*.

**Fresh deployment:** managed PostgreSQL → Render Web Service (`cd backend && npm install` / `cd backend && npm start`; env: `NODE_ENV=production`, `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET`, `ADMIN_*`, `CORS_ORIGIN`, `COOKIE_SECURE=true`) → Vercel (root `frontend`, build `npm run build`, output `dist`).
Frontend routing fallback is configured in `vercel.json`. Production never runs destructive seeds: `npm run seed` refuses unless `ALLOW_SEED_RESET=true`.

## 23. Testing

Run on the build machine (Node 22, PostgreSQL 16, Ubuntu). Docker was **not** available there, so Compose is untested (see limitations).

| Suite | Command | Result |
|---|---|---|
| Backend API + upgrade tests against real PostgreSQL | `cd backend; npm test` | **43 passed, 0 failed** |
| Frontend UI tests: the real React app in jsdom against the live backend/DB | seed + start the API, then `cd frontend; npm test` | **17 passed, 0 failed** |
| Production build | `cd frontend; npm run build` | succeeds |
| **Real browser** (headless Chromium), 5 widths × 19 pages | script, not shipped | **0 pages with horizontal overflow** (375, 430, 768, 1366, 1920 px); 0 console errors |
| First start on an empty database in production mode | `NODE_ENV=production SEED_ON_START=true` | migrates, seeds, signs in |

The backend tests cover: registration, duplicate and role-smuggling prevention, login/invalid credentials, protected routes, role restrictions, course creation and ownership, enrolment (email/ID/join code), course-scoped groups,
invitation rules, assignment validation (link host, deadline, recipients), visibility, individual independence and duplicate prevention, **7 of 10 = 70%**, **leader-only group acknowledgement** (member, other group, outsider and professor all rejected),
group progress counted once, leadership hand-over, concurrent double-clicks (exactly one acknowledgement), status filters, professor scoping, analytics checked against independent SQL, and a **Round 1 → Round 2 upgrade that loses no data**.

The UI tests change data: run `npm run seed` again before re-running them.

## 24. Known limitations

- **Docker Compose, the Dockerfiles and the nginx proxy were not run** in the build environment (no Docker engine). The compose file parses and the same commands were exercised without Docker.
- Not deployed by this change; no live Round 2 URL exists until you redeploy.
- Acknowledgements are self-reported; OneDrive is never checked.
- No email verification or password reset. Professors are created by the administrator (`createAdmin.js`/seed); there is no professor sign-up screen.
- An assignment's course and type cannot be changed after creation; removing a student or group that already acknowledged is blocked rather than deleting history.
- Lists are not paginated (sized for a class). No real-time push: pages refresh on navigation or after actions.
- Round 1 group submissions needed every member; during the upgrade they become leader-acknowledged records (see `database/ER_DIAGRAM.md`).
- Tested with Chromium and jsdom only (no Safari/Firefox pass).

---

## UI/UX design decisions

| Decision | Why |
|---|---|
| Light, neutral canvas with one indigo accent | Keeps attention on status colours (green = done, amber = waiting, rose = overdue), the only colours that carry meaning |
| Course cards as the entry point | Both roles think in courses; one click goes from the dashboard to that course's assignments |
| Status shown three ways: badge + progress bar + tick | Colour is never the only signal (WCAG); the text says Pending / Submitted / Overdue |
| Segmented bar for groups | One segment per member makes "one leader acknowledgement covers everyone" visible |
| Disabled button + named leader for members | Explains *why* they cannot act and who can; the server still enforces it |
| Two-step confirmation retained | An acknowledgement cannot be undone, so it needs a deliberate second click |
| Subtle motion (bar fill, tick draw, one soft pulse) | Confirms completion without distracting; disabled under `prefers-reduced-motion` |
| Skeletons, empty and error states on every data view | No blank screens while loading; every failure has a retry |
| Responsive by construction | Grid → single column, tables scroll inside their card, sidebar → drawer, modals → bottom sheets on phones |

## Component architecture

```
App (routes) ─ ProtectedRoute(role)
 ├─ AuthLayout ─ Login · Register
 ├─ StudentLayout / AdminLayout ─ AppShell (Sidebar, Breadcrumbs, Notifications, ProfileMenu)
 │    ├─ student pages: Dashboard · Courses · CourseDetail · MyGroup · CreateGroup · Invitations · Assignments · AssignmentDetails
 │    └─ professor pages: Dashboard · Courses · CourseDetail(tabs) · ManageAssignments · AssignmentForm · AssignmentMonitor · SubmissionMonitor · Groups · Students · Analytics
 └─ shared components
      common/     Badges · ProgressBar · CheckCircle · DataTable · Feedback(Skeleton/Empty/Error/AsyncBoundary) · Field · DashboardCard
      dashboard/  CourseCard · AssignmentCard · SubmissionPanel(leader-only logic) · SubmissionsTable · InspectSubmissionModal
      modals/     Modal · ConfirmationModal · CourseFormModal · JoinCourseModal
      charts/     StatusDonut · CourseBars · AssignmentBars · GroupProgressBars
      forms/      PasswordInput · PasswordChecklist
 State: AuthContext (session) · ToastContext · useAsync (loading/error/retry)  ·  services/ (one Axios instance, one module per resource)
```
