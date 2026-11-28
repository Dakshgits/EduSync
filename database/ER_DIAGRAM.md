# EduSync – ER diagram and database guide (Round 2)

PostgreSQL 12+. Schema changes are **versioned SQL migrations** in `database/migrations/`, applied in file order by the
backend on start (or with `npm run migrate`) and recorded in the `schema_migrations` table, so they are safe to run on an
existing database and are never re-applied.

| File | What it does |
|---|---|
| `001_init.sql` | Round 1 schema: users, groups, group_members, group_invitations, assignments, assignment_groups, submissions, submission_confirmations |
| `002_target_selected.sql` | Adds the `SELECTED` value to `target_type` (a new enum value must be committed before it can be used) |
| `003_courses_and_submission_types.sql` | Courses, enrolment, course-scoped groups, individual/group assignments, leader acknowledgement, new progress view. **Back-fills Round 1 data** |

## Diagram

```mermaid
erDiagram
    users ||--o{ courses : "teaches (role ADMIN = professor)"
    courses ||--o{ course_students : "enrols"
    users ||--o{ course_students : "is enrolled"
    courses ||--o{ groups : "has"
    groups ||--o{ group_members : "has"
    users ||--o{ group_members : "member / leader"
    course_students ||--o| group_members : "member must be enrolled (composite FK)"
    groups ||--o{ group_invitations : "sends"
    users ||--o{ group_invitations : "invited / inviter"
    courses ||--o{ assignments : "contains"
    assignments ||--o{ assignment_students : "targets (INDIVIDUAL, SELECTED)"
    assignments ||--o{ assignment_groups : "targets (GROUP, SELECTED)"
    users ||--o{ assignment_students : "targeted"
    groups ||--o{ assignment_groups : "targeted"
    assignments ||--o{ submissions : "one record per student OR per group"
    users ||--o{ submissions : "owner (INDIVIDUAL)"
    groups ||--o{ submissions : "owner (GROUP)"
    submissions ||--o{ submission_confirmations : "acknowledgement log"
    users ||--o{ submission_confirmations : "acknowledged by"

    users { int id PK  string full_name  string email UK  string student_id UK  string password_hash  enum role "STUDENT or ADMIN(professor)" }
    courses { int id PK  string code UK  string title  text description  int professor_id FK  string join_code UK }
    course_students { int id PK  int course_id FK  int student_id FK  timestamptz enrolled_at }
    groups { int id PK  int course_id FK  string group_name  int created_by FK }
    group_members { int id PK  int group_id FK  int course_id FK  int user_id FK  enum member_role "LEADER or MEMBER" }
    group_invitations { int id PK  int group_id FK  int invited_user_id FK  int invited_by FK  enum status }
    assignments { int id PK  int course_id FK  string title  text description  timestamptz due_date  string onedrive_link  enum submission_type "INDIVIDUAL or GROUP"  enum target_type "ALL or SELECTED"  int created_by FK }
    assignment_students { int id PK  int assignment_id FK  int student_id FK }
    assignment_groups { int id PK  int assignment_id FK  int group_id FK }
    submissions { int id PK  int assignment_id FK  int student_id FK "INDIVIDUAL"  int group_id FK "GROUP"  enum status  int acknowledged_by FK  timestamptz acknowledged_at }
    submission_confirmations { int id PK  int submission_id FK  int student_id FK  timestamptz confirmed_at }
```

## The task's "collections" as relational tables

| Task 2 wording | Tables |
|---|---|
| students and professors | `users` (`role = STUDENT` or `ADMIN`; **ADMIN is the professor role**), `course_students` (enrolled courses) |
| courses collection | `courses` (owned by one professor), `course_students` (enrolment) |
| assignments with submission status per student | `assignments` + `submissions` (one record per student for INDIVIDUAL work) |
| groups with students and a leader | `groups`, `group_members` (`member_role`, exactly one LEADER per group) |
| group acknowledgement reflected on all members | one `submissions` row per group; every member reads the same row |
| acknowledgements tracked | `submissions.acknowledged_by/at` + the `submission_confirmations` log |

## Integrity rules enforced by the database

| Rule | Mechanism |
|---|---|
| No duplicate enrolment | `UNIQUE (course_id, student_id)` on `course_students` |
| One group per student **per course** | `UNIQUE (user_id, course_id)` on `group_members` |
| A member belongs to the group's course | composite FK `(group_id, course_id) → groups (id, course_id)` |
| Only enrolled students can be in a group | composite FK `(course_id, user_id) → course_students (course_id, student_id)` |
| Exactly one leader per group | partial unique index on `group_members (group_id) WHERE member_role = 'LEADER'` |
| Group names unique within a course | unique index on `(course_id, lower(group_name))` |
| A submission belongs to a student **or** a group | `CHECK ((group_id IS NOT NULL) <> (student_id IS NOT NULL))` |
| One record per student / per group per assignment | `UNIQUE (assignment_id, group_id)`, partial unique `(assignment_id, student_id)` |
| No duplicate acknowledgement | `UNIQUE (submission_id, student_id)` plus a row-locked `UPDATE … WHERE acknowledged_at IS NULL` |
| Deleting a course/assignment cleans up | `ON DELETE CASCADE` down to submissions and confirmations |

Indexes cover the hot paths: `courses(professor_id)`, `course_students(student_id)`, `groups(course_id)`, `assignments(course_id, due_date)`,
`submissions(assignment_id | group_id | student_id)`, `submission_confirmations(submission_id | student_id)`, `group_invitations(invited_user_id, status)`.

## Progress is calculated, never stored by hand: the `submission_progress` view

One row per submission record. `computed_status` = `SUBMITTED` when `acknowledged_at` is set, else `PENDING`.
For a group record `total_members` is the current group size and `confirmed_members` equals it once the leader acknowledged
(**one acknowledgement represents all members**); for an individual record both are 1.
Assignment, course, group and professor statistics all count **records** (one per student or per group), so a group is never counted once per member.

## How upgrading an existing Round 1 database works

`003` is additive and runs in one transaction. If the database already contains groups or assignments it:

1. creates a course **GEN101 "General Course"**, owned by the professor who created the first assignment (or the first professor), and enrols every existing student;
2. moves all existing groups and assignments into it (`group_members.course_id` is filled from the group);
3. converts the old target value `SELECTED_GROUPS` to `SELECTED`; existing assignments become `GROUP` assignments (the Round 1 behaviour);
4. marks a legacy group submission acknowledged when its **leader** had confirmed it. Other members' confirmation rows are kept as history, not deleted.

A fresh database has no data to move, so no course is created. `tests/migration.test.js` builds a Round 1 database, upgrades it and asserts that nothing was lost.
