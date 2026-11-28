const { withTransaction } = require('../config/db');
const ApiError = require('../utils/ApiError');
const assignmentModel = require('../models/assignmentModel');
const submissionModel = require('../models/submissionModel');
const { ownedCourse, visibleCourse } = require('./access');

const invalid = (field, msg) => new ApiError(422, msg, 'VALIDATION_ERROR', { [field]: msg });
const GRACE_MS = 60 * 1000;

/** Validates the selected students/groups against the course and stores them. Returns nothing when target is ALL. */
async function applyTargets(assignmentId, a, body, c) {
  const wantSelected = body.target_type === 'SELECTED';
  if (a.submission_type === 'INDIVIDUAL') {
    const ids = wantSelected ? [...new Set((body.student_ids || []).map(Number))] : [];
    if (wantSelected) {
      if (!ids.length) throw invalid('student_ids', 'Select at least one student');
      if ((await assignmentModel.enrolledAmong(a.course_id, ids, c)).length !== ids.length) throw invalid('student_ids', 'Every selected student must be enrolled in this course');
    }
    await assignmentModel.setStudentTargets(assignmentId, ids, c);
    await assignmentModel.setGroupTargets(assignmentId, [], c);
  } else {
    const ids = wantSelected ? [...new Set((body.group_ids || []).map(Number))] : [];
    if (wantSelected) {
      if (!ids.length) throw invalid('group_ids', 'Select at least one group');
      if ((await assignmentModel.groupsAmong(a.course_id, ids, c)).length !== ids.length) throw invalid('group_ids', 'Every selected group must belong to this course');
    }
    await assignmentModel.setGroupTargets(assignmentId, ids, c);
    await assignmentModel.setStudentTargets(assignmentId, [], c);
  }
}

async function create(prof, body) {
  if (new Date(body.due_date).getTime() < Date.now() - GRACE_MS) throw invalid('due_date', 'The deadline must be in the future');
  return withTransaction(async (c) => {
    await ownedCourse(prof, body.course_id, c); // may only create assignments in own courses
    const a = await assignmentModel.create(body, prof.id, c);
    await applyTargets(a.id, a, body, c);
    await submissionModel.syncForAssignment(a.id, c);
    return a;
  });
}

async function update(prof, id, body) {
  return withTransaction(async (c) => {
    const existing = await assignmentModel.findRaw(id, c, true);
    if (!existing) throw ApiError.notFound('Assignment not found');
    if (existing.professor_id !== prof.id) throw ApiError.forbidden('You can only edit assignments in your own courses');
    if (body.course_id !== existing.course_id) throw invalid('course_id', 'An assignment cannot be moved to another course');
    if (body.submission_type !== existing.submission_type) throw invalid('submission_type', 'The submission type cannot be changed after creation');
    const changed = new Date(body.due_date).getTime() !== new Date(existing.due_date).getTime();
    if (changed && new Date(body.due_date).getTime() < Date.now() - GRACE_MS) throw invalid('due_date', 'The new deadline must be in the future');

    const updated = await assignmentModel.update(id, body, c);
    await applyTargets(id, { ...updated, course_id: existing.course_id }, body, c);
    const stale = await submissionModel.staleForAssignment(id, c);
    const blocked = stale.filter((s) => s.acknowledged).map((s) => s.label);
    if (blocked.length) throw ApiError.conflict(`Cannot remove recipients who already acknowledged: ${blocked.join(', ')}`);
    await submissionModel.deleteByIds(stale.map((s) => s.id), c);
    await submissionModel.syncForAssignment(id, c);
    return updated;
  });
}

async function remove(prof, id) {
  return withTransaction(async (c) => {
    const existing = await assignmentModel.findRaw(id, c, true);
    if (!existing) throw ApiError.notFound('Assignment not found');
    if (existing.professor_id !== prof.id) throw ApiError.forbidden('You can only delete assignments in your own courses');
    const related = await assignmentModel.countRelated(id, c);
    await assignmentModel.remove(id, c); // cascades to targets, submissions, confirmations
    return related;
  });
}

async function list(user, courseId) {
  if (courseId) await visibleCourse(user, courseId);
  return user.role === 'ADMIN'
    ? assignmentModel.listForProfessor(user.id, { courseId })
    : assignmentModel.listForStudent(user.id, { courseId });
}

async function getOne(user, id) {
  if (user.role === 'ADMIN') {
    const [a] = await assignmentModel.listForProfessor(user.id, { id });
    if (!a) {
      const raw = await assignmentModel.findRaw(id);
      if (raw) throw ApiError.forbidden('This assignment belongs to another professor’s course');
      throw ApiError.notFound('Assignment not found');
    }
    return { ...a, student_ids: await assignmentModel.targetStudentIds(id), group_ids: await assignmentModel.targetGroupIds(id),
      submissions: await submissionModel.listForProfessor(user.id, { assignmentId: id }) };
  }
  const [a] = await assignmentModel.listForStudent(user.id, { id });
  if (!a) throw ApiError.notFound('Assignment not found'); // hidden unless it is meant for this student
  return a;
}

module.exports = { create, update, remove, list, getOne };
