-- Round 2, step 2 of 2: courses, enrolment, course-scoped groups, individual/group assignments,
-- leader-only acknowledgement. Additive and safe on a database that already holds Round 1 data:
-- existing groups, assignments, submissions and confirmations are preserved and moved into a
-- migrated "General Course" (see the DO block below). Nothing is dropped except constraints
-- that are replaced by stricter course-aware versions.

CREATE TYPE assignment_type AS ENUM ('INDIVIDUAL', 'GROUP');

/* ---------- courses & enrolment ---------- */
CREATE TABLE courses (
  id           SERIAL PRIMARY KEY,
  code         VARCHAR(20)  NOT NULL,
  title        VARCHAR(150) NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  professor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  join_code    VARCHAR(12) NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_courses_code ON courses (lower(code));
CREATE UNIQUE INDEX uq_courses_join_code ON courses (upper(join_code));
CREATE INDEX idx_courses_professor ON courses (professor_id);
CREATE TRIGGER trg_courses_updated BEFORE UPDATE ON courses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE course_students (
  id          SERIAL PRIMARY KEY,
  course_id   INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_course_student UNIQUE (course_id, student_id)
);
CREATE INDEX idx_course_students_student ON course_students (student_id);

/* ---------- new columns (nullable first so existing rows can be back-filled) ---------- */
ALTER TABLE groups      ADD COLUMN course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE assignments ADD COLUMN course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE assignments ADD COLUMN submission_type assignment_type NOT NULL DEFAULT 'GROUP';
ALTER TABLE group_members ADD COLUMN course_id INTEGER;

/* ---------- carry Round 1 data into a migrated course (only when there is data) ---------- */
DO $$
DECLARE
  legacy_prof   INTEGER;
  legacy_course INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM groups) OR EXISTS (SELECT 1 FROM assignments) THEN
    SELECT COALESCE((SELECT created_by FROM assignments ORDER BY id LIMIT 1),
                    (SELECT MIN(id) FROM users WHERE role = 'ADMIN'))
      INTO legacy_prof;
    INSERT INTO courses (code, title, description, professor_id, join_code)
    VALUES ('GEN101', 'General Course',
            'Created automatically when upgrading from Round 1. Contains your existing groups and assignments.',
            legacy_prof, upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)))
    RETURNING id INTO legacy_course;
    INSERT INTO course_students (course_id, student_id)
      SELECT legacy_course, id FROM users WHERE role = 'STUDENT';
    UPDATE groups      SET course_id = legacy_course;
    UPDATE assignments SET course_id = legacy_course;
  END IF;
END $$;

UPDATE group_members gm SET course_id = g.course_id FROM groups g WHERE g.id = gm.group_id;

ALTER TABLE groups        ALTER COLUMN course_id SET NOT NULL;
ALTER TABLE assignments   ALTER COLUMN course_id SET NOT NULL;
ALTER TABLE group_members ALTER COLUMN course_id SET NOT NULL;
CREATE INDEX idx_groups_course ON groups (course_id);
CREATE INDEX idx_assignments_course ON assignments (course_id);

/* ---------- groups are now per course ---------- */
DROP INDEX IF EXISTS uq_groups_name;
CREATE UNIQUE INDEX uq_groups_course_name ON groups (course_id, lower(group_name));
ALTER TABLE groups ADD CONSTRAINT uq_groups_id_course UNIQUE (id, course_id);

ALTER TABLE group_members DROP CONSTRAINT uq_one_group_per_student;                -- was: one group per student overall
ALTER TABLE group_members ADD CONSTRAINT uq_one_group_per_course UNIQUE (user_id, course_id);
ALTER TABLE group_members ADD CONSTRAINT fk_member_group_course
  FOREIGN KEY (group_id, course_id) REFERENCES groups (id, course_id) ON DELETE CASCADE;   -- member's course = group's course
ALTER TABLE group_members ADD CONSTRAINT fk_member_enrolled
  FOREIGN KEY (course_id, user_id) REFERENCES course_students (course_id, student_id) ON DELETE RESTRICT; -- members must be enrolled

/* ---------- assignments: "selected" targets may be students (INDIVIDUAL) or groups (GROUP) ---------- */
UPDATE assignments SET target_type = 'SELECTED' WHERE target_type = 'SELECTED_GROUPS';

CREATE TABLE assignment_students (
  id            SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT uq_assignment_student UNIQUE (assignment_id, student_id)
);
CREATE INDEX idx_assignment_students_student ON assignment_students (student_id);

/* ---------- submissions: one record per student (INDIVIDUAL) or per group (GROUP) ---------- */
ALTER TABLE submissions ADD COLUMN student_id      INTEGER REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD COLUMN acknowledged_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE submissions ADD COLUMN acknowledged_at TIMESTAMPTZ;
ALTER TABLE submissions ALTER COLUMN group_id DROP NOT NULL;
ALTER TABLE submissions ADD CONSTRAINT chk_submission_owner CHECK ((group_id IS NOT NULL) <> (student_id IS NOT NULL));
CREATE UNIQUE INDEX uq_submission_assignment_student ON submissions (assignment_id, student_id) WHERE student_id IS NOT NULL;
CREATE INDEX idx_submissions_student ON submissions (student_id);

-- Round 1 group submissions needed every member; Round 2 needs only the leader. A legacy submission counts
-- as acknowledged when its leader had confirmed. Other members' confirmation rows are kept as history.
UPDATE submissions s
   SET acknowledged_by = gm.user_id, acknowledged_at = sc.confirmed_at, status = 'SUBMITTED'
  FROM group_members gm
  JOIN submission_confirmations sc ON sc.student_id = gm.user_id
 WHERE s.group_id = gm.group_id AND gm.member_role = 'LEADER' AND sc.submission_id = s.id;
UPDATE submissions SET status = 'PENDING' WHERE acknowledged_at IS NULL AND status <> 'PENDING';

/* ---------- progress view (single source of truth) ---------- */
DROP VIEW IF EXISTS submission_progress;
CREATE VIEW submission_progress AS
SELECT s.id AS submission_id,
       s.assignment_id,
       a.course_id,
       a.submission_type,
       s.group_id,
       s.student_id,
       (CASE WHEN s.student_id IS NOT NULL THEN 1 ELSE COALESCE(m.total, 0) END)::int AS total_members,
       (CASE WHEN s.acknowledged_at IS NULL THEN 0
             WHEN s.student_id IS NOT NULL THEN 1 ELSE COALESCE(m.total, 0) END)::int AS confirmed_members,
       (CASE WHEN s.acknowledged_at IS NULL THEN 0 ELSE 100 END)::int AS percent,
       (CASE WHEN s.acknowledged_at IS NULL THEN 'PENDING' ELSE 'SUBMITTED' END)::submission_status AS computed_status,
       s.acknowledged_by,
       s.acknowledged_at
FROM submissions s
JOIN assignments a ON a.id = s.assignment_id
LEFT JOIN (SELECT group_id, COUNT(*) AS total FROM group_members GROUP BY group_id) m ON m.group_id = s.group_id;
