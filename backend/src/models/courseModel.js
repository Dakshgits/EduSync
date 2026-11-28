const crypto = require('crypto');
const { pool } = require('../config/db');
const { STUDENT_ASSIGNMENTS } = require('./sql');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const newJoinCode = () => Array.from(crypto.randomBytes(8)).map((b) => ALPHABET[b % ALPHABET.length]).join('');

const create = async ({ code, title, description }, professorId, db = pool) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return (await db.query(
        `INSERT INTO courses (code, title, description, professor_id, join_code) VALUES (upper($1), $2, $3, $4, $5) RETURNING *`,
        [code, title, description || '', professorId, newJoinCode()])).rows[0];
    } catch (e) {
      if (e.code === '23505' && e.constraint === 'uq_courses_join_code' && attempt < 5) continue; // regenerate on the (very rare) join-code clash
      throw e;
    }
  }
};

const update = async (id, { code, title, description }, db = pool) =>
  (await db.query('UPDATE courses SET code = upper($2), title = $3, description = $4 WHERE id = $1 RETURNING *', [id, code, title, description || ''])).rows[0];

const remove = async (id, db = pool) => db.query('DELETE FROM courses WHERE id = $1', [id]);

const findRaw = async (id, db = pool, lock = false) =>
  (await db.query(`SELECT c.*, u.full_name AS professor_name FROM courses c JOIN users u ON u.id = c.professor_id WHERE c.id = $1 ${lock ? 'FOR UPDATE OF c' : ''}`, [id])).rows[0] || null;

const findByJoinCode = async (code, db = pool) =>
  (await db.query('SELECT * FROM courses WHERE upper(join_code) = upper($1)', [code.trim()])).rows[0] || null;

const isEnrolled = async (courseId, studentId, db = pool) =>
  (await db.query('SELECT 1 FROM course_students WHERE course_id = $1 AND student_id = $2', [courseId, studentId], )).rowCount > 0;

const enroll = async (courseId, studentId, db = pool) =>
  (await db.query('INSERT INTO course_students (course_id, student_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id', [courseId, studentId])).rowCount > 0;

const unenroll = async (courseId, studentId, db = pool) =>
  db.query('DELETE FROM course_students WHERE course_id = $1 AND student_id = $2', [courseId, studentId]);

/** Professor's courses with roll-ups. Each submission RECORD (one per student or per group) is counted exactly once. */
const listForProfessor = async (professorId, courseId = null, db = pool) =>
  (await db.query(
    `SELECT c.id, c.code, c.title, c.description, c.join_code, c.created_at, c.professor_id, u.full_name AS professor_name,
            (SELECT COUNT(*)::int FROM course_students cs WHERE cs.course_id = c.id) AS student_count,
            (SELECT COUNT(*)::int FROM assignments a WHERE a.course_id = c.id) AS assignment_count,
            (SELECT COUNT(*)::int FROM groups g WHERE g.course_id = c.id) AS group_count,
            COALESCE(p.total, 0) AS total_submissions, COALESCE(p.submitted, 0) AS submitted, COALESCE(p.pending, 0) AS pending,
            COALESCE(p.overdue, 0) AS overdue,
            CASE WHEN COALESCE(p.total, 0) = 0 THEN 0 ELSE ROUND(100.0 * p.submitted / p.total) END::int AS completion_percent
     FROM courses c JOIN users u ON u.id = c.professor_id
     LEFT JOIN (SELECT sp.course_id, COUNT(*)::int AS total,
                       COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL)::int AS submitted,
                       COUNT(*) FILTER (WHERE sp.acknowledged_at IS NULL)::int AS pending,
                       COUNT(*) FILTER (WHERE sp.acknowledged_at IS NULL AND a.due_date < now())::int AS overdue
                FROM submission_progress sp JOIN assignments a ON a.id = sp.assignment_id GROUP BY sp.course_id) p ON p.course_id = c.id
     WHERE c.professor_id = $1 ${courseId ? 'AND c.id = $2' : ''}
     ORDER BY c.code`, courseId ? [professorId, courseId] : [professorId])).rows;

