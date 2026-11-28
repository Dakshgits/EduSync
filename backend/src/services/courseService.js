const { withTransaction } = require('../config/db');
const ApiError = require('../utils/ApiError');
const courseModel = require('../models/courseModel');
const userModel = require('../models/userModel');
const submissionModel = require('../models/submissionModel');
const { ownedCourse, visibleCourse } = require('./access');

const clash = (e) => (e.code === '23505' ? new ApiError(422, 'A course with this code already exists', 'VALIDATION_ERROR', { code: 'A course with this code already exists' }) : e);

async function create(prof, body) {
  try { return await courseModel.create(body, prof.id); } catch (e) { throw clash(e); }
}

async function update(prof, id, body) {
  await ownedCourse(prof, id);
  try { return await courseModel.update(id, body); } catch (e) { throw clash(e); }
}

async function remove(prof, id) {
  await ownedCourse(prof, id);
  await courseModel.remove(id); // cascades to enrolment, groups, assignments, submissions
}

async function list(user) {
  return user.role === 'ADMIN' ? courseModel.listForProfessor(user.id) : courseModel.listForStudent(user.id);
}

async function get(user, id) {
  await visibleCourse(user, id);
  const [row] = user.role === 'ADMIN' ? await courseModel.listForProfessor(user.id, id) : await courseModel.listForStudent(user.id, id);
  return row;
}

const students = async (prof, id) => { await ownedCourse(prof, id); return courseModel.roster(id); };

/** Professor enrols students by email or student ID. Reports what happened for every identifier. */
async function enroll(prof, id, identifiers) {
  await ownedCourse(prof, id);
  const result = { enrolled: [], already_enrolled: [], not_found: [] };
  await withTransaction(async (c) => {
    for (const raw of [...new Set(identifiers.map((s) => s.trim()).filter(Boolean))]) {
      const student = await userModel.findStudentByIdentifier(raw, c);
      if (!student) { result.not_found.push(raw); continue; }
      if (await courseModel.enroll(id, student.id, c)) {
        await submissionModel.syncForStudent(id, student.id, c);
        result.enrolled.push({ id: student.id, full_name: student.full_name });
      } else result.already_enrolled.push({ id: student.id, full_name: student.full_name });
    }
  });
  return result;
}

/** A student joins with the course's join code. */
async function join(student, code) {
  return withTransaction(async (c) => {
    const course = await courseModel.findByJoinCode(code, c);
    if (!course) throw new ApiError(404, 'No course matches that join code', 'NOT_FOUND');
    if (!(await courseModel.enroll(course.id, student.id, c))) throw ApiError.conflict('You are already enrolled in this course');
    await submissionModel.syncForStudent(course.id, student.id, c);
    return { id: course.id, code: course.code, title: course.title };
  });
}

async function unenroll(prof, id, studentId) {
  await ownedCourse(prof, id);
  return withTransaction(async (c) => {
    if (!(await courseModel.isEnrolled(id, studentId, c))) throw ApiError.notFound('That student is not enrolled in this course');
    const b = await courseModel.enrolmentBlockers(id, studentId, c);
    if (b.in_group) throw ApiError.conflict('This student belongs to a group in the course. Ask them to leave the group first.');
    if (b.acknowledged) throw ApiError.conflict('This student has acknowledged submissions in the course, so they cannot be removed.');
    await courseModel.deleteStudentSubmissions(id, studentId, c); // only unacknowledged records remain
    await courseModel.unenroll(id, studentId, c);
  });
}

module.exports = { create, update, remove, list, get, students, enroll, join, unenroll };
