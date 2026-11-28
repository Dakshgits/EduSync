const { pool } = require('../config/db');

/** A student's membership in ONE course (a student has at most one group per course). */
const getMembership = async (userId, courseId, db = pool) =>
  (await db.query('SELECT group_id, member_role, joined_at FROM group_members WHERE user_id = $1 AND course_id = $2', [userId, courseId])).rows[0] || null;

/** Membership of a user in a specific group. */
const getMembershipInGroup = async (userId, groupId, db = pool) =>
  (await db.query('SELECT group_id, course_id, member_role, joined_at FROM group_members WHERE user_id = $1 AND group_id = $2', [userId, groupId])).rows[0] || null;

const getGroup = async (id, db = pool, lock = false) =>
  (await db.query(
    `SELECT g.id, g.group_name, g.course_id, g.created_by, g.created_at, u.full_name AS creator_name,
            c.code AS course_code, c.title AS course_title, c.professor_id
     FROM groups g JOIN users u ON u.id = g.created_by JOIN courses c ON c.id = g.course_id
     WHERE g.id = $1 ${lock ? 'FOR UPDATE OF g' : ''}`, [id])).rows[0] || null;

const createGroup = async (courseId, name, userId, db = pool) =>
  (await db.query('INSERT INTO groups (course_id, group_name, created_by) VALUES ($1, $2, $3) RETURNING id, course_id, group_name, created_by, created_at', [courseId, name, userId])).rows[0];

const addMember = async (groupId, courseId, userId, role, db = pool) =>
  (await db.query('INSERT INTO group_members (group_id, course_id, user_id, member_role) VALUES ($1, $2, $3, $4) RETURNING *', [groupId, courseId, userId, role])).rows[0];

const removeMember = async (groupId, userId, db = pool) =>
  db.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [groupId, userId]);

const setLeader = async (groupId, userId, db = pool) =>
  db.query("UPDATE group_members SET member_role = 'LEADER' WHERE group_id = $1 AND user_id = $2", [groupId, userId]);

const deleteGroup = async (groupId, db = pool) => db.query('DELETE FROM groups WHERE id = $1', [groupId]);

const listMembers = async (groupId, db = pool) =>
  (await db.query(
    `SELECT u.id, u.full_name, u.email, u.student_id, gm.member_role, gm.joined_at
     FROM group_members gm JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1 ORDER BY gm.member_role, gm.joined_at`, [groupId])).rows;

const countMembers = async (groupId, db = pool) =>
  Number((await db.query('SELECT COUNT(*) FROM group_members WHERE group_id = $1', [groupId])).rows[0].count);

const countPendingInvites = async (groupId, db = pool) =>
  Number((await db.query("SELECT COUNT(*) FROM group_invitations WHERE group_id = $1 AND status = 'PENDING'", [groupId])).rows[0].count);

/** True when the group already acknowledged at least one assignment (so it must not be dissolved). */
const hasAcknowledgements = async (groupId, db = pool) =>
  (await db.query('SELECT 1 FROM submissions WHERE group_id = $1 AND acknowledged_at IS NOT NULL LIMIT 1', [groupId])).rowCount > 0;

const nextLeaderCandidate = async (groupId, excludeUserId, db = pool) =>
  (await db.query('SELECT user_id FROM group_members WHERE group_id = $1 AND user_id <> $2 ORDER BY joined_at LIMIT 1', [groupId, excludeUserId])).rows[0]?.user_id || null;

/** Professor view: groups in the professor's own courses, with roll-ups (each group submission counted once). */
const listForProfessor = async (professorId, courseId = null, db = pool) =>
  (await db.query(
    `SELECT g.id, g.group_name, g.created_at, g.course_id, c.code AS course_code, c.title AS course_title,
            (SELECT u.full_name FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = g.id AND gm.member_role = 'LEADER') AS leader_name,
            (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
            COUNT(sp.submission_id)::int AS assigned,
            COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL)::int AS submitted,
            COUNT(*) FILTER (WHERE sp.submission_id IS NOT NULL AND sp.acknowledged_at IS NULL)::int AS pending,
            CASE WHEN COUNT(sp.submission_id) = 0 THEN 0 ELSE ROUND(100.0 * COUNT(*) FILTER (WHERE sp.acknowledged_at IS NOT NULL) / COUNT(sp.submission_id)) END::int AS progress_percent
     FROM groups g JOIN courses c ON c.id = g.course_id
     LEFT JOIN submission_progress sp ON sp.group_id = g.id
     WHERE c.professor_id = $1 ${courseId ? 'AND g.course_id = $2' : ''}
     GROUP BY g.id, c.code, c.title ORDER BY c.code, g.group_name`, courseId ? [professorId, courseId] : [professorId])).rows;