/** Student's enrolled courses with personal progress. */
const listForStudent = async (studentId, courseId = null, db = pool) =>
  (await db.query(
    `WITH ${STUDENT_ASSIGNMENTS}
     SELECT c.id, c.code, c.title, c.description, c.professor_id, u.full_name AS professor_name, cs.enrolled_at,
            COUNT(sa.assignment_id)::int AS total_assignments,
            COUNT(*) FILTER (WHERE sa.acked)::int AS completed,
            COUNT(*) FILTER (WHERE sa.assignment_id IS NOT NULL AND NOT sa.acked)::int AS pending,
            COUNT(*) FILTER (WHERE sa.assignment_id IS NOT NULL AND NOT sa.acked AND sa.due_date < now())::int AS overdue,
            CASE WHEN COUNT(sa.assignment_id) = 0 THEN 0 ELSE ROUND(100.0 * COUNT(*) FILTER (WHERE sa.acked) / COUNT(sa.assignment_id)) END::int AS progress_percent,
            (SELECT g.group_name FROM group_members gm JOIN groups g ON g.id = gm.group_id WHERE gm.user_id = $1 AND gm.course_id = c.id) AS group_name,
            (SELECT gm.member_role FROM group_members gm WHERE gm.user_id = $1 AND gm.course_id = c.id) AS group_role
     FROM course_students cs
     JOIN courses c ON c.id = cs.course_id
     JOIN users u ON u.id = c.professor_id
     LEFT JOIN student_assignments sa ON sa.course_id = c.id
     WHERE cs.student_id = $1 ${courseId ? 'AND c.id = $2' : ''}
     GROUP BY c.id, u.full_name, cs.enrolled_at ORDER BY c.code`, courseId ? [studentId, courseId] : [studentId])).rows;

/** Roster of a course with each student's progress (for the professor). */
const roster = async (courseId, db = pool) =>
  (await db.query(
    `SELECT u.id, u.full_name, u.email, u.student_id, cs.enrolled_at,
            g.id AS group_id, g.group_name, gm.member_role,
            (SELECT COUNT(*)::int FROM assignments a WHERE a.course_id = $1
               AND ((a.submission_type = 'INDIVIDUAL' AND EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = u.id))
                 OR (a.submission_type = 'GROUP' AND EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.group_id = gm.group_id)))) AS assigned,
            (SELECT COUNT(*)::int FROM assignments a WHERE a.course_id = $1
               AND ((a.submission_type = 'INDIVIDUAL' AND EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.student_id = u.id AND s.acknowledged_at IS NOT NULL))
                 OR (a.submission_type = 'GROUP' AND EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id = a.id AND s.group_id = gm.group_id AND s.acknowledged_at IS NOT NULL)))) AS completed
     FROM course_students cs JOIN users u ON u.id = cs.student_id
     LEFT JOIN group_members gm ON gm.user_id = u.id AND gm.course_id = cs.course_id
     LEFT JOIN groups g ON g.id = gm.group_id
     WHERE cs.course_id = $1 ORDER BY u.full_name`, [courseId])).rows;

/** Reasons a student can't be removed from a course. */
const enrolmentBlockers = async (courseId, studentId, db = pool) =>
  (await db.query(
    `SELECT (SELECT COUNT(*)::int FROM group_members WHERE course_id = $1 AND user_id = $2) AS in_group,
            (SELECT COUNT(*)::int FROM submissions s JOIN assignments a ON a.id = s.assignment_id
              WHERE a.course_id = $1 AND s.student_id = $2 AND s.acknowledged_at IS NOT NULL) AS acknowledged`, [courseId, studentId])).rows[0];

const deleteStudentSubmissions = async (courseId, studentId, db = pool) =>
  db.query('DELETE FROM submissions s USING assignments a WHERE a.id = s.assignment_id AND a.course_id = $1 AND s.student_id = $2', [courseId, studentId]);

module.exports = { create, update, remove, findRaw, findByJoinCode, isEnrolled, enroll, unenroll, listForProfessor, listForStudent, roster, enrolmentBlockers, deleteStudentSubmissions };
