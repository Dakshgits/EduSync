const { pool } = require('../config/db');

/* ---------- creating submission records (idempotent) ---------- */

/** One record per targeted student (INDIVIDUAL) or per targeted group (GROUP). */
const syncForAssignment = async (assignmentId, db = pool) => {
  await db.query(
    `INSERT INTO submissions (assignment_id, student_id)
     SELECT a.id, cs.student_id FROM assignments a JOIN course_students cs ON cs.course_id = a.course_id
     WHERE a.id = $1 AND a.submission_type = 'INDIVIDUAL'
       AND (a.target_type = 'ALL' OR EXISTS (SELECT 1 FROM assignment_students x WHERE x.assignment_id = a.id AND x.student_id = cs.student_id))
     ON CONFLICT DO NOTHING`, [assignmentId]);
  await db.query(
    `INSERT INTO submissions (assignment_id, group_id)
     SELECT a.id, g.id FROM assignments a JOIN groups g ON g.course_id = a.course_id
     WHERE a.id = $1 AND a.submission_type = 'GROUP'
       AND (a.target_type = 'ALL' OR EXISTS (SELECT 1 FROM assignment_groups x WHERE x.assignment_id = a.id AND x.group_id = g.id))
     ON CONFLICT DO NOTHING`, [assignmentId]);
};

/** A newly enrolled student receives a record for every "all students" individual assignment. */
const syncForStudent = async (courseId, studentId, db = pool) =>
  db.query(
    `INSERT INTO submissions (assignment_id, student_id)
     SELECT id, $2 FROM assignments WHERE course_id = $1 AND submission_type = 'INDIVIDUAL' AND target_type = 'ALL'
     ON CONFLICT DO NOTHING`, [courseId, studentId]);

/** A newly created group receives a record for every "all groups" group assignment. */
const syncForGroup = async (groupId, db = pool) =>
  db.query(
    `INSERT INTO submissions (assignment_id, group_id)
     SELECT a.id, g.id FROM groups g JOIN assignments a ON a.course_id = g.course_id
     WHERE g.id = $1 AND a.submission_type = 'GROUP' AND a.target_type = 'ALL'
     ON CONFLICT DO NOTHING`, [groupId]);

/** Records that are no longer targeted after an edit. */
const staleForAssignment = async (assignmentId, db = pool) =>
  (await db.query(
    `SELECT s.id, (s.acknowledged_at IS NOT NULL) AS acknowledged, COALESCE(u.full_name, g.group_name) AS label
     FROM submissions s
     JOIN assignments a ON a.id = s.assignment_id
     LEFT JOIN users u ON u.id = s.student_id
     LEFT JOIN groups g ON g.id = s.group_id
     WHERE s.assignment_id = $1 AND a.target_type = 'SELECTED'
       AND ((s.student_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM assignment_students x WHERE x.assignment_id = a.id AND x.student_id = s.student_id))
         OR (s.group_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM assignment_groups x WHERE x.assignment_id = a.id AND x.group_id = s.group_id)))`, [assignmentId])).rows;

const deleteByIds = async (ids, db = pool) => (ids.length ? db.query('DELETE FROM submissions WHERE id = ANY($1::int[])', [ids]) : null);

/* ---------- reading ---------- */
const BASE = `
  SELECT sp.submission_id AS id, sp.assignment_id, sp.course_id, sp.submission_type, sp.group_id, sp.student_id,
         sp.total_members, sp.confirmed_members, sp.percent, sp.computed_status AS status,
         sp.acknowledged_by, sp.acknowledged_at,
         a.title AS assignment_title, a.description, a.due_date, a.onedrive_link, a.created_at AS assignment_created_at,
         c.code AS course_code, c.title AS course_title, c.professor_id,
         st.full_name AS student_name, st.email AS student_email, st.student_id AS student_number,
         g.group_name,
         (SELECT u.full_name FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = sp.group_id AND gm.member_role = 'LEADER') AS leader_name,
         (SELECT gm.user_id FROM group_members gm WHERE gm.group_id = sp.group_id AND gm.member_role = 'LEADER') AS leader_id,
         ack.full_name AS acknowledged_by_name,
         (sp.acknowledged_at IS NULL AND a.due_date < now()) AS is_overdue,
         (sp.acknowledged_at IS NOT NULL AND sp.acknowledged_at > a.due_date) AS late
  FROM submission_progress sp
  JOIN assignments a ON a.id = sp.assignment_id
  JOIN courses c ON c.id = sp.course_id
  LEFT JOIN users st ON st.id = sp.student_id
  LEFT JOIN groups g ON g.id = sp.group_id
  LEFT JOIN users ack ON ack.id = sp.acknowledged_by`;

/** Professor monitoring list: only submissions in the professor's own courses. */
const listForProfessor = async (professorId, { courseId, assignmentId, groupId, status } = {}, db = pool) => {
  const where = ['c.professor_id = $1']; const params = [professorId];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (courseId) add('sp.course_id = ?', courseId);
  if (assignmentId) add('sp.assignment_id = ?', assignmentId);
  if (groupId) add('sp.group_id = ?', groupId);
  if (status === 'SUBMITTED') where.push('sp.acknowledged_at IS NOT NULL');
  if (status === 'PENDING') where.push('sp.acknowledged_at IS NULL');
  if (status === 'OVERDUE') where.push('(sp.acknowledged_at IS NULL AND a.due_date < now())');
  return (await db.query(`${BASE} WHERE ${where.join(' AND ')} ORDER BY a.due_date, COALESCE(g.group_name, st.full_name)`, params)).rows;
};

/** A student's own records: their individual submissions plus their groups' submissions. */
const listForStudent = async (userId, db = pool) =>
  (await db.query(
    `${BASE} WHERE sp.student_id = $1 OR sp.group_id IN (SELECT group_id FROM group_members WHERE user_id = $1) ORDER BY a.due_date`, [userId])).rows;

const getById = async (id, db = pool) => (await db.query(`${BASE} WHERE sp.submission_id = $1`, [id])).rows[0] || null;

const lockById = async (id, db) =>
  (await db.query('SELECT id, assignment_id, group_id, student_id, acknowledged_at FROM submissions WHERE id = $1 FOR UPDATE', [id])).rows[0] || null;

/** Group members, flagging who acknowledged for the group (if anyone). */
const groupMembers = async (groupId, ackById, db = pool) =>
  (await db.query(
    `SELECT u.id, u.full_name, u.email, u.student_id, gm.member_role, (u.id = $2) AS acknowledged_for_group
     FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1 ORDER BY gm.member_role, u.full_name`, [groupId, ackById || 0])).rows;

/** Atomically marks the record acknowledged (no-op when already acknowledged) and logs the confirmation row. */
const acknowledge = async (id, userId, db) => {
  const upd = await db.query(
    `UPDATE submissions SET status = 'SUBMITTED', acknowledged_by = $2, acknowledged_at = now()
     WHERE id = $1 AND acknowledged_at IS NULL RETURNING acknowledged_at`, [id, userId]);
  if (!upd.rowCount) return null;
  await db.query('INSERT INTO submission_confirmations (submission_id, student_id, confirmed_at) VALUES ($1, $2, $3)', [id, userId, upd.rows[0].acknowledged_at]);
  return upd.rows[0];
};

module.exports = { syncForAssignment, syncForStudent, syncForGroup, staleForAssignment, deleteByIds, listForProfessor, listForStudent, getById, lockById, groupMembers, acknowledge };
