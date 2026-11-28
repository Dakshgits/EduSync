const { withTransaction } = require('../config/db');
const ApiError = require('../utils/ApiError');
const groupModel = require('../models/groupModel');
const submissionModel = require('../models/submissionModel');
const courseModel = require('../models/courseModel');
const { ownedCourse } = require('./access');

/** May this user see this submission record? */
async function assertCanSee(user, s, db) {
  if (user.role === 'ADMIN') {
    if (s.professor_id !== user.id) throw ApiError.forbidden('This submission belongs to another professor’s course');
    return;
  }
  if (s.student_id) { if (s.student_id !== user.id) throw ApiError.forbidden('This submission belongs to another student'); return; }
  if (!(await groupModel.getMembershipInGroup(user.id, s.group_id, db))) throw ApiError.forbidden('This submission belongs to another group');
}

async function detail(user, id, db) {
  const s = await submissionModel.getById(id, db);
  if (!s) throw ApiError.notFound('Submission not found');
  await assertCanSee(user, s, db);
  const members = s.group_id ? await submissionModel.groupMembers(s.group_id, s.acknowledged_by, db) : [];
  const me = members.find((m) => m.id === user.id);
  const mine = s.student_id === user.id;
  return {
    ...s, members,
    group_role: me ? me.member_role : null,
    can_acknowledge: user.role === 'STUDENT' && !s.acknowledged_at && (mine || (me && me.member_role === 'LEADER')),
  };
}

async function list(user, f) {
  if (user.role === 'ADMIN') {
    if (f.courseId) await ownedCourse(user, f.courseId);
    return submissionModel.listForProfessor(user.id, f);
  }
  return submissionModel.listForStudent(user.id);
}

/**
 * Acknowledge a submission.
 *  - INDIVIDUAL: only the owning student.
 *  - GROUP: only the group LEADER (checked here, in the database transaction, not in the UI). The single group-level
 *    record is then visible as acknowledged to every member.
 */
async function acknowledge(user, id) {
  if (user.role !== 'STUDENT') throw ApiError.forbidden('Only students can acknowledge a submission');
  return withTransaction(async (c) => {
    const sub = await submissionModel.lockById(id, c); // serialises concurrent attempts on this record
    if (!sub) throw ApiError.notFound('Submission not found');
    if (sub.student_id) {
      if (sub.student_id !== user.id) throw ApiError.forbidden('You can only acknowledge your own submission');
    } else {
      const m = await groupModel.getMembershipInGroup(user.id, sub.group_id, c);
      if (!m) throw ApiError.forbidden('You can only acknowledge submissions for your own group');
      if (m.member_role !== 'LEADER') throw ApiError.forbidden('Only the group leader can acknowledge a group submission');
    }
    // the student must still be enrolled in the assignment's course
    const [{ course_id }] = (await c.query('SELECT course_id FROM assignments WHERE id = $1', [sub.assignment_id])).rows.map((r) => r);
    if (!(await courseModel.isEnrolled(course_id, user.id, c))) throw ApiError.forbidden('You are not enrolled in this course');
    if (sub.acknowledged_at) throw ApiError.conflict('This submission has already been acknowledged');
    const done = await submissionModel.acknowledge(id, user.id, c);
    if (!done) throw ApiError.conflict('This submission has already been acknowledged');
    return detail(user, id, c);
  });
}

module.exports = { detail, list, acknowledge };