/** Groups a student belongs to (one per course). */
const listForStudent = async (userId, courseId = null, db = pool) =>
  (await db.query(
    `SELECT g.id, g.group_name, g.course_id, c.code AS course_code, c.title AS course_title, gm.member_role,
            (SELECT COUNT(*)::int FROM group_members x WHERE x.group_id = g.id) AS member_count
     FROM group_members gm JOIN groups g ON g.id = gm.group_id JOIN courses c ON c.id = g.course_id
     WHERE gm.user_id = $1 ${courseId ? 'AND g.course_id = $2' : ''} ORDER BY c.code`, courseId ? [userId, courseId] : [userId])).rows;

/** Groups of a course (any enrolled student may see names to avoid clashes? no: only the professor). */
const listInCourse = async (courseId, db = pool) =>
  (await db.query('SELECT id, group_name FROM groups WHERE course_id = $1 ORDER BY group_name', [courseId])).rows;

/* ---------- invitations ---------- */
const createInvitation = async (groupId, invitedUserId, invitedBy, db = pool) =>
  (await db.query('INSERT INTO group_invitations (group_id, invited_user_id, invited_by) VALUES ($1, $2, $3) RETURNING *', [groupId, invitedUserId, invitedBy])).rows[0];

const listGroupInvitations = async (groupId, db = pool) =>
  (await db.query(
    `SELECT i.id, i.status, i.created_at, i.responded_at, u.id AS user_id, u.full_name, u.email, u.student_id
     FROM group_invitations i JOIN users u ON u.id = i.invited_user_id
     WHERE i.group_id = $1 ORDER BY i.created_at DESC`, [groupId])).rows;

const listUserInvitations = async (userId, db = pool) =>
  (await db.query(
    `SELECT i.id, i.status, i.created_at, i.responded_at, g.id AS group_id, g.group_name, g.course_id,
            c.code AS course_code, c.title AS course_title, inv.full_name AS invited_by_name,
            (SELECT COUNT(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count
     FROM group_invitations i
     JOIN groups g ON g.id = i.group_id JOIN courses c ON c.id = g.course_id JOIN users inv ON inv.id = i.invited_by
     WHERE i.invited_user_id = $1 ORDER BY (i.status = 'PENDING') DESC, i.created_at DESC`, [userId])).rows;

const getInvitation = async (id, db = pool, lock = false) =>
  (await db.query(`SELECT * FROM group_invitations WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id])).rows[0] || null;

const setInvitationStatus = async (id, status, db = pool) =>
  (await db.query('UPDATE group_invitations SET status = $2, responded_at = now() WHERE id = $1 RETURNING *', [id, status])).rows[0];

const deleteInvitation = async (id, db = pool) => db.query('DELETE FROM group_invitations WHERE id = $1', [id]);

const hasPendingInvite = async (groupId, userId, db = pool) =>
  (await db.query("SELECT 1 FROM group_invitations WHERE group_id = $1 AND invited_user_id = $2 AND status = 'PENDING'", [groupId, userId])).rowCount > 0;

module.exports = {
  getMembership, getMembershipInGroup, getGroup, createGroup, addMember, removeMember, setLeader, deleteGroup, listMembers, countMembers,
  countPendingInvites, hasAcknowledgements, nextLeaderCandidate, listForProfessor, listForStudent, listInCourse,
  createInvitation, listGroupInvitations, listUserInvitations, getInvitation, setInvitationStatus, deleteInvitation, hasPendingInvite,
};
