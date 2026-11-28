const { pool } = require('../config/db');
const { STUDENT_ASSIGNMENTS } = require('./sql');

const create = async ({ course_id, title, description, due_date, onedrive_link, submission_type, target_type }, createdBy, db = pool) =>
  (await db.query(
    `INSERT INTO assignments (course_id, title, description, due_date, onedrive_link, created_by, submission_type, target_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [course_id, title, description || '', due_date, onedrive_link, createdBy, submission_type, target_type])).rows[0];

const update = async (id, { title, description, due_date, onedrive_link, target_type }, db = pool) =>
  (await db.query(
    `UPDATE assignments SET title = $2, description = $3, due_date = $4, onedrive_link = $5, target_type = $6
     WHERE id = $1 RETURNING *`, [id, title, description || '', due_date, onedrive_link, target_type])).rows[0];

const remove = async (id, db = pool) => db.query('DELETE FROM assignments WHERE id = $1', [id]);

/** Assignment + owning professor (through its course). */
const findRaw = async (id, db = pool, lock = false) =>
  (await db.query(
    `SELECT a.*, c.professor_id, c.code AS course_code, c.title AS course_title
     FROM assignments a JOIN courses c ON c.id = a.course_id WHERE a.id = $1 ${lock ? 'FOR UPDATE OF a' : ''}`, [id])).rows[0] || null;

const targetStudentIds = async (id, db = pool) =>
  (await db.query('SELECT student_id FROM assignment_students WHERE assignment_id = $1 ORDER BY student_id', [id])).rows.map((r) => r.student_id);
const targetGroupIds = async (id, db = pool) =>
  (await db.query('SELECT group_id FROM assignment_groups WHERE assignment_id = $1 ORDER BY group_id', [id])).rows.map((r) => r.group_id);

const setStudentTargets = async (id, ids, db = pool) => {
  await db.query('DELETE FROM assignment_students WHERE assignment_id = $1 AND NOT (student_id = ANY($2::int[]))', [id, ids]);
  if (ids.length) await db.query('INSERT INTO assignment_students (assignment_id, student_id) SELECT $1, UNNEST($2::int[]) ON CONFLICT DO NOTHING', [id, ids]);
};
const setGroupTargets = async (id, ids, db = pool) => {
  await db.query('DELETE FROM assignment_groups WHERE assignment_id = $1 AND NOT (group_id = ANY($2::int[]))', [id, ids]);
  if (ids.length) await db.query('INSERT INTO assignment_groups (assignment_id, group_id) SELECT $1, UNNEST($2::int[]) ON CONFLICT DO NOTHING', [id, ids]);
};

const enrolledAmong = async (courseId, ids, db = pool) =>
  (await db.query('SELECT student_id FROM course_students WHERE course_id = $1 AND student_id = ANY($2::int[])', [courseId, ids])).rows.map((r) => r.student_id);
const groupsAmong = async (courseId, ids, db = pool) =>
  (await db.query('SELECT id FROM groups WHERE course_id = $1 AND id = ANY($2::int[])', [courseId, ids])).rows.map((r) => r.id);

const countRelated = async (id, db = pool) =>
  (await db.query(
    `SELECT COUNT(*)::int AS submissions, COUNT(*) FILTER (WHERE acknowledged_at IS NOT NULL)::int AS acknowledgements
     FROM submissions WHERE assignment_id = $1`, [id])).rows[0];

/** Professor list: one row per assignment with record counts (each student/group record counted once). */
const listForProfessor = async (professorId, { id = null, courseId = null } = {}, db = pool) => {
  const params = [professorId]; const where = ['c.professor_id = $1'];
  if (id) { params.push(id); where.push(`a.id = $${params.length}`); }
  if (courseId) { params.push(courseId); where.push(`a.course_id = $${params.length}`); }
  return (await db.query(
    `SELECT a.id, a.course_id, a.title, a.description, a.due_date, a.onedrive_link, a.submission_type, a.target_type, a.created_at, a.updated_at, a.created_by,
            c.code AS course_code, c.title AS course_title, c.professor_id, u.full_name AS professor_name,
            COUNT(sp.submission_id)::int AS total,
            COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL)::int AS acknowledged,
            COUNT(*) FILTER (WHERE sp.submission_id IS NOT NULL AND sp.acknowledged_at IS NULL)::int AS pending,
            COUNT(*) FILTER (WHERE sp.acknowledged_at IS NULL AND a.due_date < now())::int AS overdue,
            CASE WHEN COUNT(sp.submission_id) = 0 THEN 0 ELSE ROUND(100.0 * COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL) / COUNT(sp.submission_id)) END::int AS progress_percent
     FROM assignments a JOIN courses c ON c.id = a.course_id JOIN users u ON u.id = c.professor_id
     LEFT JOIN submission_progress sp ON sp.assignment_id = a.id
     WHERE ${where.join(' AND ')}
     GROUP BY a.id, c.code, c.title, c.professor_id, u.full_name ORDER BY a.due_date`, params)).rows;
};

/** Student list: assignments of the student's enrolled courses that are meant for them, with their own status. */
const listForStudent = async (userId, { id = null, courseId = null } = {}, db = pool) => {
  const params = [userId]; const where = [];
  if (id) { params.push(id); where.push(`a.id = $${params.length}`); }
  if (courseId) { params.push(courseId); where.push(`a.course_id = $${params.length}`); }
  return (await db.query(
    `WITH ${STUDENT_ASSIGNMENTS}
     SELECT a.id, a.course_id, a.title, a.description, a.due_date, a.onedrive_link, a.submission_type, a.target_type, a.created_at,
            c.code AS course_code, c.title AS course_title, u.full_name AS professor_name,
            sa.submission_id, COALESCE(sa.acked, false) AS acknowledged, sa.acknowledged_at,
            (sa.acknowledged_at IS NOT NULL AND sa.acknowledged_at > a.due_date) AS late,
            (NOT COALESCE(sa.acked, false) AND a.due_date < now()) AS is_overdue,
            sa.my_group_id AS group_id, g.group_name, sa.my_role AS group_role,
            (SELECT COUNT(*)::int FROM group_members x WHERE x.group_id = sa.my_group_id) AS group_size,
            (SELECT lu.full_name FROM group_members lm JOIN users lu ON lu.id = lm.user_id WHERE lm.group_id = sa.my_group_id AND lm.member_role = 'LEADER') AS leader_name,
            ack.full_name AS acknowledged_by_name,
            (sa.submission_id IS NOT NULL AND NOT COALESCE(sa.acked, false) AND (a.submission_type = 'INDIVIDUAL' OR sa.my_role = 'LEADER')) AS can_acknowledge,
            (SELECT COUNT(*)::int FROM submissions x WHERE x.assignment_id = a.id) AS class_total,
            (SELECT COUNT(*)::int FROM submissions x WHERE x.assignment_id = a.id AND x.acknowledged_at IS NOT NULL) AS class_acknowledged
     FROM student_assignments sa
     JOIN assignments a ON a.id = sa.assignment_id
     JOIN courses c ON c.id = a.course_id JOIN users u ON u.id = c.professor_id
     LEFT JOIN groups g ON g.id = sa.my_group_id
     LEFT JOIN submissions s ON s.id = sa.submission_id
     LEFT JOIN users ack ON ack.id = s.acknowledged_by
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.due_date`, params)).rows;
};

module.exports = { create, update, remove, findRaw, targetStudentIds, targetGroupIds, setStudentTargets, setGroupTargets, enrolledAmong, groupsAmong, countRelated, listForProfessor, listForStudent };
